import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { AccountFailure } from '../application/accounts.js';
import type {
  Account,
  AccountStore,
  AccountTransaction,
  Manager,
  PageInput,
  ProfileUpdate,
  ProfileMedia,
  PublicAccount,
  SocialLink,
} from '../application/accounts.js';
import { capabilities } from '../domain/account-types.js';
import type { AccountType } from '../domain/account-types.js';
import type { ManagerRole } from '../domain/page-managers.js';

const publicColumns = sql`id, type, handle, display_name AS "displayName", bio, school_id AS "schoolId"`;
const privateColumns = sql`${publicColumns},
  to_char(handle_changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "handleChangedAt"`;

async function linksFor(db: DbSession, account: Account | undefined) {
  if (!account) return account;
  const links = await db.execute<SocialLink>(sql`
    SELECT platform, url, visible FROM profile_social_links
    WHERE account_id = ${account.id} ORDER BY position
  `);
  const [media] = await db.execute<ProfileMedia>(sql`
    SELECT avatar_media_id AS "avatarMediaId", banner_media_id AS "bannerMediaId"
    FROM account_profile_media WHERE account_id = ${account.id}
  `);
  return {
    ...account,
    ...media,
    ...(links.length && { socialLinks: [...links] }),
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('code' in error && error.code === '23505') return true;
  return error instanceof Error && isUniqueViolation(error.cause);
}

export async function lockHandles(
  db: DbSession,
  handle: string,
  other = handle,
) {
  await db.execute(sql`
    SELECT pg_advisory_xact_lock(lock_key)
    FROM (
      SELECT DISTINCT hashtextextended('community.handle:' || value, 0) AS lock_key
      FROM unnest(ARRAY[${handle}::text, ${other}::text]) AS names(value)
      ORDER BY lock_key
    ) AS locks
  `);
}

class PgAccountTransaction implements AccountTransaction {
  readonly #db: DbSession;

  constructor(db: DbSession) {
    this.#db = db;
  }

  async lockMine(userId: string) {
    const [row] = await this.#db.execute<Account>(sql`
      SELECT ${privateColumns} FROM accounts
      WHERE type = 'personal' AND user_id = ${userId} FOR UPDATE
    `);
    return row;
  }

  async lockAccount(id: string) {
    const [row] = await this.#db.execute<Account>(sql`
      SELECT ${privateColumns} FROM accounts WHERE id = ${id} FOR UPDATE
    `);
    return row;
  }

  async groupType(id: string) {
    const [row] = await this.#db.execute<{ type: string }>(sql`
      SELECT type FROM groups WHERE id = ${id} FOR SHARE
    `);
    return row?.type;
  }

  async claimHandle(handle: string, previous?: Account) {
    // Khóa cả tên sắp nhả để lần nhận tên tiếp theo thấy bản giữ tên mới.
    await lockHandles(this.#db, handle, previous?.handle);
    await this.#db.execute(sql`
      DELETE FROM handle_reservations
      WHERE handle = ${handle} AND (
        reserved_until <= clock_timestamp() OR account_id = ${previous?.id ?? null}::uuid
      )
    `);
    const [conflict] = await this.#db.execute(sql`
      SELECT 1 FROM accounts WHERE handle = ${handle}
      UNION ALL
      SELECT 1 FROM handle_reservations WHERE handle = ${handle}
      LIMIT 1
    `);
    return !conflict;
  }

  async updateProfile(
    account: Account,
    input: ProfileUpdate,
    reserveDays: number,
  ) {
    const { avatarMediaId, bannerMediaId } = input;
    if (avatarMediaId !== undefined || bannerMediaId !== undefined) {
      await this.#db.execute(sql`
        INSERT INTO account_profile_media (account_id, avatar_media_id, banner_media_id)
        VALUES (${account.id}, ${avatarMediaId ?? null}, ${bannerMediaId ?? null})
        ON CONFLICT (account_id) DO UPDATE SET
          avatar_media_id = ${avatarMediaId === undefined ? sql`account_profile_media.avatar_media_id` : sql`excluded.avatar_media_id`},
          banner_media_id = ${bannerMediaId === undefined ? sql`account_profile_media.banner_media_id` : sql`excluded.banner_media_id`}
      `);
    }
    if (input.socialLinks) {
      await this.#db.execute(
        sql`DELETE FROM profile_social_links WHERE account_id = ${account.id}`,
      );
      if (input.socialLinks.length) {
        const rows = input.socialLinks.map(
          ({ platform, url, visible }, position) =>
            sql`(${account.id}, ${position}, ${platform}, ${url}, ${visible})`,
        );
        await this.#db.execute(sql`
          INSERT INTO profile_social_links (account_id, position, platform, url, visible)
          VALUES ${sql.join(rows, sql`, `)}
        `);
      }
    }
    const handle = input.handle ?? account.handle;
    const schoolId =
      input.schoolId === undefined ? account.schoolId : input.schoolId;
    let changedAt = account.handleChangedAt;
    if (handle !== account.handle) {
      const [time] = await this.#db.execute<{ now: string }>(sql`
        SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS now
      `);
      changedAt = time!.now;
      await this.#db.execute(sql`
        INSERT INTO handle_reservations (handle, account_id, reserved_until)
        VALUES (${account.handle}, ${account.id}, ${changedAt}::timestamptz + make_interval(days => ${reserveDays}))
        ON CONFLICT (handle) DO UPDATE
        SET account_id = EXCLUDED.account_id, reserved_until = EXCLUDED.reserved_until
      `);
    }
    const [row] = await this.#db.execute<Account>(sql`
      UPDATE accounts
      SET handle = ${handle}, display_name = ${input.displayName ?? account.displayName},
        bio = ${input.bio ?? account.bio}, school_id = ${schoolId},
        handle_changed_at = ${changedAt}, updated_at = clock_timestamp()
      WHERE id = ${account.id} RETURNING ${privateColumns}
    `);
    return (await linksFor(this.#db, row))!;
  }

  async insertPage(input: PageInput) {
    const [row] = await this.#db.execute<PublicAccount>(sql`
      INSERT INTO accounts (type, handle, display_name, bio, school_id, group_id)
      VALUES (${input.type}, ${input.handle}, ${input.displayName}, ${input.bio}, ${input.schoolId}, ${input.groupId})
      RETURNING ${publicColumns}
    `);
    return row!;
  }

  async managers(id: string) {
    return this.#db.execute<Manager>(sql`
      SELECT user_id AS "userId", role,
        to_char(added_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "addedAt"
      FROM account_managers WHERE account_id = ${id} ORDER BY added_at, user_id
    `);
  }

  async insertManager(id: string, userId: string, role: ManagerRole) {
    await this.#db.execute(sql`
      INSERT INTO account_managers (account_id, user_id, role) VALUES (${id}, ${userId}, ${role})
    `);
  }

  async setRole(id: string, userId: string, role: ManagerRole) {
    await this.#db.execute(sql`
      UPDATE account_managers SET role = ${role} WHERE account_id = ${id} AND user_id = ${userId}
    `);
  }

  async removeManager(id: string, userId: string) {
    await this.#db.execute(sql`
      DELETE FROM account_managers WHERE account_id = ${id} AND user_id = ${userId}
    `);
  }
}

export async function findManagerPermission(
  db: DbSession,
  userId: string,
  accountId: string,
) {
  const [row] = await db.execute<{
    role: ManagerRole;
    displayName: string;
    type: AccountType;
  }>(sql`
    SELECT m.role, a.display_name AS "displayName", a.type
    FROM account_managers m JOIN accounts a ON a.id = m.account_id
    WHERE m.account_id = ${accountId} AND m.user_id = ${userId} AND a.status = 'active'
  `);
  return row && capabilities(row.type).canActAs
    ? { role: row.role, displayName: row.displayName }
    : null;
}

export class PgAccounts implements AccountStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  async findMine(userId: string) {
    const [row] = await this.#db.execute<Account>(sql`
      SELECT ${privateColumns} FROM accounts WHERE type = 'personal' AND user_id = ${userId}
    `);
    return linksFor(this.#db, row);
  }

  async tryCreateMine(userId: string, handle: string) {
    return this.#db.transaction(async (db) => {
      const tx = new PgAccountTransaction(db);
      if (!(await tx.claimHandle(handle))) return undefined;
      const [row] = await db.execute<Account>(sql`
        INSERT INTO accounts (type, user_id, handle, display_name)
        VALUES ('personal', ${userId}, ${handle}, ${handle})
        ON CONFLICT DO NOTHING RETURNING ${privateColumns}
      `);
      return row;
    });
  }

  async byHandle(handle: string, viewer: string) {
    const [row] = await this.#db.execute<PublicAccount>(sql`
      SELECT ${publicColumns} FROM accounts a WHERE handle = ${handle} AND status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM blocks WHERE blocker_user_id = a.user_id AND blocked_user_id = ${viewer}
        )
    `);
    return row;
  }

  async transaction<T>(run: (tx: AccountTransaction) => Promise<T>) {
    try {
      return await this.#db.transaction((db) =>
        run(new PgAccountTransaction(db)),
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new AccountFailure('p1.conflict');
      throw error;
    }
  }
}
