import { z } from 'zod';

export const scopes = ['platform', 'school', 'group', 'user'] as const;
export type SettingScope = (typeof scopes)[number];
export type AppEnvironment = 'production' | 'staging' | 'drill' | 'dev';

type Apply = 'live' | 'restart';
type Risk = 'normal' | 'high';

export type SettingDefinition<S extends z.ZodType = z.ZodType> = {
  label: string;
  description: string;
  schema: S;
  default: z.output<S>;
  scopes: readonly SettingScope[];
  readers: readonly string[];
  apply: Apply;
  risk: Risk;
  unit?: string;
  lockable?: boolean;
  recommended?: z.output<S>;
  offWarning?: string;
  failClosedValue?: z.output<S>;
  forcedValues?: Readonly<Partial<Record<AppEnvironment, z.output<S>>>>;
  maxStaleSeconds?: number;
  requires?: readonly string[];
  groupDefaults?: Readonly<Partial<Record<GroupKind, z.output<S>>>>;
};

export type GroupKind =
  'class' | 'grade' | 'club' | 'independent' | 'school' | 'interschool';
type Entries = Readonly<Record<string, SettingDefinition>>;
type Section = {
  id: string;
  label: string;
  kind: 'config' | 'feature';
  entries: Entries;
};

export function config<S extends z.ZodType>(
  schema: S,
  defaultValue: NoInfer<z.output<S>>,
  label: string,
  description: string,
  readers: readonly string[],
  options: Partial<
    Pick<SettingDefinition<S>, 'scopes' | 'apply' | 'risk' | 'unit'>
  > = {},
): SettingDefinition<S> {
  return {
    schema,
    default: defaultValue,
    label,
    description,
    readers,
    scopes: ['platform'],
    apply: 'live',
    risk: 'normal',
    ...options,
  };
}

export function toggle(
  defaultValue: boolean,
  label: string,
  description: string,
  scopes: readonly SettingScope[],
  readers: readonly string[],
  options: Partial<
    Pick<
      SettingDefinition<z.ZodBoolean>,
      | 'risk'
      | 'recommended'
      | 'offWarning'
      | 'failClosedValue'
      | 'forcedValues'
      | 'maxStaleSeconds'
      | 'groupDefaults'
      | 'requires'
    >
  > = {},
): SettingDefinition<z.ZodBoolean> {
  return {
    schema: z.boolean(),
    default: defaultValue,
    label,
    description,
    scopes,
    readers,
    apply: 'live',
    risk: 'normal',
    lockable: scopes.some((scope) => scope !== 'user'),
    ...options,
  };
}

export function defineConfigSection<const T extends Entries>(
  id: string,
  label: string,
  entries: T,
) {
  return { id, label, kind: 'config', entries } as const satisfies Section;
}

export function defineFeatureSection<const T extends Entries>(
  id: string,
  label: string,
  entries: T,
) {
  return { id, label, kind: 'feature', entries } as const satisfies Section;
}

type UnionToIntersection<T> = (
  T extends unknown ? (value: T) => void : never
) extends (value: infer U) => void
  ? U
  : never;

export function createRegistry<const T extends readonly Section[]>(
  sections: T,
) {
  const entries: Record<string, SettingDefinition> = Object.create(null);
  const seenSections = new Set<string>();
  for (const section of sections) {
    const sectionId = `${section.kind}:${section.id}`;
    if (seenSections.has(sectionId)) throw new Error(`Mục trùng: ${sectionId}`);
    seenSections.add(sectionId);
    for (const [key, definition] of Object.entries(section.entries)) {
      if (Object.hasOwn(entries, key)) throw new Error(`Khoá trùng: ${key}`);
      const parts = key.split('.');
      // Một số khoá công khai trong plan có hai phần, ví dụ auth.google.
      if (
        parts.length < 2 ||
        parts[0] !== section.id ||
        !parts.every((part) => /^[a-z][a-zA-Z0-9]*$/.test(part))
      ) {
        throw new Error(`Tên khoá không hợp lệ: ${key}`);
      }
      if (
        parts.some((part) =>
          /^(secret|password|token|apiKey|privateKey)s?$/i.test(part),
        )
      ) {
        throw new Error(`Tên khoá dành cho bí mật: ${key}`);
      }
      if (
        !definition.label.trim() ||
        !definition.description.trim() ||
        !definition.scopes.length ||
        !definition.readers.length
      ) {
        throw new Error(`Thiếu thông tin khoá: ${key}`);
      }
      const values = [
        definition.default,
        ...Object.values(definition.groupDefaults ?? {}),
        ...Object.values(definition.forcedValues ?? {}),
      ];
      if (definition.recommended !== undefined)
        values.push(definition.recommended);
      if (definition.failClosedValue !== undefined)
        values.push(definition.failClosedValue);
      if (
        !values.every((value) => definition.schema.safeParse(value).success)
      ) {
        throw new Error(`Giá trị khai báo không qua schema: ${key}`);
      }
      if (
        definition.maxStaleSeconds !== undefined &&
        (!Number.isSafeInteger(definition.maxStaleSeconds) ||
          definition.maxStaleSeconds <= 0)
      ) {
        throw new Error(`Thời gian chịu mất watch không hợp lệ: ${key}`);
      }
      entries[key] = definition;
    }
  }
  return Object.freeze(entries) as Readonly<
    UnionToIntersection<T[number]['entries']>
  >;
}
