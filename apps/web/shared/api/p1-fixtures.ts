import { fakeModeration } from '@/features/admin/api/moderation-fixture';
import { fakeSettings } from '@/features/admin/api/settings-fixture';
import { fakePreferences } from '@/features/appearance/api/preferences-fixture';
import { hashtagKey, hashtagPattern } from '../lib/hashtag';
import {
  fakeCampus,
  fakeMedia,
  fixtureStorageHost,
  guestPlace,
  seedAsset,
  storeFixtureUpload,
} from './campus-fixtures';
import { fakeMessaging, strangers } from './messaging-fixtures';
import type { FixturePerson } from './messaging-fixtures';
import { fakeStories } from './story-fixtures';
import type {
  AdminPost,
  AdminUser,
  CommentItem,
  CreatePost,
  ReactionSummary,
} from './p1-client';

const signInKey = 'ltt-demo-account';
const sessionId = '01948800-0000-7000-8000-000000000001';
const accounts: AdminUser[] = [
  {
    id: 'demo-admin',
    displayName: 'Minh Anh',
    email: 'admin@example.test',
    createdAt: '2026-12-01T01:00:00Z',
    systemAdmin: true,
    disabled: false,
  },
  {
    id: 'demo-reader',
    displayName: 'Khánh Linh',
    email: 'ban@example.test',
    createdAt: '2026-12-01T02:00:00Z',
    systemAdmin: false,
    disabled: false,
  },
];
const notes = [
  'Chiều nay ai để quên một chiếc ô xanh ở thư viện thì hỏi cô thủ thư nha. Mình gửi cô rồi. #lost_found',
  'Hôm nay cả lớp ở lại tập văn nghệ. Tới lúc tắt đèn mới phát hiện tụi mình tập nhầm nhạc suốt nửa tiếng. #VănNghệ',
  'Bạn nào còn ảnh hôm hội thao gửi mình với. Tấm kéo co lớp mình thiếu mất đoạn vui nhất. @khanh.linh',
  'Gửi bạn nam áo khoác xám hay ngồi bàn cuối thư viện tầng 2: hôm mưa cảm ơn bạn đã cho mình đứng chung ô tới cổng. Mình quên hỏi tên. Nếu đọc được thì thứ Sáu mình mời bạn trà tắc nha. #crush',
  'Mai nhóm mình ngồi thư viện ôn Toán sau tiết 5. Ai cần đề thử thì qua lấy nhé. #đề_thi',
  'Tiết cuối nhìn ra sân thấy phượng nở rồi. Tự nhiên thấy năm học trôi nhanh ghê. #tâm_sự',
];
const schoolId = '01948800-0000-7000-8000-00000000a001';
const classGroupId = '01948800-0000-7000-8000-00000000a011';
const schoolClasses = [10, 11, 12].flatMap((grade) =>
  [1, 2, 3, 4].map((index) => ({
    id:
      grade === 11 && index === 3
        ? classGroupId
        : '01948800-0000-7000-8000-0000000c' + grade + '0' + index,
    name: grade + 'A' + index,
    grade,
  })),
);
const managedAccounts = [
  {
    id: '01948800-0000-7000-8000-00000000c001',
    type: 'school_page',
    name: 'Trang trường Lý Tự Trọng',
    role: 'admin',
  },
  {
    id: '01948800-0000-7000-8000-00000000c002',
    type: 'group_page',
    name: 'Lớp 11A3',
    role: 'editor',
  },
];
// Minh Anh là admin hệ thống kiêm admin trường; Khánh Linh là mod trường và
// cán sự lớp 11A3, để thử tầng quản lý không phải admin hệ thống.
const managementScopes: Record<string, unknown> = {
  'demo-admin': {
    schools: [
      {
        id: schoolId,
        type: 'school',
        name: 'THPT Lý Tự Trọng',
        flags: [
          'VIEW_SPACE',
          'MODERATE_REPORTS',
          'MANAGE_SCHOOL_SETTINGS',
          'MODERATE_PLACES',
          'MANAGE_CAMPUS_DATA',
        ],
      },
    ],
    groups: [
      {
        id: classGroupId,
        type: 'class',
        name: 'Lớp 11A3',
        flags: ['VIEW_SPACE', 'MANAGE_GROUP', 'MANAGE_ROLES'],
      },
    ],
    accounts: managedAccounts,
    nextCursor: null,
  },
  'demo-reader': {
    schools: [
      {
        id: schoolId,
        type: 'school',
        name: 'THPT Lý Tự Trọng',
        flags: ['VIEW_SPACE', 'MODERATE_REPORTS', 'MODERATE_PLACES'],
      },
    ],
    groups: [
      {
        id: classGroupId,
        type: 'class',
        name: 'Lớp 11A3',
        flags: [
          'VIEW_SPACE',
          'MANAGE_GROUP',
          'MANAGE_POSTS',
          'MANAGE_COMMENTS',
        ],
      },
    ],
    accounts: [managedAccounts[1]],
    nextCursor: null,
  },
};
const profiles = new Map([
  [
    'demo-admin',
    {
      id: '01948800-0000-7000-8000-00000000b001',
      type: 'personal' as const,
      handle: 'minh.anh',
      displayName: 'Minh Anh',
      bio: 'Lớp 11A3 · CLB Sách. Thích trà tắc và nhạc indie.',
      schoolId,
      handleChangedAt: null,
      grade: 11,
      cohort: 'K60',
      class: { id: classGroupId, name: '11A3' },
      socialLinks: [
        {
          platform: 'instagram',
          url: 'https://instagram.com/minhanh',
          visible: true,
        },
        {
          platform: 'threads',
          url: 'https://threads.net/@minhanh',
          visible: true,
        },
        { platform: 'zalo', url: 'https://zalo.me/0900000000', visible: true },
      ],
    },
  ],
  [
    'demo-reader',
    {
      id: '01948800-0000-7000-8000-00000000b002',
      type: 'personal' as const,
      handle: 'khanh.linh',
      displayName: 'Khánh Linh',
      bio: '',
      schoolId,
      handleChangedAt: null,
      socialLinks: [],
    },
  ],
]);

