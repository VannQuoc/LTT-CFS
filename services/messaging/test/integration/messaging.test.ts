import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { messagingSubjects, settingsRegistry } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it, vi } from 'vitest';
import { ReceiptBuffer } from '../../src/application/receipt-buffer.js';
import { MessagingStore } from '../../src/infrastructure/store.js';
import { realtimeChanges } from '../../src/infrastructure/realtime.js';
import {
  eraseMessagingUser,
  messagingExport,
} from '../../src/infrastructure/privacy.js';

let db: ServiceDatabase;
beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const pg = await startPostgres();
    cleanup.defer(async () => {
      await pg.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
      maxConnections: 8,
      maxWaiting: 32,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    await db.execute(
      sql.raw(
        await readFile(
          new URL(
            '../../src/db/migrations/0000_messaging.sql',
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    );
    await db.execute(
      sql.raw(
        await readFile(
          new URL(
            '../../src/db/migrations/0001_realtime_pts.sql',
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    );
    await db.execute(
      sql.raw(
        await readFile(
          new URL(
            '../../src/db/migrations/0002_view_once.sql',
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    );
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

function fixture(profiles?: ConstructorParameters<typeof MessagingStore>[7]) {
  const actors = { alice: randomUUID(), bob: randomUUID(), cam: randomUUID() };
  const mode = { blocked: false, friends: true, allow: true };
  const reserve = vi.fn(async () => true);
  let now = 0;
  const advance = () => {
    now += 1500;
  };
  const store = new MessagingStore(
    db,
    () => ({
      ...settingsRegistry['messaging.conversation.limits'].default,
      maxLength: 4000,
      recallMinutes: 15,
      receiptMs: 1500,
      receiptCapacity: 100,
      once: {
        enabled: true,
        days: 7,
        reportHours: 24,
        retrySeconds: 60,
        graceMinutes: 60,
      },
    }),
    async (_, users) =>
      users.map((userId) => ({
        userId,
        eligible: true,
        blocked: mode.blocked,
        friends: mode.friends,
      })),
    async () => mode.allow,
    reserve,
    async () => 'https://media.example.test/private',
    new ReceiptBuffer(() => now),
    profiles,
  );
  const direct = () =>
    store.create(actors.alice, { type: 'direct', userId: actors.bob });
  const text = (value: string, clientMessageId = randomUUID()) =>
    ({ kind: 'text', text: value, clientMessageId }) as const;
  return { ...actors, mode, reserve, store, direct, text, advance };
}

it('mở chat từ accountId và chỉ gắn hồ sơ vào đúng hội thoại', async () => {
  const accountId = randomUUID();
  const profile = {
    accountId,
    handle: 'bob',
    displayName: 'Bob',
    avatarMediaId: null,
  };
  let target = '';
  let outsider = '';
  const roster = vi.fn(async (_actor: string, userIds: string[]) =>
    userIds.includes(target)
      ? [
          { userId: target, profile },
          { userId: outsider, profile },
        ]
      : [],
  );
  const { alice, bob, cam, store } = fixture({
    resolve: async (_actor, accounts) =>
      accounts.includes(accountId) ? [target] : [],
    roster,
  });
  target = bob;
  outsider = cam;
  const { id } = await store.create(alice, { type: 'direct', accountId });
  const direct = await store.detail(alice, id);
  expect(direct.peer).toEqual(profile);
  expect(direct.participants).toEqual({ [bob]: profile });
  await store.create(alice, {
    type: 'group',
    title: 'Nhóm',
    accountIds: [accountId],
  });
  roster.mockClear();
  const page = await store.list(alice, 10, undefined, false);
  expect(page.items.find(({ type }) => type === 'group')?.members).toEqual([
    profile,
  ]);
  expect(roster).toHaveBeenCalledExactlyOnceWith(
    alice,
    expect.arrayContaining([alice, bob]),
  );
  roster.mockRejectedValueOnce(new Error('Community chưa sẵn sàng.'));
  expect((await store.detail(alice, id)).participants).toBeUndefined();
  await expect(store.detail(cam, direct.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await expect(
    store.create(alice, { type: 'direct', accountId: randomUUID() }),
  ).rejects.toMatchObject({ code: 'p1.forbidden' });
});

it('ảnh xem một lần chỉ mở trên phiên đầu tiên và giữ bản đang làm bằng chứng', async () => {
  const { store, alice, bob, direct, mode } = fixture();
  const { id } = await direct();
  const image = await store.send(alice, id, {
    kind: 'image',
    mediaId: randomUUID(),
    viewOnce: true,
    clientMessageId: randomUUID(),
  });
  expect(image).toMatchObject({ viewOnce: true, mediaId: null });
  const session = randomUUID();
  await expect(store.image(bob, id, image.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await expect(
    store.openOnce(alice, session, id, image.id),
  ).rejects.toMatchObject({ code: 'p1.not_found' });
  mode.blocked = true;
  await expect(
    store.openOnce(bob, session, id, image.id),
  ).rejects.toMatchObject({ code: 'p1.forbidden' });
  mode.blocked = false;
  const results = await Promise.allSettled([
    store.openOnce(bob, session, id, image.id),
    store.openOnce(bob, randomUUID(), id, image.id),
  ]);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
    1,
  );
  const [lease] = await db.execute<{ session: string }>(
    sql`SELECT view_once_session_id AS session FROM messages WHERE id = ${image.id}`,
  );
  expect(
    await store.openOnce(bob, lease!.session, id, image.id),
  ).toHaveProperty('url');
  await db.execute(sql`UPDATE messages SET view_once_expires_at = now() - interval '90 minutes',
    view_once_delete_at = now() - interval '30 minutes' WHERE id = ${image.id}`);
  await expect(
    store.openOnce(bob, lease!.session, id, image.id),
  ).rejects.toMatchObject({ code: 'p1.not_found' });
  expect((await store.messages(bob, id, 10)).items).toMatchObject([
    { viewOnceState: 'expired', mediaId: null, text: null },
  ]);
  const caseId = randomUUID();
  await db.execute(
    sql`INSERT INTO message_evidence_holds VALUES (${caseId}, ${image.id})`,
  );
  await store.purgeOnce(10);
  expect(
    await db.execute(sql`SELECT 1 FROM messages WHERE id = ${image.id}`),
  ).toHaveLength(1);
  await db.execute(
    sql`DELETE FROM message_evidence_holds WHERE case_id = ${caseId}`,
  );
  await store.purgeOnce(10);
  expect(
    await db.execute(sql`SELECT 1 FROM messages WHERE id = ${image.id}`),
  ).toEqual([]);
});

it('cấp seq liên tục khi gửi đồng thời và trả cùng bản ghi khi gửi lại', async () => {
  const { store, alice, direct, text } = fixture();
  const [{ id }, parallel] = await Promise.all([direct(), direct()]);
  expect(parallel.id).toBe(id);
  const repeated = text('Nội dung riêng');
  const items = await Promise.all(
    [repeated, repeated, text('hai'), text('ba'), text('bốn')].map((input) =>
      store.send(alice, id, input),
    ),
  );
  expect(items[0]).toEqual(items[1]);
  expect([...new Set(items.map(({ seq }) => seq))].sort()).toEqual([
    1, 2, 3, 4,
  ]);
  expect((await store.messages(alice, id, 2)).nextSeq).toBe(3);
  const events = await db.execute(sql`SELECT envelope FROM outbox
    WHERE envelope->>'entity_id' = ${id} AND subject = ${messagingSubjects.sent}`);
  expect(events).toHaveLength(4);
  expect(JSON.stringify(events)).not.toContain('Nội dung riêng');
});

it('đồng bộ pts theo từng người qua nhiều trang và yêu cầu tải lại khi mất lịch sử', async () => {
  const { store, alice, bob, cam, direct, text } = fixture();
  const { id } = await direct();
  await Promise.all(
    Array.from({ length: 5 }, (_, index) =>
      store.send(alice, id, text(`riêng ${index}`)),
    ),
  );
  const first = await realtimeChanges(db, bob, 0, 2);
  expect(first).toMatchObject({ pts: 2, more: true, reset: false });
  const next = await realtimeChanges(db, bob, first.pts, 10);
  const frames = [...first.items, ...next.items];
  expect(frames.map(({ pts }) => pts)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(
    frames.filter(({ type }) => type === 'msg.new').map(({ seq }) => seq),
  ).toEqual([1, 2, 3, 4, 5]);
  expect(JSON.stringify(frames)).not.toContain('riêng');
  expect(await realtimeChanges(db, cam, 0, 10)).toMatchObject({
    items: [],
    pts: 0,
  });
  await db.execute(
    sql`DELETE FROM messaging_user_events WHERE user_id = ${bob} AND pts = 3`,
  );
  expect(await realtimeChanges(db, bob, first.pts, 10)).toEqual({
    items: [],
    pts: 6,
    reset: true,
    more: false,
  });
});

it('áp dụng quyền riêng tư, chặn hai chiều và giới hạn hộp yêu cầu', async () => {
  const { store, alice, bob, cam, mode, direct, text } = fixture();
  mode.friends = false;
  mode.allow = false;
  await expect(direct()).rejects.toMatchObject({ code: 'p1.forbidden' });
  mode.allow = true;
  const { id } = await direct();
  expect((await store.list(bob, 10, undefined, false)).items[0]?.state).toBe(
    'incoming',
  );
  await store.send(alice, id, text('xin chào'));
  await expect(store.send(alice, id, text('tiếp'))).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await expect(store.decision(cam, id, true)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await store.decision(bob, id, true);
  await store.send(bob, id, text('đồng ý'));
  mode.blocked = true;
  await expect(store.send(alice, id, text('đã chặn'))).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
});

it('chỉ người gửi thu hồi trong hạn, và cấp ảnh qua tham chiếu đã giữ', async () => {
  const { store, alice, bob, cam, direct, text, reserve } = fixture();
  const { id } = await direct();
  const mediaId = randomUUID();
  const input = {
    kind: 'image',
    mediaId,
    clientMessageId: randomUUID(),
  } as const;
  const photo = await store.send(alice, id, input);
  await store.send(alice, id, input);
  expect(reserve).toHaveBeenCalledExactlyOnceWith(alice, photo.id, mediaId);
  await expect(store.image(cam, id, photo.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  expect((await store.image(bob, id, photo.id)).url).toContain('private');
  await expect(store.recall(bob, id, photo.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  expect(await store.recall(alice, id, photo.id)).toMatchObject({
    kind: 'recalled',
    mediaId: null,
  });
  await expect(store.image(bob, id, photo.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  const old = await store.send(alice, id, text('cũ'));
  await db.execute(
    sql`UPDATE messages SET created_at = now() - interval '16 minutes' WHERE id = ${old.id}`,
  );
  await expect(store.recall(alice, id, old.id)).rejects.toMatchObject({
    code: 'p1.conflict',
  });
});

it('gộp biên nhận theo trị lớn nhất, cập nhật chưa đọc và tôn trọng tắt tiếng', async () => {
  const { store, alice, bob, direct, text, advance } = fixture();
  const { id } = await direct();
  await store.send(alice, id, text('một'));
  const second = await store.send(alice, id, text('hai'));
  expect(await store.notificationRecipients(second.id)).toEqual({
    userIds: [bob],
  });
  await store.preferences(bob, id, {
    mutedUntil: new Date(Date.now() + 60_000).toISOString(),
    archived: true,
  });
  expect(await store.notificationRecipients(second.id)).toEqual({
    userIds: [],
  });
  await Promise.all([
    store.receipt(bob, id, { delivered: 1 }),
    store.receipt(bob, id, { seen: 2 }),
  ]);
  await store.receipt(bob, id, { seen: 1 });
  expect(await store.flushReceipts(100)).toBe(0);
  expect((await store.list(bob, 10, undefined, true)).items[0]?.unread).toBe(2);
  expect((await store.receipts(alice, id)).items).toContainEqual({
    userId: bob,
    seen: 0,
    delivered: 0,
  });
  advance();
  await Promise.all([store.flushReceipts(100), store.flushReceipts(100)]);
  expect((await store.list(bob, 10, undefined, true)).items[0]?.unread).toBe(0);
  expect((await store.receipts(alice, id)).items).toContainEqual({
    userId: bob,
    seen: 2,
    delivered: 2,
  });
  expect(
    await db.execute(sql`SELECT event_id FROM outbox WHERE subject = ${messagingSubjects.receipt}
    AND envelope->>'entity_id' = ${id}`),
  ).toHaveLength(1);
});

it('chặn đọc sau lúc rời nhóm, chỉ xuất tin của mình và ẩn danh người gửi đã xoá', async () => {
  const { store, alice, bob, cam, text } = fixture();
  const { id } = await store.create(alice, {
    type: 'group',
    title: 'Nhóm thử',
    userIds: [bob, cam],
  });
  await store.send(alice, id, text('giữ cho bạn chat'));
  await store.send(bob, id, text('tin của Bob'));
  expect(await db.execute(messagingExport(alice).messages)).toEqual([
    expect.objectContaining({ body: 'giữ cho bạn chat' }),
  ]);
  await store.leave(cam, id);
  await store.send(bob, id, text('sau khi rời'));
  expect(
    (await store.messages(cam, id, 10)).items.map((item) => item.seq),
  ).toEqual([2, 1]);
  const event = {
    event_id: randomUUID(),
    entity_id: alice,
    version: 1,
    payload: { userId: alice },
  };
  await eraseMessagingUser(db, event);
  await eraseMessagingUser(db, event);
  expect(await db.execute(messagingExport(alice).messages)).toEqual([]);
  expect((await store.messages(bob, id, 10)).items.at(-1)).toMatchObject({
    senderId: null,
    text: 'giữ cho bạn chat',
  });
  await expect(store.messages(alice, id, 10)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
});
