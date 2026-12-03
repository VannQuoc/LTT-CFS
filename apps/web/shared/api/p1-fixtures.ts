import { fakePreferences } from '@/features/appearance/api/preferences-fixture';
import type { AdminPost, AdminUser, CreatePost } from './p1-client';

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
  'Chiều nay ai để quên một chiếc ô xanh ở thư viện thì hỏi cô thủ thư nha. Mình gửi cô rồi.',
  'Hôm nay cả lớp ở lại tập văn nghệ. Tới lúc tắt đèn mới phát hiện tụi mình tập nhầm nhạc suốt nửa tiếng.',
  'Bạn nào còn ảnh hôm hội thao gửi mình với. Tấm kéo co lớp mình thiếu mất đoạn vui nhất.',
  'Tiết cuối nhìn ra sân thấy phượng nở rồi. Tự nhiên thấy năm học trôi nhanh ghê.',
  'Mai nhóm mình ngồi thư viện ôn Toán sau tiết 5. Ai cần đề thử thì qua lấy nhé.',
  'Cảm ơn bạn đã chừa cho mình chỗ ngồi cạnh cửa sổ hôm trời mưa.',
];
const posts: AdminPost[] = Array.from({ length: 24 }, (_, index) => {
  const author = accounts[index % 2]!;
  const fields = {
    id: '01948800-0000-7000-8000-' + String(index + 1).padStart(12, '0'),
    body: notes[index % notes.length]!,
    createdAt: new Date(Date.now() - index * 3_600_000).toISOString(),
    mine: false,
    status: index % 11 === 10 ? 'hidden' : 'visible',
  } as const;
  return index % 2
    ? { ...fields, anonymous: true, author: null }
    : {
        ...fields,
        anonymous: false,
        author: { id: author.id, displayName: author.displayName },
      };
});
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

  if (path === '/api/v1/auth/register')
    return new Response(null, { status: 202 });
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
  if (
    !active ||
    headers.get('authorization') !== 'Bearer ' + makeToken(active.id)
  )
    return failure(401, 'signed_out');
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
  });
  if (path === '/api/content/feed') {
    return paginate(
      posts.filter(({ status }) => status === 'visible').map(withOwnership),
      query.get('cursor'),
    );
  }
  if (path === '/api/content/posts' && method === 'POST') {
    const { body, anonymous } = JSON.parse(String(init?.body)) as CreatePost;
    if (!body.trim() || body.trim().length > 2000)
      return failure(400, 'invalid_body');
    const fields = {
      id: crypto.randomUUID(),
      body: body.trim(),
      createdAt: new Date().toISOString(),
      mine: true,
      status: 'visible',
    } as const;
    const item: AdminPost = anonymous
      ? { ...fields, anonymous: true, author: null }
      : {
          ...fields,
          anonymous: false,
          author: { id: active.id, displayName: active.displayName },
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
