import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { emailRoutes } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it, vi } from 'vitest';
import { createEmailHandlers } from '../../src/modules/credentials/http/email.js';
import { EmailDelivery } from '../../src/modules/credentials/infrastructure/email-delivery.js';
import { selectMailTransport } from '../../src/modules/credentials/infrastructure/credential-mail-transport.js';

it('xử lý webhook một lần, giữ bản băm, chặn hai kênh và dùng quota dự phòng cho thư bảo mật', async () => {
  await using cleanup = new AsyncDisposableStack();
  const pg = await startPostgres();
  cleanup.defer(async () => {
    await pg.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 8,
    timeoutMs: 1000,
    idleTimeoutMs: 10000,
  });
  cleanup.defer(() => db.close());
  for (const name of [
    '0000_users',
    '0017_email_delivery',
    '0018_notification_email_copy',
  ]) {
    const file = new URL(
      `../../src/db/migrations/${name}.sql`,
      import.meta.url,
    );
    await db.execute(sql.raw(await readFile(file, 'utf8')));
  }
  const recipient = randomUUID();
  const other = randomUUID();
  const email = 'blocked@example.test';
  const allowed = 'allowed@example.test';
  await db.execute(sql`INSERT INTO users (id, email, email_verified_at)
    VALUES (${recipient}, ${email}, now()), (${other}, ${allowed}, now())`);
  const store = new EmailDelivery(db, 'test-key', () => ({
    cap: 2,
    copy: { subject: 'Thư thử', body: '<Ví dụ>' },
    reserve: 1,
    hourly: 1,
    ttlDays: 30,
  }));
  const send = vi.fn(async (_data: unknown, _key: string) => {});
  const key = Buffer.from('test-webhook-secret');
  const handlers = createEmailHandlers({
    store,
    toleranceSeconds: () => 300,
    secret: 'whsec_' + key.toString('base64'),
    key: 'test-key',
    verifyService: async (token) => token,
    deliver: (input) =>
      store.deliver(input, {
        send,
        maySend: () => true,
        origin: 'https://example.test',
      }),
  });
  const webhook = (
    type: string,
    id = 'msg_first',
    recipientEmail = email,
    valid = true,
  ) => {
    const body = Buffer.from(
      JSON.stringify({ type, data: { to: [recipientEmail] } }),
    );
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', key)
      .update(`${id}.${timestamp}.`)
      .update(body)
      .digest('base64');
    return handlers[emailRoutes.webhook.path](
      request({
        id,
        timestamp,
        signature: 'v1,' + (valid ? signature : 'bad'),
        payload: body.toString('base64'),
      }),
      'gateway',
    );
  };
  expect(
    (await webhook('email.bounced', 'msg_bad', allowed, false)).status,
  ).toBe(400);
  expect((await webhook('email.bounced')).status).toBe(200);
  expect((await webhook('email.complained', 'msg_first', allowed)).status).toBe(
    200,
  );
  const suppressions = await db.execute(
    sql`SELECT email_hash, reason FROM email_suppressions`,
  );
  expect(suppressions).toEqual([
    { email_hash: expect.stringMatching(/^[\da-f]{64}$/u), reason: 'bounce' },
  ]);
  expect(JSON.stringify(suppressions)).not.toContain(email);

  const credential = vi.fn(async () => {});
  const transactional = selectMailTransport({
    selected: () => 'resend',
    maySend: () => true,
    allowDelivery: store.allowCredential.bind(store),
    log: { send: credential },
    resend: { send: credential },
    onFailure: vi.fn(),
  });
  await transactional.send({
    kind: 'password_reset',
    email,
    token: 'fake',
    googleOnly: false,
  });
  expect(credential).not.toHaveBeenCalled();
  const deliver = (id: string, to: string) =>
    handlers[emailRoutes.deliver.path](
      request({ id, recipient: to, type: 'mention' }),
      'notification',
    ).then((response) => response.json());
  expect(await deliver(randomUUID(), recipient)).toEqual({ status: 'skipped' });
  expect(send).not.toHaveBeenCalled();
  const id = randomUUID();
  expect(await deliver(id, other)).toEqual({ status: 'sent' });
  expect(await deliver(id, other)).toEqual({ status: 'sent' });
  expect(await deliver(randomUUID(), other)).toEqual({ status: 'limited' });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    to: [allowed],
    subject: 'Thư thử',
    html: expect.stringContaining('&lt;Ví dụ&gt;'),
    text: expect.stringContaining('https://example.test/feed'),
    headers: {
      'List-Unsubscribe': expect.stringContaining(
        'https://example.test/api/v1/email/unsubscribe?token=',
      ),
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
  await transactional.send({
    kind: 'email_otp',
    email: allowed,
    code: '123456',
  });
  expect(credential).toHaveBeenCalledTimes(1);
  expect(await store.allowCredential(allowed, true)).toBe(false);
  const exception = new EmailDelivery(db, 'test-key', () => ({
    cap: 10,
    reserve: 1,
    hourly: 1,
    ttlDays: 30,
    bypassSuppression: true,
    copy: { subject: 'Thư thử', body: 'Ví dụ' },
  }));
  expect(await exception.allowCredential(email, true)).toBe(true);
  expect(await exception.allowCredential(email, false)).toBe(false);
}, 120_000);

function request(body: object) {
  return new Request('http://identity.test', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
