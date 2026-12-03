import { normalizeAppearance } from '../model/preferences';

export function fakePreferences(account: string, init?: RequestInit) {
  const key = 'ltt-demo-preferences-' + account;
  if (init?.method === 'PUT') {
    const body = JSON.parse(String(init.body)) as { appearance: unknown };
    const appearance = normalizeAppearance(body.appearance);
    localStorage.setItem(key, JSON.stringify(appearance));
    return Response.json({ appearance });
  }
  const appearance = normalizeAppearance(
    JSON.parse(localStorage.getItem(key) ?? 'null'),
  );
  return Response.json({ appearance });
}