function entities(body: string) {
  const tags = new Map<string, string>();
  for (const match of body.matchAll(hashtagPattern))
    if (!tags.has(hashtagKey(match[1]!)))
      tags.set(hashtagKey(match[1]!), match[1]!);
  const hashtags = [...tags].map(([key, display]) => ({ key, display }));
  const mentions = [...profiles.values()]
    .filter(({ handle }) => body.toLowerCase().includes('@' + handle))
    .map(({ id, handle, displayName }) => ({
      id,
      handle,
      displayName,
      tokens: [handle],
    }));
  return {
    ...(hashtags.length && { hashtags }),
    ...(mentions.length && { mentions }),
  };
}
const posts: AdminPost[] = Array.from({ length: 24 }, (_, index) => {
  const author = accounts[index % 2]!;
  const body = notes[index % notes.length]!;
  const fields = {
    id: '01948800-0000-7000-8000-' + String(index + 1).padStart(12, '0'),
    body,
    createdAt: new Date(Date.now() - index * 3_600_000).toISOString(),
    mine: false,
    status: index % 11 === 10 ? 'hidden' : 'visible',
    commentCount: index % 3 === 0 ? 2 : 0,
    ...entities(body),
    // Vài bài có ảnh để thử bố cục một, hai và năm ảnh.
    ...(index === 2 && { mediaIds: [seedAsset(32)] }),
    ...(index === 5 && { mediaIds: [seedAsset(200), seedAsset(150)] }),
    ...(index === 8 && {
      mediaIds: [10, 60, 110, 260, 310].map((hue) => seedAsset(hue)),
    }),
  } as const;
  return index % 2
    ? {
        ...fields,
        anonymous: true,
        author: null,
        confessionNumber: 1300 - index,
        mentions: undefined,
      }
    : {
        ...fields,
        anonymous: false,
        author: { id: author.id, displayName: author.displayName },
      };
});
const comments = new Map<string, CommentItem[]>();
const reactions = new Map<string, Map<string, string>>();
const saved = new Map<string, Set<string>>();
const following = new Set<string>();

function summary(id: string, viewer: string): ReactionSummary {
  const byUser = reactions.get(id) ?? new Map<string, string>();
  const counts: Record<string, number> = {};
  const seed = Number.parseInt(id.slice(-2), 16) || 0;
  if (seed % 3) counts.like = seed % 40;
  if (seed % 5 === 1) counts.haha = 3;
  for (const kind of byUser.values()) counts[kind] = (counts[kind] ?? 0) + 1;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return {
    target: 'post',
    id,
    counts,
    total,
    mine: byUser.get(viewer) ?? null,
  };
}

