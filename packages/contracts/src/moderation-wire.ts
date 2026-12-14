import { z } from 'zod';
import { mediaEvidenceResult } from './media-wire.js';

export const moderationTargetType = z.enum([
  'post',
  'comment',
  'teacher_review',
  'message',
]);
export const moderationTarget = z.strictObject({
  targetType: moderationTargetType,
  targetId: z.uuid(),
});
export const moderationReason = z.enum([
  'spam',
  'harassment',
  'hate',
  'nudity',
  'threat',
  'personal_information',
  'self_harm',
  'immediate_danger',
  'other',
]);
const moderationRuleId = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/u);
const moderationNote = z.string().trim().min(1).max(2000);
export const moderationRule = z.strictObject({
  id: moderationRuleId,
  title: z.string().trim().min(1).max(128),
  description: z.string().trim().min(1).max(400),
  order: z.int().min(0).max(10000),
  active: z.boolean(),
});
export const moderationRules = z
  .array(moderationRule)
  .max(100)
  .refine((rules) => new Set(rules.map(({ id }) => id)).size === rules.length);
export type ModerationRule = z.output<typeof moderationRule>;

export const moderationReport = moderationTarget
  .extend({
    version: z.int().positive(),
    reason: moderationReason.optional(),
    ruleId: moderationRuleId.optional(),
    note: moderationNote.optional(),
  })
  .refine(({ reason, ruleId }) => reason !== undefined || ruleId !== undefined);
export const moderationReportReceipt = z.strictObject({ id: z.uuid() });
export const moderationTier = z.enum(['group', 'school', 'platform']);
export const moderationPriority = z.enum(['normal', 'high', 'urgent']);
export const moderationOutcome = z.enum(['no_violation', 'violation']);
export const contentItemExpired = 'content.item.expired.v1';
export const moderationCaseOpened = 'moderation.case.opened.v1';
export const moderationCaseClosed = 'moderation.case.closed.v1';
function messageEvidenceRoute(method: 'GET' | 'POST', action: string) {
  return {
    method,
    path: `/internal/v1/messaging/moderation/${action}` as const,
    target: 'messaging',
    permission: 'SERVICE',
    callers: ['moderation'],
  } as const;
}
export const messagingModerationRoutes = {
  version: messageEvidenceRoute('POST', 'version'),
  hold: messageEvidenceRoute('POST', 'hold'),
  evidence: messageEvidenceRoute('POST', 'evidence'),
  subject: messageEvidenceRoute('POST', 'subject'),
  sanctionSubject: messageEvidenceRoute('POST', 'sanction-subject'),
  visibility: messageEvidenceRoute('POST', 'visibility'),
};
export const moderationCaseOpenedPayload = moderationTarget.extend({
  caseId: z.uuid(),
  version: z.int().positive(),
  evidenceAvailable: z.boolean(),
});
export const moderationCaseClosedPayload = moderationTarget.extend({
  caseId: z.uuid(),
  outcome: moderationOutcome,
  closedAt: z.iso.datetime({ offset: true }),
});

export type ModerationReport = z.output<typeof moderationReport>;
export type ModerationReason = z.output<typeof moderationReason>;
export type ModerationPriority = z.output<typeof moderationPriority>;

export const moderationContentRoutes = {
  hold: contentRoute('POST', '/internal/holds'),
  evidence: contentRoute('POST', '/internal/holds/evidence'),
  subject: contentRoute('POST', '/internal/holds/subject'),
  visibility: contentRoute('POST', '/internal/holds/visibility'),
  sanctionSubject: contentRoute('POST', '/internal/holds/sanction-subject'),
  version: contentRoute('POST', '/internal/holds/version'),
};
function contentRoute<M extends 'POST', P extends `/internal/${string}`>(
  method: M,
  path: P,
) {
  return {
    method,
    path,
    target: 'content',
    permission: 'SERVICE',
    callers: ['moderation'],
  } as const;
}

