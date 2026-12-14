import { assetStatus, fixtureUpload } from './campus-fixtures';
import { fixtureStoryMessage, strangers } from './messaging-fixtures';
import type { FixturePerson } from './messaging-fixtures';

// Story trong chế độ dữ liệu thử (docs/api/stories.md, T30). Giữ trong bộ nhớ của
// tab. Đặt `localStorage['ltt-fixture-stories'] = 'off'` để thử khi quản trị tắt
// `release.stories` (mọi tuyến trả 404).

type Audience = 'everyone' | 'close_friends';
type Overlay = { text: string; style: string; background: string };
type Story = {
  id: string;
  authorUser: string;
  author: FixturePerson;
  mediaId: string;
  url: string;
  video?: boolean;
  posterUrl?: string;
  audience: Audience;
  overlay?: Overlay;
  createdAt: string;
  expiresAt: string;
  seenBy: Set<string>;
  views: { userId: string; viewedAt: string }[];
};
type People = {
  byUser: (userId: string) => FixturePerson | null;
  byAccount: (accountId: string) => { userId: string } | null;
};

const lifeHours = 24;
let counter = 0;
const id = () =>
  '01948800-0000-7000-8000-' + String(90_000 + ++counter).padStart(12, '0');
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
const later = (iso: string) =>
  new Date(Date.parse(iso) + lifeHours * 3_600_000).toISOString();
