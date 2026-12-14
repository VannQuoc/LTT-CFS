import { createHmac, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Resend } from 'resend';
import type { CreateEmailOptions } from 'resend';
import type {
  CredentialMailMessage,
  MailTransport,
} from '../application/credential-mail.js';

type RetryPolicy = { timeoutMs: number; retries: number; retryDelayMs: number };

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function render(message: CredentialMailMessage, origin: string) {
  switch (message.kind) {
    case 'email_otp': {
      const text = `Mã xác minh email của bạn là ${message.code}. Không chia sẻ mã này với bất kỳ ai.`;
      return {
        subject: 'Mã xác minh email LTT Confession',
        text,
        html: `<p>${escapeHtml(text)}</p>`,
      };
    }
    case 'password_reset': {
      const link = new URL('/reset-password', origin);
      link.hash = new URLSearchParams({ token: message.token }).toString();
      const action = message.googleOnly
        ? 'Tạo mật khẩu cho tài khoản Google'
        : 'Đặt lại mật khẩu';
      const googleNote = message.googleOnly
        ? 'Bạn thường đăng nhập bằng Google. '
        : '';
      const note =
        'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này.';
      return {
        subject: `${action} · LTT Confession`,
        text: `${googleNote}${action} tại ${link.href}\n\n${note}`,
        html: `<p>${googleNote}<a href="${escapeHtml(link.href)}">${action}</a></p><p>${note}</p>`,
      };
    }
    case 'export_ready': {
      const href = new URL('/settings/devices', origin).href;
      const subject = 'Bản xuất dữ liệu LTT Confession đã xong';
      const note = 'Đăng nhập và mở Cài đặt để tải dữ liệu của bạn.';
      return {
        subject,
        text: note + ' ' + href,
        html: `<p>Đăng nhập và mở <a href="${escapeHtml(href)}">Cài đặt</a> để tải dữ liệu của bạn.</p>`,
      };
    }
    case 'password_changed':
    case 'session_reuse': {
      const passwordChanged = message.kind === 'password_changed';
      const subject = passwordChanged
        ? 'Mật khẩu LTT Confession đã đổi'
        : 'Cảnh báo phiên đăng nhập LTT Confession';
      const event = passwordChanged
        ? 'Mật khẩu của bạn vừa được đổi.'
        : 'Hệ thống đã thu hồi một phiên đăng nhập do phát hiện phiên được dùng lại.';
      const text = `${event} Nếu bạn không nhận ra hoạt động này, hãy kiểm tra tài khoản ngay.`;
      return { subject, text, html: `<p>${text}</p>` };
    }
  }
}

type SenderOptions = {
  apiKey: string;
  from: string | (() => string | null);
  policy: () => RetryPolicy;
};
type ResendMessage = Pick<CreateEmailOptions, 'to' | 'headers'> & {
  subject: string;
  text: string;
  html: string;
};

export function createResendSender(options: SenderOptions) {
  const resend = new Resend(options.apiKey, {
    baseUrl: 'https://api.resend.com',
  });
  return async (
    message: ResendMessage,
    idempotencyKey: string,
    savedFrom?: string | null,
  ) => {
    const { timeoutMs, retries, retryDelayMs } = options.policy();
    const from =
      savedFrom ??
      (typeof options.from === 'function' ? options.from() : options.from);
    if (!from) throw new Error('Chưa có địa chỉ gửi email.');
    const payload = { ...message, from };
    for (let attempt = 0; attempt <= retries; attempt++) {
      const response = await resend.emails
        .send(payload, {
          idempotencyKey,
          signal: AbortSignal.timeout(timeoutMs),
        })
        .catch(() => undefined);
      if (response?.data) return;
      const status = response?.error?.statusCode;
      const retryable =
        status == null ||
        status === 429 ||
        status >= 500 ||
        response?.error?.name === 'concurrent_idempotent_requests';
      if (!retryable || attempt === retries) break;
      await setTimeout(retryDelayMs);
    }
    throw new Error('Không gửi được email giao dịch.');
  };
}

export function createCredentialMailResend(
  options: SenderOptions & {
    origin: string;
    hashKey: string;
  },
): MailTransport {
  return credentialResendTransport(createResendSender(options), options);
}

export function credentialResendTransport(
  send: ReturnType<typeof createResendSender>,
  options: { origin: string; hashKey: string },
): MailTransport {
  return {
    send(message) {
      const idempotencyKey =
        'deliveryId' in message
          ? createHmac('sha256', options.hashKey)
              .update(
                JSON.stringify([
                  message.kind,
                  message.deliveryId,
                  message.email,
                ]),
              )
              .digest('hex')
          : randomUUID();
      return send(
        { ...render(message, options.origin), to: [message.email] },
        idempotencyKey,
      );
    },
  };
}
