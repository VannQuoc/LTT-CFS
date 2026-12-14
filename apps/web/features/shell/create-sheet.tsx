'use client';

import {
  CaretRightIcon,
  MaskHappyIcon,
  PencilSimpleLineIcon,
  SparkleIcon,
} from '@phosphor-icons/react';
import { useStoryRings } from '@/features/stories';
import { useRouter } from 'next/navigation';
import { Drawer } from 'vaul';

/**
 * Sheet "Tạo" mở từ nút +. Chỉ liệt kê loại đã có backend; story chỉ hiện khi
 * quản trị bật `release.stories` (dải story tải được). Khoảnh khắc, lưu bút thêm
 * vào đây khi tính năng tương ứng được bật (components.md, `CreateSheet`).
 */
const kinds = [
  {
    type: 'confession',
    title: 'Confession',
    description: 'Giấy note ẩn tên, có số #CFS của trường',
    icon: MaskHappyIcon,
    href: '/compose?type=confession',
  },
  {
    type: 'post',
    title: 'Bài viết',
    description: 'Hiện tên bạn, chọn ai được xem',
    icon: PencilSimpleLineIcon,
    href: '/compose?type=post',
  },
  {
    type: 'story',
    title: 'Story',
    description: 'Ảnh hoặc video hiện trên đầu bảng tin 24 giờ',
    icon: SparkleIcon,
    href: '/stories/new',
  },
] as const;

export function CreateSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const stories = useStoryRings();
  const available = kinds.filter(
    ({ type }) => type !== 'story' || stories.isSuccess,
  );
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">Tạo</Drawer.Title>
          <ul className="sheet-list">
            {available.map(({ type, title, description, icon: Icon, href }) => (
              <li key={type}>
                <button
                  type="button"
                  className="sheet-option"
                  onClick={() => {
                    onOpenChange(false);
                    router.push(href);
                  }}
                >
                  <span className="sheet-option-icon" data-kind={type}>
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <span className="sheet-option-text">
                    <strong>{title}</strong>
                    <span>{description}</span>
                  </span>
                  <CaretRightIcon size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
