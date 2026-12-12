import { createPrivateKey, createPublicKey, sign } from 'node:crypto';

export function createWebPush(
  privatePem: string,
  contact: () => string | undefined,
  origins: () => ReadonlySet<string>,
  timeoutMs: () => number,
  vapidTtlSeconds: () => number,
  send: typeof fetch = fetch,
) {
  const key = createPrivateKey(privatePem);
  const { crv, x, y } = createPublicKey(key).export({ format: 'jwk' });
  if (crv !== 'P-256' || !x || !y)
    throw new Error('Khoá Web Push phải dùng P-256.');
  const publicKey = Buffer.concat([
    Buffer.of(4),
    Buffer.from(x, 'base64url'),
    Buffer.from(y, 'base64url'),
  ]).toString('base64url');
  function endpoint(value: string) {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !origins().has(url.origin) ||
      url.username ||
      url.password ||
      url.hash
    )
      throw new Error('Endpoint Web Push không hợp lệ.');
    return url;
  }
  return {
    publicKey,
    accepts(value: string) {
      try {
        endpoint(value);
        return Boolean(contact());
      } catch {
        return false;
      }
    },
    async deliver(value: string, ttlSeconds: number, now = Date.now()) {
      const url = endpoint(value);
      const sub = contact();
      if (!sub) throw new Error('Chưa có liên hệ Web Push.');
      const encode = (part: object) =>
        Buffer.from(JSON.stringify(part)).toString('base64url');
      const jwt =
        encode({ alg: 'ES256', typ: 'JWT' }) +
        '.' +
        encode({
          aud: url.origin,
          exp: Math.floor(now / 1000) + vapidTtlSeconds(),
          sub,
        });
      const signature = sign('sha256', Buffer.from(jwt), {
        key,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64url');
      const response = await send(url, {
        method: 'POST',
        headers: {
          authorization: `vapid t=${jwt}.${signature}, k=${publicKey}`,
          ttl: String(ttlSeconds),
        },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
      });
      await response.body?.cancel();
      return response.status;
    },
  };
}
