import {
  emailRoutes,
  notificationEmailPreference,
  notificationEmailRecipient,
  p1Failure,
  settingsAddress,
  settingsIfMatch,
  settingsRoutes,
  settingsRegistry,
} from '@ltt/contracts';
import type {
  AppEnvironment,
  serviceStatusEntry,
  settingsHttpRoutes,
} from '@ltt/contracts';
import { authenticateBearer } from '@ltt/service-kit';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { readImportYaml } from './import-yaml.js';
import type { ChangeSetting } from '../application/change-setting.js';
import {
  definitionFor,
  isForced,
  preferenceResult,
  registry,
  registryTree,
  validatePreferences,
} from './registry.js';
import { SettingsFailure, SettingsVersionConflict } from '../domain/state.js';
import { SettingsAccessError } from '../infrastructure/authorization.js';
import type { createSettingsAuthorization } from '../infrastructure/authorization.js';
import type { PgPreferences } from '../infrastructure/pg-preferences.js';
import type { PgSettingsStore } from '../infrastructure/pg-settings.js';

type Route = (typeof settingsHttpRoutes)[number];
type Auth = ReturnType<typeof createSettingsAuthorization>;

function singleHeader(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? (values[0] ?? '') : '';
  const value = request.headers[name];
  return typeof value === 'string' ? value : '';
}

function problem(error: unknown) {
  if (error instanceof SettingsVersionConflict)
    return { ...p1Failure('p1.conflict'), current: error.current };
  if (error instanceof SettingsAccessError) return p1Failure(error.code);
  if (error instanceof SettingsFailure) {
    switch (error.status) {
      case 400:
        return p1Failure('p1.invalid_request');
      case 403:
        return p1Failure('p1.forbidden');
      case 404:
        return p1Failure('p1.not_found');
      case 409:
      case 412:
        return p1Failure('p1.conflict');
    }
  }
  return p1Failure('p1.unavailable');
}

function checkVersionHeader(request: FastifyRequest, version: number) {
  if (request.headers['if-match'] === undefined) return;
  if (parse(settingsIfMatch, singleHeader(request, 'if-match')) !== version)
    throw new SettingsAccessError('p1.conflict');
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new SettingsAccessError('p1.invalid_request');
  return parsed.data;
}

