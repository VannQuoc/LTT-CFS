export type GoogleFlow = { nonce: string; verifier: string };
export type GoogleClaims = { subject: string; email: string };
type SessionActor = { userId: string; sessionId: string };
type VerifiedCredential = { userId: string; credentialVersion: number };
type IssuedSession =
  | {
      ok: true;
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
      refreshExpiresAt: Date;
    }
  | { ok: false; code: 'invalid_credentials' | 'unavailable' };

export interface GoogleProvider {
  authorize(flow: GoogleFlow, state: string): string;
  // Email comes from a verified, normalized provider claim.
  exchange(code: string, flow: GoogleFlow): Promise<GoogleClaims | undefined>;
}

export interface GoogleStore {
  save(
    flow: GoogleFlow & {
      stateHash: Buffer;
      browserHash: Buffer;
      linkSession: string | null;
    },
    ttlSeconds: number,
  ): Promise<void>;
  take(
    stateHash: Buffer,
    browserHash: Buffer,
    linkSession: string | null,
  ): Promise<GoogleFlow | undefined>;
  active(actor: SessionActor): Promise<boolean>;
  find(
    subject: string,
    email: string,
  ): Promise<{ userId: string; linked: boolean } | undefined>;
  create(
    claims: GoogleClaims,
  ): Promise<VerifiedCredential | 'ownership_required' | 'provider_conflict'>;
  linked(
    subject: string,
    userId: string,
  ): Promise<VerifiedCredential | undefined>;
  link(actor: SessionActor, subject: string): Promise<boolean>;
}

export type GoogleSchoolPolicy = { schoolId: string; override?: boolean };
type GooglePolicy = {
  platformEnabled: () => boolean;
  // Resolve membership from its owner and return only explicit school overrides.
  // An undefined user ID is a Google registration without an existing account.
  schools: (
    userId: string | undefined,
  ) => Promise<readonly GoogleSchoolPolicy[]>;
  registrationEnabled: () => boolean;
  ttlSeconds: () => number;
};

type GoogleTokens = { create: () => string; hash: (value: string) => Buffer };
type OpenSession = (
  credential: VerifiedCredential & { device: string },
) => Promise<IssuedSession>;
type CheckSource = (source: string) => Promise<number | undefined>;

export class GoogleAuth {
  readonly #store: GoogleStore;
  readonly #provider: GoogleProvider;
  readonly #openSession: OpenSession;
  readonly #checkSource: CheckSource;
  readonly #tokens: GoogleTokens;
  readonly #policy: GooglePolicy;

  constructor(
    store: GoogleStore,
    provider: GoogleProvider,
    openSession: OpenSession,
    checkSource: CheckSource,
    tokens: GoogleTokens,
    policy: GooglePolicy,
  ) {
    this.#store = store;
    this.#provider = provider;
    this.#openSession = openSession;
    this.#checkSource = checkSource;
    this.#tokens = tokens;
    this.#policy = policy;
  }

  async start(source: string, actor?: SessionActor) {
    const ttlSeconds = this.#policy.ttlSeconds();
    if (!this.#policy.platformEnabled())
      return { code: 'google_disabled' } as const;
    const retryAfterSeconds = await this.#checkSource(source);
    if (retryAfterSeconds !== undefined)
      return { code: 'rate_limited', retryAfterSeconds } as const;
    if (actor && !(await this.#store.active(actor)))
      return { code: 'invalid_session' } as const;
    const state = this.#tokens.create();
    const browser = this.#tokens.create();
    const flow = {
      nonce: this.#tokens.create(),
      verifier: this.#tokens.create(),
    };
    await this.#store.save(
      {
        ...flow,
        stateHash: this.#tokens.hash(state),
        browserHash: this.#tokens.hash(browser),
        linkSession: actor?.sessionId ?? null,
      },
      ttlSeconds,
    );
    return {
      code: 'started',
      url: this.#provider.authorize(flow, state),
      browser,
      ttlSeconds,
    } as const;
  }

  async finish(
    input: { state: string; browser: string; code: string; device: string },
    actor?: SessionActor,
  ) {
    if (!this.#policy.platformEnabled())
      return { code: 'google_disabled' } as const;
    if (actor && !(await this.#store.active(actor)))
      return { code: 'invalid_session' } as const;
    const flow = await this.#store.take(
      this.#tokens.hash(input.state),
      this.#tokens.hash(input.browser),
      actor?.sessionId ?? null,
    );
    if (!flow) return { code: 'invalid_google_callback' } as const;
    const claims = await this.#provider.exchange(input.code, flow);
    if (!claims) return { code: 'invalid_google_callback' } as const;
    const { subject, email } = claims;
    if (!this.#policy.platformEnabled())
      return { code: 'google_disabled' } as const;

    const existing = actor ? undefined : await this.#store.find(subject, email);
    const schools = await this.#policy.schools(
      actor?.userId ?? existing?.userId,
    );
    if (schools.some(({ override }) => override !== true))
      return { code: 'google_school_disabled' } as const;

    if (actor) {
      return (await this.#store.link(actor, subject))
        ? ({ code: 'linked' } as const)
        : ({ code: 'provider_conflict' } as const);
    }
    if (existing && !existing.linked)
      return { code: 'ownership_required' } as const;
    if (!existing && !this.#policy.registrationEnabled())
      return { code: 'registration_disabled' } as const;
    const credentials = existing
      ? await this.#store.linked(subject, existing.userId)
      : await this.#store.create(claims);
    if (!credentials) return { code: 'invalid_credentials' } as const;
    if (typeof credentials === 'string') return { code: credentials } as const;
    const issued = await this.#openSession({
      ...credentials,
      device: input.device,
    });
    return issued.ok
      ? ({ code: 'authenticated', issued } as const)
      : { code: issued.code };
  }
}
