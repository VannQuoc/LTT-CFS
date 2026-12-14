import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SessionHub } from '../src/session-hub.js';
import type { Socket } from '../src/session-hub.js';
import { createTickets } from '../src/tickets.js';

function client() {
  const frames: unknown[] = [];
  const codes: number[] = [];
  let buffered = 0;
  let blocked = false;
  const socket: Socket = {
    send: (value) => {
      frames.push(JSON.parse(value));
      return blocked ? 2 : 1;
    },
    buffered: () => buffered,
    close: (code) => {
      codes.push(code);
    },
    ping: () => undefined,
  };
  return {
    socket,
    frames,
    codes,
    slow: (bytes: number) => {
      buffered = bytes;
    },
    drop: () => {
      blocked = true;
    },
  };
}

function fixture() {
  let now = 1_000;
  const userId = randomUUID();
  const sessionId = randomUUID();
  let revoked = false;
  const tickets = new Map<string, string>();
  const issue = createTickets(
    {
      async save(key, value) {
        tickets.set(key, value);
        return true;
      },
      async take(key) {
        const value = tickets.get(key);
        tickets.delete(key);
        return value ?? null;
      },
    },
    async () => revoked,
    () => now,
  );
  const limits = {
    authMs: 500,
    warnMs: 200,
    graceMs: 300,
    leaseMs: 6000,
    heartbeatMs: 2500,
    frames: 20,
    frameBytes: 16_384,
    perSocketBytes: 1024,
    totalBytes: 1600,
    perIp: 10,
    connections: 30_000,
    subscriptions: 5,
    presenceAuthorizationMs: 500,
    typingMs: 600,
    typingIntervalMs: 300,
  };
  const presenceCalls: string[][] = [];
  const hub = new SessionHub(
    () => limits,
    {
      consume: issue.consume,
      async online() {},
      offline() {},
      async presence(_user, ids) {
        presenceCalls.push(ids);
        return ids;
      },
      async watch() {
        return true;
      },
      async typing() {},
    },
    () => now,
  );
  return {
    hub,
    userId,
    sessionId,
    presenceCalls,
    next: (after: number) => {
      now += after;
    },
    revoke: () => {
      revoked = true;
      hub.revoke(sessionId);
    },
    ticket: async (expiresAt = now + 1000, id = sessionId) =>
      (await issue.issue({ userId, sessionId: id, expiresAt }, 250))!.ticket,
    open: (socket: Socket, ip = '127.0.0.1') =>
      hub.open(socket, ip, randomUUID()),
    send: (socket: Socket, payload: object) =>
      hub.frame(socket, Buffer.from(JSON.stringify(payload))),
  };
}

describe('phiên Realtime', () => {
  it('dùng vé một lần, từ chối vé hết hạn và ngắt phiên bị thu hồi', async () => {
    const f = fixture();
    const first = client(),
      repeat = client(),
      stale = client(),
      revoked = client();
    for (const c of [first, repeat, stale, revoked]) f.open(c.socket);
    const auth = (c: ReturnType<typeof client>, ticket: string) =>
      f.send(c.socket, { t: 'auth', d: { ticket } });
    const ticket = await f.ticket();
    await auth(first, ticket);
    expect(first.frames).toMatchObject([{ t: 'auth.ok' }]);
    await auth(repeat, ticket);
    expect(repeat.codes).toEqual([4401]);
    const expired = await f.ticket();
    f.next(251);
    await auth(stale, expired);
    expect(stale.codes).toEqual([4401]);
    const after = await f.ticket();
    f.revoke();
    expect(first.codes).toEqual([4403]);
    await auth(revoked, after);
    expect(revoked.codes).toEqual([4401]);
  });

  it('báo hết hạn và ngăn dùng vé của phiên khác để xác thực lại', async () => {
    const f = fixture();
    const c = client(),
      idle = client();
    f.open(c.socket);
    f.open(idle.socket);
    await f.send(c.socket, { t: 'auth', d: { ticket: await f.ticket() } });
    f.next(801);
    await f.hub.tick();
    expect(idle.codes).toEqual([4401]);
    f.next(200);
    await f.hub.tick();
    expect(c.frames).toMatchObject([
      { t: 'auth.ok' },
      { t: 'auth.expiring' },
      { t: 'auth.required' },
    ]);
    await f.send(c.socket, {
      t: 'auth',
      d: { ticket: await f.ticket(undefined, randomUUID()) },
    });
    expect(c.codes).toEqual([4403]);
  });

  it('đóng kết nối nghẽn và từ chối frame chứa dữ liệu ngoài hợp đồng', async () => {
    const f = fixture();
    const c = client(),
      slow = client();
    for (const target of [c, slow]) {
      f.open(target.socket);
      await f.send(target.socket, {
        t: 'auth',
        d: { ticket: await f.ticket() },
      });
    }
    const update = {
      pts: 3,
      type: 'msg.new',
      conversationId: randomUUID(),
      messageId: randomUUID(),
      seq: 4,
    };
    f.hub.deliver(f.userId, {
      ...update,
      text: 'nội dung',
      anonymousAuthor: randomUUID(),
    });
    expect(c.frames).toHaveLength(1);
    slow.drop();
    f.hub.deliver(f.userId, update);
    expect(slow.codes).toEqual([1013]);
    expect(c.frames[1]).toEqual({
      t: 'msg.new',
      pts: 3,
      d: expect.objectContaining({ seq: 4 }),
    });
    c.slow(1023);
    f.hub.deliver(f.userId, update);
    expect(c.codes).toEqual([1013]);
  });

  it('gộp các chuyển trạng thái và không gửi lại ảnh chụp giống nhau', async () => {
    const f = fixture();
    const c = client();
    f.open(c.socket);
    await f.send(c.socket, { t: 'auth', d: { ticket: await f.ticket() } });
    const ids = [randomUUID(), randomUUID()];
    await f.send(c.socket, {
      t: 'presence.subscribe',
      d: { userIds: [...ids, ids[0]] },
    });
    const online = new Map(ids.map((id) => [id, true]));
    await f.hub.presence(online);
    await f.hub.presence(online);
    expect(c.frames).toHaveLength(2);
    expect(c.frames[1]).toEqual({
      t: 'presence',
      d: { items: ids.map((userId) => ({ userId, online: true })) },
    });
    online.set(ids[0]!, false);
    await f.hub.presence(online);
    expect(c.frames[2]).toEqual({
      t: 'presence',
      d: { items: [{ userId: ids[0], online: false }] },
    });
    expect(f.presenceCalls).toHaveLength(3);
  });

  it('đóng kết nối có hàng đợi lớn nhất khi vượt ngân sách tiến trình', async () => {
    const f = fixture();
    const first = client(),
      second = client();
    for (const c of [first, second]) {
      f.open(c.socket);
      await f.send(c.socket, { t: 'auth', d: { ticket: await f.ticket() } });
    }
    first.slow(900);
    f.hub.drain(first.socket);
    second.slow(800);
    await f.send(second.socket, { t: 'ping' });
    expect(first.codes).toEqual([1013]);
    expect(second.codes).toEqual([]);
  });

  it('giữ chi phí heap cho phiên nhàn dưới 10 KiB mỗi kết nối', () => {
    const f = fixture();
    const count = 10_000;
    const before = process.memoryUsage().heapUsed;
    for (let index = 0; index < count; index++)
      f.open(client().socket, `test-${index}`);
    expect((process.memoryUsage().heapUsed - before) / count).toBeLessThan(
      10 * 1024,
    );
    f.hub.closeAll();
  });
});
