'use client';

import {
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  LockSimpleIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import { memo } from 'react';
import { ProgressLink } from '@/shared/ui/progress-link';
import type { RegistryItem, SettingsScope } from '../api/settings-client';
import { scopeLabels, serviceLabels } from '../model/catalog';
import type { Draft } from '../model/draft';
import {
  draftError,
  isOverridden,
  shownLocked,
  shownValue,
} from '../model/draft';
import { describeValue, fieldKind, sameValue } from '../model/schema';
import { SettingField } from './setting-field';

export const SettingRow = memo(function SettingRow({
  item,
  draft,
  scope,
  historyHref,
  onDraft,
}: {
  item: RegistryItem;
  draft: Draft | undefined;
  scope: SettingsScope;
  historyHref: string;
  onDraft: (item: RegistryItem, draft: Draft | undefined) => void;
}) {
  const value = shownValue(item, draft);
  const locked = shownLocked(item, draft);
  const error = draftError(item, draft);
  const overridden = draft ? draft.kind === 'set' : isOverridden(item);
  const disabled = !item.canEdit;
  const scopeName = { platform: 'hệ thống', school: 'trường', group: 'nhóm' }[
    scope.kind
  ];
  const inherits = scope.kind !== 'platform';
  const labelId = 'setting-' + item.key.replaceAll('.', '-');
  const changedFromDefault = !sameValue(value, item.default);
  // Khoá chỉ có nghĩa khi khoá này còn được đặt ở cấp thấp hơn cấp đang sửa.
  const lower = {
    platform: ['school', 'group', 'user'],
    school: ['group', 'user'],
    group: ['user'],
  }[scope.kind];
  const canLock =
    item.lockable &&
    item.canEdit &&
    item.scopes.some((name) => lower.includes(name));

  function set(next: unknown, nextLocked = locked) {
    onDraft(item, { kind: 'set', value: next, locked: nextLocked });
  }

  return (
    <li
      className="setting-row"
      data-pending={draft ? true : undefined}
      data-invalid={error ? true : undefined}
      id={labelId}
    >
      <div className="setting-head">
        <div className="setting-title">
          <h4 id={labelId + '-label'}>{item.label}</h4>
          <div className="setting-badges">
            {draft && <span className="badge badge-warning">Chưa lưu</span>}
            {item.risk === 'high' && (
              <span className="badge badge-danger">Rủi ro cao</span>
            )}
            {item.apply === 'restart' && (
              <span className="badge">Cần khởi động lại</span>
            )}
            {!draft && overridden && (
              <span className="badge badge-accent">
                Đã chỉnh ở cấp {scopeName}
              </span>
            )}
            {!draft &&
              !overridden &&
              item.source !== 'default' &&
              item.source in scopeLabels && (
                <span className="badge">
                  Theo{' '}
                  {scopeLabels[
                    item.source as keyof typeof scopeLabels
                  ].toLowerCase()}
                </span>
              )}
            {item.lockedBy && (
              <span className="badge">
                <LockSimpleIcon size={12} aria-hidden="true" />{' '}
                {item.source === 'environment'
                  ? 'Môi trường đang ép giá trị'
                  : 'Cấp ' +
                    scopeLabels[item.lockedBy].toLowerCase() +
                    ' đã khoá'}
              </span>
            )}
          </div>
        </div>
        <div
          className="setting-control"
          data-wide={
            ['record', 'objectList'].includes(fieldKind(item.schema).kind)
              ? true
              : undefined
          }
        >
          <SettingField
            schema={item.schema}
            value={value}
            unit={item.unit}
            disabled={disabled}
            label={item.label}
            onChange={(next) => set(next)}
          />
        </div>
      </div>
      <p className="setting-description">{item.description}</p>
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
      {item.offWarning &&
        item.recommended !== undefined &&
        !sameValue(value, item.recommended) && (
          <p className="setting-warning">
            <WarningIcon size={16} aria-hidden="true" /> {item.offWarning}
          </p>
        )}
      {item.missingRequirements.length > 0 && (
        <p className="setting-warning">
          <WarningIcon size={16} aria-hidden="true" /> Chưa đủ điều kiện:{' '}
          {item.missingRequirements.join(', ')}.
        </p>
      )}
      <div className="setting-meta">
        <span>
          Mặc định: <strong>{describeValue(item.default, item.unit)}</strong>
          {changedFromDefault && ' (đang khác)'}
        </span>
        <span>
          {item.apply === 'live' ? 'Áp dụng ngay' : 'Áp dụng khi khởi động lại'}
        </span>
        {item.readers.length > 0 && (
          <span>
            Dùng bởi:{' '}
            {item.readers
              .map((reader) => serviceLabels[reader] ?? reader)
              .join(', ')}
          </span>
        )}
        <code className="setting-key">{item.key}</code>
        <span className="setting-actions">
          {canLock && (
            <label className="setting-check">
              <input
                type="checkbox"
                checked={locked}
                onChange={(event) => set(value, event.target.checked)}
              />
              Khoá, cấp dưới không đổi được
            </label>
          )}
          {item.canEdit && (overridden || draft) && (
            <button
              type="button"
              className="inline-action"
              onClick={() =>
                onDraft(
                  item,
                  isOverridden(item) ? { kind: 'reset' } : undefined,
                )
              }
            >
              <ArrowCounterClockwiseIcon size={16} aria-hidden="true" />{' '}
              {draft && !isOverridden(item)
                ? 'Bỏ thay đổi'
                : inherits
                  ? 'Bỏ ghi đè, dùng giá trị kế thừa'
                  : 'Về mặc định'}
            </button>
          )}
          {item.canEdit &&
            !overridden &&
            !draft &&
            changedFromDefault &&
            !inherits && (
              <button
                type="button"
                className="inline-action"
                onClick={() => set(item.default)}
              >
                <ArrowCounterClockwiseIcon size={16} aria-hidden="true" /> Đặt
                về mặc định
              </button>
            )}
          <ProgressLink className="inline-action" href={historyHref}>
            <ClockCounterClockwiseIcon size={16} aria-hidden="true" /> Lịch sử
          </ProgressLink>
        </span>
      </div>
    </li>
  );
});
