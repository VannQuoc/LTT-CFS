import type {
  CredentialMailMessage,
  MailTransport,
} from '../application/credential-mail.js';

export function createCredentialMailLog(
  log: (
    event: `identity.mail.preview.${CredentialMailMessage['kind']}`,
  ) => void,
): MailTransport {
  return {
    async send({ kind }) {
      log(`identity.mail.preview.${kind}`);
    },
  };
}
