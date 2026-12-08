import { randomUUID } from 'node:crypto';
import { activityEvent, communityActivitySubjects } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { capabilities } from '../../accounts/domain/account-types.js';
import type { AccountType } from '../../accounts/domain/account-types.js';
import type {
  FollowStatus,
  FriendStatus,
  List,
  PageRow,
  Relation,
  RelationReader,
  RelationStore,
  RelationTransaction,
  Target,
} from '../application/store.js';
import type { Cursor } from '../domain/cursor.js';

const summary = sql`a.id, a.type, a.handle, a.display_name AS "displayName"`;

function pair(a: string, b: string) {
  return sql`(LEAST(${a}::uuid, ${b}::uuid), GREATEST(${a}::uuid, ${b}::uuid))`;
}

const pageSources = {
  followers: (target: Target) => sql`
    SELECT follower_user_id AS user_id, created_at FROM follows
    WHERE account_id = ${target.id} AND status = 'active'
  `,
  following: (target: Target) => sql`
    SELECT account_id, created_at FROM follows
    WHERE follower_user_id = ${target.userId} AND status = 'active'
  `,
  followRequests: (target: Target) => sql`
    SELECT follower_user_id AS user_id, created_at FROM follows
    WHERE account_id = ${target.id} AND status = 'pending'
  `,
  friendRequests: (target: Target) => sql`
    SELECT from_user_id AS user_id, created_at FROM friend_requests
    WHERE to_user_id = ${target.userId}
  `,
  friends: (target: Target) => sql`
    SELECT user_high AS user_id, created_at FROM friendships WHERE user_low = ${target.userId}
    UNION ALL
    SELECT user_low AS user_id, created_at FROM friendships WHERE user_high = ${target.userId}
  `,
  blocks: (target: Target) => sql`
    SELECT blocked_user_id AS user_id, created_at FROM blocks WHERE blocker_user_id = ${target.userId}
  `,
  mutes: (target: Target) => sql`
    SELECT account_id, created_at FROM mutes WHERE muter_user_id = ${target.userId}
  `,
} satisfies Record<List, (target: Target) => ReturnType<typeof sql>>;

class PgRelationSession implements RelationTransaction {
  private readonly db: DbSession;

  constructor(db: DbSession) {
    this.db = db;
  }

  async target(id: string) {
    const [row] = await this.db.execute<
      Omit<Target, 'canHaveFollowers'> & { type: AccountType }
    >(sql`
      SELECT ${summary}, a.user_id AS "userId"
      FROM accounts a WHERE a.id = ${id} AND a.status = 'active'
    `);
    return (
      row && {
        ...row,
        canHaveFollowers: capabilities(row.type).canHaveFollowers,
      }
    );
  }

  async blockedBetween(actor: string, other: string) {
    const [row] = await this.db.execute(sql`
      SELECT 1 FROM blocks
      WHERE (blocker_user_id, blocked_user_id) IN ((${actor}, ${other}), (${other}, ${actor}))
      LIMIT 1
    `);
    return Boolean(row);
  }

  async lockUsers(actor: string, other: string | null) {
    // Cùng thứ tự khóa cho mọi cặp, kể cả khi hai thao tác đổi vai.
    await this.db.execute(sql`
      SELECT pg_advisory_xact_lock(lock_key)
      FROM (
        SELECT DISTINCT hashtextextended('community.relation:' || user_id, 0) AS lock_key
        FROM unnest(ARRAY[${actor}::text, ${other}::text]) AS users(user_id)
        WHERE user_id IS NOT NULL
        ORDER BY lock_key
      ) AS locks
    `);
  }

  async followStatus(actor: string, id: string): Promise<FollowStatus> {
    const [row] = await this.db.execute<{ status: FollowStatus }>(sql`
      SELECT status FROM follows WHERE follower_user_id = ${actor} AND account_id = ${id}
    `);
    return row?.status ?? 'none';
  }

