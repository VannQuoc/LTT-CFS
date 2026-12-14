import {
  createLogger,
  createServiceApp,
  SettingsClient,
} from '@ltt/service-kit';
import { registerModerationRoutes } from '../../src/modules/cases/http/routes.js';
import type { PermissionName } from '@ltt/contracts';
import { PgCases } from '../../src/modules/cases/infrastructure/pg-cases.js';
import type { Effects } from '../../src/modules/cases/infrastructure/pg-cases.js';
import { ModerationFailure } from '../../src/modules/cases/infrastructure/failure.js';
import type {
  Actor,
  Scope,
} from '../../src/modules/cases/infrastructure/upstream.js';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import {
  erasureCompletionSubjects,
  moderationCaseOpened,
  moderationNotificationRoute,
  moderationContentRoutes,
  moderationRoutes,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it, vi } from 'vitest';
import { eraseReporter } from '../../src/modules/cases/infrastructure/pg-erasure.js';
import { PgReports } from '../../src/modules/cases/infrastructure/pg-reports.js';

let db: ServiceDatabase;
let reports: PgReports;

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(async () => {
      await postgres.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 4,
      maxWaiting: 8,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    for (const file of (await readdir(migrations)).sort()) {
      if (file.endsWith('.sql')) {
        await db.execute(
          sql.raw(await readFile(new URL(file, migrations), 'utf8')),
        );
      }
    }
    reports = new PgReports(db);
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

const caseLimits = {
  claim: 10,
  page: 20,
  urgent: 1,
  urgentGuidance: 'Liên hệ bộ phận trực trường.',
  high: 10,
  normal: 30,
  appeal: 14,
};
const platform = { tier: 'platform' } as const;

it('mở đúng cấp từ phạm vi đã biết dù bản ghim không còn', async () => {
  const schoolId = randomUUID();
  const groupId = randomUUID();
  for (const [tier, group, school] of [
    ['platform', null, null],
    ['school', null, schoolId],
    ['group', groupId, schoolId],
  ] as const) {
    const input = report();
    expect(
      await reports.submit(randomUUID(), input, limits, async () => ({
        available: false,
        groupId: group,
        schoolId: school,
      })),
    ).toMatchObject({ id: expect.any(String) });
    expect(
      await db.execute(sql`
        SELECT tier, group_id, school_id, evidence_available FROM cases WHERE target_id = ${input.targetId}
      `),
    ).toEqual([
      { tier, group_id: group, school_id: school, evidence_available: false },
    ]);
  }
});
const rule = { rule: 'spam', reason: 'Vi phạm quy tắc đăng bài' };
const allowedUser = (
  scope: Scope,
  flags: readonly PermissionName[],
  verified = true,
) => {
  const userId = randomUUID();
  const allowed: Actor['allowed'] = async (wanted, permission) =>
    verified &&
    wanted.tier === scope.tier &&
    (wanted.tier === 'platform' ||
      (scope.tier !== 'platform' && wanted.scopeId === scope.scopeId)) &&
    flags.includes(permission);
  return {
    userId,
    access: { systemAdmin: scope.tier === 'platform', verified },
    allowed,
    authorize: async (wanted, flag) => {
      if (!(await allowed(wanted, flag)))
        throw new ModerationFailure(
          verified ? 'p1.forbidden' : 'p1.reauth_required',
        );
    },
    call: vi.fn(),
    permissions: vi.fn(),
  } satisfies Actor;
};

async function opened(
  groupId: string | null = null,
  schoolId: string | null = null,
) {
  const input = report();
  const reporterId = randomUUID();
  await reports.submit(reporterId, input, limits, async () => ({
    available: true,
    groupId,
    schoolId,
    reach: 0,
  }));
  const [row] = await db.execute<{ id: string }>(sql`SELECT id FROM cases
    WHERE target_id = ${input.targetId}`);
  if (!row) throw new Error('Thiếu hồ sơ mới.');
  return { ...row, targetId: input.targetId, reporterId };
}

it('kiểm quyền theo nhóm, trường và hệ thống, chỉ nâng hồ sơ khi quá hạn', async () => {
  const cases = new PgCases(db, caseLimits);
  const school = { tier: 'school', scopeId: randomUUID() } as const;
  const group = { tier: 'group', scopeId: randomUUID() } as const;
  const local = await opened(group.scopeId, school.scopeId);
  const schoolCase = await opened(null, school.scopeId);
  const platformCase = await opened();
  const groupMod = allowedUser(group, ['MANAGE_POSTS']);
  const commentMod = allowedUser(group, ['MANAGE_COMMENTS']);
  const outsider = allowedUser({ tier: 'group', scopeId: randomUUID() }, [
    'MANAGE_POSTS',
  ]);
  const schoolMod = allowedUser(school, ['MODERATE_REPORTS']);
  const admin = allowedUser(platform, ['MODERATE_REPORTS']);
  const staleAdmin = allowedUser(platform, ['MODERATE_REPORTS'], false);
  expect(
    (await cases.queue(groupMod, group, 0, false)).items.map(({ id }) => id),
  ).toEqual([local.id]);
  expect((await cases.queue(commentMod, group, 0, false)).items).toEqual([]);
  await expect(cases.claim(outsider, local.id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await expect(cases.claim(commentMod, local.id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await expect(cases.claim(schoolMod, local.id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await expect(cases.claim(groupMod, schoolCase.id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await expect(cases.claim(staleAdmin, platformCase.id)).rejects.toMatchObject({
    code: 'p1.reauth_required',
  });
  await expect(cases.claim(admin, platformCase.id)).resolves.toMatchObject({
    claimedByMe: true,
  });
  await expect(cases.claim(schoolMod, schoolCase.id)).resolves.toMatchObject({
    claimedByMe: true,
  });
  await db.execute(
    sql`UPDATE cases SET opened_at = now() - interval '1 hour' WHERE id = ${local.id}`,
  );
  expect((await cases.queue(schoolMod, school, 0, false)).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: local.id, overdue: true }),
    ]),
  );
  await expect(cases.claim(schoolMod, local.id)).resolves.toMatchObject({
    claimedByMe: true,
  });
  await expect(cases.claim(groupMod, local.id)).rejects.toMatchObject({
    code: 'p1.conflict',
  });
});

it('ghi từng lần đọc, chống lặp hành động, kiểm chủ thể/thời hạn và tách người xét kháng nghị', async () => {
  const cases = new PgCases(db, caseLimits);
  const { id, targetId, reporterId } = await opened();
  const author = allowedUser(platform, []);
  const mod = allowedUser(platform, ['MODERATE_REPORTS', 'MANAGE_POSTS']);
  const reviewer = allowedUser(platform, ['MODERATE_REPORTS', 'MANAGE_POSTS']);
  const pinned = {
    evidence: {
      body: 'Bài ẩn danh',
      anonymous: true,
      version: 1,
      state: 'visible',
    },
  };
  const effects = {
    read: vi.fn(async () => pinned),
    owns: vi.fn(
      async (_row: Parameters<Effects['owns']>[0], user: string) =>
        user === author.userId,
    ),
    apply: vi.fn(async () => true),
    reverse: vi.fn(async () => {}),
  } satisfies Effects;
  await expect(cases.evidence(mod, id, effects)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  expect(effects.read).not.toHaveBeenCalled();
  await cases.claim(mod, id);
  await expect(cases.evidence(mod, id, effects)).resolves.toEqual(pinned);
  await expect(cases.evidence(mod, id, effects)).resolves.toEqual(pinned);
  await expect(cases.evidence(reviewer, id, effects)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  const removal = {
    ...rule,
    kind: 'remove',
    operationId: randomUUID(),
  } as const;
  await cases.action(mod, id, removal, effects);
  await cases.action(mod, id, removal, effects);
  expect(effects.apply).toHaveBeenCalledOnce();
  await cases.close(mod, id, { ...rule, outcome: 'violation' }, effects);
  const audit = await db.execute<{ kind: string }>(
    sql`SELECT kind FROM audit_log WHERE case_id = ${id} ORDER BY id`,
  );
  expect(audit.map(({ kind }) => kind)).toEqual([
    'case.claim',
    'evidence.read',
    'evidence.read',
    'action.remove',
    'case.close',
  ]);
  const events = await db.execute(
    sql`SELECT envelope FROM outbox WHERE envelope->>'entity_id' = ${id}`,
  );
  for (const secret of [
    author.userId,
    mod.userId,
    reporterId,
    pinned.evidence.body,
  ])
    expect(JSON.stringify(events)).not.toContain(secret);
  expect(JSON.stringify(events)).toContain(targetId);
  await expect(
    cases.appeal(allowedUser(platform, []), id, 'Yêu cầu xem lại', effects),
  ).rejects.toMatchObject({ code: 'p1.not_found' });
  await db.execute(
    sql`UPDATE cases SET closed_at = now() - interval '15 days' WHERE id = ${id}`,
  );
  await expect(
    cases.appeal(author, id, 'Yêu cầu xem lại', effects),
  ).rejects.toMatchObject({ code: 'moderation.appeal_closed' });
  await db.execute(sql`UPDATE cases SET closed_at = now() WHERE id = ${id}`);
  await cases.appeal(author, id, 'Yêu cầu xem lại', effects);
  await expect(
    cases.appeal(author, id, 'Yêu cầu xem lại', effects),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await expect(cases.claim(mod, id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await cases.claim(reviewer, id);
  await cases.review(reviewer, id, { ...rule, result: 'overturn' }, effects);
  expect(effects.apply).toHaveBeenLastCalledWith(
    expect.objectContaining({ id }),
    'restore',
    expect.any(String),
  );
  await expect(cases.history(author, id, effects)).resolves.toMatchObject({
    appeal: { result: 'overturn' },
  });
  const history = await cases.history(author, id, effects);
  for (const secret of [author.userId, reviewer.userId, reporterId])
    expect(JSON.stringify(history)).not.toContain(secret);
});

const limits = {
  count: 2,
  windowMinutes: 10,
  highPriorityReports: 2,
  highPriorityReach: 100,
};
const report = () =>
  ({
    targetType: 'post',
    targetId: randomUUID(),
    version: 1,
    reason: 'spam',
    note: 'Chi tiết báo cáo',
  }) as const;

it('gộp báo cáo đồng thời, chống trùng và chỉ phát một sự kiện mở', async () => {
  const input = report();
  const actor = randomUUID();
  const hold = vi.fn(async () => ({ available: false }) as const);
  const receipts = await Promise.all([
    reports.submit(actor, input, limits, hold),
    reports.submit(actor, input, limits, hold),
    reports.submit(randomUUID(), input, limits, hold),
  ]);
  expect(receipts[0]).toEqual(receipts[1]);
  expect(receipts[2]).not.toEqual(receipts[0]);
  expect(hold).toHaveBeenCalledOnce();
  const [item] = await db.execute<{
    id: string;
    report_count: number;
    priority: number;
  }>(sql`
    SELECT id, report_count, priority FROM cases WHERE target_id = ${input.targetId}
  `);
  expect(item).toMatchObject({ report_count: 2, priority: 1 });
  const events = await db.execute(sql`
    SELECT envelope FROM outbox WHERE subject = ${moderationCaseOpened}
      AND envelope->>'entity_id' = ${item?.id}
  `);
  expect(events).toHaveLength(1);
  expect(JSON.stringify(events)).not.toContain(actor);
  expect(JSON.stringify(events)).not.toContain(input.note);
});

it('thử lại cùng mã hồ sơ sau lỗi upstream và chỉ tính báo cáo mới vào giới hạn', async () => {
  const actor = randomUUID();
  const input = report();
  const hold = vi
    .fn<(id: string, version: number) => Promise<{ available: false }>>()
    .mockRejectedValueOnce(new Error('Content tạm thời lỗi'))
    .mockResolvedValue({ available: false });

  await expect(reports.submit(actor, input, limits, hold)).rejects.toThrow(
    'Content tạm thời lỗi',
  );
  const result = await reports.submit(actor, input, limits, hold);
  expect(hold.mock.calls[0]).toEqual(hold.mock.calls[1]);
  await reports.submit(actor, report(), limits, hold);
  expect(await reports.submit(actor, report(), limits, hold)).toBe(
    'rate_limited',
  );
  expect(await reports.submit(actor, input, limits, hold)).toEqual(result);
});

it('ẩn danh dữ liệu người báo, giữ hồ sơ và ghi nhận xoá lặp an toàn', async () => {
  const userId = randomUUID();
  const input = report();
  const hold = async () => ({ available: false }) as const;
  const receipt = await reports.submit(userId, input, limits, hold);
  const event = {
    event_id: randomUUID(),
    entity_id: userId,
    version: 1,
    payload: { userId },
  };
  await eraseReporter(db, event);
  await eraseReporter(db, event);
  expect(receipt).toHaveProperty('id');
  if (typeof receipt === 'string') throw new Error('Thiếu biên nhận.');
  expect(
    await db.execute(sql`
    SELECT reporter_id, note FROM reports WHERE id = ${receipt.id}
  `),
  ).toEqual([{ reporter_id: null, note: null }]);
  expect(
    await db.execute(sql`
    SELECT status FROM cases WHERE target_id = ${input.targetId}
  `),
  ).toEqual([{ status: 'open' }]);
  expect(
    await db.execute(sql`
    SELECT event_id FROM outbox WHERE subject = ${erasureCompletionSubjects.moderation}
      AND envelope->>'entity_id' = ${userId}
  `),
  ).toHaveLength(1);
  expect(await reports.submit(userId, report(), limits, hold)).toBe('erased');
});

it('chỉ trả biên nhận còn người báo cáo cho Notification đúng phiên đóng hồ sơ', async () => {
  const targetId = randomUUID();
  const caseId = randomUUID();
  const recipientId = randomUUID();
  const reportId = randomUUID();
  const closedAt = new Date().toISOString();
  await db.execute(sql`
    INSERT INTO cases (id, target_type, target_id, target_version, tier, status, outcome, closed_at)
    VALUES (${caseId}, 'post', ${targetId}, 1, 'platform', 'closed', 'violation', ${closedAt})
  `);
  await db.execute(sql`
    INSERT INTO reports (id, case_id, reporter_id, reason)
    VALUES (${reportId}, ${caseId}, ${recipientId}, 'spam'),
           (${randomUUID()}, ${caseId}, NULL, 'spam')
  `);
  const settings = new SettingsClient(
    { connect: async () => [] },
    { reader: 'moderation', appEnv: 'dev' },
  );
  const app = await createServiceApp(
    {
      routes(server) {
        registerModerationRoutes(server, db, reports, settings, {
          verifyService: async (token) => token || undefined,
          authenticate: async () => {
            throw new Error('Không cần access token.');
          },
        });
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const request = (token: string, at = closedAt) =>
      app.server.inject({
        url:
          moderationNotificationRoute.path +
          '?' +
          new URLSearchParams({ caseId, closedAt: at }).toString(),
        headers: { 'x-service-token': token },
      });
    expect((await request('gateway')).statusCode).toBe(401);
    expect(
      (await request('notification', new Date(0).toISOString())).json(),
    ).toEqual({ reports: [] });
    const response = await request('notification');
    expect(response.json()).toEqual({ reports: [{ recipientId, reportId }] });
    expect(response.body).not.toContain(targetId);
  } finally {
    await app.close();
  }
});

it('đọc quy tắc đang hoạt động đúng trường và kiểm tra mã khi báo cáo hoặc xử lý', async () => {
  const school = { tier: 'school', scopeId: randomUUID() } as const;
  const targetId = randomUUID();
  const active = {
    id: 'local',
    title: 'Giữ riêng tư',
    description: 'Không công khai dữ liệu người khác.',
    active: true,
    order: 1,
  };
  const retired = { ...active, id: 'retired', active: false };
  const moderator = allowedUser(school, ['MODERATE_REPORTS']);
  moderator.call.mockImplementation(async (route: { path: string }) => {
    if (route.path === moderationContentRoutes.version.path)
      return {
        item: {
          canonicalId: targetId,
          scope: school,
          visible: true,
          version: 1,
          audienceChecked: true,
        },
      };
    if (route.path === moderationContentRoutes.hold.path)
      return { available: true, scope: school, reach: 0 };
    throw new Error('Lệnh gọi ngoài fixture.');
  });
  const settings = new SettingsClient(
    {
      connect: async () => [
        {
          key: 'moderation.rules',
          scope: 'school',
          scopeId: school.scopeId,
          version: 1,
          value: [retired, active],
        },
      ],
    },
    { reader: 'moderation', appEnv: 'dev' },
  );
  await settings.start();
  const app = await createServiceApp(
    {
      routes(server) {
        registerModerationRoutes(server, db, reports, settings, {
          verifyService: async () => 'gateway',
          authenticate: async (_id, token) =>
            token === 'Bearer mod' ? moderator : allowedUser(school, []),
        });
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const headers = { authorization: 'Bearer mod' };
    const target = { targetType: 'post', targetId };
    const rules = (
      query: Record<string, string>,
      authorization = headers.authorization,
    ) =>
      app.server.inject({
        url: moderationRoutes.rules.path + '?' + new URLSearchParams(query),
        headers: { authorization },
      });
    expect((await rules(target)).json()).toEqual({ items: [active] });
    expect((await rules(school, 'Bearer reader')).statusCode).toBe(403);
    const submit = (ruleId: string) =>
      app.server.inject({
        method: 'POST',
        url: moderationRoutes.report.path,
        headers,
        payload: { ...target, version: 1, ruleId },
      });
    expect((await submit('spam')).statusCode).toBe(400);
    expect((await submit(retired.id)).statusCode).toBe(400);
    const report = await submit(active.id);
    expect(report.statusCode).toBe(200);
    const [row] = await db.execute<{
      case_id: string;
      rule_id: string;
      note: string | null;
    }>(sql`
      SELECT case_id, rule_id, note FROM reports WHERE id = ${report.json().id}`);
    expect(row).toMatchObject({ rule_id: active.id, note: null });
    const { case_id: caseId } = row!;
    expect((await rules({ caseId })).json()).toEqual({ items: [active] });
    const path = (route: { path: string }) =>
      route.path.replace(':caseId', caseId);
    expect(
      (
        await app.server.inject({
          method: 'POST',
          url: path(moderationRoutes.claim),
          headers,
        })
      ).statusCode,
    ).toBe(200);
    const operationId = randomUUID();
    const warn = (ruleId: string) =>
      app.server.inject({
        method: 'POST',
        url: path(moderationRoutes.action),
        headers,
        payload: { operationId, kind: 'warn', ruleId },
      });
    expect((await warn(retired.id)).statusCode).toBe(400);
    expect((await warn(active.id)).statusCode).toBe(200);
    expect((await warn(active.id)).statusCode).toBe(200);
    const history = await app.server.inject({
      url: path(moderationRoutes.history),
      headers,
    });
    expect(history.json()).toMatchObject({
      actions: [{ rule: active.title, ruleId: active.id, reason: '' }],
    });
  } finally {
    await app.close();
    settings.stop();
  }
});
