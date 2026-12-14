import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const stacks = [
  'ops/stack/docker-stack.yml',
  'ops/stack/content.yml',
  'ops/stack/community.yml',
  'ops/stack/moderation.yml',
  'ops/stack/campus.yml',
  'ops/stack/messaging.yml',
  'ops/stack/realtime.yml',
  'ops/stack/notification.yml',
  'ops/stack/media.yml',
];
const read = (name) => readFileSync(new URL(name, root), 'utf8');
const ports = /^\s*ports\s*:/m;

function readEnv(name) {
  return Object.fromEntries(
    read(name)
      .trim()
      .split('\n')
      .map((line) => {
        const match = /^([A-Z][A-Z0-9_]*)=([a-zA-Z0-9._:/@-]+)$/.exec(line);
        if (!match) throw new Error('Invalid environment entry in ' + name);
        return match.slice(1);
      }),
  );
}

const profileM = readEnv('ops/env/profile-m.env');
const profileL = readEnv('ops/env/profile-l.env');
const numeric = /^\d+(?:\.\d+)?(?:[kmg]b?)?$/i;
if (
  Object.keys(profileM).sort().join() !== Object.keys(profileL).sort().join() ||
  [...Object.values(profileM), ...Object.values(profileL)].some(
    (value) => !numeric.test(value),
  )
) {
  throw new Error('Profiles must declare the same numeric settings.');
}

if (stacks.some((stack) => ports.test(read(stack))))
  throw new Error('Swarm stack must publish zero ports.');

const production = readEnv('ops/env/production.env');
const staging = readEnv('ops/env/staging.env');
const identity = read(stacks[0])
  .split('\n  identity:\n')[1]
  .split('\n  web:\n')[0];
for (const key of ['ENDPOINT', 'REGION', 'BUCKET']) {
  const name = 'ERASURE_LEDGER_' + key;
  if (!production[name] || staging[name] || !identity.includes(name + ':'))
    throw new Error('Invalid erasure ledger environment: ' + name);
}
for (const [key, secret] of [
  ['KEY_ID', 'erasure_ledger_key_id'],
  ['APP_KEY', 'erasure_ledger_app_key'],
]) {
  if (
    !identity.includes(
      'ERASURE_LEDGER_' + key + '_FILE: /run/secrets/' + secret,
    ) ||
    !identity.includes('      - ' + secret + '\n') ||
    !read(stacks[0]).includes('  ' + secret + ':\n    external: true')
  )
    throw new Error('Missing erasure ledger secret: ' + secret);
}

if (process.argv.includes('--render')) {
  const examples = {
    POSTGRES_IMAGE: 'ltt-postgres:0.0.0',
    SAMPLE_IMAGE: 'ltt-sample:0.0.0',
    SETTINGS_IMAGE: 'ltt-settings:0.0.0',
    GATEWAY_IMAGE: 'ltt-gateway:0.0.0',
    IDENTITY_IMAGE: 'ltt-identity:0.0.0',
    COMMUNITY_IMAGE: 'ltt-community:0.0.0',
    CAMPUS_IMAGE: 'ltt-campus:0.0.0',
    NATS_CAMPUS_PUB: 'example-campus',
    NATS_REALTIME_PUB: 'example-realtime',
    REALTIME_IMAGE: 'ltt-realtime:0.0.0',
    NATS_MESSAGING_PUB: 'example-messaging',
    MESSAGING_IMAGE: 'ltt-messaging:0.0.0',
    MODERATION_IMAGE: 'ltt-moderation:0.0.0',
    MEDIA_IMAGE: 'ltt-media:0.0.0',
    R2_ENDPOINT: 'https://example.r2.cloudflarestorage.com',
    MEDIA_PUBLIC_ORIGIN: 'https://media.example.com',
    MEDIA_PUBLIC_BUCKET: 'media-public',
    MEDIA_PRIVATE_BUCKET: 'media-private',
    CLOUDFLARE_MEDIA_ZONE: '00000000000000000000000000000000',
    NOTIFICATION_IMAGE: 'ltt-notification:0.0.0',
    CONTENT_IMAGE: 'ltt-content:0.0.0',
    NATS_GATEWAY_PUB: 'example-gateway',
    NATS_IDENTITY_PUB: 'example-identity',
    NATS_COMMUNITY_PUB: 'example-community',
    NATS_MODERATION_PUB: 'example-moderation',
    NATS_MEDIA_PUB: 'example-media',
    NATS_NOTIFICATION_PUB: 'example-notification',
    NATS_CONTENT_PUB: 'example-content',
    WEB_IMAGE: 'ltt-web:0.0.0',
    OPERATOR_ID: '01900000-0000-7000-8000-000000000001',
    NATS_ADMIN_PUB: 'example-admin',
    NATS_SAMPLE_PUB: 'example-sample',
    NATS_SETTINGS_PUB: 'example-settings',
  };
  for (const [deployment, profile] of [
    [production, profileM],
    [production, profileL],
    [staging, profileM],
    [staging, profileL],
  ]) {
    for (const stack of stacks) {
      const result = spawnSync('docker', ['stack', 'config', '-c', stack], {
        cwd: fileURLToPath(root),
        encoding: 'utf8',
        env: { ...process.env, ...deployment, ...profile, ...examples },
      });
      if (result.error) throw result.error;
      if (result.status !== 0 || result.stderr.trim()) {
        throw new Error(result.stderr || 'Docker stack config failed.');
      }
      if (ports.test(result.stdout))
        throw new Error('Rendered Swarm stack publishes ports.');
    }
  }
}

console.log('Swarm stack port and profile checks passed.');
