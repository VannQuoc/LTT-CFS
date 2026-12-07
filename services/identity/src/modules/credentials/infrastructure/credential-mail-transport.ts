import type { MailTransport } from '../application/credential-mail.js';

export function selectMailTransport(options: {
  selected: () => 'log' | 'resend';
  maySend: (email: string) => boolean;
  log: MailTransport;
  resend: MailTransport | undefined;
  onFailure: () => void;
}): MailTransport {
  return {
    async send(message) {
      if (options.selected() === 'log') return options.log.send(message);
      try {
        if (!options.resend || !options.maySend(message.email))
          throw new Error('Kênh gửi email chưa sẵn sàng.');
        await options.resend.send(message);
      } catch {
        options.onFailure();
        throw new Error('Không gửi được email giao dịch.');
      }
    },
  };
}
