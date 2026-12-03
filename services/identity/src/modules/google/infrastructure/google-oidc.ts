import { timingSafeEqual } from 'node:crypto';
import { normalizeEmail } from '../../credentials/domain/credentials.js';
import { refreshTokens } from '../../sessions/infrastructure/refresh-tokens.js';
import type { GoogleFlow, GoogleProvider } from '../application/google.js';

type OidcClaims = {
  iss: string;
  aud: string;
  sub: string;
  email: string;
  email_verified: boolean;
  nonce: string;
  exp: number;
  iat: number;
};

// The verifier must validate an RS256 signature against Google's JWKS.
export type VerifyGoogleIdToken = (
  token: string,
) => Promise<OidcClaims | undefined>;

export function createGoogleOidc({
  clientId,
  clientSecret,
  redirectUri,
  timeoutMs,
  verifyIdToken,
  request = fetch,
  now = Date.now,
}: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  timeoutMs: () => number;
  verifyIdToken: VerifyGoogleIdToken;
  request?: typeof fetch;
  now?: () => number;
}): GoogleProvider {
  const issuer = 'https://accounts.google.com';

  return {
    authorize(flow: GoogleFlow, state: string) {
      const url = new URL('/o/oauth2/v2/auth', issuer);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'openid email',
        response_type: 'code',
        state,
        nonce: flow.nonce,
        code_challenge: refreshTokens.hash(flow.verifier).toString('base64url'),
        code_challenge_method: 'S256',
      }).toString();
      return url.toString();
    },
    async exchange(code, flow) {
      const response = await request('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          code,
          code_verifier: flow.verifier,
          grant_type: 'authorization_code',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
      });
      if (response.status >= 500 || response.status === 429)
        throw new Error('Google OIDC tạm thời không khả dụng.');
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !('id_token' in body) ||
        typeof body.id_token !== 'string'
      )
        return;
      const claims = await verifyIdToken(body.id_token);
      if (
        !claims ||
        (claims.iss !== issuer && claims.iss !== 'accounts.google.com') ||
        claims.aud !== clientId ||
        claims.email_verified !== true ||
        !claims.sub ||
        claims.sub.length > 255 ||
        !claims.email ||
        !Number.isSafeInteger(claims.exp) ||
        !Number.isSafeInteger(claims.iat)
      )
        return;
      const timestamp = Math.floor(now() / 1000);
      if (claims.iat > timestamp || claims.exp <= timestamp) return;

      const expected = Buffer.from(flow.nonce);
      const actual = Buffer.from(claims.nonce);
      if (
        expected.length !== actual.length ||
        !timingSafeEqual(expected, actual)
      )
        return;
      const email = normalizeEmail(claims.email);
      if (email) return { subject: claims.sub, email };
    },
  };
}
