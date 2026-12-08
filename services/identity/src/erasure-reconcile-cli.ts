import { readFile } from 'node:fs/promises';
import { identityErasureLoggedPayload } from '@ltt/contracts';
import type { ErasureLedgerEntry } from '@ltt/contracts';
import { openPostgres } from '@ltt/db-kit';
import { ObjectStore } from '@ltt/object-store';
import { env, readErasureLedgerEnv } from './env.js';
import { readObjectLedger } from './modules/erasure/infrastructure/object-ledger.js';
import { PgErasure } from './modules/erasure/infrastructure/pg-erasure.js';

export async function readErasureLedger(path: string) {
  const entries: ErasureLedgerEntry[] = [];
  let previous = -Infinity;
  const lines = (await readFile(path, 'utf8')).split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const json = line.trim();
    if (!json) continue;
    try {
      const entry = identityErasureLoggedPayload.parse(JSON.parse(json));
      const time = Date.parse(entry.at);
      if (time < previous) throw new Error('Sai thứ tự thời gian.');
      previous = time;
      entries.push(entry);
    } catch {
      throw new Error(`Dòng nhật ký không hợp lệ: ${index + 1}.`);
    }
  }
  return entries;
}

export async function reconcileErasureFile(
  store: Pick<PgErasure, 'reconcile'>,
  path: string,
) {
  await store.reconcile(await readErasureLedger(path));
}

export async function reconcileErasureSource(
  store: Pick<PgErasure, 'reconcile'>,
  source: string,
  ledger?: Pick<ObjectStore, 'listKeys' | 'getObject'>,
) {
  if (source === '--from-ledger') {
    if (!ledger) throw new Error('Thi?u c?u h?nh kho nh?t k? xo?.');
    await store.reconcile(await readObjectLedger(ledger));
    return;
  }
  await reconcileErasureFile(store, source);
}

async function main() {
  const [path, ...rest] = process.argv.slice(2);
  if (!path || rest.length) {
    console.error(
      'Dùng: node dist/erasure-reconcile-cli.js --from-ledger | <ledger.jsonl>',
    );
    return 1;
  }
  const options = env.read();
  const db = openPostgres({
    connectionString: options.DATABASE_URL,
    maxConnections: 1,
    maxWaiting: options.DB_POOL_MAX_WAITING,
    timeoutMs: options.DB_POOL_TIMEOUT_MS,
    idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
  });
  let ledger: ObjectStore | undefined;
  try {
    if (path === '--from-ledger') {
      const ledgerOptions = readErasureLedgerEnv(options);
      if (ledgerOptions) ledger = new ObjectStore(ledgerOptions);
    }
    await reconcileErasureSource(
      new PgErasure(db, options.AUTH_HASH_KEY),
      path,
      ledger,
    );
    console.log('Đã đối soát nhật ký xoá tài khoản.');
    return 0;
  } finally {
    ledger?.close();
    await db.close();
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch {
    console.error('Không đối soát được nhật ký xoá tài khoản.');
    process.exitCode = 1;
  }
}
