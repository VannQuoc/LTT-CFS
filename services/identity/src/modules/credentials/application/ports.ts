export type VerifiedCredential = {
  userId: string;
  credentialVersion: number;
};

export type RegistrationAcademic = {
  schoolName: string;
  grade?: number | undefined;
  classId?: string | undefined;
  className?: string | undefined;
};

export interface CredentialStore {
  create(
    email: string,
    passwordHash: string,
    displayName?: string,
    academic?: RegistrationAcademic,
  ): Promise<string | undefined>;
  createWithInvite?(
    email: string,
    passwordHash: string,
    displayName: string | undefined,
    code: string,
    academic?: RegistrationAcademic,
  ): Promise<string | undefined | null>;
  find(
    email: string,
  ): Promise<(VerifiedCredential & { passwordHash: string }) | undefined>;
}

export type PasswordRequest = Readonly<{
  email: string;
  source: string;
  challengeToken?: string | undefined;
}>;

export type PasswordBlock =
  | { ok: false; code: 'registration_disabled' | 'challenge_required' }
  | { ok: false; code: 'rate_limited'; retryAfterSeconds: number };

export interface PasswordGate {
  check(
    action: 'register' | 'login',
    request: PasswordRequest,
  ): Promise<{ ok: true } | PasswordBlock>;
  recordFailure(request: PasswordRequest): Promise<void>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(passwordHash: string | undefined, password: string): Promise<boolean>;
}

export class PasswordHashBusy extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super('Hàng đợi xác minh thông tin xác thực đã đầy.');
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
