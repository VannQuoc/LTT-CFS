// Bản giả lập API kiểm duyệt cho chế độ dữ liệu thử (NEXT_PUBLIC_LTT_FIXTURES=1).
// Mô phỏng đúng luật chính ở services/moderation: phải nhận hồ sơ trước khi xem
// bằng chứng hay xử lý, hồ sơ ẩn danh không timeout/cấm được, đã xử phạt thì
// không đóng "không vi phạm" được, người từng xử lý không duyệt kháng nghị.

type Tier = 'platform' | 'school' | 'group';
type FixtureCase = {
  id: string;
  targetType: 'post' | 'comment' | 'teacher_review';
  targetId: string;
  version: number;
  tier: Tier;
  scopeId?: string;
  priority: 'normal' | 'high' | 'urgent';
  reportCount: number;
  openedAt: string;
  overdue: boolean;
  guidance: string | null;
  status: 'open' | 'closed';
  assignee: string | null;
  claimedUntil: string | null;
  decidedBy: string | null;
  body: string;
  anonymous: boolean;
  state: 'visible' | 'hidden' | 'removed' | 'expired';
  context: { post: string | null; comments: { id: string; body: string }[] };
  actions: {
    actor: string;
    kind: string;
    rule: string;
    reason: string;
    at: string;
  }[];
  appeal: { body: string; result: string | null } | null;
};
export type ModerationAllowed = (
  tier: Tier,
  scopeId: string | undefined,
) => boolean;

const storeKey = 'ltt-demo-moderation';
const claimMinutes = 10;
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
const id = (n: number) => `01948800-0000-7000-8000-0000000d00${n}`;

function seed(schoolId: string, groupId: string): FixtureCase[] {
  const base = {
    version: 1,
    status: 'open' as const,
    assignee: null,
    claimedUntil: null,
    decidedBy: null,
    state: 'visible' as const,
    actions: [],
    appeal: null,
    overdue: false,
    guidance: null,
  };
  return [
    {
      ...base,
      id: id(1),
      targetType: 'post',
      targetId: id(11),
      tier: 'school',
      scopeId: schoolId,
      priority: 'urgent',
      reportCount: 4,
      openedAt: ago(12),
      guidance:
        'Bài có dấu hiệu tự làm hại. Ẩn tạm, liên hệ giáo viên chủ nhiệm hoặc tư vấn học đường trong ngày.',
      body: 'Dạo này mình thấy mệt lắm, không muốn đi học nữa, chẳng ai hiểu mình cả…',
      anonymous: true,
      context: { post: null, comments: [] },
    },
    {
      ...base,
      id: id(2),
      targetType: 'comment',
      targetId: id(12),
      tier: 'school',
      scopeId: schoolId,
      priority: 'high',
      reportCount: 6,
      openedAt: ago(95),
      body: 'Nhìn mặt là biết học dốt rồi, nói làm gì cho mệt.',
      anonymous: false,
      context: {
        post: 'Có ai có đề cương Hoá giữa kỳ không, cho mình xin với.',
        comments: [
          { id: id(21), body: 'Mình có nè, để chiều gửi.' },
          { id: id(22), body: 'Cảm ơn bạn nha!' },
        ],
      },
    },
    {
      ...base,
      id: id(3),
      targetType: 'post',
      targetId: id(13),
      tier: 'school',
      scopeId: schoolId,
      priority: 'normal',
      reportCount: 2,
      openedAt: ago(60 * 30),
      overdue: true,
      body: 'Bán acc game giá rẻ, inbox mình nhé. Link ở bio!!!',
      anonymous: false,
      context: { post: null, comments: [] },
    },
    {
      ...base,
      id: id(4),
      targetType: 'post',
      targetId: id(14),
      tier: 'group',
      scopeId: groupId,
      priority: 'normal',
      reportCount: 1,
      openedAt: ago(40),
      body: 'Ai cho mình số điện thoại của bạn Lan lớp mình với, 09xx…',
      anonymous: false,
      context: { post: null, comments: [] },
    },
    {
      ...base,
      id: id(5),
      targetType: 'post',
      targetId: id(15),
      tier: 'platform',
      priority: 'high',
      reportCount: 9,
      openedAt: ago(25),
      body: 'Chia sẻ link tải đề thi có đáp án trước giờ thi, ai cần thì nhắn.',
      anonymous: false,
      context: { post: null, comments: [] },
    },
    {
      ...base,
      id: id(6),
      targetType: 'comment',
      targetId: id(16),
      tier: 'school',
      scopeId: schoolId,
      priority: 'normal',
      reportCount: 3,
      openedAt: ago(60 * 24 * 2),
      status: 'closed',
      decidedBy: 'demo-other-mod',
      state: 'removed',
      body: 'Đồ ngốc, im đi.',
      anonymous: false,
      context: { post: 'Lớp mình thắng giải bóng rổ rồi!', comments: [] },
      actions: [
        {
          actor: 'demo-other-mod',
          kind: 'remove',
          rule: 'Tôn trọng người khác',
          reason: 'Bình luận xúc phạm thành viên.',
          at: ago(60 * 24 * 2 - 10),
        },
        {
          actor: 'demo-other-mod',
          kind: 'close',
          rule: 'Tôn trọng người khác',
          reason: 'Đã gỡ bình luận.',
          at: ago(60 * 24 * 2 - 9),
        },
      ],
      appeal: {
        body: 'Mình chỉ đùa với bạn thân thôi, bạn ấy cũng không thấy phiền.',
        result: null,
      },
    },
  ];
}

