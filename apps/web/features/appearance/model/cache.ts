import { defaultAppearance, normalizeAppearance } from './preferences';
import type { Appearance } from './preferences';

export const appearanceCookie = 'ltt-appearance';
export const appearanceStorageKey = 'ltt-appearance-cache';
export const guestAppearanceKey = 'ltt-appearance-guest';

type Audience = 'account' | 'guest';
type CacheWriter = {
  storage: Pick<Storage, 'setItem'>;
  setCookie: (value: string) => void;
  secure: boolean;
};

function serialize(value: Appearance) {
  return [value.mode, value.accent, value.font, value.textSize].join('.');
}

export function readAppearanceCookie(value: string | undefined): Appearance {
  const parts = value?.split('.');
  if (parts?.length !== 4) return defaultAppearance;
  const [mode, accent, font, textSize] = parts;
  return normalizeAppearance({ mode, accent, font, textSize });
}

export function readCachedAppearance(value: string | null) {
  const [audience, serialized, extra] = (value ?? '').split(':');
  if (
    (audience !== 'account' && audience !== 'guest') ||
    !serialized ||
    extra !== undefined
  )
    return null;
  return { audience, appearance: readAppearanceCookie(serialized) };
}

export function readGuestAppearance(read: () => string | null) {
  try {
    return readAppearanceCookie(read() ?? undefined);
  } catch {
    return defaultAppearance;
  }
}

export function writeAppearanceCache(
  value: Appearance,
  audience: Audience,
  writer: CacheWriter,
) {
  const serialized = serialize(normalizeAppearance(value));
  try {
    writer.setCookie(
      appearanceCookie +
        '=' +
        serialized +
        '; Path=/; Max-Age=31536000; SameSite=Lax' +
        (writer.secure ? '; Secure' : ''),
    );
  } catch {
    /* Bộ đệm lưu trữ của trình duyệt có thể bị khoá. */
  }
  try {
    if (audience === 'guest')
      writer.storage.setItem(guestAppearanceKey, serialized);
    writer.storage.setItem(appearanceStorageKey, audience + ':' + serialized);
  } catch {
    /* Trang hiện tại vẫn áp dụng lựa chọn. */
  }
}
