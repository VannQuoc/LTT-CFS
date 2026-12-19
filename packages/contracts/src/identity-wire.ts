import { z } from 'zod';
import { eventEnvelope } from './events.js';
import { academicChoice } from './academic-wire.js';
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
const signupInviteCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const signupInviteRequest = z.strictObject({ schoolId: z.uuid() });
export const signupInviteItem = z.strictObject({
  code: signupInviteCode,
  expiresAt: timestamp,
});
export const maxAccessTokenTtlSeconds = 600;

export const identityRegistration = z.strictObject({
  ...academicChoice.shape,
  email,
  password,
  displayName: z.string().trim().min(1),
  birthDate: z.iso.date(),
  schoolName: z.string().trim().min(1),
  phone: z.string().trim().min(1).optional(),
  challengeToken,
  inviteCode: signupInviteCode.optional(),
});
export const identityLogin = z.strictObject({
  email,
  password,
  device,
  challengeToken,
});

// Gateway derives source from trusted transport metadata before forwarding.
export const identityInternalRegistration = identityRegistration
  .extend({
    source,
  })
  .refine((value) => !(value.classId && value.className));
export const identityInternalLogin = identityLogin.extend({ source });
export const identityInternalRefresh = z.strictObject({ refreshToken });
export const identityAccess = z.strictObject({
  accessToken: z.string().min(1),
  expiresInSeconds: z.int().positive(),
});
export const identityInternalAccess = identityAccess.extend({
  refreshToken,
  refreshExpiresAt: timestamp.optional(),
});

const googleBinding = z.string().regex(/^[a-zA-Z0-9_-]{43}$/u);
const totp = z.string().regex(/^\d{6,8}$/u);
export const identityGoogleStart = z.strictObject({ source });
export const identityGoogleCallback = z.strictObject({
  state: googleBinding,
  browser: googleBinding,
  code: z.string().min(1).max(2048),
  device,
});
// Gateway sets browser in a Secure, HttpOnly, SameSite=Lax cookie before redirect.
export const identityGoogleAuthorization = z.strictObject({
  url: z.url(),
  browser: googleBinding,
  ttlSeconds: z.int().positive(),
});
export const identityGoogleSession = identityInternalAccess.extend({
  refreshExpiresAt: timestamp,
});
export const identityTotpEnrollment = z.strictObject({
  secret: z.string(),
  periodSeconds: z.int().positive(),
  digits: z.int().positive(),
});
export const identityTotpConfirmation = z.strictObject({ code: totp });
// Gateway derives this from authoritative staff membership, outside the public body.
export const identityInternalTotpStart = z.strictObject({
  hasScopedStaffPermission: z.boolean(),
});
export const identityInternalTotpConfirmation = identityTotpConfirmation.extend(
  identityInternalTotpStart.shape,
);
export const identityRecoveryCodes = z.strictObject({
  recoveryCodes: z.array(z.string()),
});
export const identityMfaProof = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('totp'), code: totp }),
  z.strictObject({
    kind: z.literal('recovery'),
    code: z.string().regex(/^[a-zA-Z0-9_-]{22}$/u),
  }),
]);
// These values are supplied by the authorized Gateway after checking the target action and scope.
export const identityStaffAssuranceRequest = z.strictObject({
  hasScopedStaffPermission: z.boolean(),
  sensitive: z.boolean(),
});
export const identityStaffAssurance = z.strictObject({
  assurance: z.enum(['ordinary', 'reauth_required', 'staff']),
});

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
  'identity.invalid_google_callback': 400,
  'identity.google_disabled': 403,
  'identity.google_school_disabled': 403,
  'identity.ownership_required': 409,
  'identity.provider_conflict': 409,
  'identity.mfa_enrollment_denied': 403,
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
    detail: z.string().min(1).optional(),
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
export const erasureState = z.strictObject({
  status: z.enum(['none', 'pending']),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
});
export const erasureEmptyInput = z.strictObject({});

// Media, Chat và Notification tham gia khi được triển khai.
export const erasureParticipants = [
  'content',
  'community',
  'settings',
  'moderation',
  'notification',
  'campus',
  'media',
  'messaging',
] as const;
export type ErasureParticipant = (typeof erasureParticipants)[number];

export const erasureCompletionSubjects = {
  content: 'content.user.erasure.completed.v1',
  community: 'community.user.erasure.completed.v1',
  settings: 'settings.user.erasure.completed.v1',
  moderation: 'moderation.user.erasure.completed.v1',
  notification: 'notification.user.erasure.completed.v1',
  campus: 'campus.user.erasure.completed.v1',
  media: 'media.user.erasure.completed.v1',
  messaging: 'messaging.user.erasure.completed.v1',
} as const satisfies Record<ErasureParticipant, string>;
export const erasureCompletedPayload = z.strictObject({ userId: z.uuid() });
export const userErasureEnvelope = z
  .strictObject({
    event_id: z.uuid(),
    entity_id: z.uuid(),
    version: z.literal(1),
    payload: erasureCompletedPayload,
  })
  .refine((event) => event.entity_id === event.payload.userId);

export const identityUserErased = 'identity.user.erased.v1';
export const identitySignupSchoolGranted = 'identity.signup.school-granted.v1';
export const identitySignupSchoolGrant = z.strictObject({
  userId: z.uuid(),
  schoolId: z.uuid(),
  issuerId: z.uuid(),
});
export const identityUserErasedPayload = z.strictObject({ userId: z.uuid() });
export const identityErasureLogged = 'identity.erasure.logged.v1';
export const identityErasureLoggedPayload = z
  .strictObject({
    userId: z.uuid(),
    action: z.enum(['requested', 'cancelled', 'erased']),
    at: z.iso.datetime({ offset: true }),
    dueAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(({ action, dueAt }) => action !== 'requested' || dueAt !== null);
export type ErasureLedgerEntry = z.output<typeof identityErasureLoggedPayload>;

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
    path: '/internal/v1/auth/signup-invites',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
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
  {
    method: 'POST',
    path: '/internal/v1/auth/google/start',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/google/callback',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/google/link/start',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/google/link/callback',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/mfa/totp/start',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/mfa/totp/confirm',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/mfa/verify',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
  },
  {
    method: 'POST',
    path: '/internal/v1/auth/mfa/staff-assurance',
    permission: 'OWN_SESSION',
    callers: ['gateway', 'moderation', 'campus'],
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
  signupInvites: gatewayAuthRoute(
    '/api/v1/auth/signup-invites',
    '/internal/v1/auth/signup-invites',
  ),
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
  mfaStart: gatewayAuthRoute(
    '/api/v1/auth/mfa/totp/start',
    '/internal/v1/auth/mfa/totp/start',
  ),
  mfaConfirm: gatewayAuthRoute(
    '/api/v1/auth/mfa/totp/confirm',
    '/internal/v1/auth/mfa/totp/confirm',
  ),
  mfaVerify: gatewayAuthRoute(
    '/api/v1/auth/mfa/verify',
    '/internal/v1/auth/mfa/verify',
  ),
} as const;
