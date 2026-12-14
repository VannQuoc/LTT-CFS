'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretRightIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useId, useState } from 'react';
import type { JsonSchema } from '../api/settings-client';
import {
  fieldKind,
  fieldLabel,
  optionLabel,
  seedValue,
  validate,
} from '../model/schema';

type FieldProps = {
  schema: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  unit?: string;
  /** Nhãn cho trình đọc màn hình khi điều khiển không có nhãn hiển thị riêng. */
  label: string;
  id?: string;
};

const numberFormat = new Intl.NumberFormat('vi-VN');

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  id,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      className="setting-switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span aria-hidden="true" />
    </button>
  );
}

/** Một điều khiển cho giá trị bất kỳ theo schema JSON; tự gọi lại cho kiểu lồng nhau. */
export function SettingField(props: FieldProps) {
  const { schema, value, onChange, disabled, unit, label, id } = props;
  const kind = fieldKind(schema);
  const autoId = useId();
  const fieldId = id ?? autoId;

  switch (kind.kind) {
    case 'boolean':
      return (
        <Switch
          id={fieldId}
          checked={value === true}
          onChange={onChange}
          disabled={disabled}
          label={label}
        />
      );
    case 'number':
      return (
        <NumberField
          id={fieldId}
          value={typeof value === 'number' ? value : undefined}
          onChange={onChange}
          disabled={disabled}
          unit={unit}
          label={label}
          min={kind.min}
          max={kind.max}
          step={kind.step}
        />
      );
    case 'enum':
      return kind.options.length <= 4 ? (
        <div className="setting-segment" role="radiogroup" aria-label={label}>
          {kind.options.map((option) => (
            <button
              key={String(option)}
              type="button"
              role="radio"
              aria-checked={value === option}
              disabled={disabled}
              onClick={() => onChange(option)}
            >
              {optionLabel(option)}
            </button>
          ))}
        </div>
      ) : (
        <select
          id={fieldId}
          className="setting-input"
          aria-label={label}
          value={String(value)}
          disabled={disabled}
          onChange={(event) =>
            onChange(
              kind.options.find(
                (option) => String(option) === event.target.value,
              ),
            )
          }
        >
          {kind.options.map((option) => (
            <option key={String(option)} value={String(option)}>
              {optionLabel(option)}
            </option>
          ))}
        </select>
      );
    case 'text':
      return kind.multiline ? (
        <textarea
          id={fieldId}
          className="setting-input setting-textarea"
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          maxLength={kind.maxLength}
          disabled={disabled}
          rows={3}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={fieldId}
          className="setting-input"
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          maxLength={kind.maxLength}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case 'multiEnum': {
      const selected = Array.isArray(value) ? value : [];
      return (
        <fieldset className="setting-checks" disabled={disabled}>
          <legend className="sr-only">{label}</legend>
          {kind.options.map((option) => (
            <label key={String(option)} className="setting-check">
              <input
                type="checkbox"
                checked={selected.includes(option)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? kind.options.filter(
                          (entry) =>
                            entry === option || selected.includes(entry),
                        )
                      : selected.filter((entry) => entry !== option),
                  )
                }
              />
              {optionLabel(option)}
            </label>
          ))}
        </fieldset>
      );
    }
    case 'list':
      return (
        <ListField
          value={Array.isArray(value) ? value : []}
          item={kind.item}
          numeric={kind.numeric}
          onChange={onChange}
          disabled={disabled}
          label={label}
          unit={unit}
        />
      );
    case 'tuple': {
      const list = Array.isArray(value) ? value : [];
      const names = kind.items.length === 2 ? ['Từ', 'Đến'] : undefined;
      return (
        <div className="setting-tuple">
          {kind.items.map((item, index) => (
            <label key={index} className="setting-subfield">
              <span>{names?.[index] ?? 'Giá trị ' + (index + 1)}</span>
              <SettingField
                schema={item}
                value={list[index]}
                unit={unit}
                disabled={disabled}
                label={label + ': ' + (names?.[index] ?? index + 1)}
                onChange={(next) => {
                  const copy = [...list];
                  copy[index] = next;
                  onChange(copy);
                }}
              />
            </label>
          ))}
        </div>
      );
    }
    case 'object': {
      const record =
        value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Record<string, unknown>)
          : {};
      return (
        <div className="setting-object">
          {kind.fields.map(({ name, schema: item }) => (
            <div key={name} className="setting-subfield">
              <span>{fieldLabel(name)}</span>
              <SettingField
                schema={item}
                value={record[name]}
                disabled={disabled}
                label={label + ': ' + fieldLabel(name)}
                onChange={(next) => onChange({ ...record, [name]: next })}
              />
            </div>
          ))}
        </div>
      );
    }
    case 'record':
      return (
        <RecordField
          value={
            value && typeof value === 'object' && !Array.isArray(value)
              ? (value as Record<string, unknown>)
              : {}
          }
          keys={kind.keys}
          schema={kind.value}
          onChange={onChange}
          disabled={disabled}
          label={label}
          unit={unit}
        />
      );
    case 'objectList':
      return (
        <ObjectListField
          value={Array.isArray(value) ? value : []}
          item={kind.item}
          max={kind.max}
          onChange={onChange}
          disabled={disabled}
          label={label}
        />
      );
    case 'nullable': {
      const on = value !== null && value !== undefined;
      return (
        <div className="setting-nullable">
          <label className="setting-check">
            <Switch
              checked={on}
              disabled={disabled}
              label={label + ': bật'}
              onChange={(next) =>
                onChange(next ? seedValue(kind.inner, undefined) : null)
              }
            />
            {on ? 'Đang bật' : 'Đang tắt'}
          </label>
          {on && (
            <SettingField
              schema={kind.inner}
              value={value}
              unit={unit}
              disabled={disabled}
              label={label}
              onChange={onChange}
            />
          )}
        </div>
      );
    }
    default:
      return (
        <JsonField
          id={fieldId}
          value={value}
          onChange={onChange}
          disabled={disabled}
          label={label}
        />
      );
  }
}

