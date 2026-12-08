import type {
  Comment,
  CommentDraft,
  CommentPosition,
  CommentThread,
} from '../domain/comment.js';

export interface CommentStore {
  create(
    actor: string,
    postId: string,
    draft: CommentDraft,
  ): Promise<Comment | 'not_found' | 'invalid_request'>;
  list(
    actor: string,
    thread: CommentThread,
    id: string,
    cursor: CommentPosition | undefined,
    limit: number,
  ): Promise<
    | {
        scopeId: string;
        rows: { comment: Comment; position: CommentPosition }[];
      }
    | undefined
  >;
  edit(actor: string, id: string, body: string): Promise<boolean>;
  remove(actor: string, id: string): Promise<boolean>;
  moderate(actor: string, id: string, hidden: boolean): Promise<boolean>;
}

export function publicComment(comment: Comment): Comment {
  return {
    id: comment.id,
    postId: comment.postId,
    parentId: comment.parentId,
    replyToId: comment.replyToId,
    body: comment.removed ? '' : comment.body,
    createdAt: comment.createdAt,
    anonymous: comment.anonymous,
    author: comment.anonymous || comment.removed ? null : comment.author,
    anonymousLabel:
      comment.anonymous && !comment.removed ? comment.anonymousLabel : null,
    mine: !comment.removed && comment.mine,
    removed: comment.removed,
    replyCount: comment.replyCount,
    ...(!comment.removed &&
      comment.mentions?.length && { mentions: comment.mentions }),
  };
}
