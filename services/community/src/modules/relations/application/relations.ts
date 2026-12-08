import { decodeCursor, encodeCursor } from '../domain/cursor.js';
import { RelationFailure } from '../domain/relation.js';
import type {
  List,
  RelationReader,
  RelationStore,
  RelationTransaction,
  Target,
} from './store.js';

export type RelationLimit =
  | 'community.follow.maxFollowing'
  | 'community.friend.max'
  | 'community.block.max'
  | 'community.mute.max'
  | 'community.relation.pageSize'
  | 'community.relation.maxBatch';

export interface RelationSettings {
  get(key: RelationLimit): number;
  get(
    key: 'privacy.privateAccount',
    context: { user: string },
  ): boolean | undefined | Promise<boolean | undefined>;
}

async function requireTarget(reader: RelationReader, id: string) {
  const target = await reader.target(id);
  if (!target) throw new RelationFailure('p1.not_found');
  return target;
}

function personalUser(target: Target) {
  if (!target.userId) throw new RelationFailure('p1.invalid_request');
  return target.userId;
}

async function requireUnblocked(
  reader: RelationReader,
  actor: string,
  other: string | null,
) {
  if (other && other !== actor && (await reader.blockedBetween(actor, other)))
    throw new RelationFailure('p1.not_found');
}

type PageQuery = { cursor?: string | undefined; limit?: number | undefined };
type PublicList = 'followers' | 'following';
type PersonalList = Exclude<List, PublicList>;
type PersonalAccount = (user: string) => Promise<{ id: string }>;

export class Relations {
  readonly #store: RelationStore;
  readonly #settings: RelationSettings;
  readonly #mine: PersonalAccount;

  constructor(
    store: RelationStore,
    settings: RelationSettings,
    mine: PersonalAccount,
  ) {
    this.#store = store;
    this.#settings = settings;
    this.#mine = mine;
  }

  async #isPrivate(user: string) {
    try {
      return (
        (await this.#settings.get('privacy.privateAccount', { user })) !== false
      );
    } catch {
      return true;
    }
  }

  #requireCapacity(count: number, key: RelationLimit) {
    if (count >= this.#settings.get(key))
      throw new RelationFailure('p1.conflict');
  }

