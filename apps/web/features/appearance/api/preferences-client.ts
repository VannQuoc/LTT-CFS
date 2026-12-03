import { normalizeAppearance } from '../model/preferences';
import type { Appearance } from '../model/preferences';

const path = '/api/identity/me/preferences';

export function createPreferencesClient(
  request: typeof fetch,
  getToken: () => string | undefined,
) {
  async function send(signal: AbortSignal, choice?: Appearance) {
    const token = getToken();
    if (!token) throw new Error('Thiếu phiên đăng nhập');
    const response = await request(path, {
      method: choice ? 'PUT' : 'GET',
      headers: {
        authorization: 'Bearer ' + token,
        ...(choice && { 'content-type': 'application/json' }),
      },
      ...(choice && { body: JSON.stringify({ appearance: choice }) }),
      signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    if (response.status !== 200) throw new Error('Chưa đồng bộ được giao diện');
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || !('appearance' in body)) {
      throw new Error('Thiếu tuỳ chọn giao diện');
    }
    return normalizeAppearance(body.appearance);
  }

  return {
    read: (signal: AbortSignal) => send(signal),
    save: (value: Appearance, signal: AbortSignal) => send(signal, value),
  };
}
