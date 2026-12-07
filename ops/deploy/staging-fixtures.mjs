import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
const hex = () => randomBytes(32).toString('hex');
const write = (name, data) =>
  writeFileSync(join(directory, name), data, { mode: 0o600 });

for (const key of [
  'tunnel_token',
  'cloudflare_media_token',
  'r2_access_key_id',
  'r2_secret_access_key',
  'b2_key_id',
  'b2_application_key',
  'erasure_ledger_key_id',
  'erasure_ledger_app_key',
  'telegram_bot_token',
]) {
  write(key, hex() + '\n');
}
write('grafana_otlp_auth', Buffer.from('1000:' + hex()).toString('base64'));
