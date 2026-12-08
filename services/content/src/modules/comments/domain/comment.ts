export type CommentLabel =
  { kind: 'post_author' } | { kind: 'alias'; number: number };

export type Comment = {
  id: string;
  postId: string;
  parentId: string | null;
  replyToId: string | null;
  body: string;
  createdAt: string;
  anonymous: boolean;
  author: { id: string; displayName: string } | null;
  anonymousLabel: CommentLabel | null;
  mine: boolean;
  removed: boolean;
  replyCount: number;
  mentions?:
    | { id: string; handle: string; displayName: string; tokens: string[] }[]
    | undefined;
};

export type CommentDraft = {
  body: string;
  anonymous: boolean;
  parentId?: string | undefined;
  displayName?: string | undefined;
};

export type CommentPosition = { createdAt: string; id: string };
export type CommentThread = 'comments' | 'replies';

export const nilAuthorId = '00000000-0000-0000-0000-000000000000';
