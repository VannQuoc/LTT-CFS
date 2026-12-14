import { randomUUID } from 'node:crypto';
import {
  exportCompletedSubject,
  exportObjectKey,
  exportRequested,
} from '@ltt/contracts';
import type { EventEnvelope, ExportParticipant } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { ObjectStore } from '@ltt/object-store';
import type { ObjectStoreOptions } from '@ltt/object-store';
import { z } from 'zod';
import type { EnvSchema } from './env.js';
import { runDurableConsumer } from './jetstream-events.js';

const storeOptions = z.strictObject({
  endpoint: z.url({ protocol: /^https?$/u }),
  region: z.string().min(1),
  bucket: z.string().min(1),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
});

export const exportStoreEnv = {
  EXPORT_STORE: {
    schema: z.string().transform((text, ctx) => {
      try {
        const options = storeOptions.safeParse(JSON.parse(text));
        if (options.success) return options.data;
      } catch {
        // Không đưa nội dung secret vào thông báo lỗi.
      }
      ctx.addIssue({
        code: 'custom',
        message: 'Cấu hình kho xuất không hợp lệ.',
      });
      return z.NEVER;
    }),
    description: 'Cấu hình S3 của phần xuất dữ liệu riêng tư.',
    secret: true,
    required: false,
  },
} satisfies EnvSchema;

type Projection = (userId: string) => Record<string, ReturnType<typeof sql>>;
type Store = Pick<ObjectStore, 'putStream' | 'headObject' | 'deleteObject'>;
const encode = (value: string) => new TextEncoder().encode(value);

async function* rows(tx: DbSession, projection: ReturnType<Projection>) {
  yield encode('{');
  let firstField = true;
  for (const [name, query] of Object.entries(projection)) {
    yield encode(`${firstField ? '' : ','}${JSON.stringify(name)}:[`);
    firstField = false;
    await tx.execute(sql`DECLARE export_rows NO SCROLL CURSOR FOR ${query}`);
    let firstRow = true;
    for (;;) {
      // Giới hạn số dòng đọc mỗi lượt, kể cả tài khoản có lịch sử lớn.
      const batch = await tx.execute(sql`FETCH FORWARD 128 FROM export_rows`);
      if (batch.length === 0) break;
      for (const row of batch) {
        yield encode(`${firstRow ? '' : ','}${JSON.stringify(row)}`);
        firstRow = false;
      }
    }
    await tx.execute(sql`CLOSE export_rows`);
    yield encode(']');
  }
  yield encode('}');
}

export async function writeExportPart(
  db: ServiceDatabase,
  store: Store,
  service: ExportParticipant,
  projection: Projection,
  event: EventEnvelope,
  signal?: AbortSignal,
) {
  const { entity_id: id, payload } = exportRequested.parse(event);
  if (service === 'campus' && !payload.campus) return;
  if (service === 'messaging' && !payload.messaging) return;
  const deadline = Date.parse(payload.deadline);
  if (Date.now() >= deadline) return;
  const expires = AbortSignal.timeout(deadline - Date.now());
  const uploadSignal = signal ? AbortSignal.any([signal, expires]) : expires;
  const cancelled = `exports/${id}/cancelled`;
  const key = exportObjectKey(id, service);
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, `${service}-user-export`, id))) return;
    if (await store.headObject(cancelled, uploadSignal)) return;
    await store.putStream(
      key,
      rows(tx, projection(payload.userId)),
      'application/json',
      uploadSignal,
    );
    if (
      Date.now() >= deadline ||
      (await store.headObject(cancelled, uploadSignal))
    ) {
      await store.deleteObject(key, signal);
      return;
    }
    await enqueue(tx, {
      subject: exportCompletedSubject(service),
      envelope: {
        entity_id: id,
        event_id: randomUUID(),
        version: 1,
        payload: {},
      },
      trace: {},
    });
  });
}

type WorkerArgs = Parameters<typeof runDurableConsumer>;
export async function runExportParticipant(
  connection: WorkerArgs[0],
  options: Omit<WorkerArgs[1], 'name' | 'handle'>,
  optionsForStore: ObjectStoreOptions,
  db: ServiceDatabase,
  service: ExportParticipant,
  projection: Projection,
) {
  const store = new ObjectStore(optionsForStore);
  try {
    await runDurableConsumer(connection, {
      ...options,
      name: `${service}-user-export`,
      handle: (event) =>
        writeExportPart(db, store, service, projection, event, options.signal),
    });
  } finally {
    store.close();
  }
}
