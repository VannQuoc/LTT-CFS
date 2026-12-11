import {
  moderationCaseParams,
  moderationContentRoutes,
  moderationContentSubject,
  moderationContentVisibility,
  moderationHoldInput,
  moderationScopeLookup,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { failure } from '../../../internal-route.js';
import type { PgEvidence } from '../infrastructure/pg-evidence.js';

export function registerEvidenceRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  store: PgEvidence,
  contextLimit: () => number,
  verify: (
    token: string,
    route: (typeof moderationContentRoutes)[keyof typeof moderationContentRoutes],
  ) => Promise<string | undefined>,
) {
  const routes = [
    [
      moderationContentRoutes.hold,
      moderationHoldInput,
      (body: unknown) => store.hold(moderationHoldInput.parse(body)),
    ],
    [
      moderationContentRoutes.evidence,
      moderationCaseParams,
      (body: unknown) =>
        store.read(moderationCaseParams.parse(body).caseId, contextLimit()),
    ],
    [
      moderationContentRoutes.sanctionSubject,
      moderationCaseParams,
      (body: unknown) =>
        store.sanctionSubject(moderationCaseParams.parse(body).caseId),
    ],
    [
      moderationContentRoutes.subject,
      moderationContentSubject,
      (body: unknown) => {
        const { caseId, userId } = moderationContentSubject.parse(body);
        return store.owns(caseId, userId);
      },
    ],
    [
      moderationContentRoutes.visibility,
      moderationContentVisibility,
      (body: unknown) =>
        store.visibility(moderationContentVisibility.parse(body)),
    ],
    [
      moderationContentRoutes.version,
      moderationScopeLookup,
      async (body: unknown) => {
        const item = await store.version(moderationScopeLookup.parse(body));
        return item === 'not_found' ? item : { item };
      },
    ],
  ] as const;
  for (const [route, schema, handle] of routes) {
    server.route({
      method: route.method,
      url: route.path,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          const token = request.headers['x-service-token'];
          if (
            typeof token !== 'string' ||
            (await verify(token, route)) !== 'moderation'
          )
            return failure(reply, 'p1.invalid_session');
          const input = schema.safeParse(request.body);
          if (!input.success) return failure(reply, 'p1.invalid_request');
          const result = await handle(input.data);
          if (result === 'unknown_version')
            return failure(reply, 'moderation.unknown_version');
          if (result === 'not_found') return failure(reply, 'p1.not_found');
          return reply.send(result);
        } catch {
          return failure(reply, 'p1.unavailable');
        }
      },
    });
  }
}
