import {
  internalRoutes,
  mediaAccepted,
  mediaEvidenceResult,
  mediaStoryAssetResult,
  mediaServiceRoutes,
} from '@ltt/contracts';
import type { z } from 'zod';
import { createServiceTokenSigner } from '@ltt/service-kit';

export function createMediaClient(
  origin: string,
  signingKey: string,
  timeoutMs: () => number,
) {
  const sign = createServiceTokenSigner('content', signingKey);
  async function call<R>(
    route: (typeof mediaServiceRoutes)[keyof typeof mediaServiceRoutes],
    body: object,
    schema: z.ZodType<R>,
  ) {
    if (!internalRoutes.allows(route.target, route, 'content'))
      throw new Error('Tuyến Media không được phép.');
    const response = await fetch(new URL(route.path, origin), {
      method: route.method,
      headers: {
        'content-type': 'application/json',
        'x-service-token': sign(route.target),
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Media chưa xử lý được yêu cầu.');
    }
    return schema.parse(await response.json());
  }
  return {
    storyAsset: (targetId: string, mediaId: string, posterMediaId?: string) =>
      call(
        mediaServiceRoutes.storyAsset,
        { targetId, mediaId, posterMediaId },
        mediaStoryAssetResult,
      ),
    reserveStory: async (
      ownerId: string,
      targetId: string,
      asset: string,
      expiresAt: string,
      posterMediaId?: string,
    ) =>
      (
        await call(
          mediaServiceRoutes.reserve,
          {
            ownerId,
            targetId,
            assets: posterMediaId ? [asset, posterMediaId] : [asset],
            expiresAt,
            purpose: 'story',
            posterMediaId,
          },
          mediaAccepted,
        )
      ).accepted,
    evidence: (caseId: string) =>
      call(mediaServiceRoutes.evidence, { caseId }, mediaEvidenceResult),
    reserve: async (
      ownerId: string,
      targetId: string,
      assets: string[],
      expiresAt?: string,
    ) =>
      (
        await call(
          mediaServiceRoutes.reserve,
          { ownerId, targetId, assets, ...(expiresAt && { expiresAt }) },
          mediaAccepted,
        )
      ).accepted,
    hold: async (caseId: string, targetId: string) =>
      (await call(mediaServiceRoutes.hold, { caseId, targetId }, mediaAccepted))
        .accepted,
  };
}
