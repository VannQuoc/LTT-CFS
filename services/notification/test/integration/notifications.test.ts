import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import {
  activityEvent,
  contentActivitySubjects,
  campusContributionSubjects,
  erasureCompletionSubjects,
  moderationCaseClosed,
  notificationRoutes,
  realtimeOfflineSubject,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createEventPublisher,
  createLogger,
  createNatsConnector,
  createServiceApp,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import { portOf, startNats, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it, vi } from 'vitest';
import { registerNotificationRoutes } from '../../src/http/routes.js';
import { NotificationTypeRegistry } from '../../src/domain/notification-types.js';
import { CaseOutcome } from '../../src/infrastructure/case-outcome.js';
import { OfflineMessage } from '../../src/infrastructure/offline-message.js';
import { consumeNotifications } from '../../src/infrastructure/consume.js';
import {
  consumerName,
  PgNotifications,
} from '../../src/infrastructure/pg-notifications.js';
import { consumeActivity } from '../../src/infrastructure/activity.js';
import {
  activityConsumerName,
  PgActivity,
} from '../../src/infrastructure/pg-activity.js';
import { PgPush } from '../../src/infrastructure/pg-push.js';
import { PgEmailQueue } from '../../src/infrastructure/pg-email.js';

let db: ServiceDatabase;
let store: PgNotifications;

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const pg = await startPostgres();
    cleanup.defer(async () => {
      await pg.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
      maxConnections: 4,
      maxWaiting: 8,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    for (const file of (await readdir(migrations))
      .filter((file) => file.endsWith('.sql'))
      .sort()) {
      await db.execute(
        sql.raw(await readFile(new URL(file, migrations), 'utf8')),
      );
    }
    store = new PgNotifications(db);
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

const item = (
  recipientId = randomUUID(),
  objectId = randomUUID(),
  at = Date.now(),
) => ({
  recipientId,
  objectId,
  outcome: 'violation' as const,
  occurredAt: new Date(at).toISOString(),
});
const add = (notice: ReturnType<typeof item>, event = randomUUID()) =>
  store.add('case_outcome', event, [notice], 60, true);

it('tín hiệu ngoại tuyến tạo một thông báo push có định danh hội thoại và bỏ email', async () => {
  const recipientId = randomUUID();
  const conversationId = randomUUID();
  const event = {
    event_id: randomUUID(),
    entity_id: conversationId,
    version: 1,
    payload: { recipientId, conversationId, messageId: randomUUID() },
  };
  const loadReports = vi.fn(async () => ({ reports: [] }));
  const consume = consumeNotifications(
    store,
    new NotificationTypeRegistry([new OfflineMessage()]),
    loadReports,
    async () => true,
    () => 60,
    true,
  );
  await consume(event, `evt.${realtimeOfflineSubject}`);
  await consume(event, `evt.${realtimeOfflineSubject}`);
  const listing = await store.list(recipientId, undefined, 10);
  expect(listing.items).toMatchObject([
    { type: 'message', outcome: null, count: 1, objectId: conversationId },
  ]);
  expect(loadReports).not.toHaveBeenCalled();
  expect(
    await db.execute(
      sql`SELECT 1 FROM notification_email_queue WHERE recipient = ${recipientId}`,
    ),
  ).toEqual([]);
});

it('hàng đợi email chỉ giữ mã, xử lý một lần và không giữ địa chỉ hay dữ liệu tác giả', async () => {
  const notice = item();
  const event = randomUUID();
  await add(notice, event);
  await add(notice, event);
  const rows = await db.execute<{ id: string }>(sql`
    SELECT id FROM notification_email_queue WHERE recipient = ${notice.recipientId}
  `);
  expect(rows).toHaveLength(1);
  const id = rows[0]!.id;
  const queue = new PgEmailQueue(db);
  const dispatch = vi.fn(async () => undefined);
  await Promise.all([
    queue.process(id, 20, dispatch),
    queue.process(id, 20, dispatch),
  ]);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({
    id,
    recipient: notice.recipientId,
    type: 'case_outcome',
  });
  expect(
    await db.execute(
      sql`SELECT id FROM notification_email_queue WHERE id = ${id}`,
    ),
  ).toEqual([]);
});

it('gộp trong cửa sổ, bỏ phát lại/cũ, phân trang ổn định và đánh dấu theo chủ', async () => {
  const first = item();
  const event = randomUUID();
  const time = Date.parse(first.occurredAt);
  await add(first, event);
  await add(first, event);
  const {
    items: [original],
  } = await store.list(first.recipientId, undefined, 20);
  if (!original) throw new Error('Thiếu thông báo.');
  expect(await store.read(first.recipientId, original.id)).toEqual({
    count: 1,
  });
  await Promise.all([
    add(item(first.recipientId, first.objectId, time + 1000)),
    add(item(first.recipientId, first.objectId, time - 1000)),
  ]);
  const grouped = await store.list(first.recipientId, undefined, 20);
  expect(grouped.items).toEqual([
    expect.objectContaining({ id: original.id, count: 2, readAt: null }),
  ]);
  await add(item(first.recipientId, first.objectId, time + 3_600_000));
  const page = await store.list(first.recipientId, undefined, 1);
  expect(page.items).toHaveLength(1);
  expect(page.nextCursor).toBeTruthy();
  await expect(
    store.list(first.recipientId, page.nextCursor ?? undefined, 1),
  ).resolves.toEqual({
    items: grouped.items,
    nextCursor: null,
  });
  await expect(store.read(randomUUID(), original.id)).resolves.toEqual({
    count: 0,
  });
  await expect(store.unread(first.recipientId)).resolves.toEqual({ count: 2 });
  await expect(store.read(first.recipientId)).resolves.toEqual({ count: 2 });
  await expect(store.unread(first.recipientId)).resolves.toEqual({ count: 0 });
});

it('xoá dữ liệu và đăng ký theo người dùng, từ chối sự kiện đến muộn và xác nhận một lần', async () => {
  const notice = item();
  const userId = notice.recipientId;
  await add(notice);
  const push = new PgPush(db);
  const endpoint = 'https://push.example.test/' + randomUUID();
  expect(await push.subscribe(userId, endpoint, 2)).toEqual({ count: 1 });
  expect(await push.unsubscribe(randomUUID(), endpoint)).toEqual({ count: 0 });
  const event = {
    event_id: randomUUID(),
    entity_id: userId,
    version: 1,
    payload: { userId },
  };
  await Promise.all([
    store.erase(event),
    store.erase(event),
    add(item(userId)),
  ]);
  await add(item(userId));
  expect(await store.list(userId, undefined, 20)).toEqual({
    items: [],
    nextCursor: null,
  });
  expect(await push.subscribe(userId, endpoint, 2)).toEqual({ count: 0 });
  expect(
    await db.execute(
      sql`SELECT 1 FROM push_subscriptions WHERE user_id = ${userId}`,
    ),
  ).toEqual([]);
  expect(
    await db.execute(sql`
    SELECT envelope->'payload' AS payload FROM outbox
    WHERE subject = ${erasureCompletionSubjects.notification} AND envelope->>'entity_id' = ${userId}
  `),
  ).toEqual([{ payload: { userId } }]);
});

it('API ràng buộc người nhận với JWT, kể cả khi đoán được ID bản ghi', async () => {
  const notice = item();
  await add(notice);
  const {
    items: [row],
  } = await store.list(notice.recipientId, undefined, 1);
  if (!row) throw new Error('Thiếu thông báo.');
  const verifyAccess = vi.fn(async (token: string) => ({
    userId: token,
    sessionId: randomUUID(),
  }));
  const settings = new SettingsClient(
    { connect: async () => [] },
    { appEnv: 'dev', reader: 'notification' },
  );
  const app = await createServiceApp(
    {
      routes(server) {
        registerNotificationRoutes(
          server,
          store,
          settings,
          new PgPush(db),
          undefined,
          async (token) => (token === 'service' ? 'gateway' : undefined),
          verifyAccess,
        );
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const owner = {
      'x-service-token': 'service',
      authorization: 'Bearer ' + notice.recipientId,
    };
    const other = { ...owner, authorization: 'Bearer ' + randomUUID() };
    expect(
      (
        await app.server.inject({
          url: notificationRoutes.list.path,
          headers: {},
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.server.inject({
          url: notificationRoutes.list.path,
          headers: other,
        })
      ).json(),
    ).toEqual({ items: [], nextCursor: null });
    expect(
      (
        await app.server.inject({
          method: 'POST',
          url: notificationRoutes.readOne.path.replace(':id', row.id),
          headers: other,
        })
      ).json(),
    ).toEqual({ count: 0 });
    expect(
      (
        await app.server.inject({
          url: notificationRoutes.unread.path,
          headers: owner,
        })
      ).json(),
    ).toEqual({ count: 1 });
    const page = await app.server.inject({
      url: notificationRoutes.list.path,
      headers: owner,
    });
    expect(page.json()).toEqual({ items: [row], nextCursor: null });
    expect(page.body).not.toContain(notice.recipientId);
    expect(
      (
        await app.server.inject({
          method: 'POST',
          url: notificationRoutes.readAll.path,
          headers: owner,
        })
      ).json(),
    ).toEqual({ count: 1 });
  } finally {
    await app.close();
  }
});

it('JetStream giao kết quả đóng hồ sơ và bỏ qua sự kiện phát lại', async () => {
  await using cleanup = new AsyncDisposableStack();
  const nats = await startNats();
  cleanup.defer(async () => {
    await nats.stop();
  });
  const conn = await createNatsConnector({
    NATS_URL: `nats://${portOf(nats, 4222)}`,
    NATS_CREDS: undefined,
    STARTUP_TIMEOUT_MS: 5000,
  })(false);
  cleanup.defer(async () => {
    await conn.close();
  });
  const config = JSON.parse(
    await readFile(
      new URL(
        '../../../../ops/nats/consumers/notification-events.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as object;
  async function admin(subject: string, body: object) {
    const response = await conn.request(subject, JSON.stringify(body));
    expect(response.json()).not.toHaveProperty('error');
  }
  await admin('$JS.API.STREAM.CREATE.EVENTS', {
    name: 'EVENTS',
    subjects: ['evt.>'],
    storage: 'memory',
  });
  await admin('$JS.API.CONSUMER.CREATE.EVENTS.' + consumerName, {
    stream_name: 'EVENTS',
    config,
  });
  const activityConfig = JSON.parse(
    await readFile(
      new URL(
        '../../../../ops/nats/consumers/notification-activity.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as object;
  await admin('$JS.API.CONSUMER.CREATE.EVENTS.' + activityConsumerName, {
    stream_name: 'EVENTS',
    config: activityConfig,
  });
  const { recipientId, objectId, occurredAt } = item();
  const ignored = randomUUID();
  const registry = new NotificationTypeRegistry([new CaseOutcome()]);
  const controller = new AbortController();
  const handle = consumeNotifications(
    store,
    registry,
    async () => ({
      reports: [
        { recipientId, reportId: objectId },
        { recipientId: ignored, reportId: randomUUID() },
      ],
    }),
    async (userId) => userId !== ignored,
    () => 60,
    false,
  );
  const handled = vi.fn(handle);
  const worker = runDurableConsumer(conn, {
    signal: controller.signal,
    name: consumerName,
    timeout: 3000,
    maxDeliver: 3,
    retryMs: 20,
    failed: vi.fn(),
    handle: handled,
  });
  cleanup.defer(async () => {
    controller.abort();
    await worker;
  });
  const caseId = randomUUID();
  const event = {
    event_id: randomUUID(),
    entity_id: caseId,
    version: 2,
    payload: {
      caseId,
      closedAt: occurredAt,
      targetId: randomUUID(),
      targetType: 'post',
      outcome: 'violation',
    },
  };
  const publish = createEventPublisher(conn, 3000);
  await publish({ subject: moderationCaseClosed, envelope: event, trace: {} });
  await vi.waitFor(async () =>
    expect(await store.unread(recipientId)).toEqual({ count: 1 }),
  );
  await conn.request(`evt.${moderationCaseClosed}`, JSON.stringify(event));
  await vi.waitFor(() => expect(handled).toHaveBeenCalledTimes(2));
  expect(await store.unread(ignored)).toEqual({ count: 0 });
  expect((await store.list(recipientId, undefined, 10)).items).toEqual([
    expect.objectContaining({ objectId, count: 1, outcome: 'violation' }),
  ]);

  const mentioned = randomUUID();
  const postId = randomUUID();
  const ref = randomUUID();
  const loadContent = vi.fn(async () => ({
    notice: { recipientId: mentioned, objectId, postId },
  }));
  const handledActivity = vi.fn(
    consumeActivity(
      new PgActivity(db),
      {
        eligible: async () => false,
        loadContent,
        loadAppeal: async () => ({ notice: null }),
      },
      () => 60,
    ),
  );
  const activity = runDurableConsumer(conn, {
    signal: controller.signal,
    name: activityConsumerName,
    timeout: 3000,
    maxDeliver: 3,
    retryMs: 20,
    failed: vi.fn(),
    handle: handledActivity,
  });
  cleanup.defer(async () => {
    controller.abort();
    await activity;
  });
  const mention = activityEvent(
    randomUUID(),
    contentActivitySubjects.mention,
    { id: ref },
    occurredAt,
  );
  await publish(mention);
  await vi.waitFor(async () =>
    expect((await store.list(mentioned, undefined, 10, true)).items).toEqual([
      expect.objectContaining({ objectId, type: 'mention', count: 1 }),
    ]),
  );
  await conn.request(
    'evt.' + mention.subject,
    JSON.stringify(mention.envelope),
  );
  await vi.waitFor(() => expect(handledActivity).toHaveBeenCalledTimes(2));
  expect(loadContent).toHaveBeenLastCalledWith('mention', ref);
  const suggester = randomUUID();
  const placeId = randomUUID();
  const contributionId = randomUUID();
  const decision = {
    subject: campusContributionSubjects.approved,
    trace: {},
    envelope: {
      event_id: randomUUID(),
      entity_id: contributionId,
      version: 1,
      occurred_at: occurredAt,
      payload: { recipientId: suggester, contributionId, placeId },
    },
  };
  await publish(decision);
  await vi.waitFor(async () =>
    expect((await store.list(suggester, undefined, 10, true)).items).toEqual([
      expect.objectContaining({
        objectId: placeId,
        type: 'place_approved',
        count: 1,
      }),
    ]),
  );
  expect(await store.unread(ignored)).toEqual({ count: 0 });
  expect((await store.list(mentioned, undefined, 10, true)).items).toEqual([
    expect.objectContaining({ objectId, type: 'mention', count: 1 }),
  ]);
});
