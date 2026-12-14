import {
  campusReviewerNamesResult,
  communityRoutes,
  hasPermission,
  internalRoutes,
  permissionResult,
  mediaAccepted,
  mediaBasemapUploadResult,
  mediaServiceRoutes,
  mediaEvidenceResult,
  identityRoutes,
  identityStaffAssurance,
  campusClassesRoute,
  campusClassesResult,
  timetableOriginalInput,
  schoolNewsAccountRoute,
  schoolNewsAccountResult,
} from '@ltt/contracts';
import type { PermissionName } from '@ltt/contracts';
import {
  createAccessTokenVerifier,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  captureTrace,
} from '@ltt/service-kit';
import type { ServiceTokenKeySource } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../env.js';
import { requireCampus } from '../application/failure.js';

export function createUpstream(
  options: ReturnType<typeof env.read>,
  keyFor: ServiceTokenKeySource,
  timeoutMs: () => number,
  reviewerBatchSize: () => number,
) {
  const sign = createServiceTokenSigner('campus', options.SERVICE_SIGNING_KEY);
  const verifyService = createServiceTokenVerifier('campus', keyFor);
  const verifyAccess = createAccessTokenVerifier({
    keyFor,
    issuer: 'identity',
    audience: 'ltt',
  });

  async function reviewerNames(schoolId: string, userIds: readonly string[]) {
    const route = communityRoutes.campusReviewerNames;
    requireCampus(
      internalRoutes.allows(route.target, route, 'campus'),
      'p1.unavailable',
    );
    const names = new Map<string, string>();
    const ids = [...new Set(userIds)];
    const batch = reviewerBatchSize();
    for (let offset = 0; offset < ids.length; offset += batch) {
      const response = await fetch(
        new URL(
          route.path,
          options.COMMUNITY_ORIGIN ?? 'http://community:3000',
        ),
        {
          method: route.method,
          headers: {
            'x-service-token': sign(route.target),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            schoolId,
            userIds: ids.slice(offset, offset + batch),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs()),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        requireCampus(false, 'p1.unavailable');
      }
      for (const { userId, displayName } of campusReviewerNamesResult.parse(
        await response.json(),
      ).names)
        names.set(userId, displayName);
    }
    return names;
  }

  async function permissions(
    userId: string,
    schoolId: string,
    requestId: string,
  ) {
    const route = communityRoutes.permissionCheck;
    requireCampus(
      internalRoutes.allows(route.target, route, 'campus'),
      'p1.unavailable',
    );
    const url = new URL(
      route.path,
      options.COMMUNITY_ORIGIN ?? 'http://community:3000',
    );
    url.search = new URLSearchParams({
      userId,
      groupId: schoolId,
      includeScope: 'true',
    }).toString();
    const trace = captureTrace(requestId);
    const result = await fetch(url, {
      method: route.method,
      headers: {
        'x-service-token': sign(route.target),
        'x-request-id': requestId,
        ...(trace.traceparent && { traceparent: trace.traceparent }),
        ...(trace.tracestate && { tracestate: trace.tracestate }),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!result.ok) {
      await result.body?.cancel();
      requireCampus(
        false,
        result.status === 404 ? 'p1.not_found' : 'p1.unavailable',
      );
    }
    const data = permissionResult.parse(await result.json());
    requireCampus(data.scope?.type === 'school' && data.member, 'p1.not_found');
    return BigInt(data.permissions);
  }
  async function mediaCall<T>(
    route:
      | typeof mediaServiceRoutes.reserveCampus
      | typeof mediaServiceRoutes.campusPhotos
      | typeof mediaServiceRoutes.timetableOriginal
      | typeof mediaServiceRoutes.timetableDownload
      | typeof mediaServiceRoutes.basemapUploads
      | typeof mediaServiceRoutes.basemapDelete,
    body: object,
    schema: z.ZodType<T>,
  ) {
    requireCampus(
      internalRoutes.allows(route.target, route, 'campus'),
      'p1.unavailable',
    );
    const response = await fetch(
      new URL(route.path, options.MEDIA_ORIGIN ?? 'http://media:3000'),
      {
        method: route.method,
        redirect: 'error',
        headers: {
          'x-service-token': sign('media'),
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs()),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      requireCampus(false, 'p1.unavailable');
    }
    return schema.parse(await response.json());
  }
  async function classes(input: {
    actorId: string;
    schoolId: string;
    classId?: string;
    roster?: true;
  }) {
    const response = await fetch(
      new URL(
        campusClassesRoute.path,
        options.COMMUNITY_ORIGIN ?? 'http://community:3000',
      ),
      {
        method: campusClassesRoute.method,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
        headers: {
          'x-service-token': sign('community'),
          'content-type': 'application/json',
        },
        body: JSON.stringify(input),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      requireCampus(
        false,
        response.status === 409 ? 'p1.conflict' : 'p1.unavailable',
      );
    }
    return campusClassesResult.parse(await response.json());
  }
  async function reservePhotos(
    ownerId: string,
    targetId: string,
    assets: string[],
  ) {
    if (assets.length === 0) return;
    const response = await mediaCall(
      mediaServiceRoutes.reserveCampus,
      { ownerId, targetId, assets },
      mediaAccepted,
    );
    requireCampus(response.accepted, 'p1.invalid_request');
  }
  function loadPhotos(targetId: string) {
    return mediaCall(
      mediaServiceRoutes.campusPhotos,
      { targetId },
      mediaEvidenceResult,
    );
  }
  /** URL PUT có hạn cho các file của một bản nền bản đồ (Media giữ khoá bucket). */
  function basemapUploads(body: {
    schoolId: string;
    buildId: string;
    files: { path: string; bytes: number; contentType: string }[];
  }) {
    return mediaCall(
      mediaServiceRoutes.basemapUploads,
      body,
      mediaBasemapUploadResult,
    );
  }
  async function basemapDelete(schoolId: string, buildId: string) {
    const response = await mediaCall(
      mediaServiceRoutes.basemapDelete,
      { schoolId, buildId },
      mediaAccepted,
    );
    requireCampus(response.accepted, 'p1.unavailable');
  }
  async function authenticate(
    authorization: string,
    requestId: string,
    schoolId: string,
    flag: PermissionName,
  ) {
    const token = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
    const actor = token && (await verifyAccess(token));
    requireCampus(actor, 'p1.invalid_session');
    const userId = actor.userId.toLowerCase();
    const bits = await permissions(userId, schoolId, requestId);
    requireCampus(hasPermission(bits, 'VIEW_SPACE'), 'p1.not_found');
    requireCampus(hasPermission(bits, flag), 'p1.forbidden');
    if (flag === 'MANAGE_CAMPUS_DATA' || flag === 'MODERATE_PLACES') {
      const route = identityRoutes.find(
        (candidate) =>
          candidate.path === '/internal/v1/auth/mfa/staff-assurance',
      );
      requireCampus(
        route && internalRoutes.allows('identity', route, 'campus'),
        'p1.unavailable',
      );
      const response = await fetch(
        new URL(route.path, options.IDENTITY_ORIGIN ?? 'http://identity:3000'),
        {
          method: route.method,
          redirect: 'error',
          headers: {
            authorization,
            'x-service-token': sign('identity'),
            'content-type': 'application/json',
            'x-request-id': requestId,
          },
          body: JSON.stringify({
            hasScopedStaffPermission: true,
            sensitive: true,
          }),
          signal: AbortSignal.timeout(timeoutMs()),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        requireCampus(
          false,
          response.status === 401 ? 'p1.invalid_session' : 'p1.unavailable',
        );
      }
      requireCampus(
        identityStaffAssurance.parse(await response.json()).assurance ===
          'staff',
        'p1.reauth_required',
      );
    }
    return { userId, bits };
  }
  return {
    verifyService,
    authenticate,
    permissions,
    reviewerNames,
    reservePhotos,
    loadPhotos,
    classes,
    async schoolNewsAccount(
      actorId: string,
      schoolId: string,
      accountId: string,
    ) {
      const response = await fetch(
        new URL(
          schoolNewsAccountRoute.path,
          options.COMMUNITY_ORIGIN ?? 'http://community:3000',
        ),
        {
          method: schoolNewsAccountRoute.method,
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs()),
          headers: {
            'x-service-token': sign('community'),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ actorId, schoolId, accountId }),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        requireCampus(false, 'p1.unavailable');
      }
      return schoolNewsAccountResult.parse(await response.json()).allowed;
    },
    saveTimetableOriginal: (input: z.infer<typeof timetableOriginalInput>) =>
      mediaCall(mediaServiceRoutes.timetableOriginal, input, mediaAccepted),
    downloadTimetable: (
      schoolId: string,
      targetId: string,
      result: z.ZodType<{ url: string }>,
    ) =>
      mediaCall(
        mediaServiceRoutes.timetableDownload,
        { schoolId, targetId },
        result,
      ),
    basemapUploads,
    basemapDelete,
  };
}
