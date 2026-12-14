import { createHash, randomUUID } from 'node:crypto';
import {
  messagingConversation,
  messagingEventPayload,
  messagingItem,
  messagingSubjects,
} from '@ltt/contracts';
import type {
  messagingCreate,
  messagingSend,
  messagingPreferences,
  messagingReceipt,
  P1ProblemCode,
  SettingValue,
  messagingParticipant,
} from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import type { ReceiptBuffer } from '../application/receipt-buffer.js';
import { appendRealtime } from './realtime.js';

type Peer = {
  userId: string;
  eligible: boolean;
  blocked: boolean;
  friends: boolean;
};
type Send = z.output<typeof messagingSend>;
type Participant = z.output<typeof messagingParticipant>;
type Preferences = z.output<typeof messagingPreferences>;
type Receipt = z.output<typeof messagingReceipt>;
type Policy = SettingValue<'messaging.conversation.limits'> & {
  maxLength: number;
  recallMinutes: number;
  receiptMs: number;
  receiptCapacity: number;
  once?: {
    enabled: boolean;
    days: number;
    reportHours: number;
    retrySeconds: number;
    graceMinutes: number;
  };
};
type Access = {
  state: 'incoming' | 'outgoing' | 'active' | 'left' | 'rejected';
  lastSeq: number;
  leftSeq: number | null;
  type: 'direct' | 'group';
};

export class MessagingFailure extends Error {
  readonly code: P1ProblemCode;
  constructor(code: P1ProblemCode) {
    super(code);
    this.code = code;
  }
}
function requireValue<T>(value: T, code: P1ProblemCode): asserts value {
  if (!value) throw new MessagingFailure(code);
}
const commonMessage = sql`id, conversation_id AS "conversationId", seq, sender_id AS "senderId",
  CASE WHEN recalled_at IS NOT NULL THEN 'recalled' ELSE kind END AS kind,
  CASE WHEN recalled_at IS NULL THEN body END AS text,
  CASE WHEN recalled_at IS NULL AND view_once_expires_at IS NULL THEN media_id END AS "mediaId",
  CASE WHEN view_once_expires_at IS NOT NULL THEN true END AS "viewOnce",
  CASE WHEN view_once_expires_at <= statement_timestamp() THEN 'expired'
    WHEN view_once_opened_at IS NOT NULL THEN 'opened'
    WHEN view_once_expires_at IS NOT NULL THEN 'unopened' END AS "viewOnceState",
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"`;
const activityTime = sql`coalesce(m.left_at, CASE WHEN m.state = 'incoming' AND c.type = 'group'
    THEN m.joined_at ELSE c.updated_at END)`;
const visibleSequence = sql`CASE WHEN m.state = 'incoming' AND c.type = 'group' THEN 0
    ELSE least(c.last_seq, coalesce(m.left_seq, c.last_seq)) END`;
const commonConversation = sql`c.id, c.type, c.title,
  CASE WHEN c.peer_low = m.user_id THEN c.peer_high ELSE c.peer_low END AS "peerId",
  to_char(${activityTime} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt",
  ${visibleSequence} AS "lastSeq",
  m.delivered_seq AS delivered,
  m.read_seq AS seen,
  m.archived, m.state, to_char(m.muted_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "mutedUntil",
  (SELECT count(*)::int FROM messages x WHERE x.conversation_id = c.id
    AND x.sender_id IS DISTINCT FROM m.user_id AND x.recalled_at IS NULL
    AND NOT x.view_once_hidden
    AND (x.view_once_expires_at IS NULL OR x.view_once_expires_at > statement_timestamp())
    AND x.seq > m.read_seq
    AND x.seq <= ${visibleSequence}) AS unread`;

