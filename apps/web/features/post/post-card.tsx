import type { ReactNode } from 'react';
import { Avatar } from '@/shared/ui';
import { RichText } from '@/shared/ui/rich-text';

/** Bài viết có tên. Không dùng chung props với `ConfessionNote` (Plan 2 §4.4). */
export function PostCard({
  displayName,
  meta,
  body,
  hashtags,
  mentions,
  menu,
  actions,
  media,
  headingLevel: Heading = 'h2',
  id,
}: {
  displayName: string;
  meta?: ReactNode;
  body: string;
  hashtags?: readonly { key: string }[];
  mentions?: readonly { handle: string; tokens: readonly string[] }[];
  menu?: ReactNode;
  actions?: ReactNode;
  /** Ảnh đính kèm, nằm giữa thân bài và dòng tóm tắt. */
  media?: ReactNode;
  headingLevel?: 'h2' | 'h3';
  id?: string;
}) {
  return (
    <article className="post-card" id={id} tabIndex={id ? -1 : undefined}>
      {/* Đầu thẻ như bản mẫu: avatar, tên và dòng phụ xếp chồng, menu bên phải. */}
      <header className="card-heading">
        <Avatar name={displayName} />
        <span className="card-who">
          <Heading className="card-author">{displayName}</Heading>
          {meta && <span className="card-meta">{meta}</span>}
        </span>
        {menu && <span className="card-menu">{menu}</span>}
      </header>
      <RichText
        text={body}
        hashtags={hashtags}
        mentions={mentions}
        className="card-body"
      />
      {media}
      {actions}
    </article>
  );
}