function NumberField({
  id,
  value,
  onChange,
  disabled,
  unit,
  label,
  min,
  max,
  step,
}: {
  id: string;
  value: number | undefined;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  unit?: string;
  label: string;
  min?: number;
  max?: number;
  step: number;
}) {
  // Giữ chữ đang gõ riêng để xoá hết rồi gõ lại không bị nhảy về số cũ.
  const [text, setText] = useState<string>();
  const shown = text ?? (value === undefined ? '' : String(value));
  const range =
    min !== undefined && max !== undefined
      ? numberFormat.format(min) + '–' + numberFormat.format(max)
      : min !== undefined
        ? '≥ ' + numberFormat.format(min)
        : max !== undefined
          ? '≤ ' + numberFormat.format(max)
          : undefined;
  return (
    <div className="setting-number">
      <input
        id={id}
        className="setting-input"
        type="number"
        inputMode={step === 1 ? 'numeric' : 'decimal'}
        aria-label={label}
        value={shown}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => {
          setText(event.target.value);
          const next = event.target.valueAsNumber;
          onChange(Number.isNaN(next) ? undefined : next);
        }}
        onBlur={() => setText(undefined)}
      />
      {unit && <span className="setting-unit">{unit}</span>}
      {range && <span className="setting-range">{range}</span>}
    </div>
  );
}

