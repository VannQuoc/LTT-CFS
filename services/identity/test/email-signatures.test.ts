import { createHmac, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  issueUnsubscribe,
  verifyResendWebhook,
  verifyUnsubscribe,
} from '../src/modules/credentials/infrastructure/email-signatures.js';

it('xác minh chữ ký trên đúng byte gốc, chấp nhận chữ ký v1 hợp lệ và từ chối timestamp lệch', () => {
  const key = Buffer.from('khóa kiểm thử Svix');
  const secret = 'whsec_' + key.toString('base64');
  const now = 1731705121;
  const body = Buffer.from('{ "name": "Tiếng Việt" }\n');
  const id = 'msg_fixture';
  const signature = createHmac('sha256', key)
    .update(`${id}.${now}.`)
    .update(body)
    .digest('base64');
  const input = {
    id,
    timestamp: String(now),
    signature: `v2,abc v1,${signature}`,
    payload: body.toString('base64'),
  };
  const tolerance = 80;
  expect(verifyResendWebhook(input, secret, now + 80, tolerance)).toEqual(body);
  expect(
    verifyResendWebhook(input, secret, now + 81, tolerance),
  ).toBeUndefined();
  expect(
    verifyResendWebhook(input, secret, now - 81, tolerance),
  ).toBeUndefined();
  expect(
    verifyResendWebhook({ ...input, id: 'msg_other' }, secret, now, tolerance),
  ).toBeUndefined();
  expect(
    verifyResendWebhook(
      {
        ...input,
        payload: Buffer.from(body.toString().trim()).toString('base64'),
      },
      secret,
      now,
      tolerance,
    ),
  ).toBeUndefined();
});

it('token hủy nhận gắn đúng tài khoản và loại, hết hạn đúng lúc và từ chối sửa chữ ký', () => {
  const preference = { recipient: randomUUID(), type: 'mention' } as const;
  const token = issueUnsubscribe(preference, 500, 'test');
  expect(verifyUnsubscribe(token, 'test', 499)).toEqual(preference);
  expect(verifyUnsubscribe(token, 'test', 500)).toBeUndefined();
  expect(verifyUnsubscribe(token, 'other', 499)).toBeUndefined();
  expect(
    verifyUnsubscribe(
      (token[0] === 'A' ? 'B' : 'A') + token.slice(1),
      'test',
      499,
    ),
  ).toBeUndefined();
});
