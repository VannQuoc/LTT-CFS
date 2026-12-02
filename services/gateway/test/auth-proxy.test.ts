import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import {
  accessTokenPublicJwk,
  createAccessTokenVerifier,
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import { describe, expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import { createGatewayAuthentication } from '../src/authentication.js';
import { createInternalHttp } from '../src/internal-http.js';

const publicOrigin = 'https://ltt.example';
const identityOrigin = 'http://identity.example';
const peer = '192.0.2.7';
const incoming = 'a'.repeat(43);
const outgoing = 'b'.repeat(43);
const accessBody = {
  accessToken: 'new-access-token',
  expiresInSeconds: 600,
  refreshToken: outgoing,
  refreshExpiresAt: '2027-01-01T00:00:00Z',
};
const credentials = {
  email: 'account@example.test',
  password: 'password',
  device: 'Web',
};

async function fixture() {
  const key = generateKeyPairSync('ed25519');
  const sessionId = randomUUID();
  const userId = randomUUID();
  const keys = new Map<string, typeof key.publicKey>();
  let clock = 0;
  const readSnapshot = vi.fn(async (_cursor?: string) => ({
    items: [],
    nextCursor: null,
  }));
  const lookup = vi.fn(async (_sessionId: string) => false);
  const auth = createGatewayAuthentication({
    verify: createAccessTokenVerifier({
      issuer: 'identity',
      audience: 'ltt',
      keyFor: async (kid) => keys.get(kid),
    }),
    list: readSnapshot,
    lookup,
    maxLagMs: () => 30_000,
    clock: () => clock,
  });
  const fetcher = vi.fn<typeof fetch>();
  const verifyService = createServiceTokenVerifier(
    'identity',
    async () => key.publicKey,
  );
  const call = createInternalHttp({
    origins: new Map([['identity', identityOrigin]]),
    sign: createServiceTokenSigner(
      'gateway',
      key.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    ),
    timeoutMs: () => 5000,
    fetcher,
  });
  const app = await createServiceApp(
    createGatewayService({
      call,
      authenticate: auth.authenticate,
      publicOrigin,
      trustedPeers: [peer],
      async initialize() {
        await auth.hydrate();
      },
      async isReady() {
        return auth.ready;
      },
      async stop() {},
      async close() {},
    }),
    createLogger('silent'),
  );
  return {
    app,
    auth,
    lookup,
    fetcher,
    sessionId,
    verifyService,
    setClock(value: number) {
      clock = value;
    },
    issue(sid = sessionId) {
      const signing = generateKeyPairSync('ed25519');
      const { kid } = accessTokenPublicJwk(signing.publicKey);
      keys.set(kid, signing.publicKey);
      const encode = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url');
      const issued = Math.floor(Date.now() / 1000);
      const input = [
        encode({ alg: 'EdDSA', typ: 'access+jwt', kid }),
        encode({
          iss: 'identity',
          aud: 'ltt',
          sub: userId,
          sid,
          jti: randomUUID(),
          iat: issued,
          exp: issued + 600,
        }),
      ].join('.');
      return {
        kid,
        authorization: `Bearer ${input}.${sign(null, Buffer.from(input), signing.privateKey).toString('base64url')}`,
      };
    },
    retire(kid: string) {
      keys.delete(kid);
    },
  };
}

describe('Gateway HTTP theo contracts', () => {
  it('chuyển đăng ký và đăng nhập bằng IP Tunnel và token có đúng đích', async () => {
    const { app, fetcher, verifyService } = await fixture();
    try {
      fetcher
        .mockResolvedValueOnce(
          Response.json({ accepted: true }, { status: 202 }),
        )
        .mockResolvedValueOnce(Response.json(accessBody));
      for (const path of ['register', 'login']) {
        const response = await app.server.inject({
          method: 'POST',
          url: `/api/v1/auth/${path}`,
          remoteAddress: peer,
          headers: {
            'cf-connecting-ip': '2001:db8::1',
            'x-forwarded-for': '198.51.100.12',
            'x-service-token': 'from-client',
            authorization: 'Bearer unrelated',
          },
          payload:
            path === 'login'
              ? credentials
              : {
                  email: credentials.email,
                  password: credentials.password,
                  displayName: 'Học sinh',
                  birthDate: '2010-01-01',
                  schoolName: 'Lý Tự Trọng',
                },
        });
        const [url, request] = fetcher.mock.calls.at(-1) ?? [];
        const headers = new Headers(request?.headers);
        const internalPath = `/internal/v1/auth/${path}` as const;
        expect(String(url)).toBe(identityOrigin + internalPath);
        expect(request?.redirect).toBe('error');
        expect(JSON.parse(String(request?.body))).toMatchObject({
          source: '2001:db8::1',
        });
        expect(headers.has('authorization')).toBe(false);
        expect(headers.has('x-forwarded-for')).toBe(false);
        expect(
          await verifyService(headers.get('x-service-token') ?? '', {
            method: 'POST',
            path: internalPath,
          }),
        ).toBe('gateway');
        if (path === 'register') {
          expect(response.statusCode).toBe(202);
          expect(response.json()).toEqual({ accepted: true });
        } else {
          expect(response.statusCode).toBe(200);
          expect(response.json()).toEqual({
            accessToken: accessBody.accessToken,
            expiresInSeconds: 600,
          });
          expect(response.headers['set-cookie']).toBe(
            `__Secure-rt=${outgoing}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Expires=Fri, 01 Jan 2027 00:00:00 GMT`,
          );
          expect(response.headers['cache-control']).toBe('no-store');
        }
      }
    } finally {
      await app.close();
    }
  });

  it('chặn tuyến chưa khai báo và IP do nguồn khác gửi', async () => {
    const { app, fetcher } = await fixture();
    try {
      for (const url of [
        '/api/v1/auth/unknown',
        '/api/v1/auth/revocations',
        '/internal/v1/auth/login',
      ]) {
        expect(
          (await app.server.inject({ method: 'POST', url })).statusCode,
        ).toBe(404);
      }
      const input = {
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: credentials,
      } as const;
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: '198.51.100.51',
            headers: { 'cf-connecting-ip': '192.0.2.1' },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: peer,
            headers: { 'cf-connecting-ip': '192.0.2.1, 198.51.100.12' },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: peer,
            headers: { 'cf-connecting-ip': '192.0.2.1' },
            payload: { ...credentials, source: '192.0.2.12' },
          })
        ).statusCode,
      ).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('refresh qua cookie đúng Origin và chỉ gửi token refresh trong body nội bộ', async () => {
    const { app, fetcher } = await fixture();
    try {
      fetcher.mockResolvedValueOnce(Response.json(accessBody));
      const refresh = (origin: string, cookie: string) =>
        app.server.inject({
          method: 'POST',
          url: '/api/v1/auth/refresh',
          headers: { origin, cookie },
        });
      expect(
        (await refresh('https://other.example', `__Secure-rt=${incoming}`))
          .statusCode,
      ).toBe(401);
      expect(
        (
          await refresh(
            publicOrigin,
            `__Secure-rt=${incoming}; __Secure-rt=${incoming}`,
          )
        ).statusCode,
      ).toBe(401);
      expect(fetcher).not.toHaveBeenCalled();
      const response = await refresh(
        publicOrigin,
        `other=hidden; __Secure-rt=${incoming}`,
      );
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        accessToken: accessBody.accessToken,
        expiresInSeconds: 600,
      });
      expect(response.headers['set-cookie']).toContain(
        `__Secure-rt=${outgoing};`,
      );
      const [url, options] = fetcher.mock.calls[0] ?? [];
      expect(String(url)).toBe(`${identityOrigin}/internal/v1/auth/refresh`);
      expect(JSON.parse(String(options?.body))).toEqual({
        refreshToken: incoming,
      });
      expect(new Headers(options?.headers).has('cookie')).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('giữ bearer gốc, đổi khóa và từ chối phiên bị thu hồi hoặc tra dự phòng lỗi', async () => {
    const { app, auth, fetcher, lookup, issue, retire, sessionId, setClock } =
      await fixture();
    try {
      const first = issue();
      const second = issue();
      const get = (authorization: string) =>
        app.server.inject({
          method: 'GET',
          url: '/api/v1/auth/sessions?cursor=page%2Fone',
          headers: { authorization },
        });
      const remove = () =>
        app.server.inject({
          method: 'DELETE',
          url: `/api/v1/auth/sessions/${sessionId}`,
          headers: { authorization: second.authorization },
        });
      fetcher.mockImplementation(async (_url, options) =>
        options?.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ items: [], nextCursor: null }),
      );
      expect((await get(first.authorization)).statusCode).toBe(200);
      const [url, request] = fetcher.mock.calls[0] ?? [];
      expect(String(url)).toBe(
        `${identityOrigin}/internal/v1/auth/sessions?cursor=page%2Fone`,
      );
      expect(new Headers(request?.headers).get('authorization')).toBe(
        first.authorization,
      );
      retire(first.kid);
      expect((await get(first.authorization)).statusCode).toBe(401);
      expect((await get(second.authorization)).statusCode).toBe(200);
      auth.caughtUp(0);
      expect((await remove()).statusCode).toBe(204);
      expect(lookup).not.toHaveBeenCalled();
      setClock(30_000);
      lookup
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('Identity offline'));
      expect((await remove()).statusCode).toBe(401);
      expect((await remove()).statusCode).toBe(503);
      expect(lookup.mock.calls).toEqual([[sessionId], [sessionId]]);
      await auth.handle({
        event_id: randomUUID(),
        entity_id: sessionId,
        version: 1,
        payload: { revokedAt: new Date().toISOString() },
      });
      expect((await get(second.authorization)).statusCode).toBe(401);
      expect((await remove()).statusCode).toBe(401);
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });
});
