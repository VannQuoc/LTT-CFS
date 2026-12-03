import type { CredentialMail } from '../application/credential-mail.js';

export function createCredentialMailLog(
  log: (event: string) => void,
): CredentialMail {
  return {
    async send({ kind }) {
      log(`identity.mail.preview.${kind}`);
    },
  };
}