export const campusModerationRoutes = {
  hold: campusRoute('/internal/holds'),
  evidence: campusRoute('/internal/holds/evidence'),
  subject: campusRoute('/internal/holds/subject'),
  visibility: campusRoute('/internal/holds/visibility'),
  sanctionSubject: campusRoute('/internal/holds/sanction-subject'),
  version: campusRoute('/internal/holds/version'),
};
function campusRoute<P extends `/internal/${string}`>(path: P) {
  return {
    method: 'POST',
    path,
    target: 'campus',
    permission: 'SERVICE',
    callers: ['moderation'],
  } as const;
}
export const moderationScope = z.discriminatedUnion('tier', [
  z.strictObject({ tier: z.literal('platform') }),
  z.strictObject({ tier: z.literal('school'), scopeId: z.uuid() }),
  z.strictObject({ tier: z.literal('group'), scopeId: z.uuid() }),
]);
export const moderationHoldInput = moderationTarget.extend({
  caseId: z.uuid(),
  version: z.int().positive(),
  reporterId: z.uuid(),
});
export const moderationHoldResult = z.discriminatedUnion('available', [
  z.strictObject({ available: z.literal(false) }),
  z.strictObject({
    available: z.literal(true),
    scope: moderationScope,
    reach: z.int().nonnegative(),
  }),
]);
export const moderationContentVersion = z.strictObject({
  item: z
    .strictObject({
      version: z.int().positive(),
      scope: moderationScope,
      visible: z.boolean(),
      reportable: z.literal(true).optional(),
      canonicalId: z.uuid(),
      audienceChecked: z.literal(true).optional(),
    })
    .nullable(),
});
export const moderationCaseParams = z.strictObject({ caseId: z.uuid() });
export const moderationEvidence = z.strictObject({
  media: mediaEvidenceResult.optional(),
  context: z
    .strictObject({
      post: z.string().nullable(),
      comments: z.array(z.strictObject({ id: z.uuid(), body: z.string() })),
    })
    .optional(),
  evidence: z
    .strictObject({
      body: z.string(),
      anonymous: z.boolean(),
      version: z.int().positive(),
      state: z.enum(['visible', 'hidden', 'removed', 'expired']),
    })
    .nullable(),
});
export const moderationActionKind = z.enum([
  'hide',
  'remove',
  'restore',
  'warn',
  'timeout',
  'ban',
]);
const moderationJustification = z.strictObject({
  rule: z.string().trim().min(1).max(128).optional(),
  reason: moderationNote.optional(),
  ruleId: moderationRuleId.optional(),
  note: moderationNote.optional(),
});
type ModerationJustification = z.output<typeof moderationJustification>;
const hasJustification = ({ ruleId, rule, reason }: ModerationJustification) =>
  ruleId !== undefined || (rule !== undefined && reason !== undefined);
export const moderationAction = moderationJustification
  .extend({
    operationId: z.uuid(),
    kind: moderationActionKind,
    durationMinutes: z.int().positive().optional(),
  })
  .refine(hasJustification)
  .refine(
    (data) =>
      (data.kind === 'timeout') === (data.durationMinutes !== undefined),
  );
export const moderationClose = moderationJustification
  .extend({ outcome: moderationOutcome })
  .refine(hasJustification);
export const moderationAppeal = z.strictObject({
  body: z.string().trim().min(1).max(2000),
});
export const moderationAppealDecision = moderationJustification
  .extend({
    result: z.enum(['uphold', 'reduce', 'overturn']),
    durationMinutes: z.int().positive().optional(),
  })
  .refine(hasJustification)
  .refine(
    ({ result, durationMinutes }) =>
      result === 'reduce' || durationMinutes === undefined,
  );
export const moderationQueueQuery = z
  .strictObject({
    tier: moderationTier,
    scopeId: z.uuid().optional(),
    appeals: z.enum(['true', 'false']).optional(),
    offset: z
      .string()
      .regex(/^(0|[1-9][0-9]{0,6})$/u)
      .optional(),
  })
  .refine(
    (query) => (query.tier === 'platform') === (query.scopeId === undefined),
  );
export const moderationCase = moderationTarget.extend({
  id: z.uuid(),
  version: z.int().positive(),
  scope: moderationScope,
  priority: moderationPriority,
  reportCount: z.int().nonnegative(),
  evidenceAvailable: z.boolean(),
  openedAt: z.iso.datetime(),
  claimedByMe: z.boolean(),
  claimedUntil: z.iso.datetime().nullable(),
  overdue: z.boolean(),
  guidance: z.string().nullable(),
});
export const moderationCaseHistory = z.strictObject({
  actions: z.array(
    z.strictObject({
      kind: z.string(),
      rule: z.string(),
      ruleId: moderationRuleId.optional(),
      reason: z.string(),
      at: z.iso.datetime(),
    }),
  ),
  appeal: z
    .strictObject({
      body: z.string().nullable(),
      result: z.enum(['uphold', 'reduce', 'overturn']).nullable(),
    })
    .nullable(),
});
const moderationScopeLookup = moderationTarget.extend({ reporterId: z.uuid() });
export { moderationScopeLookup };
export const moderationContentSubject = moderationCaseParams.extend({
  userId: z.uuid(),
});
export const moderationContentVisibility = moderationCaseParams.extend({
  operationId: z.uuid(),
  mode: z.enum(['hide', 'remove', 'restore']),
});
export const moderationContentSubjectResult = z.strictObject({
  owns: z.boolean(),
});
export const moderationSanctionSubject = z.strictObject({
  userId: z.uuid().nullable(),
});
export const communityModerationCommand = z
  .strictObject({
    operationId: z.uuid(),
    actorId: z.uuid(),
    groupId: z.uuid(),
    userId: z.uuid(),
    action: z.enum(['ban', 'unban', 'timeout']),
    minutes: z.int().positive().nullable(),
  })
  .refine(({ action, minutes }) => action === 'timeout' || minutes === null);
