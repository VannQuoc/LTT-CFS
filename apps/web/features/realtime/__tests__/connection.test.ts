import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeConnection } from '../connection';

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 0;
  sent: unknown[] = [];
  listeners = new Map<string, ((event: unknown) => void)[]>();
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string, event: unknown = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  open() {
    this.readyState = 1;
    this.emit('open');
  }
  frame(data: object) {
    this.emit('message', { data: JSON.stringify(data) });
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000) {
    this.readyState = 3;
    this.emit('close', { code });
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const client = {
    ticket: vi.fn(async () => ({ ticket: 't'.repeat(43), expiresAt: '' })),
    sync: vi.fn(async (since: number) => ({
      items: [],
      pts: since || 20,
      more: false,
      reset: since === 0,
    })),
  };
  const connection = new RealtimeConnection(client, () => 'ws://x/ws');
  const updates: number[] = [];
  connection.on('update', (update) => updates.push(update.pts));
  return { client, connection, updates };
}

describe('RealtimeConnection', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('xác thực bằng vé, lấy mốc pts rồi áp dụng theo thứ tự', async () => {
    const { client, connection, updates } = setup();
    connection.start();
    const socket = FakeSocket.last;
    socket.open();
    await flush();
    expect(socket.sent[0]).toEqual({
      t: 'auth',
      d: { ticket: 't'.repeat(43) },
    });
    socket.frame({ t: 'auth.ok', d: {} });
    await flush();
    expect(connection.status).toBe('live');
    expect(client.sync).toHaveBeenCalledWith(0);
    const update = { conversationId: 'c1', messageId: 'm', seq: 1 };
    socket.frame({ t: 'msg.new', pts: 21, d: update });
    socket.frame({ t: 'msg.new', pts: 21, d: update });
    await flush();
    expect(updates).toEqual([21]);
  });

  it('có khoảng trống pts thì gọi đồng bộ từ mốc đã áp dụng', async () => {
    const { client, connection } = setup();
    connection.start();
    const socket = FakeSocket.last;
    socket.open();
    await flush();
    socket.frame({ t: 'auth.ok', d: {} });
    await flush();
    socket.frame({ t: 'receipt', pts: 25, d: { conversationId: 'c1' } });
    await flush();
    expect(client.sync).toHaveBeenLastCalledWith(20);
  });

  it('mất kết nối thì kết nối lại, phiên bị thu hồi thì dừng', async () => {
    vi.useFakeTimers();
    const { connection } = setup();
    connection.start();
    const first = FakeSocket.last;
    first.close(1013);
    expect(connection.status).toBe('offline');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(FakeSocket.last).not.toBe(first);
    const second = FakeSocket.last;
    second.close(4403);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.last).toBe(second);
    connection.stop();
  });

  it('auth.expiring thì xin vé mới và gửi lại auth', async () => {
    const { client, connection } = setup();
    connection.start();
    const socket = FakeSocket.last;
    socket.open();
    await flush();
    socket.frame({ t: 'auth.ok', d: {} });
    socket.frame({ t: 'auth.expiring' });
    await flush();
    expect(client.ticket).toHaveBeenCalledTimes(2);
    expect(
      socket.sent.filter((frame) => (frame as { t: string }).t === 'auth'),
    ).toHaveLength(2);
  });
});
