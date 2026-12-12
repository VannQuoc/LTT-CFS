import {
  appealNotificationResult,
  appealNotificationRoute,
  communityRoutes,
  contentNotificationResult,
  contentNotificationRoute,
  internalRoutes,
  emailRoutes,
  notificationEmailResult,
  moderationNotificationRecipients,
  moderationNotificationRoute,
  notificationRecipientResult,
} from '@ltt/contracts';
import type {
  contentNotificationQuery,
  InternalRouteDefinition,
  notificationEmailDelivery,
} from '@ltt/contracts';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../env.js';

export function createUpstream(
  options: ReturnType<typeof env.read>,
  timeoutMs: () => number,
) {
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
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!result.ok) {
      await result.body?.cancel();
      throw new Error('Tuyến nội bộ không phản hồi thành công.');
    }
    return schema.parse(await result.json());
  }
  return {
    async deliverEmail(
      input: z.infer<typeof notificationEmailDelivery>,
      timeoutMs: number,
    ) {
      const route = emailRoutes.deliver;
      if (!internalRoutes.allows(route.target, route, 'notification'))
        throw new Error('Tuyến gửi email chưa được cấp.');
      const response = await fetch(
        new URL(route.path, options.IDENTITY_ORIGIN ?? 'http://identity:3000'),
        {
          method: route.method,
          headers: {
            'x-service-token': sign(route.target),
            'content-type': 'application/json',
          },
          body: JSON.stringify(input),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Tuyến gửi email không khả dụng.');
      }
      return notificationEmailResult.parse(await response.json());
    },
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