  async #withTarget<T>(
    user: string,
    id: string,
    run: (
      tx: RelationTransaction,
      actor: string,
      mine: Target,
      target: Target,
    ) => Promise<T>,
    pair = true,
  ) {
    const actor = user.toLowerCase();
    const account = await this.#mine(actor);
    return this.#store.transaction(async (tx) => {
      const target = await requireTarget(tx, id);
      if (target.userId === actor)
        throw new RelationFailure('p1.invalid_request');
      await tx.lockUsers(actor, pair ? target.userId : null);
      const mine = await requireTarget(tx, account.id);
      return run(tx, actor, mine, await requireTarget(tx, target.id));
    });
  }

  follow(actor: string, id: string) {
    return this.#withTarget(actor, id, async (tx, user, _mine, target) => {
      if (!target.canHaveFollowers)
        throw new RelationFailure('p1.invalid_request');
      await requireUnblocked(tx, user, target.userId);
      const existing = await tx.followStatus(user, target.id);
      if (existing !== 'none') return { status: existing };
      this.#requireCapacity(
        await tx.followTotal(user),
        'community.follow.maxFollowing',
      );
      const status =
        target.userId && (await this.#isPrivate(target.userId))
          ? 'pending'
          : 'active';
      await tx.addFollow(user, target.id, status);
      return { status };
    });
  }

  unfollow(actor: string, id: string) {
    return this.#withTarget(actor, id, (tx, user, _mine, target) =>
      tx.deleteFollow(user, target.id),
    );
  }

  async changeFollower(
    user: string,
    followerId: string,
    action: 'approve' | 'reject' | 'remove',
  ) {
    const actor = user.toLowerCase();
    const follower = followerId.toLowerCase();
    if (actor === follower) throw new RelationFailure('p1.invalid_request');
    const mine = await this.#mine(actor);
    await this.#store.transaction(async (tx) => {
      await tx.lockUsers(actor, follower);
      await requireTarget(tx, mine.id);
      if (action === 'approve') {
        await requireUnblocked(tx, actor, follower);
        if ((await tx.followStatus(follower, mine.id)) === 'none')
          throw new RelationFailure('p1.not_found');
        await tx.approveFollow(follower, mine.id);
      } else {
        await tx.deleteFollow(
          follower,
          mine.id,
          action === 'reject' ? 'pending' : 'active',
        );
      }
    });
  }

  friend(actor: string, id: string) {
    return this.#withTarget(actor, id, async (tx, user, _mine, target) => {
      const other = personalUser(target);
      await requireUnblocked(tx, user, other);
      const status = await tx.friendStatus(user, other);
      if (status === 'friends' || status === 'outgoing') return { status };
      this.#requireCapacity(await tx.friendTotal(user), 'community.friend.max');
      this.#requireCapacity(
        await tx.friendTotal(other),
        'community.friend.max',
      );
      if (status === 'incoming') {
        await tx.deleteFriendRelations(user, other);
        await tx.addFriendship(user, other);
        return { status: 'friends' as const };
      }
      await tx.addFriendRequest(user, other);
      return { status: 'outgoing' as const };
    });
  }

  unfriend(actor: string, id: string) {
    return this.#withTarget(actor, id, (tx, user, _mine, target) =>
      tx.deleteFriendRelations(user, personalUser(target)),
    );
  }

  block(actor: string, id: string) {
    return this.#withTarget(actor, id, async (tx, user, mine, target) => {
      const other = personalUser(target);
      if (await tx.hasBlock(user, other)) return;
      this.#requireCapacity(await tx.blockTotal(user), 'community.block.max');
      await tx.addBlock(user, other);
      await tx.deleteFollow(user, target.id);
      await tx.deleteFollow(other, mine.id);
      await tx.deleteFriendRelations(user, other);
    });
  }

  unblock(actor: string, id: string) {
    return this.#withTarget(actor, id, (tx, user, _mine, target) =>
      tx.deleteBlock(user, personalUser(target)),
    );
  }

  mute(actor: string, id: string) {
    return this.#withTarget(
      actor,
      id,
      async (tx, user, _mine, target) => {
        if (await tx.hasMute(user, target.id)) return;
        this.#requireCapacity(await tx.muteTotal(user), 'community.mute.max');
        await tx.addMute(user, target.id);
      },
      false,
    );
  }

  unmute(actor: string, id: string) {
    return this.#withTarget(
      actor,
      id,
      (tx, user, _mine, target) => tx.deleteMute(user, target.id),
      false,
    );
  }

  async #visibleList(reader: RelationReader, actor: string, target: Target) {
    const owner = target.userId;
    if (!owner || owner === actor) return;
    await requireUnblocked(reader, actor, owner);
    if (
      (await this.#isPrivate(owner)) &&
      (await reader.followStatus(actor, target.id)) !== 'active'
    )
      throw new RelationFailure('p1.not_found');
  }

  counts(user: string, id: string) {
    return this.#store.read(async (reader) => {
      const target = await requireTarget(reader, id);
      await requireUnblocked(reader, user.toLowerCase(), target.userId);
      return reader.counts(target);
    });
  }

  async #page(user: string, kind: List, query: PageQuery, id?: string) {
    const cursor = decodeCursor(query.cursor);
    const limit =
      query.limit ?? this.#settings.get('community.relation.pageSize');
    const actor = user.toLowerCase();
    const accountId = id ?? (await this.#mine(actor)).id;
    return this.#store.read(async (reader) => {
      const target = await requireTarget(reader, accountId);
      if (id) await this.#visibleList(reader, actor, target);
      const rows = await reader.page(kind, target, actor, cursor, limit + 1);
      const items = rows
        .slice(0, limit)
        .map(({ id, type, handle, displayName }) => ({
          id,
          type,
          handle,
          displayName,
        }));
      const last = rows[limit - 1];
      return {
        items,
        nextCursor:
          rows.length > limit && last
            ? encodeCursor({ created_at: last.created_at, id: last.id })
            : null,
      };
    });
  }

  accountList(actor: string, id: string, kind: PublicList, query: PageQuery) {
    return this.#page(actor, kind, query, id);
  }

  list(actor: string, kind: PersonalList, query: PageQuery) {
    return this.#page(actor, kind, query);
  }

  async batch(actor: string, ids: readonly string[]) {
    if (ids.length > this.#settings.get('community.relation.maxBatch'))
      throw new RelationFailure('p1.invalid_request');
    return this.#store.read(async (reader) => ({
      items: await reader.items(actor, ids),
    }));
  }
}
