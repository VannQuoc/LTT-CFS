'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { userSettingsClient } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { isLocked } from '@/shared/api/user-settings-client';
import type { UserPreferences } from '@/shared/api/user-settings-client';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { fieldValue, notificationPage, privacyPage } from './catalog';
import type {
  ChoiceField,
  HoursField,
  PreferenceField,
  PreferencePage,
  QuietHours,
} from './catalog';

export const userPreferencesKey = ['user-preferences'] as const;

/**
 * Lưu một khoá ngay khi đổi. Gửi cả bộ ghi đè hiện có (PUT thay toàn bộ); bản
 * vừa bị đổi ở thiết bị khác (409) thì đọc lại rồi gửi lại đúng một lần.
 */
function useSavePreference() {
  const client = useQueryClient();
  const [saving, setSaving] = useState<string>();

  async function save(key: string, value: unknown) {
    const before = client.getQueryData<UserPreferences>(userPreferencesKey);
    if (!before) return;
    setSaving(key);
    client.setQueryData<UserPreferences>(userPreferencesKey, {
      ...before,
      effective: { ...before.effective, [key]: value },
    });
    const put = (base: UserPreferences) =>
      userSettingsClient.put(base.version, { ...base.values, [key]: value });
    try {
      let next: UserPreferences;
      try {
        next = await put(before);
      } catch (cause) {
        if (!(cause instanceof P1Error) || cause.status !== 409) throw cause;
        next = await put(await userSettingsClient.get());
      }
      client.setQueryData(userPreferencesKey, next);
      toast('Đã lưu.');
    } catch {
      client.setQueryData(userPreferencesKey, before);
      void client.invalidateQueries({ queryKey: userPreferencesKey });
      toast.error('Chưa lưu được, bạn thử lại nhé.');
    } finally {
      setSaving(undefined);
    }
  }

  return { save, saving };
}

function Switch({
  field,
  checked,
  disabled,
  onChange,
}: {
  field: PreferenceField;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="pref-row">
      <label htmlFor={id} className="pref-label">
        {field.label}
        {field.hint && <span className="pref-hint">{field.hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        className="pref-switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span aria-hidden="true" />
      </button>
    </div>
  );
}

function Choice({
  field,
  value,
  disabled,
  onChange,
}: {
  field: ChoiceField;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="pref-choice" disabled={disabled}>
      <legend className="pref-label">
        {field.label}
        {field.hint && <span className="pref-hint">{field.hint}</span>}
      </legend>
      {field.options.map((option) => (
        <label key={option.value} className="pref-option">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

const hours = Array.from({ length: 24 }, (_, hour) => hour);

function Hours({
  field,
  value,
  disabled,
  onChange,
}: {
  field: HoursField;
  value: QuietHours;
  disabled: boolean;
  onChange: (value: QuietHours) => void;
}) {
  const id = useId();
  const select = (part: keyof QuietHours, label: string) => (
    <label className="pref-hour">
      <span>{label}</span>
      <select
        className="pref-select"
        value={value[part]}
        disabled={disabled}
        aria-describedby={field.hint ? id : undefined}
        onChange={(event) =>
          onChange({ ...value, [part]: Number(event.target.value) })
        }
      >
        {hours.map((hour) => (
          <option key={hour} value={hour}>
            {String(hour).padStart(2, '0')}:00
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className="pref-choice" disabled={disabled}>
      <legend className="pref-label">{field.label}</legend>
      <div className="pref-hours">
        {select('start', 'Từ')}
        {select('end', 'Đến')}
      </div>
      {field.hint && (
        <p id={id} className="pref-hint">
          {field.hint}
        </p>
      )}
    </fieldset>
  );
}

function Field({
  field,
  data,
  saving,
  onSave,
}: {
  field: PreferenceField;
  data: UserPreferences;
  saving: boolean;
  onSave: (value: unknown) => void;
}) {
  const value = fieldValue(field, data.effective);
  if (value === undefined) return null;
  const locked = isLocked(data, field.key);
  const disabled = locked || saving;
  const control =
    field.kind === 'switch' ? (
      <Switch
        field={field}
        checked={value as boolean}
        disabled={disabled}
        onChange={onSave}
      />
    ) : field.kind === 'hours' ? (
      <Hours
        field={field}
        value={value as QuietHours}
        disabled={disabled}
        onChange={onSave}
      />
    ) : (
      <Choice
        field={field}
        value={value as string}
        disabled={disabled}
        onChange={onSave}
      />
    );
  return (
    <li className="pref-item" aria-busy={saving || undefined}>
      {control}
      {locked && (
        <p className="pref-hint">
          Trường hoặc quản trị viên đã cố định mục này.
        </p>
      )}
    </li>
  );
}

function BackBar({ title, id }: { title: string; id: string }) {
  const router = useRouter();
  return (
    <div className="page-bar">
      <button
        type="button"
        className="icon-control"
        aria-label="Quay lại"
        onClick={() =>
          window.history.length > 1 ? router.back() : router.push('/me')
        }
      >
        <ArrowLeftIcon size={22} aria-hidden="true" />
      </button>
      <h1 id={id} className="page-bar-title">
        {title}
      </h1>
    </div>
  );
}

const pages: Record<'notifications' | 'privacy', PreferencePage> = {
  notifications: notificationPage,
  privacy: privacyPage,
};

/** Một nhóm cài đặt kiểu Facebook: tiêu đề, các mục, đổi là lưu ngay. */
export function PreferencePageView({ group }: { group: keyof typeof pages }) {
  const page = pages[group];
  const titleId = useId();
  const query = useQuery({
    queryKey: userPreferencesKey,
    queryFn: ({ signal }) => userSettingsClient.get(signal),
  });
  const { save, saving } = useSavePreference();
  const data = query.data;
  const sections = data
    ? page.sections
        .map((section) => ({
          ...section,
          fields: section.fields.filter(
            (field) => fieldValue(field, data.effective) !== undefined,
          ),
        }))
        .filter((section) => section.fields.length > 0)
    : [];

  return (
    <main className="page" aria-labelledby={titleId}>
      <BackBar title={page.title} id={titleId} />
      <p className="page-hint">{page.intro}</p>
      {query.isPending ? (
        <div className="pref-section" aria-busy="true">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : query.isError || !data ? (
        <ErrorState
          title="Chưa tải được cài đặt"
          description="Kiểm tra kết nối rồi thử lại nhé."
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : sections.length === 0 ? (
        <EmptyState
          title="Mục này chưa mở"
          description="Các tuỳ chọn ở đây sẽ hiện khi máy chủ bật tính năng."
        />
      ) : (
        sections.map((section) => (
          <section key={section.title} className="pref-section">
            <h2 className="section-title">{section.title}</h2>
            {section.hint && <p className="pref-hint">{section.hint}</p>}
            <ul className="menu-group">
              {section.fields.map((field) => (
                <Field
                  key={field.key}
                  field={field}
                  data={data}
                  saving={saving === field.key}
                  onSave={(value) => void save(field.key, value)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
