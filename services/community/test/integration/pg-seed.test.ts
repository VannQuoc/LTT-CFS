import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { seedSchool } from '../../src/modules/groups/infrastructure/seed-school.js';

let db: ServiceDatabase;
const school = {
  name: 'THPT Lý Tự Trọng',
  schoolHandle: 'lytutrong',
  confessionHandle: 'lytutrongcfs',
};

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(() => postgres.stop().then(() => undefined));
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 3,
      maxWaiting: 8,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    for (const name of (await readdir(migrations)).sort()) {
      const migration = await readFile(new URL(name, migrations), 'utf8');
      await db.transaction((tx) => tx.execute(sql.raw(migration)));
    }
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

it('tạo trường, hai trang, huy hiệu và chủ trang đúng một lần khi seed đồng thời', async () => {
  const owner = randomUUID();
  const input = { ...school, ownerUserId: owner };
  const results = await Promise.all([
    seedSchool(db, input),
    seedSchool(db, input),
  ]);
  expect(results.map((result) => result.created).sort()).toEqual([0, 7]);
  expect(await seedSchool(db, input)).toEqual({ created: 0, skipped: 7 });
  const [group] = await db.execute<{ id: string }>(sql`
    SELECT id FROM groups WHERE type = 'school' AND name = ${school.name}
  `);
  expect(
    await db.execute(sql`
    SELECT kind FROM spaces WHERE group_id = ${group!.id} ORDER BY kind
  `),
  ).toEqual([
    { kind: 'announcements' },
    { kind: 'members' },
    { kind: 'public' },
  ]);
  expect(
    await db.execute(sql`
    SELECT 1 FROM roles WHERE group_id = ${group!.id} AND is_everyone
  `),
  ).toHaveLength(1);
  const pages = await db.execute(sql`
    SELECT a.handle, a.type, a.group_id, a.school_id, m.user_id, m.role,
      b.kind, b.issuer_group_id, b.granted_by
    FROM accounts a
    JOIN account_managers m ON m.account_id = a.id
    JOIN account_badges b ON b.account_id = a.id
    WHERE a.school_id = ${group!.id} ORDER BY a.handle
  `);
  expect(pages).toEqual([
    {
      handle: school.schoolHandle,
      type: 'school_page',
      group_id: group!.id,
      school_id: group!.id,
      user_id: owner,
      role: 'owner',
      kind: 'official_school_page',
      issuer_group_id: null,
      granted_by: owner,
    },
    {
      handle: school.confessionHandle,
      type: 'confession_page',
      group_id: null,
      school_id: group!.id,
      user_id: owner,
      role: 'owner',
      kind: 'official_confession_page',
      issuer_group_id: null,
      granted_by: owner,
    },
  ]);
});

it('dùng UUID nil cho huy hiệu khi bỏ qua chủ trang và giữ nguyên khi chạy lại', async () => {
  const input = {
    name: 'Trường không có chủ trang',
    schoolHandle: 'noowner',
    confessionHandle: 'noownercfs',
    ownerUserId: null,
  };
  expect(await seedSchool(db, input)).toEqual({ created: 5, skipped: 0 });
  expect(await seedSchool(db, input)).toEqual({ created: 0, skipped: 5 });
  const pages = await db.execute(sql`
    SELECT b.granted_by, b.issuer_group_id, m.user_id
    FROM accounts a JOIN account_badges b ON b.account_id = a.id
    LEFT JOIN account_managers m ON m.account_id = a.id
    WHERE a.handle IN (${input.schoolHandle}, ${input.confessionHandle})
  `);
  expect(pages).toEqual(
    Array.from({ length: 2 }, () => ({
      granted_by: '00000000-0000-0000-0000-000000000000',
      issuer_group_id: null,
      user_id: null,
    })),
  );
});

it('quay lui toàn bộ seed nếu handle thứ hai đang được giữ chỗ', async () => {
  await db.execute(sql`
    WITH account AS (
      INSERT INTO accounts (type, user_id, handle, display_name)
      VALUES ('personal', ${randomUUID()}, 'testperson', 'Test') RETURNING id
    )
    INSERT INTO handle_reservations (handle, account_id, reserved_until)
    SELECT 'reservedcfs', id, now() + interval '1 day' FROM account
  `);
  const input = {
    name: 'Trường chưa tạo',
    schoolHandle: 'reservedtest',
    confessionHandle: 'reservedcfs',
    ownerUserId: null,
  };
  await expect(seedSchool(db, input)).rejects.toThrow(
    'Handle đang được giữ chỗ',
  );
  expect(
    await db.execute(sql`SELECT 1 FROM groups WHERE name = ${input.name}`),
  ).toEqual([]);
  expect(
    await db.execute(
      sql`SELECT 1 FROM accounts WHERE handle = ${input.schoolHandle}`,
    ),
  ).toEqual([]);
});
