import { reactionSummary } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { ReactionStore } from '../src/modules/reactions/application/reactions.js';
import { registerReactionRoutes } from '../src/modules/reactions/http/routes.js';

const actor = '01900000-0000-7000-8000-000000000011';
const id = '01900000-0000-7000-8000-000000000021';
const other = 'd6db6bd2-5d19-4b82-a123-092ae3028a14';
const base = '/internal/v1/content';
const url = `${base}/posts/${id}/reaction`;
const token = 'token-nguoi-dung';
const headers = {
  'x-service-token': 'gateway',
  authorization: 'Bearer ' + token,
};
const summary = {
  target: 'post',
  id,
  counts: { like: 1 },
  total: 1,
  mine: 'like',
} as const;

async function fixture() {
  let log = '';
  const store = {
    change: vi.fn<ReactionStore['change']>().mockResolvedValue(summary),
    list: vi.fn<ReactionStore['list']>().mockResolvedValue([summary]),
  };
  const app = await createServiceApp(
    {
      routes(server) {
        registerReactionRoutes(server, {
          store,
          limits: () => ({ kinds: ['like'], maxBatch: 1 }),
          verifyService: async (token) =>
            token === 'gateway' ? 'gateway' : undefined,
          verifyAccess: async (value) =>
            value === token ? { userId: actor } : undefined,
        });
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    createLogger('info', {
      write(message) {
        log += message;
      },
    }),
  );
  return { app, store, log: () => log };
}

it('chặn loại cảm xúc ngoài cấu hình, ID sai và lô vượt giới hạn trước khi đọc kho', async () => {
  const { app, store } = await fixture();
  try {
    const results = await Promise.all([
      app.server.inject({
        method: 'PUT',
        url,
        headers,
        payload: { kind: 'love' },
      }),
      app.server.inject({
        method: 'DELETE',
        url: `${base}/comments/sai/reaction`,
        headers,
      }),
      app.server.inject({
        url: `${base}/reactions?posts=${id}&comments=${other}`,
        headers,
      }),
    ]);
    for (const response of results) {
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
    }
    expect(store.change).not.toHaveBeenCalled();
    expect(store.list).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it('xác thực phiên, kiểm lại hợp đồng và giữ kín dữ liệu yêu cầu trong phản hồi và log', async () => {
  const { app, store, log } = await fixture();
  try {
    const request = {
      method: 'PUT',
      url,
      headers,
      payload: { kind: 'like' },
    } as const;
    expect(
      (await app.server.inject({ ...request, headers: {} })).statusCode,
    ).toBe(401);
    const changed = await app.server.inject(request);
    expect(changed.statusCode).toBe(200);
    expect(changed.headers['cache-control']).toBe('no-store');
    expect(reactionSummary.parse(changed.json())).toEqual(summary);
    expect(store.change).toHaveBeenCalledExactlyOnceWith(
      actor,
      'post',
      id,
      'like',
      ['like'],
    );

    const listed = await app.server.inject({
      url: `${base}/reactions?posts=${id}`,
      headers,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.headers['cache-control']).toBe('no-store');
    expect(listed.json()).toEqual({ items: [summary] });
    expect(store.list).toHaveBeenCalledExactlyOnceWith(actor, { posts: [id] }, [
      'like',
    ]);

    const unsafe = { ...summary, userId: actor };
    store.change.mockResolvedValueOnce(unsafe);
    const invalid = await app.server.inject(request);
    expect(invalid.statusCode).toBe(503);
    for (const data of [changed.body, listed.body, invalid.body, log()]) {
      expect(data).not.toContain(actor);
      expect(data).not.toContain(token);
    }
    expect(log()).not.toContain('"kind":"like"');
  } finally {
    await app.close();
  }
});
