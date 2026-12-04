export function requestErasureDecision(
  { status, platformAdmin }: { status: string; platformAdmin: boolean },
  freshSession: boolean,
) {
  if (platformAdmin) return 'p1.conflict';
  if (status === 'pending_erasure') return 'pending';
  return freshSession ? 'request' : 'p1.reauth_required';
}

export function canCancelErasure(status: string) {
  return status === 'pending_erasure';
}

export function runErasureBatch(
  store: { eraseDue(now: Date, batchSize: number): Promise<number> },
  batchSize: number,
  clock = () => new Date(),
) {
  return store.eraseDue(clock(), batchSize);
}

export function runErasureRetries(
  store: {
    retryIncomplete(
      now: Date,
      before: Date,
      batchSize: number,
    ): Promise<number>;
  },
  batchSize: number,
  retryMinutes: number,
  clock = () => new Date(),
) {
  const now = clock();
  return store.retryIncomplete(
    now,
    new Date(now.getTime() - retryMinutes * 60_000),
    batchSize,
  );
}

export type ErasureOperation = (actor: {
  userId: string;
  sessionId: string;
}) => Promise<
  | { status: 'none' | 'pending'; dueAt: string | null }
  | 'p1.invalid_session'
  | 'p1.reauth_required'
  | 'p1.conflict'
  | 'p1.not_found'
>;
