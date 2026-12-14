export type PostPosition = { createdAt: string; id: string };
export type PostStatus = 'visible' | 'hidden';
export type PostAudience =
  | { kind: 'public' }
  | { kind: 'followers' }
  | { kind: 'school'; schoolId: string; spaceId?: string | undefined }
  | {
      kind: 'group-public' | 'group-members';
      groupId: string;
      spaceId?: string | undefined;
    };
export type PostPlacement = {
  key: string;
  schoolId: string | null;
  scopeType: 'school' | 'group' | null;
  scopeId: string | null;
  spaceId: string | null;
};
export type Draft = {
  body: string;
  anonymous: boolean;
  mediaIds?: string[] | undefined;
  audience?: PostAudience | undefined;
  expiry?: 'hour' | 'day' | 'three_days' | 'week' | undefined;
};
export type Post = Draft & {
  id: string;
  createdAt: string;
  expiresAt?: string | undefined;
  status: PostStatus;
  author: { id: string; displayName: string } | null;
  mine: boolean;
  saved?: boolean;
  hashtags?: { key: string; display: string }[] | undefined;
  commentCount?: number | undefined;
  confessionNumber?: number | undefined;
  mentions?:
    | { id: string; handle: string; displayName: string; tokens: string[] }[]
    | undefined;
};
