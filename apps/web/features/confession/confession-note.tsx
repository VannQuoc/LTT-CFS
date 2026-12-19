import { confessionColorFor } from '@ltt/design-tokens';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
import { RichText } from '@/shared/ui/rich-text';

/**
 * Confession dạng giấy note (F03). Kiểu props không có chỗ cho dữ liệu tác giả:
 * component không thể hiện tên hay ảnh người viết dù nơi gọi có dữ liệu đó (Plan 2 §4.4).
 */
export type ConfessionNoteProps = {
  body: string;
  /** Số #CFS của trường; confession chưa được cấp số thì hiện "Confession". */
  number?: number;
  /** Hạt màu giấy; danh sách chỉnh để hai note liền nhau không trùng màu (F03.R2). */
  colorIndex: number;
  hashtags?: readonly { key: string }[];
  meta?: ReactNode;
  menu?: ReactNode;
  actions?: ReactNode;
  /** Ảnh đính kèm, nằm dưới thân note. */
  media?: ReactNode;
  /** Cắt thân note ở bảng tin; trang chi tiết hiện đủ. */
  clamp?: boolean;
  headingLevel?: 'h2' | 'h3';
  id?: string;
};

export function ConfessionNote({
  body,
  number,
  colorIndex,
  hashtags,
  meta,
  menu,
  actions,
  media,
  clamp = false,
  headingLevel: Heading = 'h2',
  id,
}: ConfessionNoteProps) {
  const color = confessionColorFor(colorIndex);
  return (
    <article
      id={id}
      tabIndex={id ? -1 : undefined}
      className="confession-note"
      data-tilt={colorIndex % 2 ? 'right' : 'left'}
      style={{
        background: 'var(--color-' + color + ')',
        color: 'var(--color-' + color + '-fg)',
      }}
    >
      <span className="note-tape" aria-hidden="true" />
      <header className="note-heading">
        {/* Dấu bút chì thay avatar: confession không có người viết hiển thị. */}
        <span className="note-mark" aria-hidden="true">
          <PencilSimpleIcon size={16} weight="bold" />
        </span>
        <span className="note-who">
          <Heading className="note-title">
            {number === undefined ? (
              'Confession'
            ) : (
              <>
                Confession <span className="note-number">#{number}</span>
              </>
            )}
          </Heading>
          {meta && <span className="note-meta">{meta}</span>}
        </span>
        {menu && <span className="note-menu">{menu}</span>}
      </header>
      <RichText
        text={body}
        hashtags={hashtags}
        className={clamp ? 'note-body is-clamped' : 'note-body'}
      />
      {media}
      {actions && <footer className="note-actions">{actions}</footer>}
    </article>
  );
}
