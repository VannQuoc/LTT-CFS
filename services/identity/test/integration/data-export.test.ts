import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import {
  exportCompletedSubject,
  exportObjectKey,
  exportParticipants,
  identityExportRequested,
} from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { writeExportPart } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PgExports } from '../../src/modules/exports/infrastructure/pg-exports.js';
import type { CredentialMailMessage } from '../../src/modules/credentials/application/credential-mail.js';

const cleanup = new AsyncDisposableStack();
const names = [
  'content',
  'community',
  'settings',
  'moderation',
  'notification',
  'media',
] as const;
let db: ReturnType<typeof openPostgres>;
const files = new Map<string, Uint8Array>();
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const storage = {
  async putStream(key: string, source: AsyncIterable<Uint8Array>) {
    const chunks: Uint8Array[] = [];
    for await (const chunk of source) chunks.push(chunk);
    files.set(key, Buffer.concat(chunks));
  },
  async *readStream(key: string) {
    const bytes = files.get(key);
    if (!bytes) throw new Error('Không có file kiểm thử.');
    yield bytes.subarray(0, 3);
    yield bytes.subarray(3);
  },
  async putObject(key: string, value: string) {
    files.set(key, encoder.encode(value));
  },
  async headObject(key: string) {
    const bytes = files.get(key);
    if (bytes) return { size: bytes.length, etag: undefined, type: undefined };
  },
  async deleteObject(key: string) {
    files.delete(key);
  },
  presignGet: vi.fn(async () => 'https://storage.example.test/signed'),
};
const send = vi.fn(async (_message: CredentialMailMessage) => {});
let exports: PgExports;

beforeAll(async () => {
  const pg = await startPostgres();
  cleanup.defer(() => pg.stop().then(() => undefined));
  db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    maxConnections: 5,
    maxWaiting: 10,
    timeoutMs: 5_000,
    idleTimeoutMs: 5_000,
  });
  cleanup.defer(() => db.close());
  const migrations = new URL('../../src/db/migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).sort()) {
    await db.execute(
      sql.raw(await readFile(new URL(file, migrations), 'utf8')),
    );
  }
  await db.execute(sql`CREATE TABLE inbox (
    consumer text NOT NULL, event_id uuid NOT NULL, PRIMARY KEY (consumer, event_id)
  )`);
}, 120_000);
afterAll(() => cleanup.disposeAsync());

beforeEach(async () => {
  files.clear();
  send.mockClear();
  storage.presignGet.mockClear();
  await db.execute(sql`TRUNCATE users, inbox, outbox CASCADE`);
  exports = exportService();
});

function exportService(campus = false, messaging = false) {
  return new PgExports(
    db,
    storage,
    () => ({
      requestDays: 7,
      collectionHours: 24,
      retentionDays: 7,
      reauthMinutes: 15,
      signedUrlSeconds: 60,
      retrySeconds: 60,
      operationSeconds: 120,
    }),
    { send },
    undefined,
    campus,
    messaging,
  );
}

async function actor(age = 0) {
  const userId = randomUUID();
  const sessionId = randomUUID();
  const email = `test-${userId}@example.test`;
  await db.execute(
    sql`INSERT INTO users (id, email) VALUES (${userId}, ${email})`,
  );
  await db.execute(sql`
    INSERT INTO sessions (id, family_id, user_id, current_hash, device, created_at, expires_at)
    VALUES (${sessionId}, ${sessionId}, ${userId}, sha256(${sessionId}::text::bytea), 'Web',
      now() - ${age} * interval '1 minute', now() + interval '1 day')
  `);
  return { userId, sessionId, email };
}

async function collect(
  owner: Awaited<ReturnType<typeof actor>>,
  participants: readonly (typeof exportParticipants)[number][] = names,
) {
  const created = await exports.request(owner);
  if (typeof created === 'string') throw new Error(created);
  const [request] = await db.execute<{ envelope: EventEnvelope }>(sql`
    SELECT envelope FROM outbox WHERE subject = ${identityExportRequested}
  `);
  if (!request) throw new Error('Không có sự kiện thu thập.');
  for (const service of participants) {
    const project = (user: string) => ({
      rows: sql`
      SELECT ${user}::text AS owner, record
      FROM generate_series(1, 130) AS record ORDER BY record
    `,
    });
    await writeExportPart(db, storage, service, project, request.envelope);
    await writeExportPart(db, storage, service, project, request.envelope);
  }
  const completions = await db.execute<{
    subject: string;
    envelope: EventEnvelope;
  }>(sql`
    SELECT subject, envelope FROM outbox WHERE subject <> ${identityExportRequested}
  `);
  expect(completions).toHaveLength(participants.length);
  expect(
    new Set(completions.map(({ envelope }) => envelope.event_id)).size,
  ).toBe(participants.length);
  for (const { subject, envelope } of completions) {
    await exports.completion(envelope, `evt.${subject}`);
    await exports.completion(envelope, `evt.${subject}`);
  }
  await exports.maintain(10);
  return created.id;
}