function stableMessageId(actor: string, clientId: string) {
  const hex = createHash('sha256')
    .update(`messaging:\0${actor}\0${clientId}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function emitMessaging(
  tx: DbSession,
  id: string,
  subject: string,
  payload: Omit<z.input<typeof messagingEventPayload>, 'conversationId'> = {},
) {
  const [row] = await tx.execute<{ version: number }>(sql`
    UPDATE conversations SET version = version + 1 WHERE id = ${id} RETURNING version::int
  `);
  requireValue(row, 'p1.not_found');
  const eventId = randomUUID();
  const eventPayload = messagingEventPayload.parse({
    conversationId: id,
    ...payload,
  });
  await appendRealtime(tx, eventId, subject, eventPayload);
  await enqueue(tx, {
    subject,
    envelope: {
      event_id: eventId,
      entity_id: id,
      version: row.version,
      payload: eventPayload,
      occurred_at: new Date().toISOString(),
    },
    trace: {},
  });
}

export class MessagingStore {
  private readonly db: ServiceDatabase;
  private readonly buffer: ReceiptBuffer;
  private readonly policy: () => Policy;
  private readonly lookup: (actor: string, users: string[]) => Promise<Peer[]>;
  private readonly allowsRequests: (user: string) => Promise<boolean>;
  private readonly reserve: (
    actor: string,
    message: string,
    media: string,
    expiresAt?: string,
  ) => Promise<boolean>;
  private readonly readImage: (
    message: string,
    media: string,
    viewOnceUntil?: string,
  ) => Promise<string | undefined>;

  constructor(
    db: ServiceDatabase,
    policy: MessagingStore['policy'],
    lookup: MessagingStore['lookup'],
    allowsRequests: MessagingStore['allowsRequests'],
    reserve: MessagingStore['reserve'],
    readImage: MessagingStore['readImage'],
    buffer: ReceiptBuffer,
    privateProfiles?: {
      resolve: (actor: string, accountIds: string[]) => Promise<string[]>;
      roster: (
        actor: string,
        users: string[],
      ) => Promise<{ userId: string; profile?: Participant | undefined }[]>;
    },
  ) {
    this.db = db;
    this.policy = policy;
    this.lookup = lookup;
    this.allowsRequests = allowsRequests;
    this.reserve = reserve;
    this.readImage = readImage;
    this.buffer = buffer;
    this.privateProfiles = privateProfiles;
  }
  private readonly privateProfiles:
    | {
        resolve: (actor: string, accountIds: string[]) => Promise<string[]>;
        roster: (
          actor: string,
          users: string[],
        ) => Promise<{ userId: string; profile?: Participant | undefined }[]>;
      }
    | undefined;

  private async access(tx: DbSession, actor: string, id: string) {
    const [member] = await tx.execute<Access>(sql`
      SELECT m.state, c.type, c.last_seq AS "lastSeq", m.left_seq AS "leftSeq"
      FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id
      WHERE c.id = ${id} AND m.user_id = ${actor} AND m.state <> 'rejected'
    `);
    requireValue(member, 'p1.not_found');
    return member;
  }

  private async lock(tx: DbSession, actor: string, id: string) {
    const rows =
      await tx.execute(sql`SELECT c.id FROM conversations c JOIN conversation_members m
      ON m.conversation_id = c.id WHERE c.id = ${id} AND m.user_id = ${actor} FOR UPDATE OF c`);
    requireValue(rows.length, 'p1.not_found');
    return this.access(tx, actor, id);
  }

  private async peers(actor: string, users: string[]) {
    if (users.length === 0) return [];
    const peers = await this.lookup(actor, users);
    requireValue(
      peers.length === users.length &&
        peers.every((p) => p.eligible && !p.blocked),
      'p1.forbidden',
    );
    return peers;
  }

  private async participants(tx: DbSession, actor: string, id: string) {
    const rows = await tx.execute<{ user_id: string }>(sql`
      SELECT user_id FROM conversation_members WHERE conversation_id = ${id}
      AND user_id <> ${actor} AND state IN ('active', 'incoming', 'outgoing')
    `);
    return rows.map(({ user_id }) => user_id);
  }

  async create(actor: string, input: z.output<typeof messagingCreate>) {
    const accounts =
      'accountId' in input
        ? [input.accountId]
        : 'accountIds' in input
          ? input.accountIds
          : undefined;
    const references =
      accounts ??
      ('userId' in input
        ? [input.userId]
        : 'userIds' in input
          ? input.userIds
          : []);
    const normalized = references.map((id) => id.toLowerCase());
    const limits = this.policy();
    requireValue(
      normalized.length < limits.members &&
        new Set(normalized).size === normalized.length,
      'p1.invalid_request',
    );
    const users = accounts
      ? await this.privateProfiles?.resolve(actor, normalized)
      : normalized;
    requireValue(users?.length === references.length, 'p1.forbidden');
    requireValue(
      users.length < limits.members &&
        new Set(users).size === users.length &&
        !users.includes(actor),
      'p1.invalid_request',
    );
    requireValue(
      input.type === 'direct' || input.title.length <= limits.titleLength,
      'p1.invalid_request',
    );
    const peers = await this.peers(actor, users);
    const members = await Promise.all(
      peers.map(async (peer) => {
        if (peer.friends) return { ...peer, state: 'active' };
        requireValue(await this.allowsRequests(peer.userId), 'p1.forbidden');
        return { ...peer, state: 'incoming' };
      }),
    );
    return this.db.transaction(async (tx) => {
      // Khoá cùng thứ tự với tác vụ xoá tài khoản.
      for (const member of [actor, ...users].sort()) {
        await lockMessagingUser(tx, member);
      }
      const gone = await tx.execute(sql`
        SELECT user_id FROM erased_messaging_users WHERE user_id = ANY(${sql.param([actor, ...users])}::uuid[])
      `);
      requireValue(gone.length === 0, 'p1.forbidden');
      const [low, high] =
        input.type === 'direct' ? [actor, users[0]!].sort() : [null, null];
      const [created] = await tx.execute<{ id: string }>(sql`
        INSERT INTO conversations (type, title, peer_low, peer_high)
        VALUES (${input.type}, ${input.type === 'group' ? input.title : null}, ${low}, ${high})
        ON CONFLICT (peer_low, peer_high) DO NOTHING RETURNING id
      `);
      if (!created) {
        const [existing] = await tx.execute<{ id: string }>(sql`
          SELECT id FROM conversations WHERE peer_low = ${low} AND peer_high = ${high}
        `);
        requireValue(existing, 'p1.conflict');
        return this.conversation(tx, actor, existing.id);
      }
      const actorState =
        input.type === 'direct' && members[0]?.state === 'incoming'
          ? 'outgoing'
          : 'active';
      await tx.execute(sql`
        INSERT INTO conversation_members (conversation_id, user_id, state)
        VALUES ${sql.join(
          [{ userId: actor, state: actorState }, ...members].map(
            ({ userId, state }) => sql`(${created.id}, ${userId}, ${state})`,
          ),
          sql`, `,
        )}
      `);
      await emitMessaging(tx, created.id, messagingSubjects.conversation);
      return this.conversation(tx, actor, created.id);
    });
  }

  private conversationQuery(actor: string) {
    return sql`SELECT ${commonConversation} FROM conversations c JOIN conversation_members m
      ON m.conversation_id = c.id
      WHERE m.user_id = ${actor} AND m.state <> 'rejected'`;
  }

  private async conversation(tx: DbSession, actor: string, id: string) {
    const [row] = await tx.execute(
      sql`${this.conversationQuery(actor)} AND c.id = ${id}`,
    );
    requireValue(row, 'p1.not_found');
    return messagingConversation.parse(row);
  }

  private async enrich(
    actor: string,
    items: z.output<typeof messagingConversation>[],
  ) {
    if (!this.privateProfiles || !items.length) return items;
    const rows = await this.db.execute<{
      conversation_id: string;
      user_id: string;
    }>(sql`
      SELECT member.conversation_id, member.user_id
      FROM conversation_members viewer JOIN conversations c ON c.id = viewer.conversation_id
      JOIN conversation_members member ON member.conversation_id = viewer.conversation_id
      WHERE viewer.user_id = ${actor} AND viewer.state <> 'rejected'
        AND viewer.conversation_id = ANY(${sql.param(items.map(({ id }) => id))}::uuid[])
        AND member.state <> 'rejected'
        AND (viewer.state <> 'incoming' OR c.type = 'direct' OR member.user_id = ${actor})
        AND (viewer.left_at IS NULL OR member.joined_at <= viewer.left_at)
      ORDER BY member.user_id
    `);
    const users = [...new Set(rows.map(({ user_id }) => user_id))];
    if (!users.length) return items;
    const roster = await this.privateProfiles
      .roster(actor, users)
      .catch(() => undefined);
    if (!roster) return items;
    const profiles = new Map(
      roster.map(({ userId, profile }) => [userId, profile]),
    );
    const perConversation = new Map<string, Record<string, Participant>>();
    for (const row of rows) {
      const profile = profiles.get(row.user_id);
      if (!profile) continue;
      const participants = perConversation.get(row.conversation_id) ?? {};
      participants[row.user_id] = profile;
      perConversation.set(row.conversation_id, participants);
    }
    return items.map((item) => {
      const participants = perConversation.get(item.id) ?? {};
      const peer = item.peerId && participants[item.peerId];
      return {
        ...item,
        participants,
        ...(peer && { peer }),
        ...(item.type === 'group' && { members: Object.values(participants) }),
      };
    });
  }

  async detail(actor: string, id: string) {
    return (
      await this.enrich(actor, [await this.conversation(this.db, actor, id)])
    )[0]!;
  }

  async list(
    actor: string,
    limit: number,
    cursor: string | undefined,
    archived: boolean,
  ) {
    const rows = await this.db.execute(sql`${this.conversationQuery(actor)}
      AND m.archived = ${archived}
      ${
        cursor
          ? sql`AND (${activityTime}, c.id) < (
        SELECT ${activityTime}, c.id FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id
        WHERE c.id = ${cursor} AND m.user_id = ${actor}
      )`
          : sql``
      }
      ORDER BY ${activityTime} DESC, c.id DESC LIMIT ${limit + 1}`);
    const items = rows
      .slice(0, limit)
      .map((row) => messagingConversation.parse(row));
    return {
      items: await this.enrich(actor, items),
      nextCursor: rows.length > limit ? items.at(-1)!.id : null,
    };
  }

  async messages(
    actor: string,
    id: string,
    limit: number,
    before?: number,
    after?: number,
  ) {
    const { lastSeq, leftSeq, state, type } = await this.access(
      this.db,
      actor,
      id,
    );
    if (state === 'incoming' && type === 'group')
      return { items: [], nextSeq: null };
    const rows = await this.db.execute(sql`SELECT ${commonMessage} FROM messages
      WHERE conversation_id = ${id} AND seq <= ${leftSeq ?? lastSeq}
      AND NOT view_once_hidden
      ${before !== undefined ? sql`AND seq < ${before}` : sql``}
      ${after !== undefined ? sql`AND seq > ${after}` : sql``}
      ORDER BY seq ${after === undefined ? sql`DESC` : sql`ASC`} LIMIT ${limit + 1}`);
    const items = rows.slice(0, limit).map((row) => messagingItem.parse(row));
    return { items, nextSeq: rows.length > limit ? items.at(-1)!.seq : null };
  }

  async send(actor: string, id: string, input: Send) {
    const clientId = input.clientMessageId.toLowerCase();
    const conversationId = id.toLowerCase();
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor + ':' + clientId}, 0))`,
      );
      const access = await this.lock(tx, actor, conversationId);
      const [previous] =
        await tx.execute(sql`SELECT ${commonMessage} FROM messages
        WHERE sender_id = ${actor} AND client_message_id = ${clientId}`);
      if (previous) {
        const item = messagingItem.parse(previous);
        requireValue(item.conversationId === conversationId, 'p1.conflict');
        return item;
      }
      requireValue(
        access.state === 'active' || access.state === 'outgoing',
        'p1.forbidden',
      );
      const limits = this.policy();
      const viewOnce = input.kind === 'image' && input.viewOnce === true;
      const once = limits.once;
      if (viewOnce)
        requireValue(
          once?.enabled &&
            access.type === 'direct' &&
            access.state === 'active',
          'p1.forbidden',
        );
      requireValue(
        access.state !== 'outgoing' || access.lastSeq < limits.requestMessages,
        'p1.forbidden',
      );
      requireValue(
        input.kind !== 'text' || input.text.length <= limits.maxLength,
        'p1.invalid_request',
      );
      const recipients = await this.participants(tx, actor, id);
      requireValue(recipients.length, 'p1.forbidden');
      const peers = await this.peers(actor, recipients);
      if (access.state === 'outgoing' && peers[0] && !peers[0].friends) {
        requireValue(
          await this.allowsRequests(peers[0].userId),
          'p1.forbidden',
        );
      }
      const messageId = stableMessageId(actor, clientId);
      const [times] = viewOnce
        ? await tx.execute<{ expiresAt: string }>(sql`
        SELECT to_char((statement_timestamp() + make_interval(days => ${once!.days})) AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"
      `)
        : [];
      if (input.kind === 'image') {
        requireValue(
          times
            ? await this.reserve(
                actor,
                messageId,
                input.mediaId,
                times.expiresAt,
              )
            : await this.reserve(actor, messageId, input.mediaId),
          'p1.conflict',
        );
      }
      const [row] = await tx.execute(sql`
        INSERT INTO messages (id, conversation_id, seq, sender_id, client_message_id, kind, body, media_id, view_once_expires_at, view_once_delete_at)
        VALUES (${messageId}, ${id}, ${access.lastSeq + 1}, ${actor}, ${clientId}, ${input.kind},
          ${input.kind === 'text' ? input.text : null}, ${input.kind === 'image' ? input.mediaId : null},
          ${times?.expiresAt ?? null}::timestamptz,
          ${times?.expiresAt ?? null}::timestamptz + make_interval(mins => ${once?.graceMinutes ?? 0}))
        RETURNING ${commonMessage}
      `);
      const item = messagingItem.parse(row);
      await tx.execute(
        sql`UPDATE conversations SET last_seq = ${item.seq}, updated_at = clock_timestamp() WHERE id = ${id}`,
      );
      await emitMessaging(tx, conversationId, messagingSubjects.sent, {
        messageId,
        seq: item.seq,
        ...(input.kind === 'image' && { mediaId: input.mediaId }),
        ...(times && { expiresAt: times.expiresAt }),
      });
      return item;
    });
  }

  async recall(actor: string, id: string, messageId: string) {
    return this.db.transaction(async (tx) => {
      await this.lock(tx, actor, id);
      const [previous] = await tx.execute(sql`
        SELECT ${commonMessage}, media_id AS "storedMedia" FROM messages WHERE id = ${messageId} AND conversation_id = ${id} AND sender_id = ${actor}
          AND (view_once_expires_at IS NULL OR view_once_expires_at > statement_timestamp())
      `);
      requireValue(previous, 'p1.not_found');
      const { storedMedia, ...visible } = previous;
      const item = messagingItem.parse(visible);
      if (item.kind === 'recalled') return item;
      const [changed] = await tx.execute(sql`
        UPDATE messages SET recalled_at = clock_timestamp() WHERE id = ${messageId}
          AND created_at >= clock_timestamp() - make_interval(mins => ${this.policy().recallMinutes})
        RETURNING ${commonMessage}
      `);
      requireValue(changed, 'p1.conflict');
      await emitMessaging(tx, id, messagingSubjects.recalled, {
        messageId,
        seq: item.seq,
        ...(typeof storedMedia === 'string' && { mediaId: storedMedia }),
      });
      return messagingItem.parse(changed);
    });
  }

  async image(actor: string, id: string, messageId: string) {
    const access = await this.access(this.db, actor, id);
    requireValue(
      access.state !== 'incoming' || access.type === 'direct',
      'p1.not_found',
    );
    const [row] = await this.db.execute<{ media_id: string }>(sql`
      SELECT media_id FROM messages WHERE id = ${messageId} AND conversation_id = ${id}
        AND seq <= ${access.leftSeq ?? access.lastSeq} AND recalled_at IS NULL AND media_id IS NOT NULL
        AND view_once_expires_at IS NULL
    `);
    requireValue(row, 'p1.not_found');
    const url = await this.readImage(messageId, row.media_id);
    requireValue(url, 'p1.not_found');
    return { url };
  }

  async openOnce(
    actor: string,
    sessionId: string,
    id: string,
    messageId: string,
  ) {
    const policy = this.policy().once;
    if (!policy?.enabled) throw new MessagingFailure('p1.not_found');
    return this.db.transaction(async (tx) => {
      const access = await this.lock(tx, actor, id);
      requireValue(
        access.type === 'direct' && access.state === 'active',
        'p1.not_found',
      );
      const recipients = await this.participants(tx, actor, id);
      await this.peers(actor, recipients);
      const [row] = await tx.execute<{ mediaId: string; until: string }>(sql`
        UPDATE messages SET
          view_once_opened_at = coalesce(view_once_opened_at, statement_timestamp()),
          view_once_session_id = coalesce(view_once_session_id, ${sessionId}::uuid),
          view_once_delete_at = CASE WHEN view_once_opened_at IS NULL THEN least(view_once_delete_at,
            statement_timestamp() + greatest(make_interval(hours => ${policy.reportHours}),
              make_interval(secs => ${policy.retrySeconds}))) ELSE view_once_delete_at END
        WHERE id = ${messageId} AND conversation_id = ${id} AND sender_id IS NOT NULL AND sender_id <> ${actor}
          AND view_once_expires_at > statement_timestamp() AND recalled_at IS NULL AND media_id IS NOT NULL
          AND NOT view_once_hidden
          AND (view_once_opened_at IS NULL OR (view_once_session_id = ${sessionId}
            AND view_once_opened_at + make_interval(secs => ${policy.retrySeconds}) > statement_timestamp()))
        RETURNING media_id AS "mediaId",
          to_char(least(view_once_expires_at, view_once_opened_at + make_interval(secs => ${policy.retrySeconds}))
            AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS until
      `);
      requireValue(row, 'p1.not_found');
      const url = await this.readImage(messageId, row.mediaId, row.until);
      requireValue(url, 'p1.not_found');
      return { url };
    });
  }

  async purgeOnce(batch: number) {
    const rows = await this.db.execute<{
      id: string;
      conversation_id: string;
    }>(sql`
      SELECT id, conversation_id FROM messages WHERE view_once_delete_at <= statement_timestamp()
        AND NOT EXISTS (SELECT 1 FROM message_evidence_holds h WHERE h.message_id = messages.id)
      ORDER BY view_once_delete_at LIMIT ${batch}
    `);
    for (const { id, conversation_id: conversationId } of rows)
      await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT 1 FROM conversations WHERE id = ${conversationId} FOR UPDATE`,
        );
        const [row] = await tx.execute<{ media_id: string | null }>(sql`
        DELETE FROM messages WHERE id = ${id} AND view_once_delete_at <= statement_timestamp()
          AND NOT EXISTS (SELECT 1 FROM message_evidence_holds h WHERE h.message_id = messages.id)
        RETURNING media_id
      `);
        if (row?.media_id)
          await emitMessaging(tx, conversationId, messagingSubjects.purged, {
            messageId: id,
            mediaId: row.media_id,
          });
      });
  }

  async receipt(actor: string, id: string, input: Receipt) {
    const conversationId = id.toLowerCase();
    const { state, lastSeq, type } = await this.access(
      this.db,
      actor,
      conversationId,
    );
    requireValue(
      state === 'active' || (state === 'incoming' && type === 'direct'),
      'p1.forbidden',
    );
    const seen = input.seen ?? 0;
    const delivered = Math.max(input.delivered ?? 0, seen);
    requireValue(delivered <= lastSeq, 'p1.invalid_request');
    const { receiptMs, receiptCapacity } = this.policy();
    requireValue(
      this.buffer.add(
        { conversationId, userId: actor, delivered, seen },
        receiptMs,
        receiptCapacity,
      ),
      'p1.unavailable',
    );
    return {};
  }

  async receipts(actor: string, id: string) {
    const { state } = await this.access(this.db, actor, id);
    requireValue(state === 'active', 'p1.forbidden');
    const items = await this.db.execute(sql`
      SELECT m.user_id AS "userId", m.read_seq AS seen, m.delivered_seq AS delivered
      FROM conversation_members m WHERE m.conversation_id = ${id} AND m.state = 'active'
      ORDER BY m.user_id
    `);
    return { items };
  }

  async flushReceipts(batch: number, force = false) {
    const candidates = this.buffer.take(batch, force);
    for (const [index, entry] of candidates.entries()) {
      const { conversationId: id, userId, delivered, seen } = entry;
      try {
        await this.db.transaction(async (tx) => {
          const [locked] = await tx.execute<{ type: string }>(sql`
            SELECT type FROM conversations WHERE id = ${id} FOR UPDATE
          `);
          if (!locked) return;
          const [row] = await tx.execute<{
            delivered: number;
            seen: number;
          }>(sql`
            UPDATE conversation_members
            SET delivered_seq = greatest(delivered_seq, ${delivered}), read_seq = greatest(read_seq, ${seen})
            WHERE conversation_id = ${id} AND user_id = ${userId}
              AND (state = 'active' OR (state = 'incoming' AND ${locked.type} = 'direct'))
              AND (delivered_seq < ${delivered} OR read_seq < ${seen})
            RETURNING delivered_seq AS delivered, read_seq AS seen
          `);
          if (row)
            await emitMessaging(tx, id, messagingSubjects.receipt, {
              userId,
              ...row,
            });
        });
      } catch (error) {
        for (const pending of candidates.slice(index)) {
          this.buffer.add(pending, 0, Infinity);
        }
        throw error;
      }
    }
    return candidates.length;
  }

  async purgeRecall(days: number, batch: number) {
    const rows = await this.db.execute<{
      id: string;
      conversation_id: string;
    }>(sql`
      SELECT id, conversation_id FROM messages WHERE recalled_at < clock_timestamp() - make_interval(days => ${days})
        AND view_once_expires_at IS NULL
        AND (body IS NOT NULL OR media_id IS NOT NULL) ORDER BY recalled_at LIMIT ${batch}
    `);
    for (const { id, conversation_id: conversationId } of rows) {
      await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT id FROM conversations WHERE id = ${conversationId} FOR UPDATE`,
        );
        const [row] = await tx.execute<{ media_id: string | null }>(sql`
          SELECT media_id FROM messages WHERE id = ${id} AND (body IS NOT NULL OR media_id IS NOT NULL)
        `);
        if (!row) return;
        await tx.execute(
          sql`UPDATE messages SET body = NULL, media_id = NULL WHERE id = ${id}`,
        );
        if (row.media_id)
          await emitMessaging(tx, conversationId, messagingSubjects.purged, {
            messageId: id,
            mediaId: row.media_id,
          });
      });
    }
  }

  async preferences(actor: string, id: string, input: Preferences) {
    return this.db.transaction(async (tx) => {
      await this.lock(tx, actor, id);
      const [row] = await tx.execute(sql`
        UPDATE conversation_members SET archived = coalesce(${input.archived ?? null}, archived),
          muted_until = CASE WHEN ${input.mutedUntil !== undefined} THEN ${input.mutedUntil ?? null}::timestamptz ELSE muted_until END
        WHERE conversation_id = ${id} AND user_id = ${actor} AND (
          ${input.mutedUntil ?? null}::timestamptz IS NULL OR
          ${input.mutedUntil ?? null}::timestamptz <= clock_timestamp() + make_interval(days => ${this.policy().muteDays})
        ) RETURNING user_id
      `);
      requireValue(row, 'p1.invalid_request');
      await emitMessaging(tx, id, messagingSubjects.conversation, {
        userId: actor,
      });
      return {};
    });
  }

  async decision(actor: string, id: string, accept: boolean) {
    return this.db.transaction(async (tx) => {
      const access = await this.lock(tx, actor, id);
      requireValue(access.state === 'incoming', 'p1.conflict');
      if (accept) {
        const participants = await this.participants(tx, actor, id);
        requireValue(participants.length, 'p1.forbidden');
        await this.peers(actor, participants);
      }
      await tx.execute(sql`UPDATE conversation_members SET state = ${accept ? 'active' : 'rejected'}
        WHERE conversation_id = ${id} AND (user_id = ${actor} OR state = 'outgoing')`);
      await emitMessaging(tx, id, messagingSubjects.conversation);
      return {};
    });
  }

  async leave(actor: string, id: string) {
    return this.db.transaction(async (tx) => {
      const access = await this.lock(tx, actor, id);
      if (access.state === 'left') return {};
      await tx.execute(sql`UPDATE conversation_members SET state = 'left', left_seq = ${access.lastSeq}, left_at = clock_timestamp()
        WHERE conversation_id = ${id} AND user_id = ${actor}`);
      await emitMessaging(tx, id, messagingSubjects.conversation, {
        userId: actor,
      });
      return {};
    });
  }

  async notificationRecipients(messageId: string) {
    const rows = await this.db.execute<{
      user_id: string;
      sender_id: string;
    }>(sql`
      SELECT m.user_id, x.sender_id FROM messages x JOIN conversation_members m
        ON m.conversation_id = x.conversation_id
      WHERE x.id = ${messageId} AND x.recalled_at IS NULL AND x.sender_id IS NOT NULL
        AND NOT x.view_once_hidden
        AND (x.view_once_expires_at IS NULL OR x.view_once_expires_at > statement_timestamp())
        AND m.user_id <> x.sender_id AND m.state = 'active'
        AND (m.muted_until IS NULL OR m.muted_until <= clock_timestamp())
        AND m.delivered_seq < x.seq
    `);
    const sender = rows[0]?.sender_id;
    if (!sender) return { userIds: [] };
    const permitted = await this.lookup(
      sender,
      rows.map(({ user_id }) => user_id),
    );
    return {
      userIds: permitted
        .filter((peer) => peer.eligible && !peer.blocked)
        .map((peer) => peer.userId),
    };
  }

  async typingAudience(actor: string, id: string) {
    const access = await this.access(this.db, actor, id);
    requireValue(access.state === 'active', 'p1.forbidden');
    const rows = await this.db.execute<{ user_id: string }>(sql`
      SELECT user_id FROM conversation_members WHERE conversation_id = ${id} AND state = 'active' AND user_id <> ${actor}
    `);
    const peers = rows.length
      ? await this.lookup(
          actor,
          rows.map(({ user_id }) => user_id),
        )
      : [];
    return {
      userIds: peers
        .filter(({ eligible, blocked }) => eligible && !blocked)
        .map(({ userId }) => userId),
    };
  }
}

export function lockMessagingUser(tx: DbSession, userId: string) {
  return tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${'messaging.user:' + userId}, 0))`,
  );
}
