import { randomUUID } from 'node:crypto';
import {
  emailPaths,
  emailRoutes,
  internalRoutes,
  p1Failure,
} from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import type { GatewayProxy } from '../src/proxy-routes.js';

it('Gateway chỉ mở ba tuyến email công khai, giới hạn tần suất và giữ nguyên byte webhook', async () => {
  const recipient = randomUUID();
  const call = vi.fn<GatewayProxy['call']>(async (_target, route) => {
    if (route.path === emailRoutes.webhook.path)
      return Response.json({ ok: true });
    if (route.path === emailRoutes.verifyUnsubscribe.path)
      return Response.json({ recipient, type: 'mention' });
    return new Response(null, { status: 204 });
  });
  const afterAuth = vi.fn(async () => 0);
  const authenticate = vi.fn(async () => undefined);
  const gateway = createGatewayService({
    call,
    authenticate,
    rateLimit: { beforeAuth: () => 0, afterAuth },
    publicOrigin: 'https://example.test',
    trustedPeers: [],
    initialize: async () => {},
    isReady: async () => true,
    stop: async () => {},
    close: async () => {},
  });
  const output: string[] = [];
  const registered: string[] = [];
  const app = await createServiceApp(
    {
      ...gateway,
      routes(server) {
        server.addHook('onRoute', ({ method, url, config }) => {
          if (url.startsWith('/api/v1/email/'))
            registered.push(`${method} ${url} ${config?.permission}`);
        });
        gateway.routes(server);
      },
    },
    createLogger('info', { write: (line) => output.push(line) }),
  );
  try {
    await app.server.ready();
    expect(registered.sort()).toEqual(
      [
        `GET ${emailPaths.unsubscribe} PUBLIC`,
        `POST ${emailPaths.webhook} PUBLIC`,
        `POST ${emailPaths.unsubscribe} PUBLIC`,
      ].sort(),
    );
    expect(
      internalRoutes.allows('identity', emailRoutes.deliver, 'gateway'),
    ).toBe(false);
    const address = 'private@example.test';
    const bytes = `{ "type":"email.bounced", "data":{"to":["${address}"]} }\n`;
    const webhook = {
      method: 'POST',
      url: emailPaths.webhook,
      payload: bytes,
      headers: {
        'content-type': 'application/json',
        'svix-id': 'msg_test',
        'svix-timestamp': '1700000000',
        'svix-signature': 'v1,signature',
      },
    } as const;
    afterAuth.mockResolvedValueOnce(1_000_000);
    expect((await app.server.inject(webhook)).statusCode).toBe(429);
    expect(call).not.toHaveBeenCalled();
    expect((await app.server.inject(webhook)).json()).toEqual({ ok: true });
    expect(afterAuth).toHaveBeenCalledWith(expect.any(String), undefined, true);
    expect(call.mock.lastCall?.[2]?.body).toMatchObject({
      payload: Buffer.from(bytes).toString('base64'),
    });
    const token = 'claims.' + 'x'.repeat(43);
    const url = emailPaths.unsubscribe + '?token=' + token;
    call.mockClear();
    const form = await app.server.inject({ method: 'GET', url });
    expect(form.statusCode).toBe(200);
    expect(form.body).toContain('method="post"');
    expect(call).not.toHaveBeenCalled();
    const unsubscribe = {
      method: 'POST',
      url,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'List-Unsubscribe=One-Click',
    } as const;
    expect((await app.server.inject(unsubscribe)).statusCode).toBe(204);
    expect(
      call.mock.calls.map(([target, route, input]) => [
        target,
        route.path,
        input?.body,
      ]),
    ).toEqual([
      ['identity', emailRoutes.verifyUnsubscribe.path, { token }],
      [
        'settings',
        emailRoutes.unsubscribe.path,
        { recipient, type: 'mention' },
      ],
    ]);
    const boundary = '---test-boundary';
    expect(
      (
        await app.server.inject({
          ...unsubscribe,
          headers: {
            'content-type': `multipart/form-data; boundary=${boundary}`,
          },
          payload: `--${boundary}\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n\r\nOne-Click\r\n--${boundary}--\r\n`,
        })
      ).statusCode,
    ).toBe(204);
    call
      .mockClear()
      .mockResolvedValueOnce(
        Response.json(p1Failure('p1.invalid_request'), { status: 400 }),
      );
    expect((await app.server.inject(unsubscribe)).statusCode).toBe(400);
    expect(call).toHaveBeenCalledTimes(1);
    expect(authenticate).not.toHaveBeenCalled();
    expect(output.join('')).not.toContain(address);
    expect(output.join('')).not.toContain(token);
  } finally {
    await app.close();
  }
});
