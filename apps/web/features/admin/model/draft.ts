import type { Change, RegistryItem } from '../api/settings-client';
import { sameValue, validate } from './schema';

/**
 * Bản nháp của một khoá ở cấp đang sửa: đặt giá trị (kèm khoá cấp dưới) hoặc
 * bỏ ghi đè để trở về kế thừa. Chưa gửi gì lên server cho tới khi bấm Lưu.
 */
export type Draft =
  { kind: 'set'; value: unknown; locked: boolean } | { kind: 'reset' };
export type Drafts = Readonly<Record<string, Draft>>;

export function ownOverride(item: RegistryItem) {
  return 'value' in item.override ? item.override : undefined;
}

export function isOverridden(item: RegistryItem) {
  return ownOverride(item) !== undefined;
}

export function differsFromDefault(item: RegistryItem) {
  return !sameValue(item.effective, item.default);
}

/** Giá trị đang hiện trên form: bản nháp nếu có, nếu không là giá trị hiệu lực. */
export function shownValue(item: RegistryItem, draft: Draft | undefined) {
  if (!draft) return item.effective;
  if (draft.kind === 'set') return draft.value;
  return ownOverride(item) ? item.default : item.effective;
}

export function shownLocked(item: RegistryItem, draft: Draft | undefined) {
  if (draft?.kind === 'set') return draft.locked;
  if (draft?.kind === 'reset') return false;
  return ownOverride(item)?.locked ?? false;
}

/**
 * Áp một thao tác lên bản nháp. Trả về bản nháp mới, đã bỏ những khoá quay về
 * đúng trạng thái đang lưu để thanh "chưa lưu" chỉ đếm thay đổi thật.
 */
export function applyDraft(
  drafts: Drafts,
  item: RegistryItem,
  next: Draft | undefined,
): Drafts {
  const rest = { ...drafts };
  delete rest[item.key];
  if (!next) return rest;
  const own = ownOverride(item);
  if (next.kind === 'reset') return own ? { ...rest, [item.key]: next } : rest;
  if (own && sameValue(own.value, next.value) && own.locked === next.locked)
    return rest;
  if (!own && !next.locked && sameValue(item.effective, next.value))
    return rest;
  return { ...rest, [item.key]: next };
}

export function draftError(item: RegistryItem, draft: Draft | undefined) {
  return draft?.kind === 'set' ? validate(item.schema, draft.value) : null;
}

export function toChanges(
  items: readonly RegistryItem[],
  drafts: Drafts,
): Change[] {
  return items.flatMap((item) => {
    const draft = drafts[item.key];
    if (!draft) return [];
    return [
      {
        key: item.key,
        version: item.version,
        mutation:
          draft.kind === 'reset'
            ? { action: 'delete' as const }
            : {
                action: 'set' as const,
                value: draft.value,
                ...(item.lockable && { locked: draft.locked }),
              },
      },
    ];
  });
}
