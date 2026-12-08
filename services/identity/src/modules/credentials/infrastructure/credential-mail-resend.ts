import { createHmac, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Resend } from 'resend';
import type {
  CredentialMailMessage,
  MailTransport,
} from '../application/credential-mail.js';

type RetryPolicy = { timeoutMs: number; retries: number; retryDelayMs: number };

function escapeHtml(value: string) {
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

export function createCredentialMailResend(options: {
  apiKey: string;
  from: string;
  origin: string;
  hashKey: string;
  policy: () => RetryPolicy;
}): MailTransport {
  const resend = new Resend(options.apiKey, {
    baseUrl: 'https://api.resend.com',
  });

  return {
    async send(message) {
      const { timeoutMs, retries, retryDelayMs } = options.policy();
      const payload = {
        ...render(message, options.origin),
        from: options.from,
        to: [message.email],
      };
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
    },
  };
}
