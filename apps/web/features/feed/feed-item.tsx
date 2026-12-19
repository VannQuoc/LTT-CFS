'use client';

import {
  DotsThreeIcon,
  GlobeHemisphereEastIcon,
  GraduationCapIcon,
  HourglassMediumIcon,
  TrashIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useRef } from 'react';
import { ConfessionNote } from '@/features/confession';
import { PostActions, ShareButton } from '@/features/engagement';
import { PostMedia } from '@/features/media';
import { PostCard } from '@/features/post';
import type { PostAudience, PostItem } from '@/shared/api/p1-client';
import { fullTime, relativeTime, timeLeft } from '@/shared/lib/time';

const audienceLabels: Record<PostAudience['kind'], string> = {
  public: 'Mọi người',
  followers: 'Người theo dõi',
  school: 'Trong trường',
  'group-public': 'Nhóm',
  'group-members': 'Thành viên nhóm',
};

function AudienceIcon({ kind }: { kind: PostAudience['kind'] }) {
  const props = { size: 14, 'aria-hidden': true } as const;
  if (kind === 'school') return <GraduationCapIcon {...props} />;
  if (kind === 'public') return <GlobeHemisphereEastIcon {...props} />;
  return <UsersThreeIcon {...props} />;
}

function Meta({ item }: { item: PostItem }) {
  // Confession lấy hashtag đầu tiên làm chủ đề, như "Crush · 5 phút" của bản mẫu.
  const topic = item.anonymous ? item.hashtags?.[0] : undefined;
  return (
    <>
      {topic && <span className="meta-topic">#{topic.display}</span>}
      <time dateTime={item.createdAt} title={fullTime(item.createdAt)}>
        {relativeTime(item.createdAt)}
      </time>
      {item.audience && item.audience.kind !== 'public' && (
        <span className="meta-audience">
          <AudienceIcon kind={item.audience.kind} />
          {audienceLabels[item.audience.kind]}
        </span>
      )}
      {item.expiresAt && (
        <span
          className="meta-expiry"
          title={'Tự xoá lúc ' + fullTime(item.expiresAt)}
        >
          <HourglassMediumIcon size={14} aria-hidden="true" />
          Tự xoá, {timeLeft(item.expiresAt)}
        </span>
      )}
    </>
  );
}

/** Menu "…" có trên mọi bài như bản mẫu: chép liên kết, và xoá nếu là bài của mình. */
function ItemMenu({
  label,
  onDelete,
  path,
  shareTitle,
  postId,
}: {
  label: string;
  onDelete?: () => void;
  path: string;
  shareTitle: string;
  postId: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={details}
      className="item-menu"
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          details.current
        )
          details.current.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && details.current)
          details.current.open = false;
      }}
    >
      <summary aria-label="Tuỳ chọn" className="icon-control">
        <DotsThreeIcon size={20} weight="bold" aria-hidden="true" />
      </summary>
      <div className="item-menu-popover">
        <ShareButton
          path={path}
          title={shareTitle}
          target={{ kind: 'post', id: postId }}
          className=""
        >
          Chép liên kết
        </ShareButton>
        {onDelete && (
          <button
            type="button"
            className="is-danger"
            onClick={() => {
              if (details.current) details.current.open = false;
              onDelete();
            }}
          >
            <TrashIcon size={18} aria-hidden="true" /> {label}
          </button>
        )}
      </div>
    </details>
  );
}

export function FeedItem({
  item,
  colorIndex,
  onDelete,
  clamp = true,
  headingLevel = 'h2',
  showComments = true,
}: {
  item: PostItem;
  colorIndex: number;
  onDelete?: (item: PostItem) => void;
  clamp?: boolean;
  headingLevel?: 'h2' | 'h3';
  showComments?: boolean;
}) {
  const anchor = 'post-' + item.id;
  const shareTitle = item.anonymous
    ? item.confessionNumber
      ? '#CFS ' + item.confessionNumber
      : 'Confession'
    : 'Bài viết trên LTT CFS';
  const menu = (
    <ItemMenu
      label={item.anonymous ? 'Xoá confession' : 'Xoá bài'}
      onDelete={item.mine && onDelete ? () => onDelete(item) : undefined}
      path={'/p/' + encodeURIComponent(item.id)}
      shareTitle={shareTitle}
      postId={item.id}
    />
  );
  const actions = (
    <PostActions
      postId={item.id}
      commentCount={item.commentCount}
      saved={item.saved}
      showComments={showComments}
      shareTitle={shareTitle}
    />
  );

  const media = item.mediaIds?.length ? (
    <PostMedia ids={item.mediaIds} />
  ) : undefined;

  if (item.anonymous)
    return (
      <ConfessionNote
        id={anchor}
        body={item.body}
        number={item.confessionNumber}
        colorIndex={colorIndex}
        hashtags={item.hashtags}
        meta={<Meta item={item} />}
        menu={menu}
        actions={actions}
        media={media}
        clamp={clamp}
        headingLevel={headingLevel}
      />
    );
  return (
    <PostCard
      id={anchor}
      displayName={item.author?.displayName ?? 'Thành viên'}
      body={item.body}
      hashtags={item.hashtags}
      mentions={item.mentions}
      meta={<Meta item={item} />}
      menu={menu}
      actions={actions}
      media={media}
      headingLevel={headingLevel}
    />
  );
}