function seedComments(postId: string, viewer: string): CommentItem[] {
  if (!comments.has(postId)) {
    const post = posts.find(({ id }) => id === postId);
    const list: CommentItem[] =
      post && post.commentCount
        ? [
            {
              id: postId.slice(0, -4) + 'c001',
              postId,
              parentId: null,
              replyToId: null,
              body: post.anonymous
                ? 'Ai đây ta, mình đoán là lớp 11 😆'
                : 'Hay quá, cho mình xin với!',
              createdAt: new Date(Date.now() - 1_800_000).toISOString(),
              anonymous: post.anonymous,
              author: post.anonymous
                ? null
                : { id: 'demo-reader', displayName: 'Khánh Linh' },
              anonymousLabel: post.anonymous
                ? { kind: 'alias', number: 1 }
                : null,
              mine: false,
              removed: false,
              replyCount: 1,
            },
            {
              id: postId.slice(0, -4) + 'c002',
              postId,
              parentId: null,
              replyToId: null,
              body: 'Cảm ơn mọi người đã đọc nha.',
              createdAt: new Date(Date.now() - 900_000).toISOString(),
              anonymous: post.anonymous,
              author: post.anonymous
                ? null
                : { id: 'demo-admin', displayName: 'Minh Anh' },
              anonymousLabel: post.anonymous ? { kind: 'post_author' } : null,
              mine: false,
              removed: false,
              replyCount: 0,
            },
          ]
        : [];
    comments.set(postId, list);
  }
  return comments
    .get(postId)!
    .map((item) => ({ ...item, mine: item.mine && Boolean(viewer) }));
}
// Quyền xoá trong dữ liệu dev nằm ngoài DTO, kể cả với confession.
const owners = new Map(
  posts.map(({ id }, index) => [id, accounts[index % 2]!.id]),
);

const noContent = () => new Response(null, { status: 204 });
const failure = (status: number, code: string) =>
  Response.json({ code }, { status });
const makeToken = (id: string) =>
  'demo.' +
  btoa(JSON.stringify({ sub: id, sid: sessionId })).replace(/=/gu, '') +
  '.dev';

function paginate<T extends { id: string }>(items: T[], cursor: string | null) {
  const start = cursor ? items.findIndex(({ id }) => id === cursor) + 1 : 0;
  const batch = items.slice(start, start + 8);
  return Response.json({
    items: batch,
    nextCursor: start + batch.length < items.length ? batch.at(-1)?.id : null,
  });
}

// Link khách lưu trong localStorage để mở được ở tab khác, kể cả khi đã đăng xuất.
const guestKey = 'ltt-fixture-guest-shares';
type GuestTarget = { kind: string; id: string; schoolId?: string };
function guestShares(): Record<string, GuestTarget> {
  try {
    return JSON.parse(localStorage.getItem(guestKey) ?? '{}');
  } catch {
    return {};
  }
}
function guestPostPreview(post: AdminPost) {
  return post.anonymous
    ? {
        id: post.id,
        body: post.body,
        author: null,
        confessionNumber: post.confessionNumber,
      }
    : { id: post.id, body: post.body, author: post.author };
}
function resolveGuest(token: string) {
  const target = guestShares()[token];
  if (!target) return failure(404, 'p1.not_found');
  if (target.kind === 'post') {
    const post = posts.find(
      ({ id, status }) => id === target.id && status === 'visible',
    );
    return post
      ? Response.json({ kind: 'post', item: guestPostPreview(post) })
      : failure(404, 'p1.not_found');
  }
  if (target.kind === 'place') {
    const item = guestPlace(target.id);
    return item
      ? Response.json({ kind: 'place', item })
      : failure(404, 'p1.not_found');
  }
  const entry = [...profiles].find(([, item]) => item.id === target.id);
  if (!entry) return failure(404, 'p1.not_found');
  const [owner, profile] = entry;
  return Response.json({
    kind: 'profile',
    item: { ...profile, schoolId: null },
    posts: posts
      .filter(
        (post) =>
          !post.anonymous &&
          post.status === 'visible' &&
          post.author?.id === owner,
      )
      .slice(0, 3)
      .map(guestPostPreview),
  });
}
function createGuestShare(target: GuestTarget) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  localStorage.setItem(
    guestKey,
    JSON.stringify({ ...guestShares(), [token]: target }),
  );
  return Response.json(
    { token, expiresAt: new Date(Date.now() + 144 * 3_600_000).toISOString() },
    { status: 201 },
  );
}

