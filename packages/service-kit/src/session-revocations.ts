import {
  identityRevocationSnapshot,
  identitySessionRevokedEvent,
  maxAccessTokenTtlSeconds,
} from '@ltt/contracts';

export function createSessionRevocationIndex(now = Date.now) {
  const expiresBySession = new Map<string, number>();

  function record({
    entity_id,
    payload,
  }: {
    entity_id: string;
    payload: { revokedAt: string };
  }) {
    // PostgreSQL snapshot timestamps can include microseconds.
    const expiresAt =
      Date.parse(payload.revokedAt) + maxAccessTokenTtlSeconds * 1000 + 1;
    const id = entity_id.toLowerCase();
    if (expiresAt > now() && expiresAt > (expiresBySession.get(id) ?? 0))
      expiresBySession.set(id, expiresAt);
  }

  return {
    async hydrate(loadPage: (cursor: string | undefined) => Promise<unknown>) {
      let cursor: string | undefined;
      do {
        const page = identityRevocationSnapshot.parse(await loadPage(cursor));
        for (const item of page.items) record(item);
        if (page.nextCursor !== null && page.nextCursor === cursor)
          throw new Error('Snapshot thu hồi không tiến tới trang kế tiếp.');
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
    },
    async handle(event: unknown) {
      record(identitySessionRevokedEvent.parse(event));
    },
    isRevoked(sessionId: string) {
      return (expiresBySession.get(sessionId.toLowerCase()) ?? 0) > now();
    },
    prune() {
      const timestamp = now();
      for (const [sessionId, expiresAt] of expiresBySession) {
        if (expiresAt <= timestamp) expiresBySession.delete(sessionId);
      }
    },
  };
}
