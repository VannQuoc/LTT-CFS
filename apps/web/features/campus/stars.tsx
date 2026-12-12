'use client';

import { StarIcon } from '@phosphor-icons/react';
import { useId } from 'react';

/** Hàng sao chỉ để xem; số điểm luôn có chữ đi kèm nên sao chỉ là trang trí. */
export function Stars({
  value,
  max = 5,
}: {
  value: number | null;
  max?: number;
}) {
  const filled = Math.round(value ?? 0);
  return (
    <span className="stars" aria-hidden="true">
      {Array.from({ length: max }, (_, index) => (
        <StarIcon
          key={index}
          size={14}
          weight={index < filled ? 'fill' : 'regular'}
          data-on={index < filled ? '' : undefined}
        />
      ))}
    </span>
  );
}

/**
 * Chọn điểm bằng nhóm radio thật: phím mũi tên, Tab và trình đọc màn hình chạy sẵn.
 */
export function StarPicker({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  /** Điểm hợp lệ cách `min` một bội của `step` (`campus.places.ratingPolicy`). */
  step?: number;
  onChange: (value: number) => void;
}) {
  const name = useId();
  const options = Array.from(
    { length: Math.floor((max - min) / step) + 1 },
    (_, i) => min + i * step,
  );
  return (
    <fieldset className="star-picker">
      <legend className="field-label">{label}</legend>
      <div className="star-picker-row">
        {options.map((option) => (
          <label key={option} className="star-option">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <StarIcon
              size={30}
              weight={value !== null && option <= value ? 'fill' : 'regular'}
              aria-hidden="true"
            />
            <span className="sr-only">{option} điểm</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