function ListField({
  value,
  item,
  numeric,
  onChange,
  disabled,
  label,
  unit,
}: {
  value: unknown[];
  item: JsonSchema;
  numeric: boolean;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  label: string;
  unit?: string;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const inputId = useId();
  function add() {
    const raw = text.trim();
    if (!raw) return;
    const entries = raw
      .split(/[,\n]/u)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => (numeric ? Number(part) : part));
    for (const entry of entries) {
      const problem = validate(item, entry);
      if (problem) {
        setError(problem);
        return;
      }
    }
    const merged = [...value];
    for (const entry of entries)
      if (!merged.includes(entry)) merged.push(entry);
    onChange(merged);
    setText('');
    setError(undefined);
  }
  return (
    <div className="setting-list">
      {value.length > 0 && (
        <ul className="setting-chips" aria-label={label}>
          {value.map((entry) => (
            <li key={String(entry)}>
              {optionLabel(entry)}
              {numeric && unit ? ' ' + unit : ''}
              <button
                type="button"
                aria-label={'Bỏ ' + String(entry)}
                disabled={disabled}
                onClick={() =>
                  onChange(value.filter((other) => other !== entry))
                }
              >
                <XIcon size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="setting-list-add">
        <input
          id={inputId}
          className="setting-input"
          aria-label={'Thêm vào ' + label}
          placeholder={
            numeric
              ? 'Thêm số, cách nhau bằng dấu phẩy'
              : 'Thêm mục, cách nhau bằng dấu phẩy'
          }
          inputMode={numeric ? 'numeric' : undefined}
          value={text}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          className="icon-control"
          aria-label="Thêm"
          disabled={disabled || !text.trim()}
          onClick={add}
        >
          <PlusIcon size={18} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Bản ghi theo khoá (ví dụ tên miền theo từng mạng xã hội): mỗi khoá một dòng,
 * thêm khoá từ danh sách còn lại, bỏ khoá thì giá trị về như chưa đặt.
 */
function RecordField({
  value,
  keys,
  schema,
  onChange,
  disabled,
  label,
  unit,
}: {
  value: Record<string, unknown>;
  keys?: readonly string[];
  schema: JsonSchema;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  label: string;
  unit?: string;
}) {
  const [adding, setAdding] = useState('');
  const present = keys
    ? keys.filter((key) => key in value)
    : Object.keys(value);
  const missing = keys?.filter((key) => !(key in value)) ?? [];
  const pick = missing.includes(adding) ? adding : (missing[0] ?? '');
  const add = (key: string) => {
    const name = key.trim();
    if (!name || name in value) return;
    onChange({ ...value, [name]: seedValue(schema, undefined) });
    setAdding('');
  };
  return (
    <div className="setting-record">
      {present.length === 0 && (
        <p className="setting-description">Chưa có mục nào.</p>
      )}
      {present.map((key) => (
        <div key={key} className="setting-record-row">
          <div className="setting-record-head">
            <span className="setting-record-name">{optionLabel(key)}</span>
            <button
              type="button"
              className="icon-control"
              aria-label={'Bỏ ' + optionLabel(key)}
              disabled={disabled}
              onClick={() => {
                const copy = { ...value };
                delete copy[key];
                onChange(copy);
              }}
            >
              <TrashIcon size={16} aria-hidden="true" />
            </button>
          </div>
          <SettingField
            schema={schema}
            value={value[key]}
            unit={unit}
            disabled={disabled}
            label={label + ': ' + optionLabel(key)}
            onChange={(next) => onChange({ ...value, [key]: next })}
          />
        </div>
      ))}
      {(keys ? missing.length > 0 : true) && (
        <div className="setting-list-add">
          {keys ? (
            <select
              className="setting-input"
              aria-label={'Chọn mục thêm vào ' + label}
              value={pick}
              disabled={disabled}
              onChange={(event) => setAdding(event.target.value)}
            >
              {missing.map((key) => (
                <option key={key} value={key}>
                  {optionLabel(key)}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="setting-input"
              aria-label={'Tên mục thêm vào ' + label}
              value={adding}
              disabled={disabled}
              onChange={(event) => setAdding(event.target.value)}
            />
          )}
          <button
            type="button"
            className="icon-control"
            aria-label="Thêm mục"
            disabled={disabled || !(keys ? pick : adding.trim())}
            onClick={() => add(keys ? pick : adding)}
          >
            <PlusIcon size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

const itemTitle = (entry: unknown, index: number) => {
  if (entry && typeof entry === 'object') {
    const record = entry as Record<string, unknown>;
    for (const name of ['title', 'name', 'label', 'id'])
      if (typeof record[name] === 'string' && record[name])
        return record[name] as string;
  }
  return 'Mục ' + (index + 1);
};

/**
 * Danh sách đối tượng (ví dụ quy tắc cộng đồng): mỗi mục một thẻ có đủ trường,
 * đổi thứ tự bằng nút lên/xuống (trường `order`, nếu có, đánh lại theo vị trí).
 */
function ObjectListField({
  value,
  item,
  max,
  onChange,
  disabled,
  label,
}: {
  value: unknown[];
  item: JsonSchema;
  max?: number;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  label: string;
}) {
  // Mặc định thu gọn để danh sách dài vẫn dễ nhìn; mục vừa thêm thì mở sẵn.
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const toggle = (index: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const ordered = typeof item.properties?.order === 'object';
  const commit = (list: unknown[]) =>
    onChange(
      ordered
        ? list.map((entry, index) =>
            entry && typeof entry === 'object'
              ? { ...(entry as Record<string, unknown>), order: index }
              : entry,
          )
        : list,
    );
  const move = (from: number, to: number) => {
    const copy = [...value];
    const [entry] = copy.splice(from, 1);
    copy.splice(to, 0, entry);
    setOpen(
      (current) =>
        new Set(
          [...current].map((index) =>
            index === from ? to : index === to ? from : index,
          ),
        ),
    );
    commit(copy);
  };
  return (
    <div className="setting-object-list">
      <ol>
        {value.map((entry, index) => {
          const title = itemTitle(entry, index);
          return (
            <li key={index} className="setting-object-card">
              <div className="setting-record-head">
                <button
                  type="button"
                  className="setting-object-toggle"
                  aria-expanded={open.has(index)}
                  onClick={() => toggle(index)}
                >
                  <CaretRightIcon size={14} aria-hidden="true" />
                  <span className="setting-record-name">
                    {index + 1}. {title}
                  </span>
                </button>
                <span className="setting-object-tools">
                  <button
                    type="button"
                    className="icon-control"
                    aria-label={'Đưa “' + title + '” lên'}
                    disabled={disabled || index === 0}
                    onClick={() => move(index, index - 1)}
                  >
                    <ArrowUpIcon size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-control"
                    aria-label={'Đưa “' + title + '” xuống'}
                    disabled={disabled || index === value.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowDownIcon size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-control"
                    aria-label={'Xoá “' + title + '”'}
                    disabled={disabled}
                    onClick={() => {
                      setOpen(
                        (current) =>
                          new Set(
                            [...current]
                              .filter((other) => other !== index)
                              .map((other) =>
                                other > index ? other - 1 : other,
                              ),
                          ),
                      );
                      commit(value.filter((_, other) => other !== index));
                    }}
                  >
                    <TrashIcon size={16} aria-hidden="true" />
                  </button>
                </span>
              </div>
              {open.has(index) && (
                <SettingField
                  schema={item}
                  value={entry}
                  disabled={disabled}
                  label={label + ': ' + title}
                  onChange={(next) => {
                    const copy = [...value];
                    copy[index] = next;
                    onChange(copy);
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="inline-action setting-object-add"
        disabled={disabled || (max !== undefined && value.length >= max)}
        onClick={() => {
          setOpen((current) => new Set([...current, value.length]));
          commit([...value, seedValue(item, undefined)]);
        }}
      >
        <PlusIcon size={16} aria-hidden="true" /> Thêm mục
      </button>
    </div>
  );
}

function JsonField({
  id,
  value,
  onChange,
  disabled,
  label,
}: {
  id: string;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  label: string;
}) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const [error, setError] = useState(false);
  return (
    <div className="setting-list">
      <textarea
        id={id}
        className="setting-input setting-textarea setting-code"
        aria-label={label + ' (JSON)'}
        value={text}
        rows={4}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          setText(event.target.value);
          try {
            onChange(JSON.parse(event.target.value));
            setError(false);
          } catch {
            setError(true);
          }
        }}
      />
      {error && (
        <p className="setting-error" role="alert">
          Chưa đúng cú pháp JSON.
        </p>
      )}
    </div>
  );
}
