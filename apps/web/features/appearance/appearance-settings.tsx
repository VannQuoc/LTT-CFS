'use client';

import { useAppearance } from './appearance-provider';
import {
  accentLabels,
  defaultAppearance,
  fontLabels,
  modeLabels,
  sizeLabels,
} from './model/preferences';
import { Button } from '@/shared/ui';

function Options<Key extends string>({
  name,
  label,
  values,
  selected,
  onChange,
}: {
  name: string;
  label: string;
  values: Record<Key, string>;
  selected: Key;
  onChange: (value: Key) => void;
}) {
  return (
    <fieldset className="appearance-options">
      <legend>{label}</legend>
      <div
        className={
          name === 'accent'
            ? 'appearance-accent-grid'
            : 'appearance-options-row'
        }
      >
        {(Object.keys(values) as Key[]).map((key) => (
          <label key={key}>
            <input
              type="radio"
              name={name}
              value={key}
              checked={selected === key}
              onChange={() => onChange(key)}
            />
            {name === 'accent' && (
              <span
                className="appearance-swatch"
                aria-hidden="true"
                data-accent-swatch={key}
              />
            )}
            {values[key]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearanceSettings() {
  const { appearance, status, save, retry } = useAppearance();
  const change = <Key extends keyof typeof appearance>(
    key: Key,
    value: (typeof appearance)[Key],
  ) => save({ ...appearance, [key]: value });

  return (
    <main className="appearance-page">
      <h1>Giao diện</h1>
      {status === 'error' && (
        <div className="appearance-sync" role="status">
          <p>Chưa tải được lựa chọn từ tài khoản.</p>
          <Button variant="secondary" onClick={retry}>
            Thử lại
          </Button>
        </div>
      )}
      <div className="appearance-layout">
        <section
          className="appearance-preview"
          aria-labelledby="appearance-preview"
        >
          <h2 id="appearance-preview">Xem trước</h2>
          <div className="appearance-preview-card">
            <h3>Chuyện sau giờ học</h3>
            <p>
              Chiều nay tụi mình hẹn nhau ở thư viện. Ai có sách hay mang theo
              nhé.
            </p>
            <span className="appearance-preview-action">Đăng bài</span>
          </div>
        </section>
        <fieldset
          className="appearance-fields"
          disabled={status === 'loading' || status === 'error'}
          aria-busy={status === 'saving'}
        >
          <legend className="sr-only">Tuỳ chọn hiển thị</legend>
          <Options
            name="mode"
            label="Chế độ"
            values={modeLabels}
            selected={appearance.mode}
            onChange={(value) => change('mode', value)}
          />
          <Options
            name="accent"
            label="Màu nhấn"
            values={accentLabels}
            selected={appearance.accent}
            onChange={(value) => change('accent', value)}
          />
          <div className="appearance-font">
            <label htmlFor="appearance-font">Kiểu chữ tiêu đề</label>
            <select
              id="appearance-font"
              value={appearance.font}
              onChange={(event) =>
                change('font', event.target.value as typeof appearance.font)
              }
            >
              {Object.entries(fontLabels).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <Options
            name="size"
            label="Cỡ chữ"
            values={sizeLabels}
            selected={appearance.textSize}
            onChange={(value) => change('textSize', value)}
          />
          <Button variant="secondary" onClick={() => save(defaultAppearance)}>
            Khôi phục mặc định
          </Button>
        </fieldset>
      </div>
      <p className="appearance-sync" role="status">
        {status === 'saving'
          ? 'Đang lưu…'
          : status === 'loading'
            ? 'Đang đồng bộ giao diện…'
            : ''}
      </p>
    </main>
  );
}
