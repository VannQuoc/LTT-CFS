import {
  audienceChangedPayload,
  audienceDetails,
  communityRoutes,
  hasPermission,
  internalRoutes,
  permissionResult,
  profilePostTarget,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../../../env.js';
import { lockMentionRecipient } from '../../mentions/infrastructure/mentions.js';
import type { Draft, PostPlacement } from '../domain/post.js';

type Options = Pick<
  ReturnType<typeof env.read>,
  'COMMUNITY_ORIGIN' | 'SERVICE_SIGNING_KEY' | 'STARTUP_TIMEOUT_MS'
>;
type Snapshot = z.output<typeof audienceDetails>;
export type AudienceLookup = (userId: string) => Promise<Snapshot>;
export type PostPlacementLookup = (
  actor: string,
  draft: Draft,
  accountId?: string,
) => Promise<PostPlacement | undefined>;

export const publicViewer: Snapshot = {
  keys: ['public'],
  revision: 0,
  blockedUserIds: [],
  spaces: [],
  accountId: null,
};

export function createPostAudienceClient(
  options: Options,
  timeoutMs: () => number,
) {
  const sign = createServiceTokenSigner('content', options.SERVICE_SIGNING_KEY);
  async function get(
    route:
      | typeof communityRoutes.audienceKeys
      | typeof communityRoutes.permissionCheck
      | typeof communityRoutes.profilePostTarget,
    query: Record<string, string>,
  ) {
    if (!internalRoutes.allows(route.target, route, 'content'))
      throw new Error('Chưa cấu hình tuyến kiểm tra người xem.');
    const url = new URL(
      route.path,
      options.COMMUNITY_ORIGIN ?? 'http://community:3000',
    );
    url.search = new URLSearchParams(query).toString();
    return fetch(url, {
      method: route.method,
      headers: { 'x-service-token': sign(route.target) },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
  }
  const lookup: AudienceLookup = async (userId) => {
    const response = await get(communityRoutes.audienceKeys, {
      userId,
      includeDetails: 'true',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Không đọc được tập khoá người xem.');
    }
    return audienceDetails.parse(await response.json());
  };
  const placement: PostPlacementLookup = async (actor, draft, accountId) => {
    const audience = draft.audience;
    if (
      !audience ||
      audience.kind === 'public' ||
      audience.kind === 'followers'
    ) {
      const state =
        draft.anonymous || (audience?.kind === 'followers' && !accountId)
          ? await lookup(actor)
          : undefined;
      const schools =
        state?.keys.filter((key) => key.startsWith('school:')) ?? [];
      const schoolId =
        draft.anonymous && schools.length === 1
          ? (schools[0]?.slice(7) ?? null)
          : null;
      const followerAccount = accountId ?? state?.accountId;
      if (draft.anonymous && (!schoolId || audience?.kind === 'followers'))
        return;
      if (audience?.kind === 'followers' && !followerAccount) return;
      return {
        key:
          audience?.kind === 'followers'
            ? 'followers:' + followerAccount
            : 'public',
        schoolId,
        scopeType: null,
        scopeId: null,
        spaceId: null,
      };
    }
    const scopeType = audience.kind === 'school' ? 'school' : 'group';
    const scopeId = (
      'schoolId' in audience ? audience.schoolId : audience.groupId
    ).toLowerCase();
    const spaceId = audience.spaceId?.toLowerCase();
    const response = await get(communityRoutes.permissionCheck, {
      userId: actor,
      groupId: scopeId,
      includeScope: 'true',
      requireActive: 'true',
      ...(spaceId && { spaceId }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return;
      throw new Error('Không kiểm tra được quyền đăng theo không gian.');
    }
    const { permissions, member, scope } = permissionResult.parse(
      await response.json(),
    );
    if (
      !member ||
      !scope?.schoolId ||
      (scope.type === 'school') !== (scopeType === 'school') ||
      !hasPermission(BigInt(permissions), 'VIEW_SPACE') ||
      !hasPermission(BigInt(permissions), 'POST') ||
      (draft.anonymous &&
        !hasPermission(BigInt(permissions), 'POST_ANONYMOUS')) ||
      (draft.mediaIds?.length &&
        !hasPermission(BigInt(permissions), 'ATTACH_MEDIA'))
    )
      return;
    return {
      key:
        scopeType === 'school'
          ? 'school:' + scopeId
          : `group:${scopeId}:${audience.kind === 'group-public' ? 'public' : 'members'}`,
      schoolId: scope.schoolId,
      scopeType,
      scopeId,
      spaceId: spaceId ?? null,
    };
  };
  async function profileTarget(key: string, viewerId?: string) {
    const response = await get(
      communityRoutes.profilePostTarget,
      viewerId ? { handle: key, viewerId } : { id: key },
    );
    if (response.ok) return profilePostTarget.parse(await response.json());
    await response.body?.cancel();
    if (response.status === 404) return;
    throw new Error('Không đọc được quyền xem hồ sơ.');
  }

  return { lookup, placement, profileTarget };
}

export function postAudienceCondition(viewer: Snapshot) {
  const blocked = sql.param(viewer.blockedUserIds);
  return sql`p.audience_key = ANY(${sql.param(viewer.keys)}::text[])
    AND (p.anonymous OR p.author_account_id IS NULL OR NOT (p.author_account_id = ANY(${sql.param(viewer.mutedAccountIds ?? [])}::uuid[])))
    AND (p.space_id IS NULL OR p.space_id = ANY(${sql.param(viewer.spaces)}::uuid[]))
    AND (p.anonymous OR NOT coalesce(p.actor_user_id = ANY(${blocked}::uuid[])
      OR (p.author_account_id IS NULL AND p.author_id = ANY(${blocked}::uuid[])), false))`;
  // D-052: chặn không lọc nội dung ẩn danh, nếu không người chặn suy ra được ai viết confession nào.
}

export function commentBlockCondition(viewer: Snapshot) {
  const blocked = sql.param(viewer.blockedUserIds);
  // D-052: bình luận ẩn danh không bị lọc theo chặn để tránh lộ người viết.
  return sql`NOT coalesce(NOT c.anonymous AND c.author_id = ANY(${blocked}::uuid[]), false)`;
}

export async function projectAudience(
  db: ServiceDatabase,
  lookup: AudienceLookup,
  event: { payload: unknown; version: number },
) {
  const { userId } = audienceChangedPayload.parse(event.payload);
  const [current] = await db.execute<{ revision: number }>(sql`
    SELECT revision::float8 AS revision FROM viewer_audiences WHERE user_id = ${userId}
  `);
  if (current && current.revision >= event.version) return;
  const state = await lookup(userId);
  if (state.revision < event.version)
    throw new Error('Phiên bản tập khoá chưa theo kịp sự kiện.');
  await db.transaction(async (tx) => {
    for (const id of [...new Set([userId, ...state.blockedUserIds])].sort())
      await lockMentionRecipient(tx, id);
    await tx.execute(sql`
    INSERT INTO viewer_audiences AS a (user_id, revision, keys, blocked_user_ids)
    SELECT ${userId}, ${state.revision}, ${sql.param(state.keys)}::text[],
      ARRAY(SELECT id FROM unnest(${sql.param(state.blockedUserIds)}::uuid[]) AS blocked(id)
        WHERE NOT EXISTS (SELECT 1 FROM erased_mention_recipients e WHERE e.user_id = blocked.id))
    WHERE NOT EXISTS (SELECT 1 FROM erased_mention_recipients WHERE user_id = ${userId})
    ON CONFLICT (user_id) DO UPDATE SET revision = excluded.revision, keys = excluded.keys,
      blocked_user_ids = excluded.blocked_user_ids WHERE a.revision < excluded.revision
  `);
  });
}
