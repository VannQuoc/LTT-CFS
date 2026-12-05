import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '../src/service-token.js';

const route = {
  method: 'PUT',
  path: '/internal/v1/admin/settings/platform/values/:key',
} as const;
const gateway = generateKeyPairSync('ed25519');
const sample = generateKeyPairSync('ed25519');
const start = 1_700_000_000_000;
const pem = (pair: typeof gateway) =>
  pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
const issue = createServiceTokenSigner('gateway', pem(gateway), () => start);
const baseline = issue('settings');
const [encodedHeader = '', encodedClaims = '', encodedSignature = ''] =
  baseline.split('.');

function readPart(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;
}

function signedToken(
  overrides: {
    header?: Record<string, unknown>;
    claims?: Record<string, unknown>;
  },
  signer = gateway,
) {
  const parts = [
    { ...readPart(encodedHeader), ...overrides.header },
    { ...readPart(encodedClaims), ...overrides.claims },
  ];
  const input = parts
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.');
  return `${input}.${sign(null, Buffer.from(input), signer.privateKey).toString('base64url')}`;
}

describe('token dịch vụ', () => {
  it('ký cho đúng đích và hết hạn đúng giây thứ 60', async () => {
    expect(readPart(encodedClaims)).toEqual({
      sub: 'service:gateway',
      aud: 'settings',
      iat: start / 1000,
      exp: start / 1000 + 60,
    });
    let time = start + 59_999;
    const validate = createServiceTokenVerifier(
      'settings',
      async () => gateway.publicKey,
      () => time,
    );
    await expect(validate(baseline, route)).resolves.toBe('gateway');
    time++;
    await expect(validate(baseline, route)).resolves.toBeUndefined();
  });

  it('từ chối sai audience, tuyến, phương thức và bên gọi', async () => {
    const keys = vi.fn(async () => gateway.publicKey);
    const validate = createServiceTokenVerifier('settings', keys, () => start);
    await expect(validate(issue('sample'), route)).resolves.toBeUndefined();
    await expect(
      validate(baseline, { ...route, method: 'GET' }),
    ).resolves.toBeUndefined();
    await expect(
      validate(baseline, { ...route, path: '/internal/v1/unregistered' }),
    ).resolves.toBeUndefined();
    const sampleToken = createServiceTokenSigner(
      'sample',
      pem(sample),
      () => start,
    )('settings');
    await expect(validate(sampleToken, route)).resolves.toBeUndefined();
    expect(keys).not.toHaveBeenCalled();
  });

  it('từ chối chữ ký sai, khóa thiếu và khóa của service khác', async () => {
    const validate = createServiceTokenVerifier(
      'settings',
      async () => gateway.publicKey,
      () => start,
    );
    const changed = Buffer.from(encodedSignature, 'base64url');
    changed[0] = (changed[0] ?? 0) ^ 1;
    await expect(
      validate(
        `${encodedHeader}.${encodedClaims}.${changed.toString('base64url')}`,
        route,
      ),
    ).resolves.toBeUndefined();
    const missing = createServiceTokenVerifier(
      'settings',
      async () => undefined,
      () => start,
    );
    await expect(missing(baseline, route)).resolves.toBeUndefined();
    const sampleKid = readPart(
      createServiceTokenSigner(
        'sample',
        pem(sample),
        () => start,
      )('settings').split('.')[0] ?? '',
    ).kid;
    const impostor = signedToken({ header: { kid: sampleKid } }, sample);
    const wrongOwner = createServiceTokenVerifier(
      'settings',
      async () => sample.publicKey,
      () => start,
    );
    await expect(wrongOwner(impostor, route)).resolves.toBeUndefined();
  });

  it('từ chối sai loại token, thuật toán, định dạng và thời hạn', async () => {
    const validate = createServiceTokenVerifier(
      'settings',
      async () => gateway.publicKey,
      () => start,
    );
    for (const token of [
      'bad.jwt',
      baseline + '\n',
      signedToken({ header: { typ: 'JWT' } }),
      signedToken({ header: { alg: 'none' } }),
      signedToken({ claims: { exp: start / 1000 + 61 } }),
      signedToken({
        claims: { iat: start / 1000 + 1, exp: start / 1000 + 61 },
      }),
    ]) {
      await expect(validate(token, route)).resolves.toBeUndefined();
    }
  });

  it('từ chối token hết hạn khi đang lấy khóa và báo lỗi nguồn khóa', async () => {
    let time = start;
    const late = createServiceTokenVerifier(
      'settings',
      async () => {
        time += 60_000;
        return gateway.publicKey;
      },
      () => time,
    );
    await expect(late(baseline, route)).resolves.toBeUndefined();
    const offline = createServiceTokenVerifier(
      'settings',
      async () => {
        throw new Error('NATS offline');
      },
      () => start,
    );
    await expect(offline(baseline, route)).rejects.toThrow('NATS offline');
  });

  it('chấp nhận hai chữ ký trong lúc xoay và từ chối khóa cũ sau khi gỡ', async () => {
    const next = generateKeyPairSync('ed25519');
    const nextToken = createServiceTokenSigner(
      'gateway',
      pem(next),
      () => start,
    )('settings');
    const kidOf = (token: string) =>
      String(readPart(token.split('.')[0] ?? '').kid);
    const oldKid = kidOf(baseline);
    const nextKid = kidOf(nextToken);
    expect(nextKid).not.toBe(oldKid);
    const keys = new Map([[oldKid, gateway.publicKey]]);
    const validate = createServiceTokenVerifier(
      'settings',
      async (kid) => keys.get(kid),
      () => start,
    );
    await expect(validate(nextToken, route)).resolves.toBeUndefined();
    keys.set(nextKid, next.publicKey);
    await expect(validate(baseline, route)).resolves.toBe('gateway');
    await expect(validate(nextToken, route)).resolves.toBe('gateway');
    keys.delete(oldKid);
    await expect(validate(baseline, route)).resolves.toBeUndefined();
    await expect(validate(nextToken, route)).resolves.toBe('gateway');
  });
});
