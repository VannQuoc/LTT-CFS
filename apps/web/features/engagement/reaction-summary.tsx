'use client';

import Link from 'next/link';
import { reactionKinds } from './reaction-model';
import { useReaction } from './reactions';

/**
 * Dòng tóm tắt dưới bài (`.sumrow` của bản mẫu): tối đa ba cảm xúc nhiều nhất xếp
 * chồng kèm tổng, số bình luận bên phải. Không có gì để đếm thì không hiện.
 */
export function ReactionSummaryRow({
  postId,
  commentCount = 0,
  commentHref,
}: {
  postId: string;
  commentCount?: number;
  commentHref?: string;
}) {
  const { data } = useReaction(postId);
  const total = data?.total ?? 0;
  if (!total && !commentCount) return null;
  const top = reactionKinds
    .filter((item) => (data?.counts[item.kind] ?? 0) > 0)
    .sort((a, b) => (data!.counts[b.kind] ?? 0) - (data!.counts[a.kind] ?? 0))
    .slice(0, 3);

  return (
    <div className="sum-row">
      {total > 0 ? (
        <span className="sum-reactions" aria-label={total + ' cảm xúc'}>
          <span className="rx-stack" aria-hidden="true">
            {top.map((item) => (
              <span key={item.kind}>{item.emoji}</span>
            ))}
          </span>
          <span aria-hidden="true">{total}</span>
        </span>
      ) : (
        <span />
      )}
      {commentCount > 0 &&
        (commentHref ? (
          <Link href={commentHref} className="sum-comments">
            {commentCount} bình luận
          </Link>
        ) : (
          <span className="sum-comments">{commentCount} bình luận</span>
        ))}
    </div>
  );
}
