import { expect, it } from 'vitest';
import {
  identityInternalLogin,
  identityLogin,
  identityProblem,
  identityRegistrationResponse,
  identityRequestAccepted,
  identitySessionRevoked,
  identitySessionRevokedEvent,
  internalRoutes,
  settingsRegistry,
} from '../src/index.js';

it('trả cùng HTTP 202 khi tạo tài khoản hoặc email đã tồn tại', () => {
  const created = { ok: true, userId: 'internal-id' } as const;
  const duplicate = { ok: false, code: 'email_taken' } as const;
  const response = { status: 202, body: { accepted: true } };
  expect(identityRegistrationResponse(created)).toEqual(response);
  expect(identityRegistrationResponse(duplicate)).toEqual(response);
  expect(identityRequestAccepted.safeParse(response.body).success).toBe(true);
  expect(
    identityProblem.safeParse({
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      code: 'identity.email_taken',
    }).success,
  ).toBe(false);
});

it('chỉ nhận IP do Gateway thêm và chỉ cho bên gọi đã khai báo', () => {
  const body = {
    email: 'test@example.test',
    password: 'password',
    device: 'Web',
  };
  expect(identityLogin.safeParse(body).success).toBe(true);
  expect(
    identityLogin.safeParse({ ...body, source: '192.0.2.1' }).success,
  ).toBe(false);
  expect(
    identityInternalLogin.safeParse({ ...body, source: '192.0.2.1' }).success,
  ).toBe(true);
  expect(
    identityInternalLogin.safeParse({ ...body, source: 'unknown' }).success,
  ).toBe(false);
  const login = { method: 'POST', path: '/internal/v1/auth/login' } as const;
  const revocations = {
    method: 'GET',
    path: '/internal/v1/auth/revocations',
  } as const;
  expect(internalRoutes.allows('identity', login, 'gateway')).toBe(true);
  expect(internalRoutes.allows('identity', login, 'realtime')).toBe(false);
  expect(internalRoutes.allows('identity', revocations, 'realtime')).toBe(true);
  expect(internalRoutes.allows('identity', revocations, 'settings')).toBe(
    false,
  );
});

it('kiểm payload thu hồi và giữ khóa ân hạn hiện hành', () => {
  const event = {
    event_id: '01999999-0000-7000-8000-000000000001',
    entity_id: '01999999-0000-7000-8000-000000000002',
    version: 1,
    payload: { revokedAt: '2026-12-03T00:00:00Z' },
  };
  expect(identitySessionRevoked).toBe('identity.session.revoked.v1');
  expect(identitySessionRevokedEvent.parse(event)).toEqual(event);
  expect(
    identitySessionRevokedEvent.safeParse({
      ...event,
      payload: { ...event.payload, email: 'test@example.test' },
    }).success,
  ).toBe(false);
  expect(settingsRegistry).toHaveProperty(['auth.session.refreshGraceSeconds']);
  expect(settingsRegistry).not.toHaveProperty(['auth.refreshReuseSeconds']);
});