// Hộp thông báo thử: mỗi tài khoản một bộ, đã đọc giữ trong bộ nhớ của tab.
const noticeSeeds: [string, string, string | null, number, number, boolean][] =
  [
    ['comment', '01948800-0000-7000-8000-000000000001', null, 3, 4, false],
    ['reaction', '01948800-0000-7000-8000-000000000003', null, 12, 30, false],
    ['follow', '01948800-0000-7000-8000-00000000b002', null, 2, 90, false],
    ['mention', '01948800-0000-7000-8000-000000000003', null, 1, 200, true],
    ['reply', '01948800-0000-7000-8000-00000000d001', null, 1, 600, true],
    [
      'appeal_decision',
      '01948800-0000-7000-8000-00000000e001',
      'overturn',
      1,
      1500,
      true,
    ],
    [
      'case_outcome',
      '01948800-0000-7000-8000-00000000e002',
      null,
      1,
      3000,
      true,
    ],
    ['join_approved', classGroupId, null, 1, 5000, true],
    [
      'post_removed',
      '01948800-0000-7000-8000-000000000011',
      null,
      1,
      9000,
      true,
    ],
    [
      'friend_request',
      '01948800-0000-7000-8000-00000000b001',
      null,
      1,
      12000,
      true,
    ],
  ];
const notices = new Map<string, ReturnType<typeof seedNotices>>();
function seedNotices(viewer: string) {
  return noticeSeeds.map(
    ([type, objectId, outcome, count, minutes, read], index) => {
      const updatedAt = new Date(Date.now() - minutes * 60_000).toISOString();
      return {
        id: viewer + '-n' + String(index).padStart(2, '0'),
        type,
        objectId,
        outcome,
        count,
        updatedAt,
        readAt: read ? updatedAt : null,
      };
    },
  );
}
function fakeNotifications(
  path: string,
  method: string,
  query: URLSearchParams,
  viewer: string,
) {
  if (!path.startsWith('/api/v1/notifications')) return null;
  if (!notices.has(viewer)) notices.set(viewer, seedNotices(viewer));
  const list = notices.get(viewer)!;
  const now = new Date().toISOString();
  if (path === '/api/v1/notifications' && method === 'GET')
    return paginate(list, query.get('cursor'));
  if (path === '/api/v1/notifications/unread')
    return Response.json({ count: list.filter((item) => !item.readAt).length });
  if (path === '/api/v1/notifications/read-all' && method === 'POST') {
    const unread = list.filter((item) => !item.readAt);
    for (const item of unread) item.readAt = now;
    return Response.json({ count: unread.length });
  }
  const match = /^\/api\/v1\/notifications\/([^/]+)\/read$/.exec(path);
  if (match && method === 'POST') {
    const item = list.find(({ id }) => id === decodeURIComponent(match[1]!));
    if (!item || item.readAt) return Response.json({ count: 0 });
    item.readAt = now;
    return Response.json({ count: 1 });
  }
  return failure(404, 'p1.not_found');
}

// Cài đặt cá nhân thử: mặc định giống registry, ghi đè lưu theo tài khoản.
const preferenceDefaults: Record<string, unknown> = {
  'notification.email.comment': false,
  'notification.email.mention': false,
  'notification.quietHours': { start: 22, end: 7 },
  'privacy.allowMentions': 'everyone',
  'privacy.profileVisibility': 'school',
  'privacy.socialLinksVisibility': 'signed_in',
};
function fakeUserSettings(viewer: string, method: string, body: unknown) {
  const key = 'ltt-fixture-user-settings-' + viewer;
  const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as {
    version: number;
    values: Record<string, unknown>;
  } | null;
  let current = stored ?? { version: 0, values: {} };
  const reply = (status = 200) =>
    Response.json(
      {
        ...current,
        effective: { ...preferenceDefaults, ...current.values },
        lockedBy: [],
      },
      { status },
    );
  if (method === 'PUT') {
    const next = body as { version: number; values: Record<string, unknown> };
    if (next.version !== current.version)
      return Response.json({ code: 'p1.conflict', current }, { status: 409 });
    current = { version: current.version + 1, values: next.values };
    localStorage.setItem(key, JSON.stringify(current));
  }
  return reply();
}

// Tra người theo mã Identity hoặc mã tài khoản cho nhắn tin và story.
const people = {
  byUser: (userId: string): FixturePerson | null => {
    const profile = profiles.get(userId);
    if (profile)
      return {
        accountId: profile.id,
        handle: profile.handle,
        displayName: profile.displayName,
        avatarMediaId: null,
      };
    return strangers[userId as keyof typeof strangers] ?? null;
  },
  byAccount: (accountId: string) => {
    const entry = [...profiles].find(([, item]) => item.id === accountId);
    if (entry) return { userId: entry[0] };
    const stranger = Object.entries(strangers).find(
      ([, person]) => person.accountId === accountId,
    );
    return stranger ? { userId: stranger[0] } : null;
  },
};

