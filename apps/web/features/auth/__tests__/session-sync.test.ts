import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthClient } from '../api/auth-client';
import type { Access, AuthResult } from '../api/auth-client';
import { failureMessage } from '../model/messages';
import { clearSession, getSession, setSession } from '../model/session';
import { createSessionSync, refreshMarginMs } from '../model/session-sync';

const access: Access = { accessToken: 'tok-moi', expiresInSeconds: 600 };

function succeed() {
  return vi.fn(async (): Promise<AuthResult<Access>> => ({
    ok: true,
    value: access,
  }));
}

/** Kênh giả giống BroadcastChannel thật: gửi cho các tab khác, không gửi cho chính mình. */
function bus() {
  const members = new Set<FakeChannel>();
  class FakeChannel {
    listeners: ((event: MessageEvent) => void)[] = [];
    constructor() {
      members.add(this);
    }
    postMessage(data: unknown) {
      for (const member of members) {
        if (member === this) continue;
        for (const listener of member.listeners) {
          listener({ data } as MessageEvent);
        }
      }
    }
    addEventListener(
      _type: 'message',
      listener: (event: MessageEvent) => void,
    ) {
      this.listeners.push(listener);
    }
    close() {
      members.delete(this);
    }
  }
  return FakeChannel;
}

/** Khoá giả: các callback cùng tên chạy lần lượt như navigator.locks. */
function fakeLocks() {
  let tail: Promise<unknown> = Promise.resolve();
  const names: string[] = [];
  const request = (name: string, callback: () => Promise<unknown>) => {
    names.push(name);
    const run = tail.then(callback);
    tail = run.catch(() => undefined);
    return run;
  };
  return { names, request: request as unknown as LockManager['request'] };
}

afterEach(() => clearSession());

