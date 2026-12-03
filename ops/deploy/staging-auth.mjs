import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

const origin = 'https://staging.invalid';
const credentials = {
  email: randomUUID() + '@example.test',
  password: randomBytes(24).toString('base64url'),
};
function request(path, { method = 'POST', body, headers = {} } = {}) {
  return fetch('http://caddy:8080/api/v1/auth/' + path, {
    method,
    headers: {
      'cf-connecting-ip': '192.0.2.7',
      ...(body && { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
}

const register = await request('register', {
  body: {
    ...credentials,
    displayName: 'Staging',
    birthDate: '2000-01-01',
    schoolName: 'Staging',
  },
});
assert.equal(register.status, 202);
assert.deepEqual(await register.json(), { accepted: true });
const login = await request('login', {
  body: { ...credentials, device: 'Staging' },
});
assert.equal(login.status, 200);
const cookie = login.headers.get('set-cookie');
assert.ok(
  cookie &&
    /^__Secure-rt=[\w-]{43}; HttpOnly; Secure; SameSite=Strict; Path=\/api\/v1\/auth; Expires=/.test(
      cookie,
    ),
);
const rt = cookie.split(';')[0];
const tokens = await login.json();
assert.deepEqual(Object.keys(tokens).sort(), [
  'accessToken',
  'expiresInSeconds',
]);
const denied = await request('refresh', {
  headers: { cookie: rt, origin: 'https://other.invalid' },
});
assert.equal(denied.status, 401);
const refreshed = await request('refresh', { headers: { cookie: rt, origin } });
assert.equal(refreshed.status, 200);
assert.ok(refreshed.headers.get('set-cookie'));
assert.ok(refreshed.headers.get('set-cookie').split(';')[0] !== rt);
const session = await refreshed.json();
const devices = await request('sessions', {
  method: 'GET',
  headers: { authorization: 'Bearer ' + session.accessToken },
});
assert.equal(devices.status, 200);
const { items } = await devices.json();
assert.equal(items.length, 1);
const authorization = 'Bearer ' + session.accessToken;
const revoked = await request('sessions/' + items[0].sessionId, {
  method: 'DELETE',
  headers: { authorization },
});
assert.equal(revoked.status, 204);
const after = await request('sessions', {
  method: 'GET',
  headers: { authorization },
});
assert.equal(after.status, 401);
console.log('Auth through Caddy, Gateway and Identity passed.');
