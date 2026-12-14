import type { z } from 'zod';
import {
  mediaAccepted,
  mediaBasemapDeleteInput,
  mediaBasemapUploadInput,
  mediaBasemapUploadResult,
  campusMediaTarget,
  mediaEvidenceInput,
  mediaEvidenceResult,
  mediaHoldInput,
  mediaMessageImageInput,
  mediaMessageImageResult,
  mediaPostInput,
  mediaProfileInput,
  mediaRoutes,
  mediaServiceRoutes,
  p1Failure,
} from '@ltt/contracts';
import type {
  createAccessTokenVerifier,
  createServiceTokenVerifier,
  ServiceDefinition,
} from '@ltt/service-kit';
import { MediaError } from '../infrastructure/pg-media.js';
import type { PgMedia } from '../infrastructure/pg-media.js';
import type { BasemapStorage } from '../infrastructure/basemap.js';

export function registerMediaRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  media: PgMedia,
  verifyService: ReturnType<typeof createServiceTokenVerifier>,
  verifyAccess: ReturnType<typeof createAccessTokenVerifier>,
  basemap?: BasemapStorage,
) {
  function register<P, B>(
    route: {
      method: 'GET' | 'POST';
      path: `/internal/${string}`;
      permission: 'OWN_SESSION' | 'SERVICE';
      callers: readonly string[];
    },
    params: z.ZodType<P> | undefined,
    body: z.ZodType<B>,
    handle: (owner: string, params: P, body: B) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        const failure = (code: Parameters<typeof p1Failure>[0]) => {
          const problem = p1Failure(code);
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        };
        const serviceTokens = request.raw.headersDistinct?.['x-service-token'];
        const serviceToken = request.headers['x-service-token'];
        const caller =
          (!serviceTokens || serviceTokens.length === 1) &&
          typeof serviceToken === 'string'
            ? await verifyService(serviceToken, route)
            : undefined;
        if (!caller || !route.callers.includes(caller))
          return failure('p1.invalid_session');
        let owner = '';
        if (route.permission === 'OWN_SESSION') {
          const authorization = request.headers.authorization ?? '';
          const token = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
          const values = request.raw.headersDistinct?.authorization;
          const actor =
            token &&
            (!values || values.length === 1) &&
            (await verifyAccess(token));
          if (!actor) return failure('p1.invalid_session');
          owner = actor.userId;
        }
        const input = body.safeParse(request.body ?? {});
        const path = params?.safeParse(request.params ?? {});
        if (
          !input.success ||
          path?.success === false ||
          Object.keys(request.query ?? {}).length ||
          (route.method === 'GET' && request.body !== undefined)
        )
          return failure('p1.invalid_request');
        try {
          return await handle(owner, path?.data as P, input.data);
        } catch (error) {
          if (error instanceof MediaError) return failure(error.code);
          return failure('p1.unavailable');
        }
      },
    });
  }
  register(
    mediaRoutes.ticket,
    mediaRoutes.ticket.params,
    mediaRoutes.ticket.body,
    async (owner, _, body) =>
      mediaRoutes.ticket.result.parse(await media.ticket(owner, body)),
  );
  register(
    mediaRoutes.complete,
    mediaRoutes.complete.params,
    mediaRoutes.complete.body,
    async (owner, { id }) =>
      mediaRoutes.complete.result.parse(await media.complete(owner, id)),
  );
  register(
    mediaRoutes.asset,
    mediaRoutes.asset.params,
    mediaRoutes.asset.body,
    async (owner, { id }) =>
      mediaRoutes.asset.result.parse(await media.asset(owner, id)),
  );
  register(
    mediaServiceRoutes.reserveProfile,
    undefined,
    mediaProfileInput,
    async (_, __, body) =>
      mediaAccepted.parse({ accepted: await media.reserveProfile(body) }),
  );
  register(
    mediaServiceRoutes.reserveMessage,
    undefined,
    mediaPostInput,
    async (_, __, body) =>
      mediaAccepted.parse({
        accepted: await media.reserve(
          body.ownerId,
          body.targetId,
          body.assets,
          'message',
        ),
      }),
  );
  register(
    mediaServiceRoutes.messageImage,
    undefined,
    mediaMessageImageInput,
    async (_, __, body) =>
      mediaMessageImageResult.parse(
        await media.messageImage(body.targetId, body.mediaId),
      ),
  );
  register(
    mediaServiceRoutes.reserve,
    undefined,
    mediaPostInput,
    async (_, __, body) =>
      mediaAccepted.parse({
        accepted: await media.reserve(body.ownerId, body.targetId, body.assets),
      }),
  );
  register(
    mediaServiceRoutes.reserveCampus,
    undefined,
    mediaPostInput,
    async (_, __, body) =>
      mediaAccepted.parse({
        accepted: await media.reserve(
          body.ownerId,
          body.targetId,
          body.assets,
          'campus',
        ),
      }),
  );
  register(
    mediaServiceRoutes.campusPhotos,
    undefined,
    campusMediaTarget,
    async (_, __, body) =>
      mediaEvidenceResult.parse(await media.campusPhotos(body.targetId)),
  );
  register(
    mediaServiceRoutes.hold,
    undefined,
    mediaHoldInput,
    async (_, __, body) =>
      mediaAccepted.parse({
        accepted: await media.hold(body.caseId, body.targetId),
      }),
  );
  register(
    mediaServiceRoutes.evidence,
    undefined,
    mediaEvidenceInput,
    async (_, __, body) =>
      mediaEvidenceResult.parse(await media.evidence(body.caseId)),
  );
  if (basemap) {
    register(
      mediaServiceRoutes.basemapUploads,
      undefined,
      mediaBasemapUploadInput,
      async (_, __, body) =>
        mediaBasemapUploadResult.parse(await basemap.uploads(body)),
    );
    register(
      mediaServiceRoutes.basemapDelete,
      undefined,
      mediaBasemapDeleteInput,
      async (_, __, body) => mediaAccepted.parse(await basemap.remove(body)),
    );
  }
}
