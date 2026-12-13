'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { useManagementScopes } from '@/features/auth';
import { Button } from '@/shared/ui';
import { settingsClient } from '../api/runtime';
import type { RegistryItem, SettingsScope } from '../api/settings-client';
import { categories, categoryOf, findCategory } from '../model/catalog';
import type { Draft, Drafts } from '../model/draft';
import { applyDraft, draftError, shownValue, toChanges } from '../model/draft';
import { settingsErrorMessage } from '../model/errors';
import { describeValue } from '../model/schema';
import { DiffDialog } from './diff-dialog';
import type { DiffEntry } from './diff-dialog';

type Workspace = {
  scope: SettingsScope;
  base: string;
  historyBase: string;
  title: string;
  items: RegistryItem[] | undefined;
  error: unknown;
  retry: () => void;
  drafts: Drafts;
  setDraft: (item: RegistryItem, draft: Draft | undefined) => void;
};

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('Thiếu SettingsWorkspace');
  return value;
}

export const settingsKey = (scope: SettingsScope) =>
  [
    'admin-settings',
    scope.kind,
    scope.kind === 'school' ? scope.id : '',
  ] as const;

/**
 * Giữ registry và bản nháp của một cấp (hệ thống hoặc một trường) cho mọi
 * trang con, nên chuyển qua lại giữa các nhóm không mất thay đổi chưa lưu.
 */
export function SettingsWorkspace({
  scope,
  base,
  historyBase,
  title,
  children,
}: {
  scope: SettingsScope;
  base: string;
  historyBase: string;
  title: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const scopes = useManagementScopes();
  const scopeName =
    scope.kind === 'platform'
      ? undefined
      : [...(scopes.data?.schools ?? []), ...(scopes.data?.groups ?? [])].find(
          ({ id }) => id === scope.id,
        )?.name;
  const registry = useQuery({
    queryKey: settingsKey(scope),
    queryFn: ({ signal }) => settingsClient.registry(scope, signal),
    staleTime: 15_000,
  });
  const [drafts, setDrafts] = useState<Drafts>({});
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  const setDraft = useCallback(
    (item: RegistryItem, draft: Draft | undefined) =>
      setDrafts((previous) => applyDraft(previous, item, draft)),
    [],
  );

  const pending = useMemo(
    () =>
      (registry.data ?? []).filter((item) => drafts[item.key] !== undefined),
    [registry.data, drafts],
  );
  const invalid = pending.filter((item) => draftError(item, drafts[item.key]));

  useEffect(() => {
    if (!pending.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending.length]);

  const entries: DiffEntry[] = pending.map((item) => {
    const draft = drafts[item.key]!;
    const category = findCategory(categoryOf(item));
    const lockText = (locked: boolean) => (locked ? ' · khoá cấp dưới' : '');
    const own = 'value' in item.override ? item.override : undefined;
    return {
      key: item.key,
      label: item.label,
      context: [category?.label, item.sectionLabel].filter(Boolean).join(' › '),
      before:
        describeValue(item.effective, item.unit) +
        lockText(own?.locked ?? false),
      after:
        draft.kind === 'reset'
          ? 'Bỏ ghi đè, dùng giá trị kế thừa'
          : describeValue(shownValue(item, draft), item.unit) +
            lockText(item.lockable && draft.locked),
      highRisk: item.risk === 'high',
    };
  });

  async function save(reason: string | undefined) {
    setSaving(true);
    setSaveError(undefined);
    try {
      const saved = await settingsClient.save(
        scope,
        toChanges(pending, drafts),
        reason,
      );
      setDrafts({});
      setReviewing(false);
      toast.success(
        'Đã lưu ' +
          saved.length +
          ' thay đổi. Service đọc lại cấu hình trong vài giây.',
      );
    } catch (cause) {
      setSaveError(settingsErrorMessage(cause));
    } finally {
      setSaving(false);
      await client.invalidateQueries({ queryKey: settingsKey(scope) });
    }
  }

  const value: Workspace = {
    scope,
    base,
    historyBase,
    title: scopeName ? title + ' · ' + scopeName : title,
    items: registry.data,
    error: registry.error,
    retry: () => void registry.refetch(),
    drafts,
    setDraft,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
      {pending.length > 0 && (
        <div className="save-bar" role="region" aria-label="Thay đổi chưa lưu">
          <p>
            <strong>{pending.length} thay đổi chưa lưu</strong>
            {invalid.length > 0 && (
              <span className="setting-error">
                {' '}
                · {invalid.length} ô chưa hợp lệ
              </span>
            )}
            <span className="save-bar-where">
              {' '}
              ở{' '}
              {[
                ...new Set(
                  pending.map(
                    (item) =>
                      categories.find(({ id }) => id === categoryOf(item))
                        ?.label ?? 'Khác',
                  ),
                ),
              ].join(', ')}
            </span>
          </p>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setDrafts({})}>
              Bỏ hết
            </Button>
            <Button
              disabled={invalid.length > 0}
              onClick={() => {
                setSaveError(undefined);
                setReviewing(true);
              }}
            >
              Xem khác biệt và lưu
            </Button>
          </div>
        </div>
      )}
      {reviewing && (
        <DiffDialog
          title={
            'Lưu ' +
            pending.length +
            ' thay đổi ở ' +
            title.toLowerCase() +
            (scopeName ? ' · ' + scopeName : '')
          }
          entries={entries}
          confirmLabel={'Lưu ' + pending.length + ' thay đổi'}
          saving={saving}
          error={saveError}
          onClose={() => setReviewing(false)}
          onConfirm={(reason) => void save(reason)}
        />
      )}
    </WorkspaceContext.Provider>
  );
}
