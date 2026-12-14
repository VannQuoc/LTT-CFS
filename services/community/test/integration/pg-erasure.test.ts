import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import {
  accountPermissionsChangedPayload,
  audienceChangedPayload,
  communityAccountPermissionsChanged,
  communityAudienceChanged,
  communityPermissionsChanged,
  erasureCompletionSubjects,
  permissionBit,
  permissionsChangedPayload,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { decodeOutboxEvent } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import { PgAccounts } from '../../src/modules/accounts/infrastructure/pg-accounts.js';
import { eraseUser } from '../../src/modules/erasure/infrastructure/pg-erasure.js';

let db: ServiceDatabase;

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(async () => {
      await postgres.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 4,
      maxWaiting: 8,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    for (const name of (await readdir(migrations)).sort()) {
      await db.execute(
        sql.raw(await readFile(new URL(name, migrations), 'utf8')),
      );
    }
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

it('chuyển quyền nhóm và trang, dọn quan hệ, giữ kiểm toán và báo hoàn tất', async () => {
  const user = randomUUID();
  const schoolOwner = randomUUID();
  const lowerAdmin = randomUUID();
  const [highest, tied] = [randomUUID(), randomUUID()].sort() as [
    string,
    string,
  ];
  const lateAdmin = randomUUID();
  const event = {
    event_id: randomUUID(),
    entity_id: user,
    version: 1,
    payload: { userId: user },
  };

  const school = randomUUID();
  const emptySchool = randomUUID();
  const group = randomUUID();
  const fallback = randomUUID();
  const orphan = randomUUID();
  const bannedFallback = randomUUID();
  const lowRole = randomUUID();
  const highRole = randomUUID();
  const space = randomUUID();
  const tag = randomUUID();
  const personal = randomUUID();
  const peer = randomUUID();
  const page = randomUUID();
  const emptyPage = randomUUID();
  const auditId = randomUUID();
  const openInvite = randomUUID();
  const expiredInvite = randomUUID();
  const admin = permissionBit.ADMINISTRATOR.toString();
  const [low, high] = [user, schoolOwner].sort();

  await db.execute(sql`
    INSERT INTO groups (id, type, name, owner_user_id) VALUES
      (${school}, 'school', 'Trường', ${schoolOwner}),
      (${emptySchool}, 'school', 'Trường trống', NULL)
  `);
  await db.execute(sql`
    INSERT INTO groups (id, type, name, owner_user_id, parent_id, school_id) VALUES
      (${group}, 'club', 'Có quản trị viên', ${user}, ${school}, ${school}),
      (${fallback}, 'club', 'Chuyển lên trường', ${user}, ${school}, ${school}),
      (${orphan}, 'club', 'Trống', ${user}, ${emptySchool}, ${emptySchool}),
      (${bannedFallback}, 'club', 'Chủ trường bị cấm', ${user}, ${school}, ${school})
  `);
  await db.execute(sql`
    INSERT INTO roles (id, group_id, name, position, permissions) VALUES
      (${lowRole}, ${group}, 'Thấp', 1, ${admin}), (${highRole}, ${group}, 'Cao', 2, ${admin})
  `);
  await db.execute(sql`
    INSERT INTO memberships (group_id, user_id, joined_at) VALUES
      (${group}, ${user}, '2025-01-01'), (${group}, ${lowerAdmin}, '2025-01-01'),
      (${group}, ${highest}, '2025-01-02'), (${group}, ${tied}, '2025-01-02'),
      (${group}, ${lateAdmin}, '2025-01-03')
  `);
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id, status) VALUES (${bannedFallback}, ${schoolOwner}, 'banned')`,
  );
  await db.execute(sql`
    INSERT INTO member_roles VALUES
      (${group}, ${user}, ${highRole}), (${group}, ${lowerAdmin}, ${lowRole}),
      (${group}, ${highest}, ${highRole}), (${group}, ${tied}, ${highRole}),
      (${group}, ${lateAdmin}, ${highRole})
  `);
  await db.execute(
    sql`INSERT INTO spaces (id, group_id, kind, name) VALUES (${space}, ${group}, 'public', 'Chung')`,
  );
  await db.execute(
    sql`INSERT INTO space_overwrites (space_id, target_type, target_id) VALUES (${space}, 'member', ${user})`,
  );
  await db.execute(
    sql`INSERT INTO tags (id, group_id, name) VALUES (${tag}, ${group}, 'Thẻ')`,
  );
  await db.execute(
    sql`INSERT INTO member_tags VALUES (${group}, ${user}, ${tag})`,
  );
  await db.execute(sql`
    INSERT INTO accounts (id, type, user_id, handle, display_name) VALUES
      (${personal}, 'personal', ${user}, 'freed', 'Tên gốc'),
      (${peer}, 'personal', ${schoolOwner}, 'peer', 'Chủ trường'),
      (${page}, 'group_page', NULL, 'group.page', 'Trang'),
      (${emptyPage}, 'group_page', NULL, 'empty.page', 'Trang trống')
  `);
  await db.execute(sql`
    INSERT INTO account_managers (account_id, user_id, role, added_at) VALUES
      (${page}, ${user}, 'owner', '2025-01-01'),
      (${page}, ${highest}, 'editor', '2025-01-02'),
      (${page}, ${tied}, 'admin', '2025-01-02'),
      (${page}, ${lateAdmin}, 'admin', '2025-01-03'),
      (${emptyPage}, ${user}, 'owner', '2025-01-01')
  `);
  await db.execute(
    sql`INSERT INTO handle_reservations VALUES ('old.freed', ${personal}, now() + interval '1 day')`,
  );
  await db.execute(
    sql`INSERT INTO account_badges (account_id, kind, granted_by) VALUES (${page}, 'official_group_page', ${user})`,
  );
  await db.execute(
    sql`INSERT INTO follows (follower_user_id, account_id, status) VALUES (${user}, ${peer}, 'pending'), (${schoolOwner}, ${personal}, 'pending')`,
  );
  await db.execute(
    sql`INSERT INTO mutes (muter_user_id, account_id) VALUES (${user}, ${peer}), (${schoolOwner}, ${personal})`,
  );
  await db.execute(
    sql`INSERT INTO friend_requests (from_user_id, to_user_id) VALUES (${user}, ${schoolOwner}), (${schoolOwner}, ${user})`,
  );
  await db.execute(
    sql`INSERT INTO friendships (user_low, user_high) VALUES (${low}, ${high})`,
  );
  await db.execute(
    sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${user}, ${schoolOwner}), (${schoolOwner}, ${user})`,
  );
  await db.execute(
    sql`INSERT INTO join_requests (group_id, user_id) VALUES (${group}, ${user})`,
  );
  await db.execute(sql`
    INSERT INTO join_requests (group_id, user_id, status, decided_at, decided_by)
    VALUES (${group}, ${highest}, 'approved', now(), ${user})
  `);
  await db.execute(sql`
    INSERT INTO invites (id, group_id, code_hash, created_by, max_uses, expires_at) VALUES
      (${openInvite}, ${group}, sha256('open'::bytea), ${user}, 1, now() + interval '1 day'),
      (${expiredInvite}, ${group}, sha256('expired'::bytea), ${user}, 1, now() - interval '1 day')
  `);
  await db.execute(sql`
    INSERT INTO group_audit_log (id, group_id, actor_user_id, action, target_type, target_id)
    VALUES (${auditId}, ${group}, ${user}, 'member.role.add', 'member', ${user})
  `);
  await db.execute(sql`TRUNCATE outbox`);

  const accounts = new Accounts(
    new PgAccounts(db),
    () => 'new.handle',
    () => 5,
  );
  await eraseUser(db, event);
  await expect(accounts.byHandle('freed', highest)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  expect(
    await db.execute(sql`
    SELECT owner_user_id FROM groups WHERE id = ${group}
  `),
  ).toEqual([{ owner_user_id: highest }]);
  expect(
    await db.execute(
      sql`SELECT owner_user_id FROM groups WHERE id = ${fallback}`,
    ),
  ).toEqual([{ owner_user_id: schoolOwner }]);
  expect(
    await db.execute(
      sql`SELECT user_id FROM memberships WHERE group_id = ${fallback}`,
    ),
  ).toEqual([{ user_id: schoolOwner }]);
  expect(
    await db.execute(
      sql`SELECT owner_user_id FROM groups WHERE id IN (${orphan}, ${bannedFallback})`,
    ),
  ).toEqual([{ owner_user_id: null }, { owner_user_id: null }]);
  expect(
    await db.execute(
      sql`SELECT user_id FROM account_managers WHERE account_id = ${page} AND role = 'owner'`,
    ),
  ).toEqual([{ user_id: highest }]);
  expect(
    await db.execute(
      sql`SELECT user_id FROM account_managers WHERE account_id = ${emptyPage}`,
    ),
  ).toEqual([]);

  const references = [
    sql`SELECT 1 FROM accounts WHERE user_id = ${user}`,
    sql`SELECT 1 FROM handle_reservations WHERE account_id = ${personal}`,
    sql`SELECT 1 FROM account_managers WHERE user_id = ${user}`,
    sql`SELECT 1 FROM groups WHERE owner_user_id = ${user}`,
    sql`SELECT 1 FROM memberships WHERE user_id = ${user}`,
    sql`SELECT 1 FROM member_roles WHERE user_id = ${user}`,
    sql`SELECT 1 FROM member_tags WHERE user_id = ${user}`,
    sql`SELECT 1 FROM space_overwrites WHERE target_type = 'member' AND target_id = ${user}`,
    sql`SELECT 1 FROM join_requests WHERE ${user} IN (user_id, decided_by)`,
    sql`SELECT 1 FROM follows WHERE follower_user_id = ${user} OR account_id = ${personal}`,
    sql`SELECT 1 FROM mutes WHERE muter_user_id = ${user} OR account_id = ${personal}`,
    sql`SELECT 1 FROM friend_requests WHERE ${user} IN (from_user_id, to_user_id)`,
    sql`SELECT 1 FROM friendships WHERE ${user} IN (user_low, user_high)`,
    sql`SELECT 1 FROM blocks WHERE ${user} IN (blocker_user_id, blocked_user_id)`,
    sql`SELECT 1 FROM account_badges WHERE ${user} = granted_by OR account_id = ${personal}`,
  ];
  for (const query of references) expect(await db.execute(query)).toEqual([]);
  expect(
    await db.execute(sql`
    SELECT id, revoked_at IS NOT NULL AS revoked FROM invites WHERE created_by = ${user}
  `),
  ).toEqual(
    expect.arrayContaining([
      { id: openInvite, revoked: true },
      { id: expiredInvite, revoked: false },
    ]),
  );
  const audit = () =>
    db.execute(
      sql`SELECT id, actor_user_id, target_id, action FROM group_audit_log ORDER BY id`,
    );
  const originalAudit = await audit();
  expect(originalAudit).toHaveLength(5);
  expect(originalAudit).toContainEqual({
    id: auditId,
    actor_user_id: user,
    target_id: user,
    action: 'member.role.add',
  });
  for (const row of originalAudit.filter(({ id }) => id !== auditId)) {
    expect(row).toMatchObject({
      actor_user_id: '00000000-0000-0000-0000-000000000000',
      target_id: user,
      action: 'owner_transferred_on_erasure',
    });
  }

  const events = async () => {
    const rows = await db.execute<{
      subject: string;
      envelope: unknown;
      trace: unknown;
    }>(sql`SELECT subject, envelope, trace FROM outbox ORDER BY id`);
    return rows.map(({ subject, envelope, trace }) =>
      decodeOutboxEvent(subject, envelope, trace),
    );
  };
  const first = await events();
  expect(
    first.some(({ subject }) => subject === communityPermissionsChanged),
  ).toBe(true);
  expect(
    first.some(({ subject }) => subject === communityAudienceChanged),
  ).toBe(true);
  const managerChanges = [];
  for (const { subject, envelope } of first) {
    if (subject === communityPermissionsChanged)
      permissionsChangedPayload.parse(envelope.payload);
    else if (subject === communityAudienceChanged)
      audienceChangedPayload.parse(envelope.payload);
    else if (subject === communityAccountPermissionsChanged)
      managerChanges.push(
        accountPermissionsChangedPayload.parse(envelope.payload),
      );
    else {
      expect(subject).toBe(erasureCompletionSubjects.community);
      expect(envelope).toMatchObject({
        entity_id: user,
        version: 1,
        payload: { userId: user },
      });
    }
  }
  expect(
    first.filter(
      ({ subject }) => subject === erasureCompletionSubjects.community,
    ),
  ).toHaveLength(1);
  expect(managerChanges).toHaveLength(3);
  expect(managerChanges).toEqual(
    expect.arrayContaining([
      { accountId: page, userId: user },
      { accountId: page, userId: highest },
      { accountId: emptyPage, userId: user },
    ]),
  );
  await eraseUser(db, event);
  expect(await events()).toEqual(first);
  await eraseUser(db, { ...event, event_id: randomUUID() });
  const second = await events();
  expect(second.slice(0, -1)).toEqual(first);
  expect(second.at(-1)?.subject).toBe(erasureCompletionSubjects.community);
  expect(await audit()).toEqual(originalAudit);
  for (const query of references) expect(await db.execute(query)).toEqual([]);
  await db.execute(
    sql`INSERT INTO accounts (type, user_id, handle, display_name) VALUES ('personal', ${highest}, 'freed', 'Chủ mới')`,
  );
  await expect(accounts.byHandle('freed', highest)).resolves.toMatchObject({
    displayName: 'Chủ mới',
  });
});
