import { expect, it, vi } from 'vitest';
import { createCredentialMailLog } from '../src/modules/credentials/infrastructure/credential-mail-log.js';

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
