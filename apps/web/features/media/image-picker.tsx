'use client';

import {
  CircleNotchIcon,
  ImageSquareIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useId } from 'react';
import { toast } from 'sonner';
import type { useImageUpload } from './use-image-upload';
import { acceptedImages } from './use-image-upload';

const statusText = {
  preparing: 'Đang nén',
  uploading: 'Đang tải lên',
  processing: 'Đang xử lý',
  ready: 'Đã tải',
  failed: 'Lỗi',
} as const;

/** Lưới ảnh đã chọn kèm trạng thái từng ảnh và ô thêm ảnh. */
export function ImagePicker({
  label,
  upload,
  max,
}: {
  label: string;
  upload: ReturnType<typeof useImageUpload>;
  max: number;
}) {
  const inputId = useId();
  const { items, add, remove } = upload;
  return (
    <fieldset className="image-picker">
      <legend className="field-label">
        {label} ({items.length}/{max})
      </legend>
      <ul className="image-grid">
        {items.map((item) => (
          <li key={item.key} className="image-tile" data-status={item.status}>
            <img src={item.preview} alt="" />
            <span className="image-status" role="status">
              {item.status === 'failed' ? (
                <WarningCircleIcon size={16} aria-hidden="true" />
              ) : item.status !== 'ready' ? (
                <CircleNotchIcon
                  size={16}
                  className="spin"
                  aria-hidden="true"
                />
              ) : null}
              {item.status === 'failed'
                ? (item.error ?? statusText.failed)
                : statusText[item.status]}
            </span>
            <button
              type="button"
              className="image-remove"
              aria-label="Bỏ ảnh này"
              onClick={() => remove(item.key)}
            >
              <XIcon size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
        {items.length < max && (
          <li>
            <label htmlFor={inputId} className="image-add">
              <ImageSquareIcon size={24} aria-hidden="true" />
              Thêm ảnh
            </label>
            <input
              id={inputId}
              type="file"
              accept={acceptedImages}
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = event.target.files;
                if (files?.length) {
                  const skipped = add(files);
                  if (skipped > 0)
                    toast.error(
                      'Bỏ qua ' +
                        skipped +
                        ' tệp: chỉ nhận JPEG, PNG, WebP, GIF và tối đa ' +
                        max +
                        ' ảnh.',
                    );
                }
                event.target.value = '';
              }}
            />
          </li>
        )}
      </ul>
    </fieldset>
  );
}
