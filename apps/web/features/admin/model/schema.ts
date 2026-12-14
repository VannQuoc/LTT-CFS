import type { JsonSchema } from '../api/settings-client';
import { fieldLabels, valueLabels } from './catalog';

/**
 * Đọc schema JSON (do settings sinh từ zod) thành loại điều khiển trên form.
 * Loại nào không nhận ra thì rơi về ô JSON, nên khoá kiểu mới vẫn sửa được.
 */
export type FieldKind =
  | { kind: 'boolean' }
  | {
      kind: 'number';
      integer: boolean;
      min?: number;
      max?: number;
      step: number;
    }
  | { kind: 'enum'; options: readonly (string | number)[] }
  | { kind: 'text'; multiline: boolean; maxLength?: number; pattern?: string }
  | { kind: 'multiEnum'; options: readonly (string | number)[] }
  | { kind: 'list'; item: JsonSchema; numeric: boolean }
  | { kind: 'tuple'; items: JsonSchema[] }
  | { kind: 'object'; fields: { name: string; schema: JsonSchema }[] }
  | {
      kind: 'record';
      keys?: readonly string[];
      value: JsonSchema;
    }
  | { kind: 'objectList'; item: JsonSchema; max?: number }
  | { kind: 'nullable'; inner: JsonSchema }
  | { kind: 'json' };

const typeOf = (schema: JsonSchema) =>
  Array.isArray(schema.type) ? schema.type[0] : schema.type;

export function fieldKind(schema: JsonSchema): FieldKind {
  const options = schema.anyOf ?? schema.oneOf;
  if (options) {
    const rest = options.filter((option) => typeOf(option) !== 'null');
    if (rest.length === 1 && rest.length < options.length)
      return { kind: 'nullable', inner: rest[0]! };
    return { kind: 'json' };
  }
  if (schema.enum) return { kind: 'enum', options: schema.enum as string[] };
  switch (typeOf(schema)) {
    case 'boolean':
      return { kind: 'boolean' };
    case 'integer':
    case 'number': {
      const integer = typeOf(schema) === 'integer';
      const min =
        schema.minimum ??
        (schema.exclusiveMinimum === undefined
          ? undefined
          : schema.exclusiveMinimum + (integer ? 1 : 0.01));
      const max =
        schema.maximum ??
        (schema.exclusiveMaximum === undefined
          ? undefined
          : schema.exclusiveMaximum - (integer ? 1 : 0.01));
      return {
        kind: 'number',
        integer,
        min,
        max:
          max !== undefined && max >= Number.MAX_SAFE_INTEGER ? undefined : max,
        step:
          typeof schema['x-step'] === 'number'
            ? schema['x-step']
            : integer
              ? 1
              : 0.01,
      };
    }
    case 'string':
      return {
        kind: 'text',
        multiline: schema.maxLength === undefined || schema.maxLength > 160,
        maxLength: schema.maxLength,
        pattern: schema.pattern,
      };
    case 'array':
      if (schema.prefixItems)
        return { kind: 'tuple', items: schema.prefixItems };
      if (schema.items?.enum)
        return { kind: 'multiEnum', options: schema.items.enum as string[] };
      if (
        schema.items &&
        ['string', 'integer', 'number'].includes(typeOf(schema.items) ?? '')
      )
        return {
          kind: 'list',
          item: schema.items,
          numeric: typeOf(schema.items) !== 'string',
        };
      if (schema.items?.properties && typeOf(schema.items) === 'object')
        return {
          kind: 'objectList',
          item: schema.items,
          max: schema.maxItems,
        };
      return { kind: 'json' };
    case 'object':
      if (schema.properties)
        return {
          kind: 'object',
          fields: Object.entries(schema.properties).map(([name, value]) => ({
            name,
            schema: value,
          })),
        };
      if (
        typeof schema.additionalProperties === 'object' &&
        fieldKind(schema.additionalProperties).kind !== 'json'
      )
        return {
          kind: 'record',
          keys: schema.propertyNames?.enum as string[] | undefined,
          value: schema.additionalProperties,
        };
      return { kind: 'json' };
    default:
      return { kind: 'json' };
  }
}

const formatNumber = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 4,
});

export function fieldLabel(name: string) {
  return fieldLabels[name] ?? name;
}

export function optionLabel(value: unknown) {
  return valueLabels[String(value)] ?? String(value);
}

/** Viết giá trị thành chữ ngắn cho bảng so sánh và lịch sử. */
export function describeValue(value: unknown, unit?: string): string {
  if (value === null) return 'Tắt';
  if (value === undefined) return 'Không có';
  if (typeof value === 'boolean') return value ? 'Bật' : 'Tắt';
  if (typeof value === 'number')
    return formatNumber.format(value) + (unit ? ' ' + unit : '');
  if (typeof value === 'string')
    return value === '' ? '(trống)' : optionLabel(value);
  if (Array.isArray(value))
    return value.length
      ? value.map((entry) => describeValue(entry)).join(', ')
      : '(danh sách trống)';
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([name, entry]) => fieldLabel(name) + ': ' + describeValue(entry))
      .join(' · ');
  return String(value);
}

