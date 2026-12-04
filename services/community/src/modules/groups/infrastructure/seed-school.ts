import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { lockHandles } from '../../accounts/infrastructure/pg-accounts.js';
import { createSchool } from '../application/groups.js';
import { PgGroupSession } from './pg-groups.js';

const platformActor = '00000000-0000-0000-0000-000000000000';

export function seedSchool(
  db: ServiceDatabase,
  input: {
    name: string;
    ownerUserId: string | null;
    schoolHandle: string;
    confessionHandle: string;
  },
) {
  const { name, ownerUserId, schoolHandle, confessionHandle } = input;
  return db.transaction(async (tx) => {
    // Tuần tự hóa các lần seed và dùng cùng khóa handle với luồng tài khoản.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('community.seed-school', 0))`,
    );
    await lockHandles(tx, schoolHandle, confessionHandle);
    const pages = await tx.execute<{
      id: string;
      handle: string;
      type: string;
      schoolId: string | null;
      groupId: string | null;
    }>(sql`
      SELECT id, handle, type, school_id AS "schoolId", group_id AS "groupId"
      FROM accounts WHERE handle IN (${schoolHandle}, ${confessionHandle}) FOR UPDATE
    `);
    const schoolPage = pages.find((page) => page.handle === schoolHandle);
    const confessionPage = pages.find(
      (page) => page.handle === confessionHandle,
    );
    if (
      (schoolPage &&
        (schoolPage.type !== 'school_page' || !schoolPage.groupId)) ||
      (confessionPage &&
        (confessionPage.type !== 'confession_page' ||
          !confessionPage.schoolId)) ||
      (schoolPage &&
        confessionPage &&
        schoolPage.groupId !== confessionPage.schoolId)
    )
      throw new Error('Handle đã được dùng cho tài khoản khác.');

    const linkedSchool = schoolPage?.groupId ?? confessionPage?.schoolId;
    const schools = await tx.execute<{ id: string }>(sql`
      SELECT id FROM groups
      WHERE type = 'school' AND
        (${linkedSchool ?? null}::uuid = id OR
          (${linkedSchool ?? null}::uuid IS NULL AND name = ${name}))
      LIMIT 2
    `);
    if (schools.length > 1 || (linkedSchool && !schools.length))
      throw new Error('Không xác định được nhóm trường.');

    let created = 0;
    let skipped = 0;
    const count = (added: boolean) => {
      if (added) created++;
      else skipped++;
    };
    const school =
      schools[0] ??
      (await createSchool(new PgGroupSession(db, tx), { name, ownerUserId }));
    count(!schools.length);

    for (const [page, handle, type, groupId, badge] of [
      [
        schoolPage,
        schoolHandle,
        'school_page',
        school.id,
        'official_school_page',
      ],
      [
        confessionPage,
        confessionHandle,
        'confession_page',
        null,
        'official_confession_page',
      ],
    ] as const) {
      let accountId = page?.id;
      if (!accountId) {
        const reserved = await tx.execute(sql`
          SELECT 1 FROM handle_reservations
          WHERE handle = ${handle} AND reserved_until > clock_timestamp()
        `);
        if (reserved.length) throw new Error('Handle đang được giữ chỗ.');
        const [inserted] = await tx.execute<{ id: string }>(sql`
          INSERT INTO accounts (type, handle, display_name, school_id, group_id)
          VALUES (${type}, ${handle}, ${name}, ${school.id}, ${groupId})
          RETURNING id
        `);
        accountId = inserted!.id;
      }
      count(!page);
      if (ownerUserId) {
        const owners = await tx.execute(sql`
          INSERT INTO account_managers (account_id, user_id, role)
          SELECT ${accountId}, ${ownerUserId}, 'owner'
          WHERE NOT EXISTS (
            SELECT 1 FROM account_managers WHERE account_id = ${accountId} AND role = 'owner'
          )
          ON CONFLICT (account_id, user_id) DO UPDATE SET role = 'owner'
          RETURNING account_id
        `);
        count(owners.length > 0);
      }
      const badges = await tx.execute(sql`
        INSERT INTO account_badges (account_id, kind, issuer_group_id, granted_by)
        VALUES (${accountId}, ${badge}, NULL, ${ownerUserId ?? platformActor})
        ON CONFLICT (account_id, kind) DO NOTHING
        RETURNING account_id
      `);
      count(badges.length > 0);
    }
    return { created, skipped };
  });
}
