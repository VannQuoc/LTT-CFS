export type PostPosition = { createdAt: string; id: string };
export type PostStatus = 'visible' | 'hidden';
export type Draft = {
  body: string;
  anonymous: boolean;
  mediaIds?: string[] | undefined;
};
export type Post = Draft & {
  id: string;
  createdAt: string;
  status: PostStatus;
  author: { id: string; displayName: string } | null;
  mine: boolean;
  mentions?:
    | { id: string; handle: string; displayName: string; tokens: string[] }[]
    | undefined;
};
