export type PostPosition = { createdAt: string; id: string };
export type PostStatus = 'visible' | 'hidden';
export type Draft = { body: string; anonymous: boolean };
export type Post = PostPosition &
  Draft & {
    status: PostStatus;
    author: { id: string; displayName: string } | null;
    mine: boolean;
  };
