import { z } from 'zod';
import { eventEnvelope } from './events.js';
import type { InternalRouteDefinition } from './internal-routes.js';

const email = z.string().trim().min(1).max(254);
const password = z.string().min(1);
export const turnstileToken = z.string().min(1).max(2048);
const challengeToken = turnstileToken.optional();
const source = z.union([z.ipv4(), z.ipv6()]);
const timestamp = z.iso.datetime();
const sessionId = z.uuid();
const cursor = z.string().min(1);
const device = z.string().trim().min(1).max(200);
const refreshToken = z.string().min(1);
export const maxAccessTokenTtlSeconds = 600;

export const identityRegistration = z.strictObject({
  email,
  password,
  displayName: z.string().trim().min(1),
  birthDate: z.iso.date(),
  schoolName: z.string().trim().min(1),
  phone: z.string().trim().min(1).optional(),
  challengeToken,
});
export const identityLogin = z.strictObject({
  email,
  password,
  device,
  challengeToken,
});

// Gateway derives source from trusted transport metadata before forwarding.
export const identityInternalRegistration = identityRegistration.extend({
  source,
});
export const identityInternalLogin = identityLogin.extend({ source });
export const identityInternalRefresh = z.strictObject({ refreshToken });
export const identityAccess = z.strictObject({
  accessToken: z.string().min(1),
  expiresInSeconds: z.int().positive(),
});
export const identityInternalAccess = identityAccess.extend({ refreshToken });

export const identityEmailRequest = z.strictObject({ email, challengeToken });
export const identityInternalEmailRequest = identityEmailRequest.extend({
  source,
});
export const identityOtpConfirmation = z.strictObject({
  email,
  code: z.string().regex(/^\d{6}$/u),
});
export const identityPasswordReset = z.strictObject({
  token: z.string().min(1),
  password,
});
export const identityInternalOtpConfirmation = identityOtpConfirmation.extend({
  source,
});
export const identityInternalPasswordReset = identityPasswordReset.extend({
  source,
});

// Both successful creation and a duplicate email map to this HTTP response.
export const identityRequestAccepted = z.strictObject({
  accepted: z.literal(true),
});
export const identityAcceptedResponse = {
  status: 202,
  body: { accepted: true },
} as const;

export function identityRegistrationResponse(
  outcome: { ok: true } | { ok: false; code: 'email_taken' },
) {
  if (outcome.ok || outcome.code === 'email_taken')
    return identityAcceptedResponse;
  throw new Error('Kết quả đăng ký không thuộc phản hồi chấp nhận.');
}

export const identityProblems = {
  'identity.invalid_request': 400,
  'identity.invalid_credentials': 401,
  'identity.invalid_session': 401,
  'identity.invalid_code': 400,
  'identity.invalid_reset_token': 400,
  'identity.registration_disabled': 403,
  'identity.challenge_required': 403,
  'identity.session_not_found': 404,
  'identity.rate_limited': 429,
  'identity.hash_busy': 503,
  'identity.unavailable': 503,
} as const;
type IdentityProblemCode = keyof typeof identityProblems;
const identityProblemCodes = Object.keys(
  identityProblems,
) as IdentityProblemCode[];
export const identityProblem = z
  .strictObject({
    type: z.string().min(1),
    title: z.string().min(1),
    status: z.int(),
    code: z.enum(identityProblemCodes),
  })
  .refine(({ status, code }) => status === identityProblems[code]);

// Required for identity.rate_limited and identity.hash_busy.
export const identityRetryAfterHeaders = z.object({
  'retry-after': z.string().regex(/^[1-9]\d*$/u),
});

export const identitySessionParams = z.strictObject({ sessionId });
export const identitySessionQuery = z.strictObject({
  cursor: cursor.optional(),
});
export const identitySessionList = z.strictObject({
  items: z.array(
    z.strictObject({
      sessionId,
      device,
      createdAt: timestamp,
      expiresAt: timestamp,
      current: z.boolean(),
    }),
  ),
  nextCursor: cursor.nullable(),
});
export const identitySessionRevoked = 'identity.session.revoked.v1';
export const identitySessionRevokedPayload = z.strictObject({
  revokedAt: timestamp,
});
export const identitySessionRevokedEvent = eventEnvelope
  .extend({
    entity_id: sessionId,
    payload: identitySessionRevokedPayload,
  })
  .strict();
export const identityRevocationSnapshot = z.strictObject({
  items: z.array(
    identitySessionRevokedEvent.pick({ entity_id: true, payload: true }),
  ),
  nextCursor: cursor.nullable(),
});
export const identityRevocationStatus = z.strictObject({
  revoked: z.boolean(),
});

export const identityRoutes = [
  {
    method: 'POST',
    path: '/internal/v1/auth/register',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/login',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/refresh',
    permission: 'REFRESH_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/email/verify',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/email/resend',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/password-reset',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/password-reset/confirm',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'GET',
    path: '/internal/v1/auth/sessions',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'DELETE',
    path: '/internal/v1/auth/sessions/:sessionId',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'GET',
    path: '/internal/v1/auth/revocations',
    permission: 'SYSTEM',
    callers: ['gateway', 'realtime'],
  },
  {
    method: 'GET',
    path: '/internal/v1/auth/revocations/:sessionId',
    permission: 'SYSTEM',
    callers: ['gateway', 'realtime'],
  },
] as const satisfies readonly Omit<
  Extract<InternalRouteDefinition, { path: string }>,
  'target'
>[];

function gatewayAuthRoute<
  const Path extends `/api/v1/auth/${string}`,
  const InternalPath extends (typeof identityRoutes)[number]['path'],
>(path: Path, internalPath: InternalPath) {
  const route = identityRoutes.find(
    (candidate) => candidate.path === internalPath,
  );
  if (!route) throw new Error('Tuyến công khai thiếu hợp đồng Identity.');
  return { path, method: route.method, target: 'identity', route } as const;
}

export const identityGatewayRoutes = {
  register: gatewayAuthRoute(
    '/api/v1/auth/register',
    '/internal/v1/auth/register',
  ),
  login: gatewayAuthRoute('/api/v1/auth/login', '/internal/v1/auth/login'),
  refresh: gatewayAuthRoute(
    '/api/v1/auth/refresh',
    '/internal/v1/auth/refresh',
  ),
  sessions: gatewayAuthRoute(
    '/api/v1/auth/sessions',
    '/internal/v1/auth/sessions',
  ),
  revoke: gatewayAuthRoute(
    '/api/v1/auth/sessions/:sessionId',
    '/internal/v1/auth/sessions/:sessionId',
  ),
  verifyEmail: gatewayAuthRoute(
    '/api/v1/auth/email/verify',
    '/internal/v1/auth/email/verify',
  ),
  resendOtp: gatewayAuthRoute(
    '/api/v1/auth/email/resend',
    '/internal/v1/auth/email/resend',
  ),
  requestPasswordReset: gatewayAuthRoute(
    '/api/v1/auth/password-reset',
    '/internal/v1/auth/password-reset',
  ),
  confirmPasswordReset: gatewayAuthRoute(
    '/api/v1/auth/password-reset/confirm',
    '/internal/v1/auth/password-reset/confirm',
  ),
} as const;
