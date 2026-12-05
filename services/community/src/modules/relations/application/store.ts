import type { Cursor } from '../domain/cursor.js';

export type Summary = {
  id: string;
  type: string;
  handle: string;
  displayName: string;
};
export type Target = Summary & {
  userId: string | null;
  canHaveFollowers: boolean;
};
export type Counts = { followers: number; following: number };
export type FollowStatus = 'none' | 'pending' | 'active';
export type FriendStatus = 'none' | 'outgoing' | 'incoming' | 'friends';
export type Relation = {
  accountId: string;
  following: FollowStatus;
  followsMe: boolean;
  friend: FriendStatus;
  blocked: boolean;
  muted: boolean;
};
export type PageRow = Summary & { created_at: string };
export type List =
  | 'followers'
  | 'following'
  | 'followRequests'
  | 'friendRequests'
  | 'friends'
  | 'blocks'
  | 'mutes';

export interface RelationReader {
  target(id: string): Promise<Target | undefined>;
  blockedBetween(actor: string, other: string): Promise<boolean>;
  followStatus(actor: string, id: string): Promise<FollowStatus>;
  counts(target: Target): Promise<Counts>;
  page(
    kind: List,
    target: Target,
    viewer: string,
    cursor: Cursor | undefined,
    limit: number,
  ): Promise<PageRow[]>;
  items(actor: string, ids: readonly string[]): Promise<Relation[]>;
}

export interface RelationTransaction extends RelationReader {
  lockUsers(actor: string, other: string | null): Promise<void>;
  followTotal(actor: string): Promise<number>;
  addFollow(
    actor: string,
    id: string,
    status: Exclude<FollowStatus, 'none'>,
  ): Promise<void>;
  approveFollow(actor: string, id: string): Promise<void>;
  deleteFollow(
    actor: string,
    id: string,
    status?: Exclude<FollowStatus, 'none'>,
  ): Promise<void>;
  friendStatus(actor: string, other: string): Promise<FriendStatus>;
  friendTotal(actor: string): Promise<number>;
  addFriendRequest(actor: string, other: string): Promise<void>;
  addFriendship(actor: string, other: string): Promise<void>;
  deleteFriendRelations(actor: string, other: string): Promise<void>;
  hasBlock(actor: string, other: string): Promise<boolean>;
  blockTotal(actor: string): Promise<number>;
  addBlock(actor: string, other: string): Promise<void>;
  deleteBlock(actor: string, other: string): Promise<void>;
  hasMute(actor: string, id: string): Promise<boolean>;
  muteTotal(actor: string): Promise<number>;
  addMute(actor: string, id: string): Promise<void>;
  deleteMute(actor: string, id: string): Promise<void>;
}

export interface RelationStore {
  read<T>(run: (reader: RelationReader) => Promise<T>): Promise<T>;
  transaction<T>(run: (tx: RelationTransaction) => Promise<T>): Promise<T>;
}
