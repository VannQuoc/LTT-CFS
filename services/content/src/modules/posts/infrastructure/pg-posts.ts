import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { PostStore } from '../application/posts.js';
import type { Post, PostPosition, PostStatus } from '../domain/post.js';

type PostRow = Omit<Post, 'author'> & {
  authorId: string | null;
  authorDisplayName: string | null;
};

function projection(actor: string) {
  return sql`id, body, anonymous, status,
    to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
    author_id = ${actor} AS mine,
    CASE WHEN NOT anonymous THEN author_id END AS "authorId",
    CASE WHEN NOT anonymous THEN author_display_name END AS "authorDisplayName"`;
}

function mapPost(row: PostRow): Post {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt,
    anonymous: row.anonymous,
    status: row.status,
    mine: row.mine,
    author:
      !row.anonymous && row.authorId && row.authorDisplayName
        ? { id: row.authorId, displayName: row.authorDisplayName }
        : null,
  };
}

export class PgPosts implements PostStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  async create(...[actor, post, displayName]: Parameters<PostStore['create']>) {
    const [row] = await this.#db.execute<PostRow>(sql`
      INSERT INTO posts (author_id, body, anonymous, author_display_name)
      VALUES (${actor}, ${post.body}, ${post.anonymous}, ${post.anonymous ? null : displayName})
      RETURNING ${projection(actor)}
    `);
    if (!row) throw new Error('Không tạo được bài.');
    return mapPost(row);
  }

  async list(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
    status?: PostStatus,
  ) {
    const byStatus = status ? sql`AND status = ${status}` : sql``;
    const before = cursor
      ? sql`AND (created_at, id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    const rows = await this.#db.execute<PostRow>(sql`
      SELECT ${projection(actor)} FROM posts WHERE true ${byStatus} ${before}
      ORDER BY created_at DESC, id DESC LIMIT ${limit}
    `);
    return rows.map(mapPost);
  }

  async remove(actor: string, id: string) {
    const rows = await this.#db.execute(sql`
      DELETE FROM posts WHERE id = ${id} AND author_id = ${actor} RETURNING 1
    `);
    return rows.length === 1;
  }

  moderate(actor: string, id: string, hidden: boolean) {
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{ status: PostStatus }>(sql`
        SELECT status FROM posts WHERE id = ${id} FOR UPDATE
      `);
      if (!post) return false;
      const next = hidden ? 'hidden' : 'visible';
      if (post.status !== next) {
        const stamp = hidden ? sql`clock_timestamp()` : sql`NULL`;
        await tx.execute(sql`
          UPDATE posts SET status = ${next}, hidden_at = ${stamp},
            hidden_by = ${hidden ? actor : null} WHERE id = ${id}
        `);
      }
      return true;
    });
  }

  async counts() {
    const [row] = await this.#db.execute<
      Awaited<ReturnType<PostStore['counts']>>
    >(sql`
      SELECT count(*)::float8 AS posts,
        (count(*) FILTER (WHERE created_at >=
          date_trunc('day', statement_timestamp(), 'Asia/Ho_Chi_Minh')))::float8 AS "postsToday",
        (count(*) FILTER (WHERE status = 'hidden'))::float8 AS "hiddenPosts"
      FROM posts
    `);
    if (!row) throw new Error('Không đọc được số bài.');
    return row;
  }
}
