'use client';

import { ChatCircleIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ReactionButton } from './reaction-button';
import { ReactionSummaryRow } from './reaction-summary';
import { SaveButton } from './save-button';
import { ShareButton } from './share-button';

/** Hàng thao tác dưới bài và confession: cảm xúc, bình luận, chia sẻ, lưu. */
export function PostActions({
  postId,
  commentCount,
  saved,
  shareTitle,
  showComments = true,
  extra,
}: {
  postId: string;
  commentCount?: number;
  saved?: boolean;
  shareTitle: string;
  showComments?: boolean;
  extra?: ReactNode;
}) {
  const path = '/p/' + encodeURIComponent(postId);
  return (
    <>
      <ReactionSummaryRow
        postId={postId}
        commentCount={showComments ? commentCount : 0}
        commentHref={path + '#comments'}
      />
      <div className="actions-row">
        <ReactionButton postId={postId} />
        {showComments && (
          <Link
            href={path + '#comments'}
            className="action-btn"
            aria-label={
              commentCount ? commentCount + ' bình luận' : 'Bình luận'
            }
          >
            <ChatCircleIcon size={20} aria-hidden="true" />
            {commentCount ? (
              <span className="act-count">{commentCount}</span>
            ) : null}
            <span className="act-label" aria-hidden="true">
              Bình luận
            </span>
          </Link>
        )}
        <ShareButton
          path={path}
          title={shareTitle}
          target={{ kind: 'post', id: postId }}
          labelled
        >
          <span className="act-label" aria-hidden="true">
            Chia sẻ
          </span>
        </ShareButton>
        <span className="actions-end">
          {extra}
          <SaveButton postId={postId} initial={saved} />
        </span>
      </div>
    </>
  );
}
