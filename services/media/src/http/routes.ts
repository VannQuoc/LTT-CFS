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
  mediaStoryAssetInput,
  mediaStoryAssetResult,
  mediaPostInput,
  mediaProfileInput,
  mediaRoutes,
  mediaAssetBatchQuery,
  mediaStoryVideoScope,
  mediaServiceRoutes,
  storyMediaTypesInput,
  storyMediaTypesResult,
  storyMediaTypesRoute,
  timetableOriginalInput,
  timetableOriginalRead,
  timetableJsonCeiling,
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
  timetableBytes?: (school: string) => number,
  timetableSeconds?: (school: string) => number,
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
    handle: (
      owner: string,
      params: P,
      body: B,
      school?: string,
      ids?: string[],
    ) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      ...(route.path === mediaServiceRoutes.timetableOriginal.path && {
        bodyLimit: timetableJsonCeiling,
      }),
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
        const query = request.query ?? {};
        const scoped =
          route === mediaRoutes.ticket ||
          route === mediaRoutes.storyVideoOptions;
        const scope = mediaStoryVideoScope.safeParse(scoped ? query : {});
        const batch =
          route === mediaRoutes.assets
            ? mediaAssetBatchQuery.safeParse(query)
            : undefined;
        if (
          !input.success ||
          path?.success === false ||
          !scope.success ||
          batch?.success === false ||
          (!scoped && !batch && Object.keys(query).length > 0) ||
          (route.method === 'GET' && request.body !== undefined)
        )
          return failure('p1.invalid_request');
        try {
          const result = await handle(
            owner,
            path?.data as P,
            input.data,
            scope.data.schoolId,
            batch?.success ? batch.data.ids : undefined,
          );
          if (route === mediaRoutes.storyVideoOptions) {
            const seconds = media.settings.videoOptionsCacheSeconds?.();
            if (seconds)
              void reply.header('cache-control', `private, max-age=${seconds}`);
            void reply.header('vary', 'Authorization');
          }
          return result;
        } catch (error) {
          if (error instanceof MediaError) return failure(error.code);
          return failure('p1.unavailable');
        }
      },
    });
  }
  register(
    mediaRoutes.assets,
    mediaRoutes.assets.params,
    mediaRoutes.assets.body,
    async (owner, _params, _body, _school, ids) =>
      mediaRoutes.assets.result.parse(await media.assets(owner, ids!)),
  );
  register(
    mediaRoutes.ticket,
    mediaRoutes.ticket.params,
    mediaRoutes.ticket.body,
    async (owner, _, body, school) =>
      mediaRoutes.ticket.result.parse(await media.ticket(owner, body, school)),
  );
  register(
    mediaRoutes.storyVideoOptions,
    mediaRoutes.storyVideoOptions.params,
    mediaRoutes.storyVideoOptions.body,
    async (_owner, _params, _body, school) =>
      mediaRoutes.storyVideoOptions.result.parse(
        media.storyVideoOptions(school),
      ),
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
          body.purpose === 'view_once' ? 'view_once' : 'message',
          body.expiresAt,
        ),
      }),
  );
  register(
    mediaServiceRoutes.messageImage,
    undefined,
    mediaMessageImageInput,
    async (_, __, body) =>
      mediaMessageImageResult.parse(
        await media.messageImage(
          body.targetId,
          body.mediaId,
          body.viewOnceUntil,
        ),
      ),
  );
  register(
    storyMediaTypesRoute,
    undefined,
    storyMediaTypesInput,
    async (_, __, body) =>
      storyMediaTypesResult.parse(await media.storyTypes(body.targets)),
  );
  register(
    mediaServiceRoutes.timetableOriginal,
    undefined,
    timetableOriginalInput,
    async (_, __, body) => {
      const size =
        'csv' in body
          ? Buffer.byteLength(body.csv)
          : Buffer.byteLength(body.xlsx, 'base64');
      if (!timetableBytes || size > timetableBytes(body.schoolId))
        throw new MediaError('p1.invalid_request');
      return 'csv' in body
        ? media.saveTimetable(
            body.ownerId,
            body.targetId,
            Buffer.from(body.csv),
            'csv',
          )
        : media.saveTimetable(
            body.ownerId,
            body.targetId,
            Buffer.from(body.xlsx, 'base64'),
            'xlsx',
          );
    },
  );
  register(
    mediaServiceRoutes.timetableDownload,
    undefined,
    timetableOriginalRead,
    async (_, __, body) => {
      if (!timetableSeconds) throw new MediaError('p1.unavailable');
      return media.timetableDownload(
        body.targetId,
        timetableSeconds(body.schoolId),
      );
    },
  );
  register(
    mediaServiceRoutes.storyAsset,
    undefined,
    mediaStoryAssetInput,
    async (_, __, body) =>
      mediaStoryAssetResult.parse(
        await media.storyAsset(body.targetId, body.mediaId, body.posterMediaId),
      ),
  );
  register(
    mediaServiceRoutes.reserve,
    undefined,
    mediaPostInput,
    async (_, __, body) =>
      mediaAccepted.parse({
        accepted: await media.reserve(
          body.ownerId,
          body.targetId,
          body.assets,
          body.purpose === 'story' ? 'story' : 'post',
          body.expiresAt,
          body.posterMediaId,
        ),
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
