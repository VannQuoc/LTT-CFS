import { identityErasureLoggedPayload } from '@ltt/contracts';
import type { ErasureLedgerEntry, EventEnvelope } from '@ltt/contracts';
import type { ObjectStore } from '@ltt/object-store';

export const ledgerConsumer = 'identity-erasure-ledger';
const prefix = 'ledger/';
const dayMs = 24 * 60 * 60 * 1000;

function objectKey({ userId, action }: ErasureLedgerEntry, version: number) {
  return `${prefix}${userId}/${String(version).padStart(12, '0')}-${action}.json`;
}

export async function writeLedgerEvent(
  store: Pick<ObjectStore, 'putObject'>,
  retentionDays: number,
  event: EventEnvelope,
): Promise<void> {
  const entry = identityErasureLoggedPayload.safeParse(event.payload);
  if (!entry.success || entry.data.userId !== event.entity_id)
    throw new Error('Sự kiện nhật ký xoá không hợp lệ.');
  await store.putObject(
    objectKey(entry.data, event.version),
    JSON.stringify(entry.data),
    {
      contentType: 'application/json',
      lockUntil: new Date(Date.parse(entry.data.at) + retentionDays * dayMs),
    },
  );
}

export async function readObjectLedger(
  store: Pick<ObjectStore, 'listKeys' | 'getObject'>,
) {
  const entries: (ErasureLedgerEntry & { version: number })[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for await (const key of store.listKeys(prefix)) {
    const body = await store.getObject(key);
    try {
      const entry = identityErasureLoggedPayload.parse(
        JSON.parse(decoder.decode(body)),
      );
      const version = Number(/\/(\d+)-[a-z]+\.json$/u.exec(key)?.[1]);
      if (
        !Number.isSafeInteger(version) ||
        version < 1 ||
        key !== objectKey(entry, version)
      )
        throw new Error();
      entries.push({ ...entry, version });
    } catch {
      throw new Error('Object nhật ký xoá không hợp lệ.');
    }
  }
  return entries.sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.version - b.version,
  );
}