// Ảnh dọc 9:16 dạng SVG data URL để không gọi ra mạng.
const portrait = (hue: number, label: string) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 62%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 65% 38%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="540" cy="760" r="260" fill="hsl(${hue} 80% 80% / .55)"/><text x="540" y="1500" font-family="sans-serif" font-size="64" text-anchor="middle" fill="#fff" opacity=".7">${label}</text></svg>`,
  );

let stories: Story[] | null = null;
const closeFriends = new Map<string, Set<string>>();

function seed(viewer: string, people: People) {
  const other = viewer === 'demo-admin' ? 'demo-reader' : 'demo-admin';
  const make = (
    authorUser: string,
    author: FixturePerson,
    minutes: number,
    hue: number,
    label: string,
    extra: Partial<Story> = {},
  ): Story => {
    const createdAt = ago(minutes);
    return {
      id: id(),
      authorUser,
      author,
      mediaId: id(),
      url: portrait(hue, label),
      audience: 'everyone',
      createdAt,
      expiresAt: later(createdAt),
      seenBy: new Set(),
      views: [],
      ...extra,
    };
  };
  const otherPerson = people.byUser(other)!;
  const friend = strangers['demo-friend'];
  const stranger = strangers['demo-stranger'];
  const seen = (user: string) => ({ seenBy: new Set([user]) });
  return [
    make(other, otherPerson, 300, 205, 'Sân trường sáng nay', {
      ...seen(viewer),
      overlay: { text: 'Sáng thứ hai', style: 'rounded', background: 'pill' },
    }),
    make(other, otherPerson, 40, 28, 'Trà tắc', {
      overlay: {
        text: 'Ai đi trà tắc sau giờ học không?',
        style: 'handwritten',
        background: 'none',
      },
    }),
    make('demo-friend', friend, 90, 150, 'Thư viện', {
      ...seen(viewer),
      overlay: { text: 'Ôn thi thôi', style: 'highlight', background: 'color' },
    }),
    make('demo-stranger', stranger, 20, 320, 'CLB Sách', {
      audience: 'close_friends',
      overlay: {
        text: 'Sách tháng này',
        style: 'normal',
        background: 'pill',
      },
    }),
  ];
}

const failure = (status: number, code: string) =>
  Response.json({ code }, { status });

function item(story: Story, viewer: string) {
  return {
    id: story.id,
    authorId: story.author.accountId,
    mediaId: story.mediaId,
    audience: story.audience,
    overlay: story.overlay,
    createdAt: story.createdAt,
    expiresAt: story.expiresAt,
    seen: story.seenBy.has(viewer),
    author: story.author,
    mediaType: story.video ? 'video' : 'image',
  };
}

export function fakeStories(
  path: string,
  method: string,
  body: Record<string, unknown>,
  viewer: string,
  people: People,
): Response | null {
  const prefix = '/api/v1/stories';
  if (path !== prefix && !path.startsWith(prefix + '/')) return null;
  if (localStorage.getItem('ltt-fixture-stories') === 'off')
    return failure(404, 'p1.not_found');
  stories ??= seed(viewer, people);
  const me = people.byUser(viewer)!;
  const visible = stories.filter(
    (story) =>
      Date.parse(story.expiresAt) > Date.now() &&
      (story.authorUser === viewer ||
        story.audience === 'everyone' ||
        // Người lạ trong dữ liệu thử coi như đã thêm mọi người vào bạn thân.
        story.authorUser === 'demo-stranger'),
  );
  const rest = path.slice(prefix.length).split('/').filter(Boolean);

  if (rest.length === 0 && method === 'GET') {
    const byAuthor = new Map<string, Story[]>();
    for (const story of visible)
      byAuthor.set(story.authorUser, [
        ...(byAuthor.get(story.authorUser) ?? []),
        story,
      ]);
    const items = [...byAuthor.values()]
      .map((list) => ({
        authorId: list[0]!.author.accountId,
        latestAt: list.at(-1)!.createdAt,
        unseen: list.some((story) => !story.seenBy.has(viewer)),
        author: list[0]!.author,
      }))
      .sort(
        (a, b) =>
          Number(b.unseen) - Number(a.unseen) ||
          b.latestAt.localeCompare(a.latestAt),
      );
    return Response.json({ items, nextCursor: null });
  }
  if (rest.length === 0 && method === 'POST') {
    const mediaId = String(body.mediaId);
    const upload = fixtureUpload(mediaId);
    const poster =
      typeof body.posterMediaId === 'string'
        ? fixtureUpload(body.posterMediaId)
        : null;
    if (upload?.video && !poster) return failure(400, 'p1.invalid_request');
    const createdAt = new Date().toISOString();
    const story: Story = {
      id: id(),
      authorUser: viewer,
      author: me,
      mediaId,
      url:
        upload?.url ??
        assetStatus(mediaId)?.variants[0]?.url ??
        portrait(200, 'Story mới'),
      video: upload?.video,
      posterUrl: poster?.url,
      audience:
        body.audience === 'close_friends' ? 'close_friends' : 'everyone',
      overlay: body.overlay as Overlay | undefined,
      createdAt,
      expiresAt: later(createdAt),
      seenBy: new Set([viewer]),
      views: [],
    };
    // Vài người xem giả để thử danh sách người đã xem.
    for (const [user, minutes] of [
      ['demo-friend', 0],
      [viewer === 'demo-admin' ? 'demo-reader' : 'demo-admin', 0],
    ] as const)
      story.views.push({ userId: user, viewedAt: ago(minutes) });
    stories.push(story);
    return Response.json(item(story, viewer));
  }
  if (rest[0] === 'close-friends') {
    const mine = closeFriends.get(viewer) ?? new Set<string>();
    if (method === 'PUT') {
      const ids = Array.isArray(body.accountIds) ? body.accountIds : [];
      closeFriends.set(viewer, new Set(ids.map(String)));
      return Response.json({});
    }
    const accounts = [...mine].flatMap((accountId) => {
      const user = people.byAccount(accountId)?.userId;
      const person = user ? people.byUser(user) : null;
      return user && person ? [{ user, person }] : [];
    });
    return Response.json({
      userIds: accounts.map(({ user }) => user),
      accounts: accounts.map(({ person }) => person),
    });
  }
  if (rest[0] === 'authors' && rest[1] && method === 'GET') {
    const items = visible
      .filter((story) => story.author.accountId === rest[1])
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((story) => item(story, viewer));
    return Response.json({ items });
  }
  const story = visible.find((entry) => entry.id === rest[0]);
  if (!story) return failure(404, 'p1.not_found');
  const action = rest.slice(1).join('/');
  if (action === '' && method === 'GET')
    return Response.json(item(story, viewer));
  if (action === 'media' && method === 'GET')
    return Response.json({
      url: story.url,
      posterUrl: story.posterUrl ?? null,
    });
  if (action === 'views' && method === 'POST') {
    if (!story.seenBy.has(viewer) && story.authorUser !== viewer)
      story.views.push({ userId: viewer, viewedAt: new Date().toISOString() });
    story.seenBy.add(viewer);
    return Response.json({});
  }
  if (action === 'viewers' && method === 'GET') {
    if (story.authorUser !== viewer) return failure(404, 'p1.not_found');
    const persons: Record<string, FixturePerson | null> = {
      'demo-friend': strangers['demo-friend'],
    };
    return Response.json({
      items: story.views.map((view) => ({
        ...view,
        profile:
          persons[view.userId] ?? people.byUser(view.userId) ?? undefined,
      })),
      nextCursor: null,
    });
  }
  if (action === 'interactions' && method === 'POST') {
    if (story.authorUser === viewer) return failure(403, 'p1.forbidden');
    const text =
      body.kind === 'reply'
        ? 'Trả lời story: ' + String(body.text)
        : 'Đã thả cảm xúc cho story của bạn';
    return Response.json(
      fixtureStoryMessage(viewer, story.authorUser, people, text),
    );
  }
  return failure(404, 'p1.not_found');
}
