import { generateKeyPairSync, randomUUID, verify } from 'node:crypto';
import { identityUserErased, moderationCaseClosed } from '@ltt/contracts';
import { expect, it, vi } from 'vitest';
import { consumeNotifications } from '../src/infrastructure/consume.js';
import { quietUntil } from '../src/application/push-policy.js';
import { NotificationTypeRegistry } from '../src/domain/notification-types.js';
import { CaseOutcome } from '../src/infrastructure/case-outcome.js';
import { createWebPush } from '../src/infrastructure/web-push.js';

it('gửi kết quả cho người báo cáo hợp lệ và không chuyển dữ liệu của mục bị báo cáo', async () => {
  const recipientId = randomUUID();
  const reportId = randomUUID();
  const erased = randomUUID();
  const targetId = randomUUID();
  const caseId = randomUUID();
  const eventId = randomUUID();
  const occurredAt = '2026-12-07T00:00:00.000Z';
  const store = { add: vi.fn(async () => {}), erase: vi.fn(async () => {}) };
  const reports = vi.fn(async () => ({
    reports: [
      { recipientId, reportId },
      { recipientId: erased, reportId: randomUUID() },
    ],
  }));
  const handle = consumeNotifications(
    store,
    new NotificationTypeRegistry([new CaseOutcome()]),
    reports,
    async (id) => id === recipientId,
    () => 60,
    true,
  );
  const event = {
    event_id: eventId,
    entity_id: caseId,
    version: 2,
    payload: {
      caseId,
      targetId,
      targetType: 'post',
      outcome: 'violation',
      closedAt: occurredAt,
    },
  };
  await handle(event, `evt.${moderationCaseClosed}`);
  expect(reports).toHaveBeenCalledWith(caseId, occurredAt);
  expect(store.add).toHaveBeenCalledExactlyOnceWith(
    'case_outcome',
    eventId,
    [{ recipientId, objectId: reportId, outcome: 'violation', occurredAt }],
    60,
    true,
  );
  expect(JSON.stringify(store.add.mock.calls)).not.toContain(targetId);
  await expect(
    handle(
      {
        ...event,
        payload: { ...event.payload, authorId: randomUUID() },
      },
      `evt.${moderationCaseClosed}`,
    ),
  ).rejects.toThrow();
  expect(store.add).toHaveBeenCalledTimes(1);
  await handle({ payload: { userId: erased } }, `evt.${identityUserErased}`);
  expect(store.erase).toHaveBeenCalledOnce();
});

it('ký ES256 cho origin được cấp phép và gửi push rỗng', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const origin = 'https://push.example.test';
  const send = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 201 }),
  );
  const push = createWebPush(
    privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    () => 'mailto:push@example.test',
    () => new Set([origin]),
    () => 100,
    () => 900,
    send,
  );
  expect(push.accepts('http://push.example.test/topic')).toBe(false);
  expect(push.accepts('https://push.example.test.evil.test/topic')).toBe(false);
  expect(push.accepts('https://127.0.0.1/topic')).toBe(false);
  expect(await push.deliver(origin + '/topic', 60, 0)).toBe(201);
  const [url, request] = send.mock.calls[0] ?? [];
  expect(url?.toString()).toBe(origin + '/topic');
  expect(request?.body).toBeUndefined();
  expect(request?.redirect).toBe('error');
  const headers = new Headers(request?.headers);
  const [token, key] =
    /^vapid t=([^,]+), k=(\S+)$/u
      .exec(headers.get('authorization') ?? '')
      ?.slice(1) ?? [];
  const [header, payload, signature] = token?.split('.') ?? [];
  expect(
    signature &&
      verify(
        'sha256',
        Buffer.from(header + '.' + payload),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
  ).toBe(true);
  expect(
    JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()),
  ).toEqual({
    aud: origin,
    exp: 900,
    sub: 'mailto:push@example.test',
  });
  expect(key).toBe(push.publicKey);
  expect(headers.get('ttl')).toBe('60');
});

it('áp dụng giờ yên lặng qua nửa đêm theo giờ Việt Nam', () => {
  expect(
    quietUntil(new Date('2026-12-07T20:00:00Z'), 22, 7, 420),
  ).toBeDefined();
  expect(
    quietUntil(new Date('2026-12-07T00:00:00Z'), 22, 7, 420),
  ).toBeUndefined();
  expect(
    quietUntil(new Date('2026-12-07T02:00:00Z'), 8, 10, 420),
  ).toBeDefined();
  expect(
    quietUntil(new Date('2026-12-07T02:00:00Z'), 9, 9, 420),
  ).toBeUndefined();
});
