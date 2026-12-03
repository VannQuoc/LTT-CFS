import { describe, expect, it, vi } from 'vitest';
import { createAuthClient } from '../api/auth-client';
import { describeDevice } from '../model/device';
import { failureMessage } from '../model/messages';
import {
  loginFormSchema,
  passwordMinLength,
  registerFormSchema,
} from '../model/schemas';

const registration = {
  email: 'ban@example.com',
  password: 'a'.repeat(passwordMinLength),
  displayName: 'Bạn mới',
  birthDate: '2009-05-01',
  schoolName: 'THPT Lý Tự Trọng',
};

function respond(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', ...headers },
      }),
  );
}

describe('schema form', () => {
  it('nhận đăng ký hợp lệ và bỏ số điện thoại trống', () => {
    const parsed = registerFormSchema.parse({ ...registration, phone: '  ' });
    expect(parsed.phone).toBeUndefined();
  });

  it('báo lỗi mật khẩu ngắn hơn mức tối thiểu trong registry', () => {
    const result = registerFormSchema.safeParse({
      ...registration,
      password: 'a'.repeat(passwordMinLength - 1),
    });
    expect(result.success).toBe(false);
  });

  it('đăng nhập cần email đúng và mật khẩu không rỗng', () => {
    expect(
      loginFormSchema.safeParse({ email: 'x', password: '' }).success,
    ).toBe(false);
    expect(
      loginFormSchema.safeParse({ email: 'a@b.vn', password: 'p' }).success,
    ).toBe(true);
  });
});

describe('auth client', () => {
  it('coi 202 là đã nhận đăng ký, gửi đúng đường và không gửi thiết bị', async () => {
    const request = respond(202, { accepted: true });
    const result = await createAuthClient(request).register(
      registerFormSchema.parse(registration),
    );
    expect(result).toEqual({ ok: true, value: null });
    const [url, init] = request.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('/api/v1/auth/register');
    expect(JSON.parse(String(init.body))).not.toHaveProperty('device');
  });

  it('trả access token khi đăng nhập thành công', async () => {
    const request = respond(200, {
      accessToken: 'token',
      expiresInSeconds: 600,
    });
    const result = await createAuthClient(request).login(
      { email: 'a@b.vn', password: 'p' },
      'Chrome trên Windows',
    );
    expect(result).toEqual({
      ok: true,
      value: { accessToken: 'token', expiresInSeconds: 600 },
    });
  });

  it('đọc mã lỗi và Retry-After từ problem của identity', async () => {
    const request = respond(
      429,
      {
        type: 'about:blank',
        title: 'Too many',
        status: 429,
        code: 'identity.rate_limited',
      },
      { 'retry-after': '30' },
    );
    const result = await createAuthClient(request).login(
      { email: 'a@b.vn', password: 'p' },
      'x',
    );
    expect(result).toEqual({
      ok: false,
      failure: { code: 'identity.rate_limited', retryAfterSeconds: 30 },
    });
  });

  it('báo lỗi mạng khi fetch ném lỗi', async () => {
    const request = vi.fn(async () => {
      throw new TypeError('offline');
    });
    const result = await createAuthClient(request).login(
      { email: 'a@b.vn', password: 'p' },
      'x',
    );
    expect(result).toEqual({ ok: false, failure: { code: 'network' } });
  });
});

describe('câu báo lỗi', () => {
  it('đăng nhập sai dùng câu chung, không nói email có tồn tại hay không', () => {
    expect(failureMessage({ code: 'identity.invalid_credentials' })).toBe(
      'Email hoặc mật khẩu không đúng.',
    );
  });

  it('nói thời gian phải chờ', () => {
    expect(
      failureMessage({ code: 'identity.rate_limited', retryAfterSeconds: 90 }),
    ).toContain('2 phút');
  });
});

describe('describeDevice', () => {
  it('chỉ lấy trình duyệt và hệ điều hành', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
      ),
    ).toBe('Chrome trên Windows');
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari trên iOS');
    expect(describeDevice('')).toBe('Trình duyệt không rõ');
  });
});
