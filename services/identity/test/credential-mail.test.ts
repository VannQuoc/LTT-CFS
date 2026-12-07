import { afterEach, expect, it, vi } from 'vitest';
import { createCredentialMailLog } from '../src/modules/credentials/infrastructure/credential-mail-log.js';
import { createCredentialMailResend } from '../src/modules/credentials/infrastructure/credential-mail-resend.js';
import { selectMailTransport } from '../src/modules/credentials/infrastructure/credential-mail-transport.js';

afterEach(() => vi.unstubAllGlobals());

it('chỉ ghi loại thư, giữ kín địa chỉ, mã và token', async () => {
  const log = vi.fn();
  const mail = createCredentialMailLog(log);
  const email = 'reader@example.test';
  await mail.send({ kind: 'email_otp', email, code: '012345' });
  await mail.send({
    kind: 'password_reset',
    email,
    token: 'test-reset-token',
    googleOnly: true,
  });
  await mail.send({ kind: 'password_changed', email, deliveryId: 'test-id' });
  expect(log.mock.calls).toEqual([
    ['identity.mail.preview.email_otp'],
    ['identity.mail.preview.password_reset'],
    ['identity.mail.preview.password_changed'],
  ]);
});

const email = 'reader@example.test';
const otp = { kind: 'email_otp', email, code: '012345' } as const;
const createResend = (retries = 0, timeoutMs = 100) =>
  createCredentialMailResend({
    apiKey: 're_test_key',
    from: 'security@example.test',
    origin: 'https://example.test',
    hashKey: 'test-hash-key',
    policy: () => ({ retries, timeoutMs, retryDelayMs: 1 }),
  });

it('đổi kênh theo cấu hình và chặn Resend khi thiếu khoá hoặc người nhận bị giới hạn', async () => {
  const log = vi.fn();
  const send = vi.fn(async () => {});
  const onFailure = vi.fn();
  let selected: 'log' | 'resend' = 'log';
  let allowed = true;
  const options = {
    selected: () => selected,
    maySend: () => allowed,
    log: createCredentialMailLog(log),
    resend: { send },
    onFailure,
  };
  const mail = selectMailTransport(options);
  await mail.send(otp);
  expect(log.mock.calls).toEqual([['identity.mail.preview.email_otp']]);
  expect(send).not.toHaveBeenCalled();

  selected = 'resend';
  await mail.send(otp);
  expect(send).toHaveBeenCalledExactlyOnceWith(otp);
  allowed = false;
  await expect(mail.send(otp)).rejects.toThrow(
    'Không gửi được email giao dịch.',
  );
  await expect(
    selectMailTransport({ ...options, resend: undefined }).send(otp),
  ).rejects.toThrow('Không gửi được email giao dịch.');
  expect(send).toHaveBeenCalledTimes(1);
  expect(onFailure.mock.calls).toEqual([[], []]);
});

it('gửi OTP và liên kết đặt mật khẩu dưới dạng văn bản và HTML', async () => {
  const send = vi.fn<typeof fetch>(async () =>
    Response.json({ id: 'mail-id' }),
  );
  vi.stubGlobal('fetch', send);
  const mail = createResend();
  await mail.send(otp);
  await mail.send({
    kind: 'password_reset',
    email,
    token: 'user-token&test',
    googleOnly: true,
  });

  const payload = (index: number) =>
    JSON.parse(String(send.mock.calls[index]?.[1]?.body));
  expect(payload(0)).toMatchObject({
    from: 'security@example.test',
    to: [email],
    subject: 'Mã xác minh email LTT Confession',
    text: expect.stringContaining(otp.code),
    html: expect.stringContaining(otp.code),
  });
  const link = 'https://example.test/reset-password#token=user-token%26test';
  expect(payload(1)).toMatchObject({
    to: [email],
    subject: 'Tạo mật khẩu cho tài khoản Google · LTT Confession',
    text: expect.stringContaining(link),
    html: expect.stringContaining(`href="${link}"`),
  });
});

it('thư báo bản xuất chỉ chứa liên kết Cài đặt', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ id: 'mail-id' }),
  );
  vi.stubGlobal('fetch', fetcher);
  await createResend().send({
    kind: 'export_ready',
    email,
    deliveryId: 'private-export-id',
  });
  const body = String(fetcher.mock.calls[0]?.[1]?.body);
  expect(JSON.parse(body)).toMatchObject({
    subject: 'Bản xuất dữ liệu LTT Confession đã xong',
    text: expect.stringContaining('https://example.test/settings/devices'),
    html: expect.stringContaining(
      'href="https://example.test/settings/devices"',
    ),
  });
  expect(body).not.toContain('private-export-id');
});

it('thử lại lỗi tạm thời với cùng khoá chống gửi trùng và che nội dung lỗi nhà cung cấp', async () => {
  const leaked = `re_test_key ${email} ${otp.code} https://example.test/reset-password#token=test`;
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json(
        { name: 'rate_limit_exceeded', message: leaked, statusCode: 429 },
        { status: 429 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ id: 'mail-id' }))
    .mockResolvedValueOnce(
      Response.json(
        { name: 'validation_error', message: leaked, statusCode: 422 },
        { status: 422 },
      ),
    );
  vi.stubGlobal('fetch', send);
  const resend = createResend(2);
  await resend.send(otp);
  const keys = send.mock.calls.map(([, request]) =>
    new Headers(request?.headers).get('idempotency-key'),
  );
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);

  const onFailure = vi.fn();
  const mail = selectMailTransport({
    selected: () => 'resend',
    maySend: () => true,
    log: createCredentialMailLog(vi.fn()),
    resend,
    onFailure,
  });
  await expect(mail.send(otp)).rejects.toEqual(
    new Error('Không gửi được email giao dịch.'),
  );
  expect(send).toHaveBeenCalledTimes(3);
  expect(onFailure.mock.calls).toEqual([[]]);
});

it('huỷ lần gửi hết thời hạn rồi thử lại', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(async (_url, options) => {
      const signal = options?.signal;
      if (!signal) throw new Error('Thiếu tín hiệu huỷ.');
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        }),
      );
    })
    .mockResolvedValueOnce(Response.json({ id: 'mail-id' }));
  vi.stubGlobal('fetch', send);
  await createResend(1, 20).send(otp);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});
