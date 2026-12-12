import { createHmac, timingSafeEqual } from 'node:crypto';
import { notificationEmailRecipient, unsubscribeToken } from '@ltt/contracts';
import type { resendWebhookInput } from '@ltt/contracts';
import { z } from 'zod';

const claims = notificationEmailRecipient.extend({ exp: z.int().positive() });

function mac(key: string | Buffer, value: string | Buffer) {
  return createHmac('sha256', key).update(value).digest();
}

function matches(expected: Buffer, received: Buffer) {
  return (
    received.length === expected.length && timingSafeEqual(expected, received)
  );
}

export function issueUnsubscribe(
  recipient: z.input<typeof notificationEmailRecipient>,
  expiresAt: number,
  key: string,
) {
  const payload = Buffer.from(
    JSON.stringify({ ...recipient, exp: expiresAt }),
  ).toString('base64url');
  return `${payload}.${mac(key, 'email-unsubscribe:' + payload).toString('base64url')}`;
}

export function verifyUnsubscribe(token: string, key: string, now: number) {
  if (!unsubscribeToken.safeParse(token).success) return;
  const [payload, signature] = token.split('.') as [string, string];
  const decoded = Buffer.from(signature, 'base64url');
  if (
    decoded.toString('base64url') !== signature ||
    !matches(mac(key, 'email-unsubscribe:' + payload), decoded)
  )
    return;
  try {
    const parsed = claims.safeParse(
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
    );
    if (parsed.success && parsed.data.exp > now) {
      const { recipient, type } = parsed.data;
      return { recipient, type };
    }
  } catch {
    return;
  }
}

export const svixToleranceSeconds = 300;

// https://docs.svix.com/receiving/verifying-payloads/how-manual
export function verifyResendWebhook(
  { id, timestamp, signature, payload }: z.infer<typeof resendWebhookInput>,
  secret: string,
  now: number,
) {
  if (Math.abs(now - Number(timestamp)) > svixToleranceSeconds) return;
  const raw = Buffer.from(payload, 'base64');
  const expected = mac(
    Buffer.from(secret.slice('whsec_'.length), 'base64'),
    Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]),
  );
  if (
    signature.split(' ').some((entry) => {
      const [version, value, extra] = entry.split(',');
      return (
        version === 'v1' &&
        extra === undefined &&
        value !== undefined &&
        /^[A-Za-z0-9+/]{43}=$/u.test(value) &&
        matches(expected, Buffer.from(value, 'base64'))
      );
    })
  )
    return raw;
}
