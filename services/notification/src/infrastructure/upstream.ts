import {
  appealNotificationResult,
  appealNotificationRoute,
  communityRoutes,
  contentNotificationResult,
  contentNotificationRoute,
  internalRoutes,
  moderationNotificationRecipients,
  moderationNotificationRoute,
  notificationRecipientResult,
} from '@ltt/contracts';
import type {
  contentNotificationQuery,
  InternalRouteDefinition,
} from '@ltt/contracts';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../env.js';

export function createUpstream(options: ReturnType<typeof env.read>) {
  const sign = createServiceTokenSigner(
    'notification',
    options.SERVICE_SIGNING_KEY,
  );
  async function get<T>(
    route: Extract<InternalRouteDefinition, { path: string }>,
    origin: string,
    query: Record<string, string>,
    schema: z.ZodType<T>,
  ) {
    if (!internalRoutes.allows(route.target, route, 'notification'))
      throw new Error('Tuyến nội bộ không được phép.');
    const url = new URL(route.path, origin);
    url.search = new URLSearchParams(query).toString();
    const result = await fetch(url, {
      method: route.method,
      headers: { 'x-service-token': sign(route.target) },
      redirect: 'error',
      signal: AbortSignal.timeout(options.STARTUP_TIMEOUT_MS),
    });
    if (!result.ok) {
      await result.body?.cancel();
      throw new Error('Tuyến nội bộ không phản hồi thành công.');
    }
    return schema.parse(await result.json());
  }
  return {
    loadReports: (caseId: string, closedAt: string) =>
      get(
        moderationNotificationRoute,
        options.MODERATION_ORIGIN ?? 'http://moderation:3000',
        { caseId, closedAt },
        moderationNotificationRecipients,
      ),
    loadContent: (
      kind: z.output<typeof contentNotificationQuery>['kind'],
      id: string,
    ) =>
      get(
        contentNotificationRoute,
        options.CONTENT_ORIGIN ?? 'http://content:3000',
        { kind, id },
        contentNotificationResult,
      ),
    loadAppeal: (id: string) =>
      get(
        appealNotificationRoute,
        options.MODERATION_ORIGIN ?? 'http://moderation:3000',
        { id },
        appealNotificationResult,
      ),
    eligible: async (recipientId: string, actorId?: string) =>
      (
        await get(
          communityRoutes.notificationRecipient,
          options.COMMUNITY_ORIGIN ?? 'http://community:3000',
          { recipientId, ...(actorId && { actorId }) },
          notificationRecipientResult,
        )
      ).allowed,
  };
}
