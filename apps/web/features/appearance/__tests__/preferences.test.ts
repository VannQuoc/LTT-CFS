import { describe, expect, it, vi } from 'vitest';
import { createPreferencesClient } from '../api/preferences-client';
import {
  appearanceStorageKey,
  guestAppearanceKey,
  readAppearanceCookie,
  readCachedAppearance,
  readGuestAppearance,
  writeAppearanceCache,
} from '../model/cache';
import {
  appearanceAttributes,
  defaultAppearance,
  normalizeAppearance,
} from '../model/preferences';
import type { Appearance } from '../model/preferences';

const custom: Appearance = {
  mode: 'dark',
  accent: 'lagoon-teal',
  font: 'fraunces',
  textSize: 'lg',
};

describe('Lựa chọn giao diện', () => {
  it('dùng mặc định khi thiếu cookie hoặc các giá trị không hợp lệ', () => {
    expect(readAppearanceCookie(undefined)).toEqual(defaultAppearance);
    expect(readAppearanceCookie('mau-tu-do')).toEqual(defaultAppearance);
    expect(readAppearanceCookie('night.__proto__.unsupported.xl')).toEqual(
      defaultAppearance,
    );
    expect(
      normalizeAppearance({
        mode: 'system',
        accent: 'constructor',
        textSize: 'sm',
      }),
    ).toEqual({ ...defaultAppearance, mode: 'system', textSize: 'sm' });
  });

  it('ánh xạ cùng bộ giá trị vào dữ liệu HTML khi render lần đầu', () => {
    expect(
      appearanceAttributes(
        readAppearanceCookie('dark.lagoon-teal.fraunces.lg'),
      ),
    ).toEqual({
      'data-theme': 'dark',
      'data-accent': 'lagoon-teal',
      'data-font': 'fraunces',
      'data-text-size': 'lg',
    });
  });

  it('ghi bộ đệm có thể đọc lại và giữ lựa chọn khách riêng', () => {
    const setItem = vi.fn();
    const setCookie = vi.fn();
    writeAppearanceCache(custom, 'guest', {
      storage: { setItem },
      setCookie,
      secure: true,
    });
    expect(setCookie).toHaveBeenCalledWith(
      'ltt-appearance=dark.lagoon-teal.fraunces.lg; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
    expect(setItem).toHaveBeenCalledWith(
      guestAppearanceKey,
      'dark.lagoon-teal.fraunces.lg',
    );
    expect(
      readCachedAppearance(String(setItem.mock.calls.at(-1)?.[1])),
    ).toEqual({ audience: 'guest', appearance: custom });

    setItem.mockClear();
    writeAppearanceCache(defaultAppearance, 'account', {
      storage: { setItem },
      setCookie,
      secure: false,
    });
    expect(setItem).toHaveBeenCalledExactlyOnceWith(
      appearanceStorageKey,
      'account:light.uniform-blue.lexend.md',
    );
    expect(
      readCachedAppearance('unknown:dark.lagoon-teal.fraunces.lg'),
    ).toBeNull();
  });

  it('vẫn dùng được mặc định khi trình duyệt khoá lưu trữ', () => {
    const denied = () => {
      throw new Error('Bộ đệm bị khoá');
    };
    expect(readGuestAppearance(denied)).toEqual(defaultAppearance);
    expect(() =>
      writeAppearanceCache(custom, 'guest', {
        storage: { setItem: denied },
        setCookie: denied,
        secure: true,
      }),
    ).not.toThrow();
  });
});

describe('API lựa chọn giao diện', () => {
  const signal = new AbortController().signal;

  it('đọc rồi gửi đúng hợp đồng bằng access token hiện tại', async () => {
    let token = 'read-token';
    const request = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () =>
        Response.json({ appearance: defaultAppearance }),
      )
      .mockImplementationOnce(async () =>
        Response.json({ appearance: custom }),
      );
    const client = createPreferencesClient(request, () => token);

    await expect(client.read(signal)).resolves.toEqual(defaultAppearance);
    expect(request).toHaveBeenNthCalledWith(1, '/api/identity/me/preferences', {
      method: 'GET',
      headers: { authorization: 'Bearer read-token' },
      signal,
      cache: 'no-store',
      credentials: 'omit',
    });

    token = 'write-token';
    await expect(client.save(custom, signal)).resolves.toEqual(custom);
    expect(request).toHaveBeenNthCalledWith(2, '/api/identity/me/preferences', {
      method: 'PUT',
      headers: {
        authorization: 'Bearer write-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ appearance: custom }),
      signal,
      cache: 'no-store',
      credentials: 'omit',
    });
  });

  it('từ chối lỗi upstream và dữ liệu thiếu để bộ điều khiển có thể hoàn tác', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => new Response(null, { status: 400 }))
      .mockImplementationOnce(async () => Response.json({}));
    const client = createPreferencesClient(request, () => 'token');
    await expect(client.save(custom, signal)).rejects.toThrow('Chưa đồng bộ');
    await expect(client.read(signal)).rejects.toThrow('Thiếu tuỳ chọn');
    await expect(
      createPreferencesClient(request, () => undefined).read(signal),
    ).rejects.toThrow('Thiếu phiên');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
