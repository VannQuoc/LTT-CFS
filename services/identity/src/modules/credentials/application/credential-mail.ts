export type CredentialMailMessage =
  | { kind: 'email_otp'; email: string; code: string }
  | {
      kind: 'password_reset';
      email: string;
      token: string;
      googleOnly: boolean;
    }
  | {
      kind: 'password_changed' | 'session_reuse';
      email: string;
      deliveryId: string;
    };

export interface CredentialMail {
  send(message: CredentialMailMessage): Promise<void>;
}

export type CredentialAction =
  | 'otp_resend'
  | 'otp_verify'
  | 'password_reset'
  | 'password_reset_confirm'
  | 'google-start'
  | 'mfa-start'
  | 'mfa-confirm'
  | 'mfa-verify';
export type RequestLimit = { maxRequests: number; windowSeconds: number };

export interface CredentialRequestLimits {
  take(
    action: CredentialAction,
    key: string,
    policy: RequestLimit,
  ): Promise<boolean>;
}
