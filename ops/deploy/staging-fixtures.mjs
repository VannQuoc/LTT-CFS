import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(
  new URL('../../packages/service-kit/package.json', import.meta.url),
);
const { nkeys } = require('@nats-io/transport-node');
const directory = process.argv[2];
const hex = () => randomBytes(32).toString('hex');
const write = (name, data) =>
  writeFileSync(join(directory, name), data, { mode: 0o600 });

const vars = ['OPERATOR_ID=01900000-0000-7000-8000-000000000001'];
for (const role of ['admin', 'sample', 'settings']) {
  const key = nkeys.createUser();
  vars.push('NATS_' + role.toUpperCase() + '_PUB=' + key.getPublicKey());
  write('nats_' + role, key.getSeed());
}
write('public.env', vars.join('\n') + '\n');
for (const key of [
  'pg_admin', 'sample_database', 'settings_database', 'sample_migrate',
  'settings_migrate', 'valkey_sample', 'valkey_settings', 'operator_token',
  'tunnel_token', 'jwt_signing_key', 'sample_signing_key', 'settings_signing_key',
  'r2_access_key_id', 'r2_secret_access_key', 'b2_key_id', 'b2_application_key',
  'backup_cipher_pass', 'repo_cipher_pass', 'telegram_bot_token',
]) {
  write(key, hex() + '\n');
}
write('grafana_otlp_auth', Buffer.from('1000:' + hex()).toString('base64'));
