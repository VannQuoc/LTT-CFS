import { z } from 'zod';
import { createGatewayRequest, json, segment } from '@/shared/api/p1-client';

// Schema phía client cho docs/api/moderation.md (hợp đồng gốc:
// packages/contracts moderation-wire.ts). Dùng z.object (không strict) để
// backend thêm trường theo kiểu chỉ thêm mà client không hỏng.
const scope = z.discriminatedUnion('tier', [
  z.object({ tier: z.literal('platform') }),
  z.object({ tier: z.literal('school'), scopeId: z.string() }),
  z.object({ tier: z.literal('group'), scopeId: z.string() }),
]);
const moderationCase = z.object({
  id: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  version: z.int().positive(),
  scope,
  priority: z.string(),
  reportCount: z.int().nonnegative(),
  evidenceAvailable: z.boolean(),
  openedAt: z.string(),
  claimedByMe: z.boolean(),
  claimedUntil: z.string().nullable(),
  overdue: z.boolean(),
  guidance: z.string().nullable(),
});
const queuePage = z.object({
  items: z.array(moderationCase),
  nextOffset: z.int().nonnegative().nullable(),
});
const evidence = z.object({
  media: z.unknown().optional(),
  context: z
    .object({
      post: z.string().nullable(),
      comments: z.array(z.object({ id: z.string(), body: z.string() })),
    })
    .optional(),
  evidence: z
    .object({
      body: z.string(),
      anonymous: z.boolean(),
      version: z.int().positive(),
      state: z.string(),
    })
    .nullable(),
});
const history = z.object({
  actions: z.array(
    z.object({
      kind: z.string(),
      rule: z.string(),
      reason: z.string(),
      at: z.string(),
    }),
  ),
  appeal: z
    .object({
      body: z.string().nullable(),
      result: z.string().nullable(),
    })
    .nullable(),
});
const receipt = z.object({ id: z.string() });

export type ModerationScope = z.output<typeof scope>;
export type ModerationCase = z.output<typeof moderationCase>;
export type ModerationEvidence = z.output<typeof evidence>;
export type ModerationHistory = z.output<typeof history>;
export type ActionKind =
  'hide' | 'remove' | 'restore' | 'warn' | 'timeout' | 'ban';
export type Justification = { rule: string; reason: string };
export type ActionInput = Justification & {
  operationId: string;
  kind: ActionKind;
  durationMinutes?: number;
};
export type CloseInput = Justification & {
  outcome: 'no_violation' | 'violation';
};
export type AppealInput = Justification & {
  result: 'uphold' | 'reduce' | 'overturn';
  durationMinutes?: number;
};

const base = '/v1/moderation/cases';
const casePath = (id: string) => base + '/' + segment(id);

export function createModerationClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  return {
    queue: (
      target: ModerationScope,
      appeals: boolean,
      offset: number | undefined,
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(base, {
          tier: target.tier,
          scopeId: 'scopeId' in target ? target.scopeId : undefined,
          appeals: appeals ? 'true' : undefined,
          offset: offset ? String(offset) : undefined,
        }),
        queuePage,
        { signal },
      ),
    claim: (id: string) =>
      read(casePath(id) + '/claim', moderationCase, { method: 'POST' }),
    evidence: (id: string, signal?: AbortSignal) =>
      read(casePath(id) + '/evidence', evidence, { signal }),
    history: (id: string, signal?: AbortSignal) =>
      read(casePath(id) + '/history', history, { signal }),
    action: (id: string, input: ActionInput) =>
      read(casePath(id) + '/actions', receipt, json(input)),
    close: (id: string, input: CloseInput) =>
      read(casePath(id) + '/close', receipt, json(input)),
    review: (id: string, input: AppealInput) =>
      read(casePath(id) + '/appeal/decision', receipt, json(input)),
  };
}
export type ModerationClient = ReturnType<typeof createModerationClient>;
