import {
  communityRoutes,
  moderationContentApplied,
  moderationContentVersion,
  moderationContentSubjectResult,
  moderationContentRoutes,
  campusModerationRoutes,
  messagingModerationRoutes,
  moderationEvidence,
  moderationHoldResult,
  moderationReason,
  moderationRoutes,
  moderationNotificationRoute,
  appealNotificationRoute,
  appealNotificationQuery,
  appealNotificationResult,
  moderationNotificationQuery,
  moderationNotificationRecipients,
  moderationSanctionSubject,
  moderationScope,
  p1Failure,
} from '@ltt/contracts';
import type { ModerationReport } from '@ltt/contracts';
import type {
  FastifyRequest,
  ServiceDefinition,
  SettingsClient,
} from '@ltt/service-kit';
import { z } from 'zod';
import { ModerationFailure, requireCase } from '../infrastructure/failure.js';
import { PgCases, scopeOf } from '../infrastructure/pg-cases.js';
import type { CaseRow, Effects } from '../infrastructure/pg-cases.js';
import type { PgReports } from '../infrastructure/pg-reports.js';
import type {
  Actor,
  Scope,
  createUpstream,
} from '../infrastructure/upstream.js';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';

function header(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

const targetRoutes = {
  post: moderationContentRoutes,
  comment: moderationContentRoutes,
  teacher_review: campusModerationRoutes,
  message: messagingModerationRoutes,
} as const;

function targeting(actor: Actor) {
  return {
    read: (row: CaseRow) =>
      actor.call(targetRoutes[row.target_type].evidence, moderationEvidence, {
        body: { caseId: row.id },
      }),
    owns: async (row: CaseRow, userId: string) =>
      (
        await actor.call(
          targetRoutes[row.target_type].subject,
          moderationContentSubjectResult,
          {
            body: { caseId: row.id, userId },
          },
        )
      ).owns,
    async apply(row, kind, operationId, duration) {
      if (kind === 'hide' || kind === 'remove' || kind === 'restore') {
        return (
          await actor.call(
            targetRoutes[row.target_type].visibility,
            moderationContentApplied,
            {
              body: { caseId: row.id, operationId, mode: kind },
            },
          )
        ).applied;
      }
      if (kind === 'timeout' || kind === 'ban') {
        await applySanction(actor, row, kind, operationId, duration ?? null);
        return true;
      }
      return false;
    },
    reverse(row, action, operationId, duration) {
      return applySanction(
        actor,
        row,
        action.kind === 'ban' ? 'unban' : 'timeout',
        operationId,
        duration ?? null,
      );
    },
  } satisfies Effects;
}

async function applySanction(
  actor: Actor,
  row: CaseRow,
  action: 'timeout' | 'ban' | 'unban',
  operationId: string,
  minutes: number | null,
) {
  const scope = scopeOf(row);
  requireCase(scope.tier !== 'platform', 'p1.conflict');
  const { userId } = await actor.call(
    targetRoutes[row.target_type].sanctionSubject,
    moderationSanctionSubject,
    {
      body: { caseId: row.id },
    },
  );
  requireCase(userId, 'p1.conflict');
  await actor.call(
    communityRoutes.moderationCommand,
    moderationContentApplied,
    {
      body: {
        actorId: actor.userId,
        groupId: scope.scopeId,
        userId,
        action,
        operationId,
        minutes,
      },
    },
  );
}

export function registerModerationRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  database: ServiceDatabase,
  reports: PgReports,
  settings: SettingsClient,
  auth: ReturnType<typeof createUpstream>,
) {
  const { verifyService, authenticate } = auth;
  server.route({
    method: moderationNotificationRoute.method,
    url: moderationNotificationRoute.path,
    exposeHeadRoute: false,
    config: {
      permission: moderationNotificationRoute.permission,
      logFailureContext: false,
    },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      if (
        (await verifyService(
          header(request, 'x-service-token') ?? '',
          moderationNotificationRoute,
        )) !== 'notification'
      ) {
        const problem = p1Failure('p1.invalid_session');
        return reply
          .code(problem.status)
          .type('application/problem+json')
          .send(problem);
      }
      const query = moderationNotificationQuery.safeParse(request.query);
      if (!query.success) {
        const problem = p1Failure('p1.invalid_request');
        return reply
          .code(problem.status)
          .type('application/problem+json')
          .send(problem);
      }
      const { caseId, closedAt } = query.data;
      const reports = await database.execute(sql`
        SELECT r.reporter_id AS "recipientId", r.id AS "reportId"
        FROM reports r JOIN cases c ON c.id = r.case_id
        WHERE c.id = ${caseId} AND c.status = 'closed'
          AND date_trunc('milliseconds', c.closed_at) = ${closedAt}::timestamptz
          AND r.reporter_id IS NOT NULL
        ORDER BY r.reporter_id
      `);
      return moderationNotificationRecipients.parse({ reports });
    },
  });
  server.route({
    method: appealNotificationRoute.method,
    url: appealNotificationRoute.path,
    exposeHeadRoute: false,
    config: {
      permission: appealNotificationRoute.permission,
      logFailureContext: false,
    },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      const fail = (code: Parameters<typeof p1Failure>[0]) => {
        const problem = p1Failure(code);
        return reply
          .code(problem.status)
          .type('application/problem+json')
          .send(problem);
      };
      try {
        if (
          (await verifyService(
            header(request, 'x-service-token') ?? '',
            appealNotificationRoute,
          )) !== 'notification'
        )
          return fail('p1.invalid_session');
        const query = appealNotificationQuery.safeParse(request.query);
        if (!query.success) return fail('p1.invalid_request');
        const [notice] = await database.execute(sql`
          SELECT user_id AS "recipientId", reviewer_id AS "actorId",
            case_id AS "objectId", result AS outcome
          FROM appeals WHERE id = ${query.data.id} AND decided_at IS NOT NULL
            AND user_id IS NOT NULL AND reviewer_id IS NOT NULL
        `);
        return appealNotificationResult.parse({ notice: notice ?? null });
      } catch {
        return fail('p1.unavailable');
      }
    },
  });
  const get = settings.get.bind(settings);
  function rulesForSchool(schoolId: string | null) {
    return get('moderation.rules', schoolId ? { school: schoolId } : {})
      .filter(({ active }) => active)
      .sort(
        (left, right) =>
          left.order - right.order || left.id.localeCompare(right.id),
      );
  }
  function cases() {
    return new PgCases(
      database,
      {
        claim: get('moderation.queue.claimMinutes'),
        page: get('moderation.queue.pageSize'),
        urgent: get('moderation.queue.urgentMinutes'),
        urgentGuidance: get('moderation.queue.urgentGuidance'),
        high: get('moderation.queue.highMinutes'),
        normal: get('moderation.queue.normalMinutes'),
        appeal: get('moderation.appealDays'),
      },
      rulesForSchool,
    );
  }

  function register<P, Q, B, R>(
    route: {
      method: 'GET' | 'POST';
      path: `/internal/${string}`;
      permission: string;
      params: z.ZodType<P>;
      query: z.ZodType<Q>;
      body: z.ZodType<B>;
      result: z.ZodType<R>;
    },
    handler: (actor: Actor, params: P, query: Q, body: B) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          requireCase(
            (await verifyService(
              header(request, 'x-service-token') ?? '',
              route,
            )) === 'gateway',
            'p1.invalid_session',
          );
          const params = route.params.safeParse(request.params ?? {});
          const query = route.query.safeParse(request.query ?? {});
          const body = route.body.safeParse(request.body ?? {});
          requireCase(
            params.success && query.success && body.success,
            'p1.invalid_request',
          );
          const actor = await authenticate(
            request.id,
            header(request, 'authorization') ?? '',
          );
          return reply.send(
            route.result.parse(
              await handler(actor, params.data, query.data, body.data),
            ),
          );
        } catch (error) {
          const problem = p1Failure(
            error instanceof ModerationFailure ? error.code : 'p1.unavailable',
          );
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        }
      },
    });
  }

  async function inspect(
    actor: Actor,
    target: Pick<ModerationReport, 'targetType' | 'targetId'>,
  ) {
    const { item: current } = await actor.call(
      targetRoutes[target.targetType].version,
      moderationContentVersion,
      {
        body: { ...target, reporterId: actor.userId },
      },
    );
    if (
      current &&
      !current.audienceChecked &&
      current.scope.tier !== 'platform'
    ) {
      const hasAccess = await actor.allowed(current.scope, 'VIEW_SPACE');
      requireCase(hasAccess, 'p1.not_found');
    }
    return current;
  }

  async function schoolFor(actor: Actor, scope: Scope | undefined) {
    if (!scope || scope.tier === 'platform') return null;
    if (scope.tier === 'school') return scope.scopeId;
    return (
      (await actor.permissions(actor.userId, scope.scopeId))?.scope?.schoolId ??
      null
    );
  }

  register(moderationRoutes.rules, async (actor, _params, query) => {
    if ('caseId' in query) return cases().caseRules(actor, query.caseId);
    if ('targetType' in query) {
      const current = await inspect(actor, query);
      requireCase(current?.visible || current?.reportable, 'p1.not_found');
      return { items: rulesForSchool(await schoolFor(actor, current.scope)) };
    }
    if (query.tier === 'group') {
      const allowed =
        (await actor.allowed(query, 'MANAGE_POSTS')) ||
        (await actor.allowed(query, 'MANAGE_COMMENTS'));
      requireCase(allowed, 'p1.forbidden');
    } else {
      await actor.authorize(query, 'MODERATE_REPORTS');
    }
    return { items: rulesForSchool(await schoolFor(actor, query)) };
  });

  register(moderationRoutes.version, async (actor, _params, target) => {
    const current = await inspect(actor, target);
    requireCase(current?.visible || current?.reportable, 'p1.not_found');
    return { version: current.version };
  });
  register(moderationRoutes.report, async (actor, _params, _query, input) => {
    const target = {
      targetType: input.targetType,
      targetId: input.targetId.toLowerCase(),
    };
    const current = await inspect(actor, target);
    if (
      target.targetType === 'teacher_review' ||
      target.targetType === 'message'
    )
      requireCase(current, 'p1.not_found');
    if (current) {
      requireCase(
        input.version <= current.version,
        'moderation.unknown_version',
      );
      target.targetId = current.canonicalId;
    }
    const schoolId = await schoolFor(actor, current?.scope);
    if (input.ruleId !== undefined) {
      requireCase(current?.visible || current?.reportable, 'p1.not_found');
      requireCase(
        rulesForSchool(schoolId).some(({ id }) => id === input.ruleId),
        'p1.invalid_request',
      );
    }
    const category = moderationReason.safeParse(input.ruleId);
    const result = await reports.submit(
      actor.userId,
      { ...input, ...target, reason: category.data ?? input.reason ?? 'other' },
      {
        count: get('moderation.report.maxPerWindow'),
        windowMinutes: get('moderation.report.windowMinutes'),
        highPriorityReports: get('moderation.queue.highPriorityReports'),
        highPriorityReach: get('moderation.queue.highPriorityReach'),
      },
      async (caseId, version) => {
        const hold = await actor.call(
          targetRoutes[input.targetType].hold,
          moderationHoldResult,
          {
            body: { ...target, caseId, version, reporterId: actor.userId },
          },
        );
        const scope = hold.available ? hold.scope : current?.scope;
        return {
          ...hold,
          groupId: scope?.tier === 'group' ? scope.scopeId : null,
          schoolId: scope?.tier === 'school' ? scope.scopeId : schoolId,
        };
      },
    );
    requireCase(result !== 'rate_limited', 'moderation.report_rate_limited');
    requireCase(result !== 'erased', 'p1.invalid_session');
    return result;
  });
  register(moderationRoutes.queue, (actor, _params, query) => {
    const { tier, scopeId, offset, appeals } = query;
    return cases().queue(
      actor,
      moderationScope.parse(tier === 'platform' ? { tier } : { tier, scopeId }),
      Number(offset ?? 0),
      appeals === 'true',
    );
  });
  register(moderationRoutes.history, (actor, { caseId }) =>
    cases().history(actor, caseId),
  );
  register(moderationRoutes.mine, (actor, { caseId }) =>
    cases().history(actor, caseId, targeting(actor)),
  );
  register(moderationRoutes.claim, (actor, { caseId }) =>
    cases().claim(actor, caseId),
  );
  register(moderationRoutes.evidence, (actor, { caseId }) =>
    cases().evidence(actor, caseId, targeting(actor)),
  );
  register(moderationRoutes.action, (actor, { caseId }, _query, input) =>
    cases().action(actor, caseId, input, targeting(actor)),
  );
  register(moderationRoutes.close, (actor, { caseId }, _query, input) =>
    cases().close(actor, caseId, input, targeting(actor)),
  );
  register(moderationRoutes.appeal, (actor, { caseId }, _query, input) =>
    cases().appeal(actor, caseId, input.body, targeting(actor)),
  );
  register(moderationRoutes.review, (actor, { caseId }, _query, input) =>
    cases().review(actor, caseId, input, targeting(actor)),
  );
}
