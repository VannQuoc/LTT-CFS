'use client';

import {
  CaretRightIcon,
  MaskHappyIcon,
  PencilSimpleLineIcon,
} from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { Drawer } from 'vaul';

/**
 * Sheet "Tạo" mở từ nút +. Chỉ liệt kê loại đã có backend; story, Khoảnh khắc, lưu
 * bút thêm vào đây khi tính năng tương ứng được bật (components.md, `CreateSheet`).
 */
const kinds = [
  {
    type: 'confession',
    title: 'Confession',
    description: 'Giấy note ẩn tên, có số #CFS của trường',
    icon: MaskHappyIcon,
  },
  {
    type: 'post',
    title: 'Bài viết',
    description: 'Hiện tên bạn, chọn ai được xem',
    icon: PencilSimpleLineIcon,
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
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">Tạo</Drawer.Title>
          <ul className="sheet-list">
            {kinds.map(({ type, title, description, icon: Icon }) => (
              <li key={type}>
                <button
                  type="button"
                  className="sheet-option"
                  onClick={() => {
                    onOpenChange(false);
                    router.push('/compose?type=' + type);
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
