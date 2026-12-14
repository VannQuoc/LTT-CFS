import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(
  new URL('../../packages/service-kit/package.json', import.meta.url),
);
const { nkeys } = require('@nats-io/transport-node');
const root = mkdtempSync(join(tmpdir(), 'ltt-bootstrap-keys-'));
const script = fileURLToPath(
  new URL('../scripts/bootstrap-keys.py', import.meta.url),
);
const jwksPath = join(root, 'jwks.json');

try {
  const run = () =>
    execFileSync('python3', ['-B', script, root, jwksPath], {
      encoding: 'utf8',
    });
  const first = run();
  const names = readdirSync(root);
  const manifest = readFileSync(
    new URL('../secrets.manifest', import.meta.url),
    'utf8',
  ).split(/\r?\n/);
  for (const name of ['erasure_ledger_key_id', 'erasure_ledger_app_key']) {
    assert.equal(manifest.filter((secret) => secret === name).length, 1);
    assert.ok(
      !names.includes(name),
      'Bootstrap chỉ cài khoá nhật ký do chủ dự án cấp.',
    );
  }
  const initial = names.map((name) => {
    const path = join(root, name);
    assert.equal(statSync(path).mode & 0o777, 0o600);
    return readFileSync(path);
  });
  assert.equal(run(), first);
  assert.deepEqual(
    names.map((name) => readFileSync(join(root, name))),
    initial,
  );

  const users = [
    'admin',
    'sample',
    'settings',
    'gateway',
    'identity',
    'content',
    'community',
    'moderation',
    'notification',
    'media',
    'campus',
    'messaging',
    'realtime',
  ];
  const publicKeys = users.map((user) => {
    const seed = readFileSync(join(root, 'nats_' + user));
    return nkeys.fromSeed(seed).getPublicKey();
  });
  assert.equal(new Set(publicKeys).size, users.length);
  assert.equal(first.trim(), publicKeys.join('\n'));
  assert.equal(
    execFileSync('python3', ['-B', script, root, jwksPath, '--content-only'], {
      encoding: 'utf8',
    }).trim(),
    publicKeys[users.indexOf('content')],
  );
  assert.deepEqual(
    names.map((name) => readFileSync(join(root, name))),
    initial,
  );

  assert.equal(
    execFileSync(
      'python3',
      ['-B', script, root, jwksPath, '--community-only'],
      { encoding: 'utf8' },
    ).trim(),
    publicKeys[users.indexOf('community')],
  );
  for (const secret of [
    'moderation_database_url',
    'moderation_migrate_url',
    'nats_moderation',
    'moderation_signing_key',
  ]) {
    assert.equal(manifest.filter((name) => name === secret).length, 1);
  }
  assert.equal(
    execFileSync(
      'python3',
      ['-B', script, root, jwksPath, '--moderation-only'],
      { encoding: 'utf8' },
    ).trim(),
    publicKeys[users.indexOf('moderation')],
  );
  assert.deepEqual(readdirSync(root), names);
  assert.deepEqual(
    names.map((name) => readFileSync(join(root, name))),
    initial,
  );

  const jwks = JSON.parse(readFileSync(jwksPath, 'utf8'));
  assert.deepEqual(
    JSON.parse(
      execFileSync(
        'python3',
        ['-B', script, root, jwksPath, '--moderation-jwk'],
        { encoding: 'utf8' },
      ),
    ),
    jwks.keys.find(({ kid }) => kid.startsWith('moderation-')),
  );
  for (const role of [
    'jwt',
    'sample',
    'settings',
    'gateway',
    'moderation',
    'notification',
    'campus',
    'messaging',
    'realtime',
  ]) {
    const privateKey = createPrivateKey(
      readFileSync(join(root, role + '_signing_key')),
    );
    const publicKey = createPublicKey(privateKey).export({ format: 'jwk' });
    const key = jwks.keys.find(({ kid }) => kid.startsWith(role + '-'));
    assert.equal(key.kty, 'OKP');
    assert.equal(key.crv, 'Ed25519');
    assert.equal(key.x, publicKey.x);
    assert.ok(!Object.hasOwn(key, 'd'));
  }
  console.log(
    'Bootstrap secret permissions, idempotency, NKeys and JWKS passed.',
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