describe('đồng bộ phiên giữa các tab', () => {
  it('làm mới, lưu token và báo sang tab khác', async () => {
    const Channel = bus();
    const other = new Channel();
    const received: unknown[] = [];
    other.addEventListener('message', (event) => received.push(event.data));
    const sync = createSessionSync({
      refresh: succeed(),
      channel: new Channel(),
      now: () => 1_000,
    });

    await expect(sync.refresh()).resolves.toBe('signed-in');
    expect(getSession()).toEqual({
      accessToken: 'tok-moi',
      expiresAt: 601_000,
    });
    expect(received).toEqual([
      { type: 'session', accessToken: 'tok-moi', expiresAt: 601_000 },
    ]);
  });

  it('gọi refresh nhiều lần cùng lúc trong một tab chỉ gửi một request', async () => {
    const refresh = succeed();
    const sync = createSessionSync({ refresh });
    await Promise.all([sync.refresh(), sync.refresh(), sync.refresh()]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('tab chờ khoá không refresh lại khi tab trước vừa làm mới xong', async () => {
    const Channel = bus();
    const locks = fakeLocks();
    const refreshA = succeed();
    const refreshB = succeed();
    const tabA = createSessionSync({
      refresh: refreshA,
      locks,
      channel: new Channel(),
      now: () => 10,
    });
    const tabB = createSessionSync({
      refresh: refreshB,
      locks,
      channel: new Channel(),
      now: () => 10,
    });

    await Promise.all([tabA.refresh(), tabB.refresh()]);
    expect(locks.names).toEqual(['ltt-auth-refresh', 'ltt-auth-refresh']);
    expect(refreshA).toHaveBeenCalledTimes(1);
    expect(refreshB).not.toHaveBeenCalled();
  });

  it('token còn ít hơn khoảng đệm thì vẫn làm mới', async () => {
    setSession('tok-cu', refreshMarginMs / 1000, 0);
    const refresh = succeed();
    const sync = createSessionSync({ refresh, now: () => 1 });
    await sync.refresh();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(getSession()?.accessToken).toBe('tok-moi');
  });

  it('cookie không còn hợp lệ thì xoá phiên ở mọi tab', async () => {
    const Channel = bus();
    const other = new Channel();
    const received: unknown[] = [];
    other.addEventListener('message', (event) => received.push(event.data));
    setSession('tok-cu', 1, 0);
    const sync = createSessionSync({
      refresh: async () => ({
        ok: false,
        failure: { code: 'identity.invalid_session' },
      }),
      channel: new Channel(),
      now: () => 0,
    });
    await expect(sync.refresh()).resolves.toBe('signed-out');
    expect(getSession()).toBeNull();
    expect(received).toEqual([{ type: 'signed-out' }]);
  });

  it('mất mạng thì giữ phiên, không đăng xuất', async () => {
    setSession('tok-cu', 1, 0);
    const sync = createSessionSync({
      refresh: async () => ({ ok: false, failure: { code: 'network' } }),
      now: () => 0,
    });
    await expect(sync.refresh()).resolves.toBe('offline');
    expect(getSession()?.accessToken).toBe('tok-cu');
  });

  it('nhận token và lệnh đăng xuất từ tab khác', () => {
    const Channel = bus();
    const sender = new Channel();
    createSessionSync({
      refresh: succeed(),
      channel: new Channel(),
      now: () => 0,
    });
    sender.postMessage({
      type: 'session',
      accessToken: 'tu-tab-khac',
      expiresAt: 5_000,
    });
    expect(getSession()).toEqual({
      accessToken: 'tu-tab-khac',
      expiresAt: 5_000,
    });
    sender.postMessage({ type: 'signed-out' });
    expect(getSession()).toBeNull();
  });
});

describe('client phiên và thiết bị', () => {
  const sessionId = '0b4f7a52-2f5e-4c43-9f0e-3a1d2b6c7d8e';

  it('refresh gửi cookie tới /api/v1/auth/refresh, không có body', async () => {
    const request = vi.fn<typeof fetch>(async () => Response.json(access));
    const result = await createAuthClient(request).refresh();
    expect(result).toEqual({ ok: true, value: access });
    expect(request).toHaveBeenCalledWith(
      '/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      }),
    );
    expect(request.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it('liệt kê thiết bị bằng access token và cursor', async () => {
    const page = {
      items: [
        {
          sessionId,
          device: 'Chrome trên Windows',
          createdAt: '2026-12-02T10:00:00.000Z',
          expiresAt: '2027-01-01T10:00:00.000Z',
          current: true,
        },
      ],
      nextCursor: null,
    };
    const request = vi.fn(async () => Response.json(page));
    const result = await createAuthClient(request).listSessions('tok', 'c1');
    expect(result).toEqual({ ok: true, value: page });
    expect(request).toHaveBeenCalledWith(
      '/api/v1/auth/sessions?cursor=c1',
      expect.objectContaining({ headers: { authorization: 'Bearer tok' } }),
    );
  });

  it('đăng xuất từ xa bằng DELETE và đọc lỗi phiên không còn', async () => {
    const ok = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(
      createAuthClient(ok).revokeSession('tok', sessionId),
    ).resolves.toEqual({ ok: true, value: null });
    expect(ok).toHaveBeenCalledWith(
      `/api/v1/auth/sessions/${sessionId}`,
      expect.objectContaining({ method: 'DELETE' }),
    );

    const missing = vi.fn(async () =>
      Response.json(
        {
          type: 'about:blank',
          title: 'Session not found',
          status: 404,
          code: 'identity.session_not_found',
        },
        { status: 404 },
      ),
    );
    const result = await createAuthClient(missing).revokeSession(
      'tok',
      sessionId,
    );
    expect(result).toEqual({
      ok: false,
      failure: { code: 'identity.session_not_found' },
    });
    if (!result.ok) {
      expect(failureMessage(result.failure)).toBe(
        'Thiết bị này đã đăng xuất từ trước.',
      );
    }
  });
});
