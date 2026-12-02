import { validRefreshToken } from '../domain/refresh-token.js';
import type { SessionGrant, SessionPolicy } from '../domain/session.js';

export type AccessSigner = (
  session: SessionGrant,
  expiresInSeconds: number,
) => string;

export type NewSession = {
  userId: string;
  credentialVersion: number;
  device: string;
};

export interface SessionStore {
  open<T>(
    input: NewSession & { refreshHash: Buffer },
    policy: SessionPolicy,
    issue: (session: SessionGrant) => T,
  ): Promise<T | undefined>;
  withRefresh<T>(
    hash: Buffer,
    use: (session: LockedRefreshSession, tx: RefreshTransaction) => Promise<T>,
  ): Promise<T | undefined>;
}

export type LockedRefreshSession = SessionGrant & {
  currentHash: Buffer;
  previousHash: Buffer | null;
  graceUntilMs: number | null;
  encryptedToken: Buffer | null;
};

type Rotation = {
  hash: Buffer;
  graceUntil: Date;
  encryptedToken: Buffer | null;
};

export type RefreshTransaction = {
  rotate: (rotation: Rotation) => Promise<void>;
  revokeFamily: () => Promise<void>;
};

export type RefreshCipher = {
  seal: (token: string, sessionId: string) => Buffer;
  open: (sealed: Buffer, sessionId: string) => string;
};

type RefreshPolicy = Pick<SessionPolicy, 'accessTtlSeconds'> & {
  'auth.session.refreshGraceSeconds': number;
};

export type IssuedTokens = {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  refreshExpiresAt: Date;
};

export type IssuedSession =
  | ({ ok: true } & IssuedTokens)
  | {
      ok: false;
      code: 'invalid_credentials' | 'unavailable';
    };

export type RefreshResult =
  | ({ ok: true } & IssuedTokens)
  | { ok: false; code: 'invalid_session' | 'unavailable' };

const invalidSession = { ok: false, code: 'invalid_session' } as const;

export class Sessions {
  readonly #store: SessionStore;
  readonly #signer: AccessSigner;
  readonly #tokens: { create: () => string; hash: (token: string) => Buffer };
  readonly #cipher: RefreshCipher;

  constructor(
    store: SessionStore,
    signer: AccessSigner,
    tokens: { create: () => string; hash: (token: string) => Buffer },
    cipher: RefreshCipher,
  ) {
    this.#store = store;
    this.#signer = signer;
    this.#tokens = tokens;
    this.#cipher = cipher;
  }

  async open(input: NewSession, policy: SessionPolicy): Promise<IssuedSession> {
    try {
      const refreshToken = this.#tokens.create();
      const issued = await this.#store.open(
        { ...input, refreshHash: this.#tokens.hash(refreshToken) },
        policy,
        (session) =>
          this.#issue(
            session,
            this.#accessTtl(session, policy.accessTtlSeconds),
            refreshToken,
          ),
      );
      return issued ?? { ok: false, code: 'invalid_credentials' };
    } catch {
      // An adapter error can include query parameters.
      return { ok: false, code: 'unavailable' };
    }
  }

  async refresh(token: string, policy: RefreshPolicy): Promise<RefreshResult> {
    if (!validRefreshToken(token)) return invalidSession;
    try {
      const hash = this.#tokens.hash(token);
      const result = await this.#store.withRefresh(
        hash,
        async (session, tx) => {
          const ttl = this.#accessTtl(session, policy.accessTtlSeconds);
          if (ttl < 1) return invalidSession;

          if (session.currentHash.equals(hash)) {
            const next = this.#tokens.create();
            const seconds = policy['auth.session.refreshGraceSeconds'];
            const now = session.now.getTime();
            const graceUntil = Math.min(
              now + seconds * 1000,
              session.expiresAt.getTime(),
            );
            await tx.rotate({
              hash: this.#tokens.hash(next),
              graceUntil: new Date(graceUntil),
              encryptedToken:
                graceUntil > now
                  ? this.#cipher.seal(next, session.sessionId)
                  : null,
            });
            return this.#issue(session, ttl, next);
          }

          if (!session.previousHash?.equals(hash)) return invalidSession;
          if (
            session.graceUntilMs === null ||
            session.graceUntilMs <= session.now.getTime()
          ) {
            await tx.revokeFamily();
            return invalidSession;
          }
          if (!session.encryptedToken) throw new Error('Thiếu token kế nhiệm.');
          const current = this.#cipher.open(
            session.encryptedToken,
            session.sessionId,
          );
          if (!session.currentHash.equals(this.#tokens.hash(current))) {
            throw new Error('Bản mã không khớp refresh token.');
          }
          return this.#issue(session, ttl, current);
        },
      );
      return result ?? invalidSession;
    } catch {
      return { ok: false, code: 'unavailable' };
    }
  }

  #accessTtl(session: SessionGrant, maxTtl: number) {
    return Math.min(
      maxTtl,
      Math.floor(session.expiresAt.getTime() / 1000) -
        Math.floor(session.now.getTime() / 1000),
    );
  }

  #issue(
    session: SessionGrant,
    expiresInSeconds: number,
    refreshToken: string,
  ): { ok: true } & IssuedTokens {
    if (expiresInSeconds < 1) throw new Error('Phiên đã hết hạn.');
    return {
      ok: true,
      accessToken: this.#signer(session, expiresInSeconds),
      expiresInSeconds,
      refreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }
}