export const moderationContentApplied = z.strictObject({
  applied: z.boolean(),
});

const empty = z.strictObject({});
function http<
  M extends 'GET' | 'POST',
  P extends `/api/v1/moderation/${string}`,
  I extends `/internal/${string}`,
  Params,
  Query,
  Body,
  Result,
>(
  method: M,
  publicPath: P,
  path: I,
  params: z.ZodType<Params>,
  query: z.ZodType<Query>,
  body: z.ZodType<Body>,
  result: z.ZodType<Result>,
  permission: 'OWN_SESSION' | 'MODERATE_REPORTS' = 'OWN_SESSION',
) {
  return {
    method,
    publicPath,
    path,
    params,
    query,
    body,
    result,
    permission,
    target: 'moderation',
    callers: ['gateway'],
  } as const;
}

export const moderationRoutes = {
  rules: http(
    'GET',
    '/api/v1/moderation/rules',
    '/internal/v1/moderation/rules',
    empty,
    z.union([moderationTarget, moderationCaseParams, moderationScope]),
    empty,
    z.strictObject({ items: z.array(moderationRule) }),
  ),
  version: http(
    'GET',
    '/api/v1/moderation/version',
    '/internal/v1/moderation/version',
    empty,
    moderationTarget,
    empty,
    z.strictObject({ version: z.int().positive() }),
  ),
  report: http(
    'POST',
    '/api/v1/moderation/reports',
    '/internal/v1/moderation/reports',
    empty,
    empty,
    moderationReport,
    moderationReportReceipt,
  ),
  queue: http(
    'GET',
    '/api/v1/moderation/cases',
    '/internal/v1/moderation/cases',
    empty,
    moderationQueueQuery,
    empty,
    z.strictObject({
      items: z.array(moderationCase),
      nextOffset: z.int().nonnegative().nullable(),
    }),
    'MODERATE_REPORTS',
  ),
  history: http(
    'GET',
    '/api/v1/moderation/cases/:caseId/history',
    '/internal/v1/moderation/cases/:caseId/history',
    moderationCaseParams,
    empty,
    empty,
    moderationCaseHistory,
    'MODERATE_REPORTS',
  ),
  mine: http(
    'GET',
    '/api/v1/moderation/cases/:caseId/decision',
    '/internal/v1/moderation/cases/:caseId/decision',
    moderationCaseParams,
    empty,
    empty,
    moderationCaseHistory,
  ),
  claim: http(
    'POST',
    '/api/v1/moderation/cases/:caseId/claim',
    '/internal/v1/moderation/cases/:caseId/claim',
    moderationCaseParams,
    empty,
    empty,
    moderationCase,
    'MODERATE_REPORTS',
  ),
  evidence: http(
    'GET',
    '/api/v1/moderation/cases/:caseId/evidence',
    '/internal/v1/moderation/cases/:caseId/evidence',
    moderationCaseParams,
    empty,
    empty,
    moderationEvidence,
    'MODERATE_REPORTS',
  ),
  action: http(
    'POST',
    '/api/v1/moderation/cases/:caseId/actions',
    '/internal/v1/moderation/cases/:caseId/actions',
    moderationCaseParams,
    empty,
    moderationAction,
    moderationReportReceipt,
    'MODERATE_REPORTS',
  ),
  close: http(
    'POST',
    '/api/v1/moderation/cases/:caseId/close',
    '/internal/v1/moderation/cases/:caseId/close',
    moderationCaseParams,
    empty,
    moderationClose,
    moderationReportReceipt,
    'MODERATE_REPORTS',
  ),
  appeal: http(
    'POST',
    '/api/v1/moderation/cases/:caseId/appeal',
    '/internal/v1/moderation/cases/:caseId/appeal',
    moderationCaseParams,
    empty,
    moderationAppeal,
    moderationReportReceipt,
  ),
  review: http(
    'POST',
    '/api/v1/moderation/cases/:caseId/appeal/decision',
    '/internal/v1/moderation/cases/:caseId/appeal/decision',
    moderationCaseParams,
    empty,
    moderationAppealDecision,
    moderationReportReceipt,
    'MODERATE_REPORTS',
  ),
};
