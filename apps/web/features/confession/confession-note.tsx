import { confessionColorFor } from '@ltt/design-tokens';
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
        <Heading className="note-title">
          {number === undefined ? 'Confession' : '#CFS ' + number}
        </Heading>
        {meta && <span className="note-meta">{meta}</span>}
        {menu && <span className="note-menu">{menu}</span>}
      </header>
      <RichText
        text={body}
        hashtags={hashtags}
        className={clamp ? 'note-body is-clamped' : 'note-body'}
      />
      {actions && <footer className="note-actions">{actions}</footer>}
    </article>
  );
}