export function fakeGateway(
  input: Parameters<typeof fetch>[0],
  init?: RequestInit,
) {
  const url = new URL(String(input), window.location.origin);
  const { pathname: path, searchParams: query } = url;
  const method = init?.method ?? 'GET';
  const headers = new Headers(init?.headers);
  const active = accounts.find(
    ({ id }) => id === localStorage.getItem(signInKey),
  );

  if (url.hostname === fixtureStorageHost) {
    storeFixtureUpload(path, init?.body);
    return new Response(null, { status: 200 });
  }
  const guestPath = '/api/community/guest-shares/';
  if (path.startsWith(guestPath) && method === 'GET')
    return resolveGuest(decodeURIComponent(path.slice(guestPath.length)));
  if (path === '/api/v1/auth/register')
    return new Response(null, { status: 202 });
  if (path === '/api/v1/auth/password-reset')
    return Response.json({ accepted: true }, { status: 202 });
  if (path === '/api/v1/auth/password-reset/confirm')
    return JSON.parse(String(init?.body)).token === 'expired'
      ? Response.json(
          {
            type: 'about:blank',
            title: 'Invalid reset token',
            status: 400,
            code: 'identity.invalid_reset_token',
          },
          { status: 400 },
        )
      : new Response(null, { status: 204 });
  if (path === '/api/v1/auth/login' || path === '/api/v1/auth/refresh') {
    const account = path.endsWith('/login')
      ? (accounts.find(
          ({ email }) => email === JSON.parse(String(init?.body)).email,
        ) ?? accounts[1])
      : active;
    if (!account) return failure(401, 'signed_out');
    localStorage.setItem(signInKey, account.id);
    return Response.json({
      accessToken: makeToken(account.id),
      expiresInSeconds: 600,
    });
  }
  // Hai đường công khai cho form đăng ký (Community A2, A8).
  if (path === '/api/community/schools/signup')
    return Response.json({
      items: [{ id: schoolId, name: 'THPT Lý Tự Trọng' }],
    });
  if (/^\/api\/community\/schools\/[^/]+\/classes$/u.test(path))
    return Response.json({ items: schoolClasses, nextCursor: null });
  if (
    !active ||
    headers.get('authorization') !== 'Bearer ' + makeToken(active.id)
  )
    return failure(401, 'signed_out');
  const campus = fakeCampus(
    path,
    method,
    query,
    typeof init?.body === 'string' ? JSON.parse(init.body) : {},
    active.id,
  );
  if (campus) return campus;
  const media = fakeMedia(
    path,
    method,
    typeof init?.body === 'string' ? JSON.parse(init.body) : {},
  );
  if (media) return media;
  if (path === '/api/settings/me/preferences')
    return fakeUserSettings(
      active.id,
      method,
      typeof init?.body === 'string' ? JSON.parse(init.body) : {},
    );
  const fixtureBody =
    typeof init?.body === 'string' ? JSON.parse(init.body) : {};
  const messaging = fakeMessaging(
    path,
    method,
    query,
    fixtureBody,
    active.id,
    people,
  );
  if (messaging) return messaging;
  const story = fakeStories(path, method, fixtureBody, active.id, people);
  if (story) return story;
  if (path === '/api/community/me/friends' && method === 'GET') {
    const items = [...profiles]
      .filter(([userId]) => userId !== active.id)
      .map(([, { id, handle, displayName }]) => ({ id, handle, displayName }))
      .concat(
        Object.values(strangers).map(({ accountId, handle, displayName }) => ({
          id: accountId,
          handle,
          displayName,
        })),
      );
    return Response.json({ items, nextCursor: null });
  }
  const notification = fakeNotifications(path, method, query, active.id);
  if (notification) return notification;
  if (path === '/api/v1/auth/sessions') {
    return Response.json({
      items: [
        {
          sessionId,
          device: 'Trình duyệt thử',
          createdAt: active.createdAt,
          current: true,
        },
      ],
      nextCursor: null,
    });
  }
  if (path === '/api/v1/auth/sessions/' + sessionId && method === 'DELETE') {
    localStorage.removeItem(signInKey);
    return noContent();
  }
  if (path === '/api/identity/me')
    return Response.json({
      displayName: active.displayName,
      systemAdmin: active.systemAdmin,
    });
  if (path === '/api/identity/me/preferences')
    return fakePreferences(active.id, init);

  const withOwnership = (item: AdminPost) => ({
    ...item,
    mine: owners.get(item.id) === active.id,
    saved: saved.get(active.id)?.has(item.id) ?? false,
  });
  if (path === '/api/community/me/memberships')
    return Response.json({
      items: [
        {
          id: schoolId,
          type: 'school',
          name: 'THPT Lý Tự Trọng',
          roleNames: ['Học sinh'],
          canPost: true,
          canPostAnonymously: true,
        },
        {
          id: '01948800-0000-7000-8000-00000000c001',
          type: 'club',
          name: 'CLB Sách',
          roleNames: ['Thành viên'],
          canPost: true,
          canPostAnonymously: false,
        },
        {
          id: '01948800-0000-7000-8000-00000000c002',
          type: 'class',
          name: '11A3',
          roleNames: [],
          canPost: false,
          canPostAnonymously: false,
        },
      ],
      nextCursor: null,
    });
  if (path === '/api/content/feed' && query.get('scope') === 'following') {
    // Mặc định đang theo dõi tài khoản đầu tiên để tab có dữ liệu.
    const authors = new Set([accounts[0]!.id, ...following]);
    return paginate(
      posts
        .filter(
          (item) =>
            item.status === 'visible' &&
            !item.anonymous &&
            authors.has(item.author!.id),
        )
        .map(withOwnership),
      query.get('cursor'),
    );
  }
  if (path === '/api/content/feed') {
    return paginate(
      posts.filter(({ status }) => status === 'visible').map(withOwnership),
      query.get('cursor'),
    );
  }
  if (path === '/api/community/me/management-scopes')
    return Response.json(managementScopes[active.id]);
  if (path === '/api/content/posts' && method === 'POST') {
    const { body, anonymous, audience, expiry, mediaIds } = JSON.parse(
      String(init?.body),
    ) as CreatePost;
    // Mặc định của `content.post.expiryHours` (T30).
    const expiryHours = { hour: 1, day: 24, three_days: 72, week: 168 };
    if (!body.trim() || body.trim().length > 2000)
      return failure(400, 'invalid_body');
    const actAs = headers.get('x-act-as');
    const actingPage = actAs
      ? managedAccounts.find(({ id }) => id === actAs)
      : undefined;
    if (actAs && (!actingPage || anonymous))
      return failure(400, 'invalid_input');
    const fields = {
      id: crypto.randomUUID(),
      body: body.trim(),
      createdAt: new Date().toISOString(),
      mine: true,
      status: 'visible',
      commentCount: 0,
      ...(audience && { audience }),
      ...(mediaIds?.length && { mediaIds }),
      ...(expiry && {
        expiresAt: new Date(
          Date.now() + expiryHours[expiry] * 3_600_000,
        ).toISOString(),
      }),
      ...entities(body),
    } as const;
    const item: AdminPost = anonymous
      ? {
          ...fields,
          anonymous: true,
          author: null,
          mentions: undefined,
          confessionNumber:
            1301 + posts.filter((post) => post.anonymous).length,
        }
      : {
          ...fields,
          anonymous: false,
          author: actingPage
            ? { id: actingPage.id, displayName: actingPage.name }
            : { id: active.id, displayName: active.displayName },
        };
    posts.unshift(item);
    owners.set(item.id, active.id);
    return Response.json(item, { status: 201 });
  }
  if (path.startsWith('/api/content/posts/') && method === 'DELETE') {
    const id = path.split('/').at(-1)!;
    const index = posts.findIndex((post) => post.id === id);
    if (index === -1 || owners.get(id) !== active.id)
      return failure(404, 'post_not_found');
    posts.splice(index, 1);
    owners.delete(id);
    return noContent();
  }

  const viewer = active.id;
  const visible = () =>
    posts.filter(({ status }) => status === 'visible').map(withOwnership);
  const postMatch = /^\/api\/content\/posts\/([^/]+)(\/[a-z]+)?$/u.exec(path);
  if (postMatch) {
    const id = decodeURIComponent(postMatch[1]!);
    const tail = postMatch[2];
    const post = visible().find((item) => item.id === id);
    if (!post && method !== 'DELETE') return failure(404, 'p1.not_found');
    if (!tail && method === 'GET') return Response.json(post);
    if (tail === '/comments' && method === 'GET')
      return paginate(
        seedComments(id, viewer).filter(({ parentId }) => !parentId),
        query.get('cursor'),
      );
    if (tail === '/comments' && method === 'POST') {
      const input = JSON.parse(String(init?.body)) as {
        body: string;
        anonymous: boolean;
        parentId?: string;
      };
      const list = seedComments(id, viewer);
      const parent = list.find((item) => item.id === input.parentId);
      const item: CommentItem = {
        id: crypto.randomUUID(),
        postId: id,
        parentId: parent ? (parent.parentId ?? parent.id) : null,
        replyToId: parent?.parentId ? parent.id : null,
        body: input.body,
        createdAt: new Date().toISOString(),
        anonymous: input.anonymous,
        author: input.anonymous
          ? null
          : { id: viewer, displayName: active.displayName },
        anonymousLabel: input.anonymous
          ? owners.get(id) === viewer
            ? { kind: 'post_author' }
            : { kind: 'alias', number: 2 }
          : null,
        mine: true,
        removed: false,
        replyCount: 0,
      };
      comments.set(id, [...list, item]);
      const root = list.find((entry) => entry.id === item.parentId);
      if (root) root.replyCount += 1;
      const target = posts.find((entry) => entry.id === id);
      if (target) target.commentCount = (target.commentCount ?? 0) + 1;
      return Response.json(item, { status: 201 });
    }
    if (tail === '/reaction') {
      const byUser = reactions.get(id) ?? new Map<string, string>();
      if (method === 'PUT')
        byUser.set(
          viewer,
          (JSON.parse(String(init?.body)) as { kind: string }).kind,
        );
      else byUser.delete(viewer);
      reactions.set(id, byUser);
      return Response.json(summary(id, viewer));
    }
    if (tail === '/saved') {
      const mine = saved.get(viewer) ?? new Set<string>();
      if (method === 'PUT') mine.add(id);
      else mine.delete(id);
      saved.set(viewer, mine);
      return noContent();
    }
  }
  if (path.startsWith('/api/content/comments/') && path.endsWith('/replies')) {
    const id = path.split('/')[4]!;
    const all = [...comments.values()].flat();
    return paginate(
      all.filter(({ parentId }) => parentId === id),
      query.get('cursor'),
    );
  }
  if (path === '/api/content/reactions') {
    const ids = (query.get('posts') ?? '').split(',').filter(Boolean);
    return Response.json({ items: ids.map((id) => summary(id, viewer)) });
  }
  if (path === '/api/content/saved-posts') {
    const mine = saved.get(viewer) ?? new Set<string>();
    return paginate(
      visible().filter(({ id }) => mine.has(id)),
      query.get('cursor'),
    );
  }
  if (path.startsWith('/api/content/hashtags/')) {
    const key = decodeURIComponent(path.split('/')[4]!);
    return paginate(
      visible().filter(({ hashtags }) =>
        hashtags?.some((tag) => tag.key === key),
      ),
      query.get('cursor'),
    );
  }
  if (path.endsWith('/hashtags/trending')) {
    const counts = new Map<
      string,
      { key: string; display: string; count: number }
    >();
    for (const post of visible())
      for (const tag of post.hashtags ?? [])
        counts.set(tag.key, {
          ...tag,
          count: (counts.get(tag.key)?.count ?? 0) + 1,
        });
    return Response.json(
      [...counts.values()].sort((a, b) => b.count - a.count),
    );
  }
  if (path.startsWith('/api/content/profiles/')) {
    const handle = decodeURIComponent(path.split('/')[4]!);
    const owner = [...profiles].find(
      ([, profile]) => profile.handle === handle,
    )?.[0];
    return paginate(
      visible().filter((post) => !post.anonymous && post.author?.id === owner),
      query.get('cursor'),
    );
  }
  if (path === '/api/content/search/posts') {
    const term = hashtagKey(query.get('q') ?? '');
    return Response.json(
      visible()
        .filter(({ body }) => hashtagKey(body).includes(term))
        .slice(0, 20),
    );
  }
  if (path === '/api/community/guest-shares' && method === 'POST')
    return createGuestShare(JSON.parse(String(init?.body)));
  if (path.startsWith(guestPath) && method === 'DELETE') {
    const shares = guestShares();
    delete shares[decodeURIComponent(path.slice(guestPath.length))];
    localStorage.setItem(guestKey, JSON.stringify(shares));
    return noContent();
  }
  if (path === '/api/community/me/academic') {
    const profile = profiles.get(viewer) as
      { grade?: number; cohort?: string; class?: unknown } | undefined;
    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body)) as {
        classId?: string;
        className?: string;
      };
      const pick = schoolClasses.find(
        (item) => item.id === body.classId || item.name === body.className,
      );
      if (!pick) return failure(400, 'p1.invalid_request');
      return Response.json({
        grade: profile?.grade ?? null,
        cohort: profile?.cohort ?? null,
        class: profile?.class ?? null,
        pendingClassId: pick.id,
      });
    }
    return Response.json({
      grade: profile?.grade ?? null,
      cohort: profile?.cohort ?? null,
      class: profile?.class ?? null,
    });
  }
  if (path === '/api/community/me/account') {
    const profile = profiles.get(viewer)!;
    if (method === 'PUT')
      Object.assign(profile, JSON.parse(String(init?.body)));
    return Response.json(profile);
  }
  if (path.startsWith('/api/community/accounts/by-handle/')) {
    const handle = decodeURIComponent(path.split('/').at(-1)!);
    const profile = [...profiles.values()].find(
      (item) => item.handle === handle,
    );
    if (!profile) return failure(404, 'p1.not_found');
    return Response.json(profile);
  }
  if (path === '/api/community/search/accounts') {
    const term = hashtagKey(query.get('q') ?? '');
    return Response.json(
      [...profiles.values()]
        .filter(({ handle, displayName }) =>
          hashtagKey(handle + ' ' + displayName).includes(term),
        )
        .map(({ id, handle, displayName }) => ({ id, handle, displayName })),
    );
  }
  if (path === '/api/community/relations') {
    const id = query.get('accounts') ?? '';
    return Response.json({
      items: [
        {
          accountId: id,
          following: following.has(id) ? 'active' : 'none',
          followsMe: true,
          friend: 'none',
          blocked: false,
          muted: false,
        },
      ],
    });
  }
  const accountMatch =
    /^\/api\/community\/accounts\/([^/]+)\/(counts|follow)$/u.exec(path);
  if (accountMatch) {
    const id = accountMatch[1]!;
    if (accountMatch[2] === 'counts')
      return Response.json({
        followers: 12 + (following.has(id) ? 1 : 0),
        following: 30,
      });
    if (method === 'PUT') {
      following.add(id);
      return Response.json({ status: 'active' });
    }
    following.delete(id);
    return noContent();
  }

  const scopes = managementScopes[active.id] as {
    schools: { id: string; flags: string[] }[];
    groups: { id: string; flags: string[] }[];
  };
  const moderation = fakeModeration(
    path,
    method,
    query,
    typeof init?.body === 'string' ? JSON.parse(init.body) : {},
    active.id,
    (tier, id) =>
      tier === 'platform'
        ? active.systemAdmin
        : tier === 'school'
          ? scopes.schools.some(
              (school) =>
                school.id === id && school.flags.includes('MODERATE_REPORTS'),
            )
          : scopes.groups.some(
              (group) =>
                group.id === id &&
                (group.flags.includes('MANAGE_POSTS') ||
                  group.flags.includes('MANAGE_COMMENTS')),
            ),
    schoolId,
    classGroupId,
  );
  if (moderation) return moderation;
  const settings = fakeSettings(
    path,
    method,
    query,
    typeof init?.body === 'string' ? JSON.parse(init.body) : {},
    active.id,
    (kind, id) =>
      kind === 'platform'
        ? active.systemAdmin
        : kind === 'school'
          ? scopes.schools.some(
              (school) =>
                school.id === id &&
                school.flags.includes('MANAGE_SCHOOL_SETTINGS'),
            )
          : scopes.groups.some(
              (group) =>
                group.id === id && group.flags.includes('MANAGE_GROUP'),
            ),
  );
  if (settings) return settings;
  if (path.startsWith('/api/admin/') && !active.systemAdmin)
    return failure(403, 'forbidden');
  if (path === '/api/admin/stats') {
    const startOfDay = new Date().setHours(0, 0, 0, 0);
    return Response.json({
      users: accounts.length,
      posts: posts.length,
      postsToday: posts.filter(
        ({ createdAt }) => Date.parse(createdAt) >= startOfDay,
      ).length,
      hiddenPosts: posts.filter(({ status }) => status === 'hidden').length,
    });
  }
  if (path === '/api/admin/posts') {
    return paginate(
      posts
        .filter(({ status }) => status === query.get('status'))
        .map(withOwnership),
      query.get('cursor'),
    );
  }
  if (path === '/api/admin/users') {
    const term = query.get('q')?.toLowerCase() ?? '';
    return paginate(
      accounts.filter(({ displayName, email }) =>
        (displayName + ' ' + email).toLowerCase().includes(term),
      ),
      query.get('cursor'),
    );
  }
  if (method === 'POST') {
    const [, , , resource, id, action] = path.split('/');
    if (resource === 'posts' && (action === 'hide' || action === 'restore')) {
      const item = posts.find((post) => post.id === id);
      if (!item) return failure(404, 'post_not_found');
      item.status = action === 'hide' ? 'hidden' : 'visible';
      return noContent();
    }
    if (
      resource === 'users' &&
      action === 'revoke-sessions' &&
      accounts.some((account) => account.id === id)
    ) {
      if (id === active.id) localStorage.removeItem(signInKey);
      return noContent();
    }
  }
  return failure(404, 'not_found');
}
