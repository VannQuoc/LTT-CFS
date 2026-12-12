import {
  communityRoutes,
  contentNotificationQuery,
  contentNotificationResult,
  contentNotificationRoute,
  internalRoutes,
  notificationRecipientResult,
} from '@ltt/contracts';
import type { DbSession } from '@ltt/db-kit';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type {
  createServiceTokenVerifier,
  ServiceDefinition,
} from '@ltt/service-kit';
import type { env } from '../../../env.js';
import { failure } from '../../../internal-route.js';
import { findNotificationRecipient } from '../infrastructure/recipient.js';

export function registerContentNotificationRoute(
  server: Parameters<ServiceDefinition['routes']>[0],
  database: DbSession,
  verify: ReturnType<typeof createServiceTokenVerifier>,
  options: ReturnType<typeof env.read>,
  timeoutMs: () => number,
  audience: import('../../posts/infrastructure/audience.js').AudienceLookup,
) {
  const sign = createServiceTokenSigner('content', options.SERVICE_SIGNING_KEY);
  const route = communityRoutes.notificationRecipient;
  async function allowed(recipientId: string, actorId: string | null) {
    if (!internalRoutes.allows(route.target, route, 'content'))
      throw new Error('Chưa cấu hình tuyến kiểm tra người nhận.');
    const url = new URL(
      route.path,
      options.COMMUNITY_ORIGIN ?? 'http://community:3000',
    );
    url.searchParams.set('recipientId', recipientId);
    if (actorId) url.searchParams.set('actorId', actorId);
    const response = await fetch(url, {
      method: route.method,
      headers: { 'x-service-token': sign(route.target) },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Không kiểm tra được người nhận.');
    }
    return notificationRecipientResult.parse(await response.json()).allowed;
  }

  server.route({
    method: contentNotificationRoute.method,
    url: contentNotificationRoute.path,
    exposeHeadRoute: false,
    config: {
      permission: contentNotificationRoute.permission,
      logFailureContext: false,
    },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      try {
        const token = request.headers['x-service-token'];
        if (
          typeof token !== 'string' ||
          (await verify(token, contentNotificationRoute)) !== 'notification'
        )
          return failure(reply, 'p1.invalid_session');
        const query = contentNotificationQuery.safeParse(request.query);
        if (!query.success) return failure(reply, 'p1.invalid_request');
        return contentNotificationResult.parse(
          await findNotificationRecipient(
            database,
            query.data,
            allowed,
            audience,
          ),
        );
      } catch {
        return failure(reply, 'p1.unavailable');
      }
    },
  });
}
