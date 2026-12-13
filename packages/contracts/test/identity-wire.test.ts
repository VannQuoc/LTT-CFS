import { expect, it } from 'vitest';
import {
  erasureCompletedPayload,
  erasureCompletionSubjects,
  erasureParticipants,
  erasureState,
  userErasureEnvelope,
  identityErasureLoggedPayload,
  identityGatewayRoutes,
  identityUserErasedPayload,
  identityInternalOtpConfirmation,
  identityInternalPasswordReset,
  identityInternalLogin,
  identityLogin,
  identityOtpConfirmation,
  identityPasswordReset,
  identityProblem,
  identityRegistrationResponse,
  identityRequestAccepted,
  identitySessionRevoked,
  identitySessionRevokedEvent,
  internalRoutes,
  settingsRegistry,
} from '../src/index.js';

it('kiểm trạng thái xoá và giới hạn dữ liệu sự kiện xoá tài khoản', () => {
  const userId = 'c706db1b-f07c-4438-af5b-680cfe8f7f4c';
  const at = '2026-12-05T12:00:00+07:00';
  expect(erasureState.parse({ status: 'pending', dueAt: at })).toEqual({
    status: 'pending',
    dueAt: at,
  });
  expect(
    erasureState.safeParse({ status: 'pending', dueAt: '2026-12-05' }).success,
  ).toBe(false);
  expect(identityUserErasedPayload.parse({ userId })).toEqual({ userId });
  expect(
    identityUserErasedPayload.safeParse({
      userId,
      email: 'private@example.test',
    }).success,
  ).toBe(false);
  const logged = { userId, action: 'requested', at, dueAt: at };
  expect(identityErasureLoggedPayload.parse(logged)).toEqual(logged);
  expect(
    identityErasureLoggedPayload.safeParse({ ...logged, dueAt: null }).success,
  ).toBe(false);
  expect(
    identityErasureLoggedPayload.safeParse({
      ...logged,
      action: 'cancelled',
      dueAt: null,
    }).success,
  ).toBe(true);
  expect(
    identityErasureLoggedPayload.safeParse({
      ...logged,
      email: 'private@example.test',
    }).success,
  ).toBe(false);
});

it('khai báo tuyến khôi phục công khai và chỉ nhận IP nguồn ở hợp đồng nội bộ', () => {
  const { verifyEmail, resendOtp, requestPasswordReset, confirmPasswordReset } =
    identityGatewayRoutes;
  for (const endpoint of [
    verifyEmail,
    resendOtp,
    requestPasswordReset,
    confirmPasswordReset,
  ]) {
    expect(endpoint.method).toBe('POST');
    expect(endpoint.path).toBe(
      endpoint.route.path.replace('/internal/', '/api/'),
    );
    expect(endpoint.route.permission).toBe('PUBLIC');
    expect(internalRoutes.allows('identity', endpoint.route, 'gateway')).toBe(
      true,
    );
    expect(internalRoutes.allows('identity', endpoint.route, 'realtime')).toBe(
      false,
    );
  }

  const source = '192.0.2.1';
  const otp = { email: 'demo@example.test', code: '012345' };
  const reset = { token: 'example-token', password: 'example-password' };
  expect(identityOtpConfirmation.safeParse({ ...otp, source }).success).toBe(
    false,
  );
  expect(identityPasswordReset.safeParse({ ...reset, source }).success).toBe(
    false,
  );
  expect(
    identityInternalOtpConfirmation.safeParse({ ...otp, source }).success,
  ).toBe(true);
  expect(
    identityInternalPasswordReset.safeParse({ ...reset, source }).success,
  ).toBe(true);
});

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

it('kiểm định danh, phiên bản và payload báo hoàn tất xoá', () => {
  const userId = '01900000-0000-7000-8000-000000000010';
  const event = {
    event_id: userId,
    entity_id: userId,
    version: 1,
    payload: { userId },
  };
  expect(
    erasureParticipants.map((name) => erasureCompletionSubjects[name]),
  ).toEqual([
    'content.user.erasure.completed.v1',
    'community.user.erasure.completed.v1',
    'settings.user.erasure.completed.v1',
    'moderation.user.erasure.completed.v1',
    'notification.user.erasure.completed.v1',
    'campus.user.erasure.completed.v1',
    'media.user.erasure.completed.v1',
    'messaging.user.erasure.completed.v1',
  ]);
  expect(erasureCompletedPayload.parse(event.payload)).toEqual({ userId });
  expect(erasureCompletedPayload.safeParse({ userId: 'abc' }).success).toBe(
    false,
  );
  expect(
    erasureCompletedPayload.safeParse({ userId, email: 'test@example.test' })
      .success,
  ).toBe(false);
  expect(userErasureEnvelope.parse(event)).toEqual(event);
  expect(userErasureEnvelope.safeParse({ ...event, version: 2 }).success).toBe(
    false,
  );
  expect(
    userErasureEnvelope.safeParse({
      ...event,
      entity_id: '01900000-0000-7000-8000-000000000011',
    }).success,
  ).toBe(false);
});