  async followTotal(actor: string) {
    const [row] = await this.db.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM follows WHERE follower_user_id = ${actor}
    `);
    return row!.total;
  }

  async addFollow(
    actor: string,
    id: string,
    status: Exclude<FollowStatus, 'none'>,
  ) {
    const [owner] = await this.db.execute<{ user_id: string | null }>(sql`
      INSERT INTO follows (follower_user_id, account_id, status, approved_at)
      VALUES (${actor}, ${id}, ${status}, CASE WHEN ${status} = 'active' THEN clock_timestamp() END)
      RETURNING (SELECT user_id FROM accounts WHERE accounts.id = follows.account_id) AS user_id
    `);
    if (owner?.user_id && owner.user_id !== actor)
      await enqueue(
        this.db,
        activityEvent(randomUUID(), communityActivitySubjects.follow, {
          id,
          actorId: actor,
          recipientId: owner.user_id,
        }),
      );
  }

  async approveFollow(actor: string, id: string) {
    await this.db.execute(sql`
      UPDATE follows SET status = 'active', approved_at = clock_timestamp()
      WHERE follower_user_id = ${actor} AND account_id = ${id} AND status = 'pending'
    `);
  }

  async deleteFollow(
    actor: string,
    id: string,
    status?: Exclude<FollowStatus, 'none'>,
  ) {
    await this.db.execute(sql`
      DELETE FROM follows WHERE follower_user_id = ${actor} AND account_id = ${id}
      ${status ? sql`AND status = ${status}` : sql``}
    `);
  }

  async friendStatus(actor: string, other: string) {
    const [row] = await this.db.execute<{ status: FriendStatus }>(sql`
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM friendships WHERE (user_low, user_high) = ${pair(actor, other)}) THEN 'friends'
        WHEN EXISTS (SELECT 1 FROM friend_requests WHERE from_user_id = ${actor} AND to_user_id = ${other}) THEN 'outgoing'
        WHEN EXISTS (SELECT 1 FROM friend_requests WHERE from_user_id = ${other} AND to_user_id = ${actor}) THEN 'incoming'
        ELSE 'none'
      END AS status
    `);
    return row!.status;
  }

  async friendTotal(actor: string) {
    const [row] = await this.db.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM friendships WHERE user_low = ${actor} OR user_high = ${actor}
    `);
    return row!.total;
  }

  async addFriendRequest(actor: string, other: string) {
    await this.db.execute(sql`
      INSERT INTO friend_requests (from_user_id, to_user_id) VALUES (${actor}, ${other})
    `);
    await enqueue(
      this.db,
      activityEvent(randomUUID(), communityActivitySubjects.friend_request, {
        id: actor,
        actorId: actor,
        recipientId: other,
      }),
    );
  }

  async addFriendship(actor: string, other: string) {
    await this.db.execute(sql`
      INSERT INTO friendships (user_low, user_high) VALUES ${pair(actor, other)}
    `);
    await enqueue(
      this.db,
      activityEvent(randomUUID(), communityActivitySubjects.friend_accept, {
        id: actor,
        actorId: actor,
        recipientId: other,
      }),
    );
  }

  async deleteFriendRelations(actor: string, other: string) {
    await this.db.execute(sql`
      DELETE FROM friend_requests WHERE (from_user_id, to_user_id) IN ((${actor}, ${other}), (${other}, ${actor}))
    `);
    await this.db.execute(sql`
      DELETE FROM friendships WHERE (user_low, user_high) = ${pair(actor, other)}
    `);
  }

  async hasBlock(actor: string, other: string) {
    const [row] = await this.db.execute(sql`
      SELECT 1 FROM blocks WHERE blocker_user_id = ${actor} AND blocked_user_id = ${other}
    `);
    return Boolean(row);
  }

  async blockTotal(actor: string) {
    const [row] = await this.db.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM blocks WHERE blocker_user_id = ${actor}
    `);
    return row!.total;
  }

  async addBlock(actor: string, other: string) {
    await this.db.execute(sql`
      INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${actor}, ${other})
    `);
  }

  async deleteBlock(actor: string, other: string) {
    await this.db.execute(sql`
      DELETE FROM blocks WHERE blocker_user_id = ${actor} AND blocked_user_id = ${other}
    `);
  }

  async hasMute(actor: string, id: string) {
    const [row] = await this.db.execute(sql`
      SELECT 1 FROM mutes WHERE muter_user_id = ${actor} AND account_id = ${id}
    `);
    return Boolean(row);
  }

  async muteTotal(actor: string) {
    const [row] = await this.db.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM mutes WHERE muter_user_id = ${actor}
    `);
    return row!.total;
  }

  async addMute(actor: string, id: string) {
    await this.db.execute(sql`
      INSERT INTO mutes (muter_user_id, account_id) VALUES (${actor}, ${id})
    `);
  }

  async deleteMute(actor: string, id: string) {
    await this.db.execute(sql`
      DELETE FROM mutes WHERE muter_user_id = ${actor} AND account_id = ${id}
    `);
  }

  async counts(target: Target) {
    const [row] = await this.db.execute<{
      followers: number;
      following: number;
    }>(sql`
      SELECT (
        SELECT count(*)::int FROM (${pageSources.followers(target)}) r
        JOIN accounts a ON a.user_id = r.user_id AND a.type = 'personal' AND a.status = 'active'
      ) AS followers, (
        SELECT count(*)::int FROM (${pageSources.following(target)}) r
        JOIN accounts a ON a.id = r.account_id AND a.status = 'active'
      ) AS following
    `);
    return row!;
  }

  async page(
    kind: List,
    target: Target,
    viewer: string,
    cursor: Cursor | undefined,
    limit: number,
  ) {
    const accountJoin =
      kind === 'following' || kind === 'mutes'
        ? sql`a.id = r.account_id`
        : sql`a.user_id = r.user_id AND a.type = 'personal'`;
    return [
      ...(await this.db.execute<PageRow>(sql`
      SELECT ${summary},
        to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
      FROM (${pageSources[kind](target)}) r
      JOIN accounts a ON ${accountJoin} AND a.status = 'active'
      WHERE TRUE
        ${
          kind === 'blocks'
            ? sql``
            : sql`
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_user_id = ${viewer} AND blocked_user_id = a.user_id)
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_user_id = a.user_id AND blocked_user_id = ${viewer})
        `
        }
        ${cursor ? sql`AND (r.created_at, a.id) < (${cursor.created_at}::timestamptz, ${cursor.id}::uuid)` : sql``}
      ORDER BY r.created_at DESC, a.id DESC
      LIMIT ${limit}
    `)),
    ];
  }

  async items(actor: string, ids: readonly string[]) {
    if (!ids.length) return [];
    const requested = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    return [
      ...(await this.db.execute<Relation>(sql`
      SELECT a.id AS "accountId", COALESCE(f.status, 'none') AS following,
        COALESCE(back.status = 'active', false) AS "followsMe",
        CASE WHEN fs.user_low IS NOT NULL THEN 'friends'
          WHEN outgoing.from_user_id IS NOT NULL THEN 'outgoing'
          WHEN incoming.from_user_id IS NOT NULL THEN 'incoming'
          ELSE 'none'
        END AS friend,
        b.blocker_user_id IS NOT NULL AS blocked, m.muter_user_id IS NOT NULL AS muted
      FROM unnest(ARRAY[${requested}]) WITH ORDINALITY AS requested(id, position)
      JOIN accounts a ON a.id = requested.id AND a.status = 'active'
      LEFT JOIN accounts mine ON mine.type = 'personal' AND mine.user_id = ${actor} AND mine.status = 'active'
      LEFT JOIN follows f ON f.follower_user_id = ${actor} AND f.account_id = a.id
      LEFT JOIN follows back ON back.follower_user_id = a.user_id AND back.account_id = mine.id
      LEFT JOIN friendships fs ON a.user_id IS NOT NULL AND (fs.user_low, fs.user_high) = (LEAST(${actor}::uuid, a.user_id), GREATEST(${actor}::uuid, a.user_id))
      LEFT JOIN friend_requests outgoing ON outgoing.from_user_id = ${actor} AND outgoing.to_user_id = a.user_id
      LEFT JOIN friend_requests incoming ON incoming.from_user_id = a.user_id AND incoming.to_user_id = ${actor}
      LEFT JOIN blocks b ON b.blocker_user_id = ${actor} AND b.blocked_user_id = a.user_id
      LEFT JOIN mutes m ON m.muter_user_id = ${actor} AND m.account_id = a.id
      ORDER BY requested.position
    `)),
    ];
  }
}

export class PgRelations implements RelationStore {
  private readonly db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  read<T>(run: (reader: RelationReader) => Promise<T>) {
    return this.db.transaction(async (db) => {
      await db.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
      );
      return run(new PgRelationSession(db));
    });
  }

  transaction<T>(run: (tx: RelationTransaction) => Promise<T>) {
    return this.db.transaction((db) => run(new PgRelationSession(db)));
  }
}
