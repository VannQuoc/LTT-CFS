export type RevocationPosition = { sessionId: string; revokedAt: string };

export interface SessionRevocationStore {
  listRevocations(
    cursor: RevocationPosition | undefined,
    limit: number,
  ): Promise<readonly RevocationPosition[]>;
  isRevoked(sessionId: string): Promise<boolean>;
}

export class SessionRevocations {
  readonly #store: SessionRevocationStore;

  constructor(store: SessionRevocationStore) {
    this.#store = store;
  }

  async list(cursor: RevocationPosition | undefined, pageSize: number) {
    const rows = await this.#store.listRevocations(cursor, pageSize + 1);
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      items: page.map(({ sessionId, revokedAt }) => ({
        entity_id: sessionId,
        payload: { revokedAt },
      })),
      nextCursor:
        rows.length > pageSize && last
          ? `${last.revokedAt}|${last.sessionId}`
          : null,
    };
  }

  async lookup(sessionId: string) {
    return { revoked: await this.#store.isRevoked(sessionId) };
  }
}