it.each(['campus', 'messaging'] as const)(
  'ghi phần %s đúng lần xuất đã bật khi tạo',
  async (service) => {
    exports = exportService(service === 'campus', service === 'messaging');
    const id = await collect(await actor(), [...names, service]);
    const archive = files.get(exportObjectKey(id, 'archive'));
    expect(archive).toBeDefined();
    expect(unzipSync(archive!)).toHaveProperty([service + '.json']);
  },
);

it('yêu cầu đồng thời chỉ tạo một bản và giữ giới hạn sau khi dọn', async () => {
  const owner = await actor();
  const [first, repeated] = await Promise.all([
    exports.request(owner),
    exports.request(owner),
  ]);
  expect(first).toMatchObject({ status: 'pending' });
  expect(repeated).toEqual(first);
  const result = await db.execute(sql`SELECT event_id FROM outbox`);
  expect(result).toHaveLength(1);
  await db.execute(sql`UPDATE data_exports SET expires_at = now()`);
  await exports.maintain(5);
  expect(await exports.request(owner)).toBe('p1.export_rate_limited');
});

it('gộp đúng các phần, gửi một thư và kiểm tra chủ sở hữu cùng phiên mới', async () => {
  const owner = await actor();
  const stranger = await actor();
  const id = await collect(owner);
  const archive = files.get(exportObjectKey(id, 'archive'));
  if (!archive) throw new Error('Không có ZIP.');
  const zip = unzipSync(archive);
  expect(Object.keys(zip).sort()).toEqual(
    [
      'identity',
      ...exportParticipants.filter(
        (name) => name !== 'campus' && name !== 'messaging',
      ),
    ]
      .map((name) => name + '.json')
      .sort(),
  );
  for (const service of names) {
    const data = JSON.parse(decoder.decode(zip[service + '.json']));
    expect(data.rows).toHaveLength(130);
    expect(data.rows[129]).toEqual({ owner: owner.userId, record: 130 });
  }
  expect(JSON.parse(decoder.decode(zip['identity.json']))).toMatchObject({
    email: owner.email,
  });
  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'export_ready',
    email: owner.email,
    deliveryId: id,
  });
  expect(await exports.download(stranger, id)).toBe('p1.not_found');
  await db.execute(
    sql`UPDATE sessions SET created_at = now() - interval '16 minutes' WHERE id = ${owner.sessionId}`,
  );
  expect(await exports.download(owner, id)).toBe('p1.reauth_required');
  expect(storage.presignGet).not.toHaveBeenCalled();
  await db.execute(
    sql`UPDATE sessions SET created_at = now() WHERE id = ${owner.sessionId}`,
  );
  expect(await exports.download(owner, id)).toEqual({
    url: 'https://storage.example.test/signed',
  });
  expect(storage.presignGet).toHaveBeenCalledWith(
    exportObjectKey(id, 'archive'),
    60,
    'data.zip',
  );
});

it.each(['expired', 'pending_erasure', 'erased'])(
  'dọn ZIP và JSON khi %s, kể cả báo trễ',
  async (status) => {
    const owner = await actor();
    const id = await collect(owner);
    if (status === 'expired')
      await db.execute(sql`UPDATE data_exports SET expires_at = now()`);
    else
      await db.execute(
        sql`UPDATE users SET status = ${status} WHERE id = ${owner.userId}`,
      );
    expect(await exports.download(owner, id)).toBe(
      status === 'expired' ? 'p1.not_found' : 'p1.invalid_session',
    );
    await exports.maintain(10);
    expect(await db.execute(sql`SELECT id FROM data_exports`)).toHaveLength(0);
    expect([...files.keys()]).toEqual([`exports/${id}/cancelled`]);
    const key = exportObjectKey(id, 'content');
    files.set(key, new Uint8Array());
    await exports.completion(
      { entity_id: id, event_id: randomUUID(), version: 1, payload: {} },
      `evt.${exportCompletedSubject('content')}`,
    );
    expect(files.has(key)).toBe(false);
  },
);
