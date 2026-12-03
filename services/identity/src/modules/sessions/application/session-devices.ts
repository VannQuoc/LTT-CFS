import type { SessionActor, SessionDevice } from '../domain/session.js';

export interface SessionDeviceStore {
  listDevices(
    actor: SessionActor,
    cursor: string | undefined,
    limit: number,
  ): Promise<SessionDevice[] | undefined>;
  revokeDevice(
    actor: SessionActor,
    targetId: string,
  ): Promise<'revoked' | 'invalid_session' | 'session_not_found'>;
}

export class SessionDevices {
  readonly #store: SessionDeviceStore;

  constructor(store: SessionDeviceStore) {
    this.#store = store;
  }

  async list(
    actor: SessionActor,
    cursor: string | undefined,
    pageSize: number,
  ) {
    const items = await this.#store.listDevices(actor, cursor, pageSize + 1);
    if (!items) return;
    return {
      items: items.slice(0, pageSize),
      nextCursor:
        items.length > pageSize
          ? (items[pageSize - 1]?.sessionId ?? null)
          : null,
    };
  }

  revoke(actor: SessionActor, targetId: string) {
    return this.#store.revokeDevice(actor, targetId);
  }
}
