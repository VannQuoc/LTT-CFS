export type PostPosition = { createdAt: string; id: string };
export type PostStatus = 'visible' | 'hidden';
export type Draft = { body: string; anonymous: boolean };
export type Post = Draft & {
  id: string;
  createdAt: string;
  status: PostStatus;
  author: { id: string; displayName: string } | null;
  mine: boolean;
};