/** Kiểm tra nhanh phía client; server vẫn kiểm tra chính thức bằng zod. */
export function validate(schema: JsonSchema, value: unknown): string | null {
  const options = schema.anyOf ?? schema.oneOf;
  if (options) {
    const errors = options.map((option) => validate(option, value));
    return errors.includes(null)
      ? null
      : (errors.find(Boolean) ?? 'Giá trị chưa hợp lệ.');
  }
  if (schema.enum)
    return schema.enum.includes(value as never)
      ? null
      : 'Chọn một giá trị trong danh sách.';
  const type = typeOf(schema);
  switch (type) {
    case 'null':
      return value === null ? null : 'Giá trị chưa hợp lệ.';
    case 'boolean':
      return typeof value === 'boolean' ? null : 'Chọn bật hoặc tắt.';
    case 'integer':
    case 'number': {
      if (typeof value !== 'number' || Number.isNaN(value))
        return 'Nhập một số.';
      if (type === 'integer' && !Number.isInteger(value))
        return 'Nhập số nguyên.';
      const kind = fieldKind(schema);
      if (kind.kind === 'number') {
        if (kind.min !== undefined && value < kind.min)
          return 'Nhỏ nhất là ' + formatNumber.format(kind.min) + '.';
        if (kind.max !== undefined && value > kind.max)
          return 'Lớn nhất là ' + formatNumber.format(kind.max) + '.';
      }
      return null;
    }
    case 'string': {
      if (typeof value !== 'string') return 'Nhập chữ.';
      if (schema.minLength !== undefined && value.length < schema.minLength)
        return 'Cần ít nhất ' + schema.minLength + ' ký tự.';
      if (schema.maxLength !== undefined && value.length > schema.maxLength)
        return 'Tối đa ' + schema.maxLength + ' ký tự.';
      if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
        return 'Sai định dạng: “' + value + '”.';
      return null;
    }
    case 'array': {
      if (!Array.isArray(value)) return 'Giá trị phải là danh sách.';
      if (schema.minItems !== undefined && value.length < schema.minItems)
        return 'Cần ít nhất ' + schema.minItems + ' mục.';
      if (schema.maxItems !== undefined && value.length > schema.maxItems)
        return 'Tối đa ' + schema.maxItems + ' mục.';
      if (schema.prefixItems) {
        for (const [index, item] of schema.prefixItems.entries()) {
          const error = validate(item, value[index]);
          if (error) return error;
        }
      } else if (schema.items) {
        for (const item of value) {
          const error = validate(schema.items, item);
          if (error) return error;
        }
        if (
          new Set(value.map((item) => JSON.stringify(item))).size !==
          value.length
        )
          return 'Danh sách có mục trùng nhau.';
      }
      return null;
    }
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        return 'Giá trị chưa hợp lệ.';
      for (const [name, item] of Object.entries(schema.properties ?? {})) {
        const entry = (value as Record<string, unknown>)[name];
        if (entry === undefined) {
          if (schema.required?.includes(name))
            return 'Thiếu “' + fieldLabel(name) + '”.';
          continue;
        }
        const error = validate(item, entry);
        if (error) return fieldLabel(name) + ': ' + error;
      }
      const extra = schema.additionalProperties;
      for (const [name, entry] of Object.entries(value)) {
        if (schema.properties && name in schema.properties) continue;
        if (extra === false) return 'Không có mục “' + fieldLabel(name) + '”.';
        if (
          schema.propertyNames?.enum &&
          !schema.propertyNames.enum.includes(name)
        )
          return 'Không có mục “' + optionLabel(name) + '”.';
        if (typeof extra === 'object') {
          const error = validate(extra, entry);
          if (error) return optionLabel(name) + ': ' + error;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

/** Giá trị khởi đầu khi bật lại một khoá đang để trống (null). */
export function seedValue(schema: JsonSchema, fallback: unknown): unknown {
  if (
    fallback !== null &&
    fallback !== undefined &&
    validate(schema, fallback) === null
  )
    return fallback;
  const kind = fieldKind(schema);
  switch (kind.kind) {
    case 'boolean':
      return false;
    case 'number':
      return kind.min ?? 0;
    case 'enum':
      return kind.options[0];
    case 'text':
      return '';
    case 'multiEnum':
    case 'list':
    case 'objectList':
      return [];
    case 'record':
      return {};
    case 'tuple':
      return kind.items.map((item) => seedValue(item, undefined));
    case 'object':
      return Object.fromEntries(
        kind.fields.map(({ name, schema: item }) => [
          name,
          seedValue(item, undefined),
        ]),
      );
    default:
      return null;
  }
}

export function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}
