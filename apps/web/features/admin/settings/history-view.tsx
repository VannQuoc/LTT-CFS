'use client';

import { ArrowRightIcon, ArrowUUpLeftIcon, XIcon } from '@phosphor-icons/react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { tokenSubject, useSession } from '@/features/auth';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { settingsClient } from '../api/runtime';
import type {
  HistoryItem,
  RegistryItem,
  SettingsScope,
} from '../api/settings-client';
import { categoryOf, findCategory } from '../model/catalog';
import { settingsErrorMessage } from '../model/errors';
import { describeValue } from '../model/schema';
import { DiffDialog } from './diff-dialog';
import { settingsKey } from './settings-workspace';

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function overrideText(item: HistoryItem, setting: RegistryItem | undefined) {
  if (!('value' in item.override)) return 'Bỏ ghi đè (dùng giá trị kế thừa)';
  return (
    describeValue(item.override.value, setting?.unit) +
    (item.override.locked ? ' · khoá cấp dưới' : '')
  );
}

/** Lịch sử thay đổi của một cấp; lọc theo khoá hoặc mục, quay lại một phiên bản. */
export function HistoryView({
  scope,
  title,
}: {
  scope: SettingsScope;
  title: string;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const key = params.get('key') ?? undefined;
  const section = params.get('section') ?? undefined;
  const session = useSession();
  const me = session ? tokenSubject(session.accessToken) : undefined;
  const client = useQueryClient();
  const [rollback, setRollback] = useState<HistoryItem>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const registry = useQuery({
    queryKey: settingsKey(scope),
    queryFn: ({ signal }) => settingsClient.registry(scope, signal),
    staleTime: 15_000,
  });
  const byKey = new Map((registry.data ?? []).map((item) => [item.key, item]));
  const sections = [
    ...new Map(
      (registry.data ?? []).map((item) => [item.section, item.sectionLabel]),
    ),
  ];

  const history = useInfiniteQuery({
    queryKey: ['admin-settings-history', ...settingsKey(scope), key, section],
    queryFn: ({ pageParam, signal }) =>
      settingsClient.history(scope, { key, section }, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const rows = history.data?.pages.flatMap((page) => page.items) ?? [];

  function setFilter(name: 'key' | 'section', value: string | undefined) {
    const next = new URLSearchParams(params);
    next.delete('key');
    if (value) next.set(name, value);
    else next.delete(name);
    router.replace(pathname + (next.size ? '?' + next : ''));
  }

  async function confirmRollback(reason: string | undefined) {
    if (!rollback) return;
    const setting = byKey.get(rollback.key);
    setSaving(true);
    setError(undefined);
    try {
      await settingsClient.save(
        scope,
        [
          {
            key: rollback.key,
            version: setting?.version ?? rollback.version,
            mutation: { action: 'rollback', version: rollback.version },
          },
        ],
        reason,
      );
      setRollback(undefined);
      toast.success(
        'Đã dùng lại giá trị của phiên bản #' + rollback.version + '.',
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: settingsKey(scope) }),
        client.invalidateQueries({ queryKey: ['admin-settings-history'] }),
      ]);
    } catch (cause) {
      setError(settingsErrorMessage(cause));
      await client.invalidateQueries({ queryKey: settingsKey(scope) });
    } finally {
      setSaving(false);
    }
  }

  const keyLabel = key ? (byKey.get(key)?.label ?? key) : undefined;

  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">{title}</p>
        <h1>Lịch sử thay đổi</h1>
        <p>
          Ai đổi gì, lúc nào, vì sao. Dùng lại giá trị cũ sẽ tạo phiên bản mới,
          lịch sử vẫn giữ nguyên.
        </p>
      </header>
      <div className="settings-toolbar">
        {keyLabel ? (
          <p className="filter-pill">
            Đang xem: <strong>{keyLabel}</strong>
            <button
              type="button"
              aria-label="Bỏ lọc theo cài đặt"
              onClick={() => setFilter('key', undefined)}
            >
              <XIcon size={14} aria-hidden="true" />
            </button>
          </p>
        ) : (
          <label className="settings-select">
            <span>Mục</span>
            <select
              className="setting-input"
              value={section ?? ''}
              onChange={(event) =>
                setFilter('section', event.target.value || undefined)
              }
            >
              <option value="">Tất cả mục</option>
              {sections.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {history.isError && !rows.length ? (
        <ErrorState
          title="Chưa tải được lịch sử"
          description={settingsErrorMessage(history.error)}
          action={
            <Button variant="secondary" onClick={() => void history.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : history.isPending ? (
        <div className="settings-loading">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Chưa có thay đổi nào"
          description="Khi có người đổi cài đặt ở cấp này, lần đổi sẽ hiện ở đây."
        />
      ) : (
        <ol className="history-list">
          {rows.map((row) => {
            const setting = byKey.get(row.key);
            const category = setting
              ? findCategory(categoryOf(setting))
              : undefined;
            return (
              <li key={row.key + row.version} className="history-row">
                <div className="history-main">
                  <p className="history-title">
                    {setting?.label ?? row.key}
                    <span className="history-version">#{row.version}</span>
                  </p>
                  <p className="diff-context">
                    {[category?.label, setting?.sectionLabel]
                      .filter(Boolean)
                      .join(' › ')}
                  </p>
                  <p className="diff-values">
                    <span className="diff-before">
                      {describeValue(row.oldValue, setting?.unit)}
                      {row.oldLocked ? ' · khoá cấp dưới' : ''}
                    </span>
                    <ArrowRightIcon size={14} aria-label="thành" />
                    <span className="diff-after">
                      {overrideText(row, setting)}
                    </span>
                  </p>
                  {row.reason && (
                    <p className="history-reason">“{row.reason}”</p>
                  )}
                </div>
                <div className="history-side">
                  <time dateTime={row.changedAt}>
                    {timeFormat.format(new Date(row.changedAt))}
                  </time>
                  <span>
                    {row.actorId === me
                      ? 'Bạn'
                      : 'Admin ' + row.actorId.slice(0, 8)}
                  </span>
                  {setting?.canEdit && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setError(undefined);
                        setRollback(row);
                      }}
                    >
                      <ArrowUUpLeftIcon size={16} aria-hidden="true" /> Dùng lại
                      giá trị này
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {history.hasNextPage && (
        <Button
          variant="secondary"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
        </Button>
      )}
      {rollback && (
        <DiffDialog
          title="Dùng lại giá trị của lần sửa này?"
          entries={[
            {
              key: rollback.key,
              label: byKey.get(rollback.key)?.label ?? rollback.key,
              context: 'Phiên bản #' + rollback.version,
              before: describeValue(
                byKey.get(rollback.key)?.effective,
                byKey.get(rollback.key)?.unit,
              ),
              after: overrideText(rollback, byKey.get(rollback.key)),
              highRisk: byKey.get(rollback.key)?.risk === 'high',
            },
          ]}
          confirmLabel="Dùng lại giá trị này"
          saving={saving}
          error={error}
          onClose={() => setRollback(undefined)}
          onConfirm={(reason) => void confirmRollback(reason)}
        />
      )}
    </>
  );
}
