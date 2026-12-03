type SessionActor = { userId: string; sessionId: string };

export type Factor = {
  secretEnc: Buffer;
  digits: number;
  periodSeconds: number;
  enrollmentSessionId: string | null;
  enrollmentExpiresAt: Date | null;
  lastCounter: bigint;
};

export interface MfaSession {
  now: Date;
  createdAt: Date;
  verifiedAt: Date | null;
  platformAdmin: boolean;
  factor: Factor | undefined;
  stage(factor: Factor): Promise<void>;
  activate(counter: bigint, codeHashes: Buffer[]): Promise<void>;
  consume(hash: Buffer): Promise<boolean>;
  useTotp(counter: bigint): Promise<void>;
  markVerified(): Promise<void>;
}

export interface MfaStore {
  withSession<T>(
    actor: SessionActor,
    run: (session: MfaSession) => Promise<T>,
  ): Promise<T | undefined>;
}

type MfaPolicy = {
  periodSeconds: number;
  digits: number;
  windowSteps: number;
  enrollmentSeconds: number;
  recoveryCodeCount: number;
  reauthMinutes: number;
  requiredForStaff: boolean;
};

export type FactorProof = { kind: 'totp' | 'recovery'; code: string };
type CheckRate = (
  action: 'mfa-start' | 'mfa-confirm' | 'mfa-verify',
  userId: string,
) => Promise<boolean>;
type MfaCrypto = {
  newFactor(userId: string): { secret: string; secretEnc: Buffer };
  counter(
    userId: string,
    factor: Factor,
    code: string,
    now: Date,
    windowSteps: number,
  ): bigint | undefined;
  newCode(): string;
  hashCode(code: string): Buffer;
};

export type StaffAssurance = 'ordinary' | 'reauth_required' | 'staff';

export class Mfa {
  readonly #store: MfaStore;
  readonly #crypto: MfaCrypto;
  readonly #checkRate: CheckRate;
  readonly #policy: () => MfaPolicy;

  constructor(
    store: MfaStore,
    crypto: MfaCrypto,
    checkRate: CheckRate,
    policy: () => MfaPolicy,
  ) {
    this.#store = store;
    this.#crypto = crypto;
    this.#checkRate = checkRate;
    this.#policy = policy;
  }

  async start(actor: SessionActor, hasScopedStaffPermission: boolean) {
    const policy = this.#policy();
    if (!(await this.#checkRate('mfa-start', actor.userId))) return;
    return this.#store.withSession(actor, async (session) => {
      if (
        !(hasScopedStaffPermission || session.platformAdmin) ||
        session.factor?.enrollmentSessionId === null ||
        !this.fresh(session.createdAt, session.now, policy.reauthMinutes)
      )
        return;
      const { secret, secretEnc } = this.#crypto.newFactor(actor.userId);
      await session.stage({
        secretEnc,
        digits: policy.digits,
        periodSeconds: policy.periodSeconds,
        enrollmentSessionId: actor.sessionId,
        enrollmentExpiresAt: new Date(
          session.now.getTime() + policy.enrollmentSeconds * 1000,
        ),
        lastCounter: -1n,
      });
      return {
        secret,
        periodSeconds: policy.periodSeconds,
        digits: policy.digits,
      };
    });
  }

  async confirm(
    actor: SessionActor,
    code: string,
    hasScopedStaffPermission: boolean,
  ) {
    const policy = this.#policy();
    if (!(await this.#checkRate('mfa-confirm', actor.userId))) return;
    return this.#store.withSession(actor, async (session) => {
      const { factor, now } = session;
      if (
        !(hasScopedStaffPermission || session.platformAdmin) ||
        factor?.enrollmentSessionId !== actor.sessionId ||
        !factor.enrollmentExpiresAt ||
        factor.enrollmentExpiresAt <= now ||
        !this.fresh(session.createdAt, now, policy.reauthMinutes)
      )
        return;
      const counter = this.#crypto.counter(
        actor.userId,
        factor,
        code,
        now,
        policy.windowSteps,
      );
      if (counter === undefined) return;

      const recoveryCodes = Array.from(
        { length: policy.recoveryCodeCount },
        () => this.#crypto.newCode(),
      );
      await session.activate(
        counter,
        recoveryCodes.map((code) => this.#crypto.hashCode(code)),
      );
      await session.markVerified();
      return { recoveryCodes };
    });
  }

  async verify(actor: SessionActor, proof: FactorProof) {
    const policy = this.#policy();
    if (!(await this.#checkRate('mfa-verify', actor.userId))) return false;
    return (
      (await this.#store.withSession(actor, async (session) => {
        const { factor } = session;
        if (factor?.enrollmentSessionId !== null) return false;
        if (proof.kind === 'totp') {
          const counter = this.#crypto.counter(
            actor.userId,
            factor,
            proof.code,
            session.now,
            policy.windowSteps,
          );
          if (counter === undefined) return false;
          await session.useTotp(counter);
        } else if (
          !(await session.consume(this.#crypto.hashCode(proof.code)))
        ) {
          return false;
        }
        await session.markVerified();
        return true;
      })) ?? false
    );
  }

  // Call after checking the actor's permission in the requested space.
  async assurance(
    actor: SessionActor,
    hasScopedStaffPermission: boolean,
    sensitive: boolean,
  ) {
    const policy = this.#policy();
    return (
      (await this.#store.withSession<StaffAssurance>(actor, async (session) => {
        if (!hasScopedStaffPermission && !session.platformAdmin)
          return 'ordinary';
        if (
          policy.requiredForStaff &&
          (session.factor?.enrollmentSessionId !== null || !session.verifiedAt)
        )
          return 'ordinary';
        const lastProof = session.verifiedAt ?? session.createdAt;
        return sensitive &&
          !this.fresh(lastProof, session.now, policy.reauthMinutes)
          ? 'reauth_required'
          : 'staff';
      })) ?? 'ordinary'
    );
  }

  systemAdminAssurance(actor: SessionActor) {
    const { reauthMinutes } = this.#policy();
    return this.#store.withSession(actor, async (session) => ({
      systemAdmin: session.platformAdmin,
      verified:
        session.platformAdmin &&
        session.factor?.enrollmentSessionId === null &&
        session.verifiedAt !== null &&
        this.fresh(session.verifiedAt, session.now, reauthMinutes),
    }));
  }

  private fresh(proof: Date, now: Date, minutes: number) {
    const age = now.getTime() - proof.getTime();
    return age >= 0 && age < minutes * 60_000;
  }
}