const failure = (status: number, code: string) =>
  Response.json({ code }, { status });

function load(schoolId: string, groupId: string): FixtureCase[] {
  const saved = localStorage.getItem(storeKey);
  if (saved) return JSON.parse(saved) as FixtureCase[];
  const cases = seed(schoolId, groupId);
  localStorage.setItem(storeKey, JSON.stringify(cases));
  return cases;
}

const active = (row: FixtureCase) =>
  row.claimedUntil !== null && Date.parse(row.claimedUntil) > Date.now();

function present(row: FixtureCase, actor: string) {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    version: row.version,
    scope:
      row.tier === 'platform'
        ? { tier: 'platform' }
        : { tier: row.tier, scopeId: row.scopeId },
    priority: row.priority,
    reportCount: row.reportCount,
    evidenceAvailable: true,
    openedAt: row.openedAt,
    claimedByMe: active(row) && row.assignee === actor,
    claimedUntil: active(row) ? row.claimedUntil : null,
    overdue: row.overdue,
    guidance: row.guidance,
  };
}

const rank = { urgent: 3, high: 2, normal: 1 } as const;

export function fakeModeration(
  path: string,
  method: string,
  query: URLSearchParams,
  body: Record<string, unknown>,
  actor: string,
  allowed: ModerationAllowed,
  schoolId: string,
  groupId: string,
): Response | undefined {
  const prefix = '/api/v1/moderation/cases';
  if (!path.startsWith(prefix)) return;
  const cases = load(schoolId, groupId);
  const save = () => localStorage.setItem(storeKey, JSON.stringify(cases));
  const canHandle = (row: FixtureCase) =>
    allowed(row.tier, row.scopeId) ||
    ((row.overdue || row.status === 'closed') &&
      ((row.tier === 'group' && allowed('school', schoolId)) ||
        allowed('platform', undefined)));

  if (path === prefix && method === 'GET') {
    const tier = query.get('tier') as Tier | null;
    const scopeId = query.get('scopeId') ?? undefined;
    const appeals = query.get('appeals') === 'true';
    if (!tier || !allowed(tier, scopeId)) return failure(403, 'p1.forbidden');
    const items = cases
      .filter((row) =>
        appeals
          ? row.status === 'closed' &&
            row.appeal?.result === null &&
            row.decidedBy !== actor &&
            row.actions.every((action) => action.actor !== actor)
          : row.status === 'open',
      )
      .filter((row) =>
        tier === 'platform'
          ? row.tier === 'platform' || row.overdue || appeals
          : tier === 'school'
            ? row.tier !== 'platform' &&
              (row.tier === 'school'
                ? row.scopeId === scopeId
                : row.overdue || appeals)
            : row.tier === 'group' && row.scopeId === scopeId,
      )
      .sort(
        (a, b) =>
          rank[b.priority] - rank[a.priority] ||
          a.openedAt.localeCompare(b.openedAt),
      );
    return Response.json({
      items: items.map((row) => present(row, actor)),
      nextOffset: null,
    });
  }

  const match = /^\/api\/v1\/moderation\/cases\/([^/]+)\/(.+)$/u.exec(path);
  if (!match) return failure(404, 'p1.not_found');
  const row = cases.find((item) => item.id === match[1]);
  if (!row) return failure(404, 'p1.not_found');
  if (!canHandle(row)) return failure(403, 'p1.forbidden');
  const operation = match[2];
  const holding = active(row) && row.assignee === actor;
  const reviewer =
    row.decidedBy !== actor &&
    row.actions.every((action) => action.actor !== actor);
  const now = new Date().toISOString();

  if (operation === 'claim' && method === 'POST') {
    if (row.status === 'closed' && !reviewer)
      return failure(403, 'p1.forbidden');
    if (active(row) && row.assignee !== actor)
      return failure(409, 'p1.conflict');
    row.assignee = actor;
    row.claimedUntil = new Date(
      Date.now() + claimMinutes * 60_000,
    ).toISOString();
    save();
    return Response.json(present(row, actor));
  }
  if (!holding) return failure(403, 'p1.forbidden');
  if (operation === 'evidence' && method === 'GET')
    return Response.json({
      context: row.context,
      evidence: {
        body: row.body,
        anonymous: row.anonymous,
        version: row.version,
        state: row.state,
      },
    });
  if (operation === 'history' && method === 'GET')
    return Response.json({
      actions: row.actions.map(({ kind, rule, reason, at }) => ({
        kind,
        rule,
        reason,
        at,
      })),
      appeal: row.appeal,
    });
  const rule = String(body.rule ?? '').trim();
  const reason = String(body.reason ?? '').trim();
  if (!rule || !reason) return failure(400, 'p1.invalid_request');
  if (operation === 'actions' && method === 'POST') {
    if (row.status !== 'open') return failure(409, 'p1.conflict');
    const kind = String(body.kind);
    if ((kind === 'timeout' || kind === 'ban') && row.anonymous)
      return failure(409, 'p1.conflict');
    if ((kind === 'timeout') !== (body.durationMinutes !== undefined))
      return failure(400, 'p1.invalid_request');
    if (kind === 'hide') row.state = 'hidden';
    if (kind === 'remove') row.state = 'removed';
    if (kind === 'restore') row.state = 'visible';
    row.actions.push({ actor, kind, rule, reason, at: now });
    save();
    return Response.json({ id: String(body.operationId) });
  }
  if (operation === 'close' && method === 'POST') {
    if (row.status !== 'open') return failure(409, 'p1.conflict');
    const outcome = String(body.outcome);
    if (
      outcome === 'no_violation' &&
      row.actions.some(({ kind }) => ['warn', 'timeout', 'ban'].includes(kind))
    )
      return failure(409, 'p1.conflict');
    if (
      row.state === 'hidden' ||
      (outcome === 'no_violation' && row.state === 'removed')
    )
      row.state = 'visible';
    row.status = 'closed';
    row.decidedBy = actor;
    row.assignee = null;
    row.claimedUntil = null;
    row.actions.push({ actor, kind: 'close', rule, reason, at: now });
    save();
    return Response.json({ id: row.id });
  }
  if (operation === 'appeal/decision' && method === 'POST') {
    if (!row.appeal || row.appeal.result !== null || !reviewer)
      return failure(403, 'p1.forbidden');
    const result = String(body.result);
    row.appeal.result = result;
    if (result !== 'uphold' && row.state === 'removed') row.state = 'visible';
    row.actions.push({
      actor,
      kind: 'appeal.' + result,
      rule,
      reason,
      at: now,
    });
    row.assignee = null;
    row.claimedUntil = null;
    save();
    return Response.json({ id: row.id });
  }
  return failure(404, 'p1.not_found');
}
