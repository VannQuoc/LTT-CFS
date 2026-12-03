import type { ReactNode } from 'react';
import { ConfessionCard } from '@/features/confession/confession-card';
import { PostCard } from '@/features/post/post-card';
import type { PostItem } from '@/shared/api/p1-client';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const relative = new Intl.RelativeTimeFormat('vi-VN', { numeric: 'auto' });

function postTime(iso: string) {
  const time = Date.parse(iso);
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  if (hours < 168) return relative.format(-Math.floor(hours / 24), 'day');
  return dateFormat.format(time);
}

export function FeedPost({
  item,
  pending,
  action,
}: {
  item: PostItem;
  pending?: boolean;
  action?: ReactNode;
}) {
  const meta = pending ? (
    'Đang gửi…'
  ) : (
    <time
      dateTime={item.createdAt}
      title={dateFormat.format(Date.parse(item.createdAt))}
    >
      {postTime(item.createdAt)}
    </time>
  );
  const anchor = 'post-' + item.id;
  if (item.anonymous) {
    const colorSeed = Number.parseInt(item.id.slice(-8), 16);
    return (
      <ConfessionCard
        body={item.body}
        colorSeed={Number.isFinite(colorSeed) ? colorSeed : 0}
        meta={meta}
        action={action}
        anchor={anchor}
      />
    );
  }
  return (
    <PostCard
      displayName={item.author?.displayName ?? 'Thành viên'}
      body={item.body}
      meta={meta}
      action={action}
      anchor={anchor}
    />
  );
}
