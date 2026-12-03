import type { CredentialMail } from '../application/credential-mail.js';
import type { CredentialMailMessage } from '../application/credential-mail.js';

export function createCredentialMailLog(
  log: (
    event: `identity.mail.preview.${CredentialMailMessage['kind']}`,
  ) => void,
): CredentialMail {
  return {
    async send({ kind }) {
      log(`identity.mail.preview.${kind}`);
    },
  };
}
