import { authenticateBearer } from '@ltt/service-kit';
import {
  configSections,
  isSettingKey,
  settingsAddress,
  settingsMutation,
  settingsRegistry,
} from '@ltt/contracts';
import type { SettingDefinition, SettingsAddress } from '@ltt/contracts';
import { z } from 'zod';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { SettingsFailure } from '../domain/state.js';
import type { Definition } from '../application/ports.js';
import type { ChangeSetting } from '../application/change-setting.js';

const configKeys = new Set(
  configSections.flatMap((section) => Object.keys(section.entries)),
);
const pagination = z
  .object({
    before: z.coerce
      .number()
      .int()
      .positive()
      .max(2147483648)
      .default(2147483648),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
const flags = {
  platform: 'PLATFORM_ADMIN',
  school: 'MANAGE_SCHOOL_SETTINGS',
  group: 'MANAGE_GROUP',
} as const;

function definitionFor(address: SettingsAddress): Definition {
  if (address.scope === 'user' || !isSettingKey(address.key))
    throw new SettingsFailure(404, 'unknown_setting');
  const setting: SettingDefinition = settingsRegistry[address.key];
  if (!setting.scopes.includes(address.scope))
    throw new SettingsFailure(400, 'invalid_scope');
  return {
    address: {
      ...address,
      scope: address.scope,
      layer: configKeys.has(address.key) ? 'config' : 'feature',
    },
    lockable: setting.lockable === true,
    highRisk: setting.risk === 'high',
    requirements: setting.requires ?? [],
    validate(value) {
      const parsed = setting.schema.safeParse(value);
      if (!parsed.success) throw new SettingsFailure(400, 'invalid_value');
      return z.json().parse(parsed.data);
    },
  };
}

function expectedVersion(header: string | undefined) {
  if (header === undefined) throw new SettingsFailure(428, 'if_match_required');
  const match = /^"(0|[1-9]\d*)"$/u.exec(header);
  const version = Number(match?.[1]);
  if (!Number.isSafeInteger(version) || version >= 2147483647)
    throw new SettingsFailure(400, 'invalid_if_match');
  return version;
}

function sendFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof SettingsFailure)
    return reply.code(error.status).send({ code: error.code });
  if (error instanceof z.ZodError)
    return reply.code(400).send({ code: 'invalid_request' });
  throw error;
}

export function registerSettingsRoutes(
  server: FastifyInstance,
  useCase: ChangeSetting,
  operator: { id: string; token: string },
) {
  const authenticate = authenticateBearer(operator.token);
  const actor = { id: operator.id };
  for (const scope of ['platform', 'school', 'group'] as const) {
    const path = `/internal/v1/settings/${scope}${scope === 'platform' ? '' : '/:scopeId'}/:key`;
    const config = { permission: flags[scope] };
    server.put(path, { config }, async (request, reply) => {
      if (!authenticate(request.headers.authorization))
        return reply.code(401).send({ code: 'unauthorized' });
      try {
        const address = settingsAddress.parse({
          ...(request.params as object),
          scope,
        });
        const result = await useCase.execute(
          definitionFor(address),
          actor,
          settingsMutation.parse(request.body),
          expectedVersion(request.headers['if-match']),
          request.id,
        );
        return reply.header('etag', `"${result.version}"`).send(result);
      } catch (error) {
        return sendFailure(reply, error);
      }
    });
    server.get(`${path}/history`, { config }, async (request, reply) => {
      if (!authenticate(request.headers.authorization))
        return reply.code(401).send({ code: 'unauthorized' });
      try {
        const address = settingsAddress.parse({
          ...(request.params as object),
          scope,
        });
        const { before, limit } = pagination.parse(request.query);
        return await useCase.history(
          definitionFor(address),
          actor,
          before,
          limit,
        );
      } catch (error) {
        return sendFailure(reply, error);
      }
    });
  }
}
