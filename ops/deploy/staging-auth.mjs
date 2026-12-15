import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

const origin = 'https://staging.invalid';
const credentials = {
  email: randomUUID() + '@example.test',
  password: randomBytes(24).toString('base64url'),
};
function request(path, { method = 'POST', body, headers = {} } = {}) {
  const endpoint = path.startsWith('/') ? path : '/api/v1/auth/' + path;
  return fetch('http://caddy:8080' + endpoint, {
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
if (process.argv.includes('p1')) {
  const headers = { authorization };
  const me = await request('/api/identity/me', { method: 'GET', headers });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).systemAdmin, false);
  const prefsPath = '/api/identity/me/preferences';
  const defaults = await request(prefsPath, { method: 'GET', headers });
  assert.equal(defaults.status, 200);
  const preference = await defaults.json();
  assert.deepEqual(preference.appearance, {
    mode: 'light',
    accent: 'uniform-blue',
    font: 'lexend',
    textSize: 'md',
  });
  preference.appearance.mode = 'dark';
  const updated = await request(prefsPath, {
    method: 'PUT',
    headers,
    body: preference,
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), preference);
  const saved = await request(prefsPath, { method: 'GET', headers });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), preference);
  // Confession ẩn danh cần đúng một trường (D-053); tài khoản staging chưa vào trường nào.
  const anonymous = await request('/api/content/posts', {
    body: { body: ' Bài staging ', anonymous: true },
    headers,
  });
  assert.equal(anonymous.status, 403);
  const post = await request('/api/content/posts', {
    body: { body: ' Bài staging ', anonymous: false },
    headers,
  });
  assert.equal(post.status, 201);
  const item = await post.json();
  assert.notEqual(item.author, null);
  assert.equal(item.mine, true);
  assert.equal(item.body, 'Bài staging');
  const feed = await request('/api/content/feed?limit=1', {
    method: 'GET',
    headers,
  });
  assert.equal(feed.status, 200);
  // Dòng feed có thêm cờ đã lưu của người xem; phản hồi tạo bài thì không.
  assert.deepEqual((await feed.json()).items, [{ ...item, saved: false }]);
  const forbidden = await request('/api/admin/stats', {
    method: 'GET',
    headers,
  });
  assert.equal(forbidden.status, 403);
  const removed = await request('/api/content/posts/' + item.id, {
    method: 'DELETE',
    headers,
  });
  assert.equal(removed.status, 204);
}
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
