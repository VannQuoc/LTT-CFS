'use client';

import { useState } from 'react';
import type { Viewport } from '@/shared/api/campus-client';

const sides = [
  ['west', 'Tây (kinh độ nhỏ nhất)'],
  ['south', 'Nam (vĩ độ nhỏ nhất)'],
  ['east', 'Đông (kinh độ lớn nhất)'],
  ['north', 'Bắc (vĩ độ lớn nhất)'],
] as const;

/** Nhập bốn cạnh của một khung bản đồ; trả `null` khi chưa hợp lệ. */
export function BoundsFields({
  value,
  onChange,
}: {
  value: Viewport | null;
  onChange: (value: Viewport | null) => void;
}) {
  const [text, setText] = useState(() =>
    Object.fromEntries(
      sides.map(([key]) => [key, value ? String(value[key]) : '']),
    ),
  );
  function update(key: string, next: string) {
    const all = { ...text, [key]: next };
    setText(all);
    const numbers = sides.map(([side]) => Number(all[side]));
    const [west, south, east, north] = numbers as [
      number,
      number,
      number,
      number,
    ];
    const valid =
      sides.every(([side]) => all[side]?.trim()) &&
      numbers.every(Number.isFinite) &&
      west < east &&
      south < north;
    onChange(valid ? { west, south, east, north } : null);
  }
  return (
    <div className="field-pair">
      {sides.map(([key, label]) => (
        <label key={key} className="field">
          <span className="field-label">{label}</span>
          <input
            className="field-input"
            inputMode="decimal"
            value={text[key]}
            onChange={(event) => update(key, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