export function registerSettingsRoutes(
  server: FastifyInstance,
  deps: {
    auth: Auth;
    store: Pick<
      PgSettingsStore,
      | 'snapshot'
      | 'historyPage'
      | 'history'
      | 'batch'
      | 'previewImport'
      | 'confirmImport'
    >;
    prefs: Pick<PgPreferences, 'read' | 'change'>;
    useCase: Pick<ChangeSetting, 'execute' | 'prepare' | 'validateOverride'>;
    environment: AppEnvironment;
    status(): Promise<z.output<typeof serviceStatusEntry>[]>;
    operatorToken: string;
    syncPreferences(userId: string): Promise<boolean>;
  },
) {
  const { auth, store, prefs, useCase, environment } = deps;
  async function historyPageSize() {
    const key = 'ops.settings.historyPageSize';
    const limit = (await store.snapshot('platform')).find(
      (row) => row.scope === 'platform' && row.key === key && !row.deleted,
    )?.value;
    const definition = settingsRegistry[key];
    return definition.schema.parse(limit ?? definition.default);
  }
  function register(
    route: Route,
    run: (request: FastifyRequest, actor: string) => Promise<unknown>,
    validateInput?: (request: FastifyRequest) => void,
    scopedReauth = false,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async onRequest(_request, reply) {
        void reply.header('cache-control', 'no-store');
      },
      errorHandler(error, _request, reply) {
        const body = p1Failure(
          error.statusCode === 400 || error.statusCode === 413
            ? 'p1.invalid_request'
            : 'p1.unavailable',
        );
        return reply
          .code(body.status)
          .type('application/problem+json')
          .send(body);
      },
      async handler(request, reply) {
        try {
          if (
            !(await auth.verifyService(
              singleHeader(request, 'x-service-token'),
              route,
            ))
          )
            throw new SettingsAccessError('p1.invalid_session');
          parse(route.params as z.ZodType, request.params ?? {});
          parse(route.query as z.ZodType, request.query ?? {});
          parse(
            route.body as z.ZodType,
            route.method === 'GET' ? (request.body ?? {}) : request.body,
          );
          validateInput?.(request);
          const actor = await auth.authenticate(
            singleHeader(request, 'authorization'),
            route.permission === 'SYSTEM_ADMIN',
            request.id,
            scopedReauth,
          );
          return route.result.parse(await run(request, actor));
        } catch (error) {
          const body = problem(error);
          return reply
            .code(body.status)
            .type('application/problem+json')
            .send(body);
        }
      },
    });
  }

  for (const scope of ['platform', 'school', 'group'] as const) {
    const routes = settingsRoutes[scope];
    const access = async (
      request: FastifyRequest,
      actor: string,
      scopeId?: string,
    ) => {
      if (scope === 'platform') return {};
      if (!scopeId) throw new SettingsAccessError('p1.invalid_request');
      return auth.scope(actor, scope, scopeId, request.id);
    };
    register(routes.registry, async (request, actor) => {
      const { scopeId } = parse(routes.registry.params, request.params) as {
        scopeId?: string;
      };
      const { schoolId, groupKind } = await access(request, actor, scopeId);
      const result = registry(
        scope,
        await store.snapshot(scope, scopeId, schoolId),
        environment,
        groupKind,
      );
      return { ...result, tree: registryTree(result.items) };
    });
    register(
      routes.change,
      async (request, actor) => {
        const { key, scopeId } = parse(
          routes.change.params,
          request.params,
        ) as {
          key: string;
          scopeId?: string;
        };
        const { schoolId } = await access(request, actor, scopeId);
        const { version, mutation } = parse(routes.change.body, request.body);
        checkVersionHeader(request, version);
        const definition = definitionFor({ scope, key, scopeId, schoolId });
        if (isForced(key, environment))
          throw new SettingsAccessError('p1.conflict');
        return useCase.execute(
          definition,
          actor,
          mutation,
          version,
          request.id,
        );
      },
      (request) => {
        const { key, scopeId } = parse(
          routes.change.params,
          request.params,
        ) as {
          key: string;
          scopeId?: string;
        };
        const { version, mutation } = parse(routes.change.body, request.body);
        checkVersionHeader(request, version);
        if (mutation.action === 'set')
          definitionFor({ scope, key, scopeId }).validate(mutation.value);
      },
    );
    const importTarget = async (
      request: FastifyRequest,
      actor: string,
      scopeId?: string,
    ) => {
      const { schoolId } = await access(request, actor, scopeId);
      return {
        scope,
        scopeId,
        definition(key: string) {
          return definitionFor({ scope, scopeId, schoolId, key });
        },
      };
    };
    register(
      routes.importPreview,
      async (request, actor) => {
        const { scopeId } = parse(
          routes.importPreview.params,
          request.params,
        ) as { scopeId?: string };
        const target = await importTarget(request, actor, scopeId);
        const { yaml } = parse(routes.importPreview.body, request.body);
        const snapshot = await store.snapshot('platform');
        const bound = (
          key: 'ops.settings.importMaxBytes' | 'ops.settings.importMaxDepth',
        ) => {
          const definition = settingsRegistry[key];
          const value = definition.schema.safeParse(
            snapshot.find(
              (row) =>
                row.scope === 'platform' && row.key === key && !row.deleted,
            )?.value,
          );
          return value.success ? value.data : definition.default;
        };
        const { file, fileHash } = readImportYaml(
          yaml,
          bound('ops.settings.importMaxBytes'),
          bound('ops.settings.importMaxDepth'),
        );
        for (const [key, value] of Object.entries(file.effective ?? {}))
          target.definition(key).validate(value);
        return store.previewImport(
          target,
          actor,
          fileHash,
          Object.entries(file.overrides).map(([key, override]) => {
            const definition = target.definition(key);
            if (override.locked && !definition.lockable)
              throw new SettingsFailure(400, 'setting_not_lockable');
            const next = {
              ...override,
              value: definition.validate(override.value),
            };
            return {
              address: definition.address,
              next,
              validate() {
                if (isForced(key, environment))
                  throw new SettingsAccessError('p1.conflict');
                useCase.validateOverride(definition, next);
              },
            };
          }),
        );
      },
      undefined,
      scope !== 'platform',
    );
    register(
      routes.importConfirm,
      async (request, actor) => {
        const { scopeId, jobId } = parse(
          routes.importConfirm.params,
          request.params,
        ) as { scopeId?: string; jobId: string };
        const target = await importTarget(request, actor, scopeId);
        const confirmation = parse(routes.importConfirm.body, request.body);
        return store.confirmImport(target, actor, jobId, (diff) =>
          diff.map(({ key, version, after }) => {
            if (isForced(key, environment))
              throw new SettingsAccessError('p1.conflict');
            return useCase.prepare(
              target.definition(key),
              actor,
              { action: 'set', ...after, ...confirmation },
              version,
              request.id,
            );
          }),
        );
      },
      undefined,
      scope !== 'platform',
    );
    register(routes.history, async (request, actor) => {
      const { scopeId } = parse(routes.history.params, request.params) as {
        scopeId?: string;
      };
      await access(request, actor, scopeId);
      const query = parse(routes.history.query, request.query);
      return store.historyPage(
        scope,
        scopeId,
        query,
        query.limit === undefined
          ? await historyPageSize()
          : Number(query.limit),
      );
    });
  }
  register(settingsRoutes.platform.export, async () => {
    const items = registry(
      'platform',
      await store.snapshot('platform'),
      environment,
    ).items;
    const overrides = items
      .flatMap(({ key, override }) =>
        'deleted' in override
          ? []
          : [`  ${JSON.stringify(key)}: ${JSON.stringify(override)}`],
      )
      .sort();
    const effective = items
      .map(
        ({ key, effective }) =>
          `  ${JSON.stringify(key)}: ${JSON.stringify(effective)}`,
      )
      .sort();
    return {
      yaml: [
        'format: 1',
        overrides.length ? 'overrides:' : 'overrides: {}',
        ...overrides,
        'effective:',
        ...effective,
        '',
      ].join('\n'),
    };
  });
  register(
    settingsRoutes.platform.batch,
    async (request, actor) => {
      const { changes } = parse(
        settingsRoutes.platform.batch.body,
        request.body,
      );
      const prepared = changes.map(({ key, version, mutation }) => {
        if (isForced(key, environment))
          throw new SettingsAccessError('p1.conflict');
        return useCase.prepare(
          definitionFor({ scope: 'platform', key }),
          actor,
          mutation,
          version,
          request.id,
        );
      });
      const items = await store.batch(prepared);
      return {
        items: items.map((item, index) => ({
          ...item,
          key: changes[index]?.key,
        })),
      };
    },
    (request) => {
      const { changes } = parse(
        settingsRoutes.platform.batch.body,
        request.body,
      );
      for (const { key, mutation } of changes) {
        if (mutation.action === 'set')
          definitionFor({ scope: 'platform', key }).validate(mutation.value);
      }
    },
  );
  register(settingsRoutes.status, async () => ({
    environment,
    instances: await deps.status(),
  }));
  async function preferenceContext(request: FastifyRequest, actor: string) {
    const query = parse(settingsRoutes.getPreferences.query, request.query);
    if ('schoolId' in query && typeof query.schoolId === 'string') {
      const { schoolId } = await auth.scope(
        actor,
        'school',
        query.schoolId,
        request.id,
        'member',
      );
      return { rows: await store.snapshot('school', query.schoolId, schoolId) };
    }
    if ('groupId' in query && typeof query.groupId === 'string') {
      const { schoolId, groupKind } = await auth.scope(
        actor,
        'group',
        query.groupId,
        request.id,
        'member',
      );
      return {
        rows: await store.snapshot('group', query.groupId, schoolId),
        groupKind,
      };
    }
    return { rows: await store.snapshot('platform') };
  }
  register(settingsRoutes.getPreferences, async (request, actor) => {
    const { rows, groupKind } = await preferenceContext(request, actor);
    return preferenceResult(
      await prefs.read(actor),
      rows,
      environment,
      groupKind,
    );
  });
  register(
    settingsRoutes.putPreferences,
    async (request, actor) => {
      const { rows, groupKind } = await preferenceContext(request, actor);
      const { version, values } = parse(
        settingsRoutes.putPreferences.body,
        request.body,
      );
      checkVersionHeader(request, version);
      const validated = validatePreferences(values);
      const before = preferenceResult(
        await prefs.read(actor),
        rows,
        environment,
        groupKind,
      );
      if (
        Object.entries(validated).some(
          ([key, value]) =>
            Object.hasOwn(before.lockedBy, key) &&
            JSON.stringify(before.values[key]) !== JSON.stringify(value),
        )
      )
        throw new SettingsAccessError('p1.conflict');
      const row = await prefs.change(actor, version, validated, request.id);
      if (!(await deps.syncPreferences(actor)))
        throw new SettingsAccessError('p1.invalid_session');
      return preferenceResult(row, rows, environment, groupKind);
    },
    (request) => {
      const { version, values } = parse(
        settingsRoutes.putPreferences.body,
        request.body,
      );
      checkVersionHeader(request, version);
      validatePreferences(values);
    },
  );

  const operator = authenticateBearer(deps.operatorToken);
  server.get(
    '/internal/v1/settings/platform/:key/history',
    {
      config: { permission: 'PLATFORM_ADMIN', logFailureContext: false },
      exposeHeadRoute: false,
    },
    async (request, reply) => {
      void reply.header('cache-control', 'no-store');
      if (
        request.raw.socket.remoteAddress !== '127.0.0.1' ||
        !operator(singleHeader(request, 'authorization'))
      )
        return reply.code(401).send({ code: 'unauthorized' });
      const address = parse(settingsAddress, {
        ...(request.params as object),
        scope: 'platform',
      });
      try {
        const result = definitionFor({ scope: 'platform', key: address.key });
        return store.history(
          result.address,
          2147483648,
          await historyPageSize(),
        );
      } catch (error) {
        return reply.code(404).send({
          code:
            error instanceof SettingsFailure ? error.code : 'unknown_setting',
        });
      }
    },
  );
}

export function registerEmailUnsubscribe(
  server: FastifyInstance,
  auth: Auth,
  prefs: Pick<PgPreferences, 'unsubscribe'>,
  sync: (userId: string) => Promise<boolean>,
) {
  const route = emailRoutes.unsubscribe;
  server.post(
    route.path,
    {
      config: { permission: route.permission, logFailureContext: false },
    },
    async (request, reply) => {
      try {
        if (
          !(await auth.verifyService(
            singleHeader(request, 'x-service-token'),
            route,
          ))
        )
          throw new SettingsAccessError('p1.invalid_session');
        const { recipient, type } = parse(
          notificationEmailRecipient,
          request.body,
        );
        const row = await prefs.unsubscribe(
          recipient,
          notificationEmailPreference(type),
          request.id,
        );
        if (row.version && !(await sync(recipient)))
          throw new SettingsAccessError('p1.unavailable');
        return reply.code(204).send();
      } catch (error) {
        // Liên kết cũ của tài khoản đã xoá không cần ghi thêm cài đặt.
        if (error instanceof SettingsFailure && error.status === 403)
          return reply.code(204).send();
        const body = problem(error);
        return reply
          .code(body.status)
          .type('application/problem+json')
          .send(body);
      }
    },
  );
}
