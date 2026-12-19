import { normalizeEmail, validPasswordSize } from '../domain/credentials.js';
import type { PasswordPolicy } from '../domain/credentials.js';
import { PasswordHashBusy } from './ports.js';
import type {
  CredentialStore,
  PasswordBlock,
  PasswordGate,
  PasswordHasher,
  PasswordRequest,
  RegistrationAcademic,
  VerifiedCredential,
} from './ports.js';

type Input = PasswordRequest & { password: string };
type Unavailable =
  | { ok: false; code: 'unavailable' }
  | { ok: false; code: 'hash_busy'; retryAfterSeconds: number };

function unavailable(error: unknown): Unavailable {
  if (error instanceof PasswordHashBusy) {
    return {
      ok: false,
      code: 'hash_busy',
      retryAfterSeconds: error.retryAfterSeconds,
    };
  }
  // Adapter errors can include query parameters. Keep them inside the use case.
  return { ok: false, code: 'unavailable' };
}

export class PasswordAccounts {
  readonly #store: CredentialStore;
  readonly #hasher: PasswordHasher;
  readonly #gate: PasswordGate;

  constructor(
    store: CredentialStore,
    hasher: PasswordHasher,
    gate: PasswordGate,
  ) {
    this.#store = store;
    this.#hasher = hasher;
    this.#gate = gate;
  }

  async register(
    input: Input & {
      displayName?: string;
      inviteCode?: string | undefined;
      grade?: RegistrationAcademic['grade'];
      classId?: string | undefined;
      className?: string | undefined;
      schoolName?: string;
    },
    policy: PasswordPolicy,
  ): Promise<
    | { ok: true; userId: string }
    | { ok: false; code: 'invalid_registration' }
    | { ok: false; code: 'email_taken' }
    | PasswordBlock
    | Unavailable
  > {
    const email = normalizeEmail(input.email);
    if (
      !email ||
      !validPasswordSize(input.password, policy.maxBytes) ||
      [...input.password].length < policy.minLength
    ) {
      return { ok: false, code: 'invalid_registration' };
    }

    try {
      const decision = await this.#gate.check('register', {
        email,
        source: input.source,
        challengeToken: input.challengeToken,
      });
      if (!decision.ok) return decision;

      const passwordHash = await this.#hasher.hash(input.password);
      const academic =
        input.grade || input.classId || input.className
          ? {
              schoolName: input.schoolName ?? '',
              grade: input.grade,
              classId: input.classId,
              className: input.className,
            }
          : undefined;
      const userId =
        input.inviteCode === undefined
          ? await this.#store.create(
              email,
              passwordHash,
              input.displayName,
              ...(academic ? [academic] : []),
            )
          : this.#store.createWithInvite
            ? await this.#store.createWithInvite(
                email,
                passwordHash,
                input.displayName,
                input.inviteCode,
                ...(academic ? [academic] : []),
              )
            : null;
      if (userId === null) return { ok: false, code: 'invalid_registration' };
      return userId ? { ok: true, userId } : { ok: false, code: 'email_taken' };
    } catch (error) {
      return unavailable(error);
    }
  }

  async verifyLogin(
    input: Input,
    policy: Pick<PasswordPolicy, 'maxBytes'>,
  ): Promise<
    | ({ ok: true } & VerifiedCredential)
    | { ok: false; code: 'invalid_credentials' }
    | PasswordBlock
    | Unavailable
  > {
    const email = normalizeEmail(input.email);
    if (!email || !validPasswordSize(input.password, policy.maxBytes)) {
      return { ok: false, code: 'invalid_credentials' };
    }

    const request = { email, source: input.source };
    try {
      const decision = await this.#gate.check('login', {
        ...request,
        challengeToken: input.challengeToken,
      });
      if (!decision.ok) return decision;

      const credential = await this.#store.find(email);
      const matches = await this.#hasher.verify(
        credential?.passwordHash,
        input.password,
      );
      if (!credential || !matches) {
        await this.#gate.recordFailure(request);
        return { ok: false, code: 'invalid_credentials' };
      }
      return {
        ok: true,
        userId: credential.userId,
        credentialVersion: credential.credentialVersion,
      };
    } catch (error) {
      return unavailable(error);
    }
  }
}
