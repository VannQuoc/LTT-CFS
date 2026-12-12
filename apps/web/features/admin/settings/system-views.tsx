'use client';

import {
  CheckCircleIcon,
  DownloadSimpleIcon,
  HourglassIcon,
  SirenIcon,
  UploadSimpleIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { settingsClient } from '../api/runtime';
import type {
  ImportPreview,
  RegistryItem,
  SettingsScope,
  SettingsStatus,
} from '../api/settings-client';
import {
  categoryOf,
  findCategory,
  isEmergency,
  serviceLabels,
} from '../model/catalog';
import { settingsErrorMessage } from '../model/errors';
import { describeValue } from '../model/schema';
import { DiffDialog } from './diff-dialog';
import { Switch } from './setting-field';
import { settingsKey } from './settings-workspace';

const platform: SettingsScope = { kind: 'platform' };
const environmentLabels = {
  production: 'Production',
  staging: 'Staging',
  drill: 'Diễn tập',
  dev: 'Máy phát triển',
};
const providerLabels: Record<string, string> = {
  email: 'Email',
  turnstile: 'Turnstile',
  r2: 'Lưu trữ ảnh',
  push: 'Push',
};

function usePlatformRegistry() {
  return useQuery({
    queryKey: settingsKey(platform),
    queryFn: ({ signal }) => settingsClient.registry(platform, signal),
    staleTime: 15_000,
  });
}

function useStatus() {
  return useQuery({
    queryKey: ['admin-settings-status'],
    queryFn: ({ signal }) => settingsClient.status(signal),
    refetchInterval: 30_000,
  });
}

/** Khoá có ghi đè mà một bản service đọc nhưng chưa báo đã áp dụng đúng phiên bản. */
export function pendingFor(
  instance: SettingsStatus['instances'][number],
  items: readonly RegistryItem[],
) {
  return items.filter(
    (item) =>
      item.version > 0 &&
      item.readers.includes(instance.service) &&
      (instance.applied[item.key] ?? 0) < item.version,
  );
}

export function appliedSummary(
  status: SettingsStatus | undefined,
  items: readonly RegistryItem[] | undefined,
) {
  if (!status || !items) return undefined;
  const waiting = status.instances.filter(
    (instance) => pendingFor(instance, items).length > 0,
  );
  return {
    ready: status.instances.length - waiting.length,
    total: status.instances.length,
    waiting,
  };
}

/** Công tắc khẩn cấp: luôn ở đầu trang tổng quan, luôn hỏi lại và bắt nhập lý do. */
export function EmergencyPanel() {
  const registry = usePlatformRegistry();
  const client = useQueryClient();
  const [target, setTarget] = useState<{
    item: RegistryItem;
    value: boolean;
  }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const switches = (registry.data ?? []).filter(isEmergency);
  if (registry.isError)
    return (
      <section className="emergency-panel" aria-labelledby="emergency-title">
        <h2 id="emergency-title">
          <SirenIcon size={20} aria-hidden="true" /> Công tắc khẩn cấp
        </h2>
        <p className="setting-error">{settingsErrorMessage(registry.error)}</p>
      </section>
    );

  async function confirm(reason: string | undefined) {
    if (!target) return;
    setSaving(true);
    setError(undefined);
    try {
      await settingsClient.save(
        platform,
        [
          {
            key: target.item.key,
            version: target.item.version,
            mutation: {
              action: 'set',
              value: target.value,
              locked: target.item.lockable ? true : undefined,
            },
          },
        ],
        reason,
      );
      toast.success(
        target.item.label + ': ' + (target.value ? 'đã bật' : 'đã tắt') + '.',
      );
      setTarget(undefined);
    } catch (cause) {
      setError(settingsErrorMessage(cause));
    } finally {
      setSaving(false);
      await client.invalidateQueries({ queryKey: settingsKey(platform) });
    }
  }

  return (
    <section className="emergency-panel" aria-labelledby="emergency-title">
      <h2 id="emergency-title">
        <SirenIcon size={20} aria-hidden="true" /> Công tắc khẩn cấp
      </h2>
      <p className="emergency-hint">
        Dùng khi sự cố hoặc bảo trì. Mỗi lần bật, tắt đều hỏi lại và ghi lý do
        vào lịch sử.
      </p>
      {registry.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <ul className="emergency-list">
          {switches.map((item) => {
            const on = item.effective === true;
            // "Chỉ đọc" bật là trạng thái khẩn cấp; các công tắc "cho phép" tắt mới là khẩn cấp.
            const alarm = item.default === false ? on : !on;
            return (
              <li key={item.key} data-alarm={alarm ? true : undefined}>
                <div>
                  <p className="emergency-label">{item.label}</p>
                  <p className="emergency-description">{item.description}</p>
                  {item.lockedBy && item.source === 'environment' && (
                    <p className="emergency-description">
                      Môi trường này đang ép giá trị.
                    </p>
                  )}
                </div>
                <Switch
                  checked={on}
                  disabled={!item.canEdit}
                  label={item.label}
                  onChange={(value) => {
                    setError(undefined);
                    setTarget({ item, value });
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      {target && (
        <DiffDialog
          title={
            (target.value ? 'Bật ' : 'Tắt ') +
            target.item.label.toLowerCase() +
            '?'
          }
          entries={[
            {
              key: target.item.key,
              label: target.item.label,
              context: target.item.description,
              before: describeValue(target.item.effective),
              after: describeValue(target.value),
              highRisk: true,
            },
          ]}
          confirmLabel={target.value ? 'Bật ngay' : 'Tắt ngay'}
          saving={saving}
          error={error}
          onClose={() => setTarget(undefined)}
          onConfirm={(reason) => void confirm(reason)}
        />
      )}
    </section>
  );
}

/** Dòng tóm tắt "Đã áp dụng cấu hình ở x/y service" cho trang tổng quan. */
export function AppliedSummary() {
  const status = useStatus();
  const registry = usePlatformRegistry();
  const summary = appliedSummary(status.data, registry.data);
  if (status.isError)
    return (
      <p className="setting-error">{settingsErrorMessage(status.error)}</p>
    );
  if (!summary) return <Skeleton className="h-6 w-64" />;
  return (
    <p className={summary.waiting.length ? 'setting-warning' : 'status-ok'}>
      {summary.waiting.length ? (
        <HourglassIcon size={16} aria-hidden="true" />
      ) : (
        <CheckCircleIcon size={16} aria-hidden="true" />
      )}{' '}
      Đã áp dụng cấu hình ở {summary.ready}/{summary.total} bản service
      {summary.waiting.length > 0 &&
        ' · đang chờ ' +
          summary.waiting
            .map(
              (instance) => serviceLabels[instance.service] ?? instance.service,
            )
            .join(', ')}
      {' · '}
      {environmentLabels[status.data!.environment]}
    </p>
  );
}

export function StatusView() {
  const status = useStatus();
  const registry = usePlatformRegistry();
  return (
    <>
      <header className="admin-page-head">
        <h1>Tình trạng hệ thống</h1>
        <p>
          Phiên bản từng service, cấu hình đã áp dụng và nhà cung cấp đã cấu
          hình. Tự làm mới mỗi 30 giây. Không bao giờ hiện giá trị biến môi
          trường.
        </p>
      </header>
      {status.isError ? (
        <ErrorState
          title="Chưa tải được tình trạng"
          description={settingsErrorMessage(status.error)}
          action={
            <Button variant="secondary" onClick={() => void status.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : !status.data ? (
        <Skeleton className="h-48 w-full" />
      ) : status.data.instances.length === 0 ? (
        <EmptyState
          title="Chưa có service nào báo tình trạng"
          description="Service sẽ hiện ở đây sau nhịp heartbeat đầu tiên."
        />
      ) : (
        <>
          <AppliedSummary />
          <div
            className="status-table"
            role="table"
            aria-label="Các bản service"
          >
            <div role="row" className="status-row status-head">
              <span role="columnheader">Service</span>
              <span role="columnheader">Phiên bản</span>
              <span role="columnheader">Cấu hình</span>
              <span role="columnheader">Nhà cung cấp</span>
            </div>
            {status.data.instances.map((instance) => {
              const pending = registry.data
                ? pendingFor(instance, registry.data)
                : [];
              return (
                <div role="row" className="status-row" key={instance.instance}>
                  <span role="cell">
                    <strong>
                      {serviceLabels[instance.service] ?? instance.service}
                    </strong>
                    <code className="setting-key">{instance.instance}</code>
                  </span>
                  <span role="cell">
                    <code>{instance.version}</code>
                  </span>
                  <span role="cell">
                    {pending.length ? (
                      <span className="badge badge-warning">
                        Chờ áp dụng {pending.length} khoá
                      </span>
                    ) : (
                      <span className="badge badge-success">Đã áp dụng</span>
                    )}
                  </span>
                  <span role="cell" className="status-providers">
                    {Object.entries(instance.providers).length === 0
                      ? '—'
                      : Object.entries(instance.providers).map(
                          ([name, ready]) => (
                            <span
                              key={name}
                              className={
                                'badge ' +
                                (ready ? 'badge-success' : 'badge-danger')
                              }
                            >
                              {ready ? (
                                <CheckCircleIcon size={12} aria-hidden="true" />
                              ) : (
                                <XCircleIcon size={12} aria-hidden="true" />
                              )}{' '}
                              {providerLabels[name] ?? name}
                              {ready ? '' : ': chưa cấu hình'}
                            </span>
                          ),
                        )}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

/** Tải YAML hiện tại; nhập tệp → bảng khác biệt → áp dụng cả lô hoặc không gì cả. */
export function TransferView({
  scope,
  title,
}: {
  scope: SettingsScope;
  title: string;
}) {
  const client = useQueryClient();
  const registry = useQuery({
    queryKey: settingsKey(scope),
    queryFn: ({ signal }) => settingsClient.registry(scope, signal),
    staleTime: 15_000,
  });
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const byKey = new Map((registry.data ?? []).map((item) => [item.key, item]));

  async function download() {
    setBusy(true);
    try {
      const yaml = await settingsClient.exportYaml();
      const url = URL.createObjectURL(
        new Blob([yaml], { type: 'application/yaml' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download =
        'ltt-settings-' + new Date().toISOString().slice(0, 10) + '.yaml';
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      toast.error(settingsErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function upload(input: File) {
    setBusy(true);
    setError(undefined);
    try {
      const result = await settingsClient.importPreview(
        scope,
        await input.text(),
      );
      if (!result.diff.length)
        toast.info('Tệp không có gì khác với cài đặt hiện tại.');
      else setPreview(result);
    } catch (cause) {
      toast.error(settingsErrorMessage(cause));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }

  async function apply(reason: string | undefined) {
    if (!preview) return;
    setBusy(true);
    setError(undefined);
    try {
      const items = await settingsClient.importConfirm(
        scope,
        preview.jobId,
        reason,
      );
      toast.success('Đã áp dụng ' + items.length + ' cài đặt từ tệp.');
      setPreview(undefined);
      await client.invalidateQueries({ queryKey: settingsKey(scope) });
    } catch (cause) {
      setError(settingsErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">{title}</p>
        <h1>Xuất và nhập cài đặt</h1>
        <p>
          Tệp YAML chỉ chứa những giá trị đã chỉnh khác mặc định và trạng thái
          khoá. Nhập tệp luôn hiện bảng khác biệt trước; áp dụng là áp dụng tất
          cả hoặc không gì cả.
        </p>
      </header>
      <div className="transfer-grid">
        {scope.kind === 'platform' && (
          <div className="transfer-card">
            <DownloadSimpleIcon size={24} aria-hidden="true" />
            <h2>Tải về cấu hình hiện tại</h2>
            <p>
              Dùng để sao lưu, so sánh giữa production và staging, hoặc chép
              sang máy khác.
            </p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void download()}
            >
              Tải tệp YAML
            </Button>
          </div>
        )}
        <div className="transfer-card">
          <UploadSimpleIcon size={24} aria-hidden="true" />
          <h2>Nhập từ tệp</h2>
          <p>
            Chọn tệp YAML định dạng 1. Khoá vắng mặt trong tệp giữ nguyên giá
            trị.
          </p>
          <input
            ref={file}
            type="file"
            accept=".yaml,.yml,application/yaml,text/yaml"
            className="sr-only"
            id="settings-import"
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) void upload(chosen);
            }}
          />
          <Button disabled={busy} onClick={() => file.current?.click()}>
            Chọn tệp
          </Button>
        </div>
      </div>
      {preview && (
        <DiffDialog
          title={'Áp dụng ' + preview.diff.length + ' thay đổi từ tệp?'}
          entries={preview.diff.map((entry) => {
            const item = byKey.get(entry.key);
            return {
              key: entry.key,
              label: item?.label ?? entry.key,
              context: item
                ? [
                    findCategory(categoryOf(item))?.label,
                    item.sectionLabel,
                  ].join(' › ')
                : entry.key,
              before:
                'value' in entry.before
                  ? describeValue(entry.before.value, item?.unit) +
                    (entry.before.locked ? ' · khoá cấp dưới' : '')
                  : 'Chưa chỉnh (' +
                    describeValue(item?.effective, item?.unit) +
                    ')',
              after:
                describeValue(entry.after.value, item?.unit) +
                (entry.after.locked ? ' · khoá cấp dưới' : ''),
              highRisk: item?.risk === 'high',
            };
          })}
          confirmLabel="Áp dụng tất cả"
          saving={busy}
          error={error}
          onClose={() => setPreview(undefined)}
          onConfirm={(reason) => void apply(reason)}
        />
      )}
    </>
  );
}
