'use client';

import { CaretRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import type { RegistryItem } from '../api/settings-client';
import type { CategoryId } from '../model/catalog';
import {
  categories,
  categoryOf,
  findCategory,
  matchesQuery,
  otherCategory,
  sectionsOfCategory,
} from '../model/catalog';
import { differsFromDefault, isOverridden } from '../model/draft';
import { settingsErrorMessage } from '../model/errors';
import { SettingRow } from './setting-row';
import { useWorkspace } from './settings-workspace';

type Filter = 'all' | 'overridden' | 'nonDefault' | 'pending' | 'highRisk';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'overridden', label: 'Đã chỉnh ở cấp này' },
  { id: 'nonDefault', label: 'Khác mặc định' },
  { id: 'pending', label: 'Chưa lưu' },
  { id: 'highRisk', label: 'Rủi ro cao' },
];

function usableCategories(items: readonly RegistryItem[]) {
  const present = new Set(items.map(categoryOf));
  return [...categories, otherCategory].filter(({ id }) => present.has(id));
}

function WorkspaceGate({
  children,
}: {
  children: (items: RegistryItem[]) => React.ReactNode;
}) {
  const { items, error, retry } = useWorkspace();
  if (error && !items)
    return (
      <ErrorState
        title="Chưa tải được cài đặt"
        description={settingsErrorMessage(error)}
        action={
          <Button variant="secondary" onClick={retry}>
            Thử lại
          </Button>
        }
      />
    );
  if (!items)
    return (
      <div className="settings-loading" aria-busy="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 w-full" />
        ))}
      </div>
    );
  return <>{children(items)}</>;
}

/** Trang gốc: thẻ cho từng nhóm lớn, kèm ô tìm trên toàn bộ cài đặt. */
export function SettingsIndex({ description }: { description: string }) {
  const { title, historyBase } = useWorkspace();
  return (
    <>
      <header className="admin-page-head">
        <h1>{title}</h1>
        <p>{description}</p>
        <p className="admin-page-links">
          <ProgressLink className="inline-action" href={historyBase}>
            Lịch sử thay đổi
          </ProgressLink>
          <ProgressLink
            className="inline-action"
            href={historyBase.replace(/\/history$/u, '/transfer')}
          >
            Xuất và nhập tệp
          </ProgressLink>
        </p>
      </header>
      <WorkspaceGate>
        {(items) => <Browser items={items} category={undefined} />}
      </WorkspaceGate>
    </>
  );
}

export function SettingsCategory({ category }: { category: string }) {
  const { title } = useWorkspace();
  const known = findCategory(category);
  if (!known)
    return (
      <EmptyState
        title="Không có nhóm cài đặt này"
        description="Chọn một nhóm ở menu bên trái."
      />
    );
  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">{title}</p>
        <h1>{known.label}</h1>
        <p>{known.hint}</p>
      </header>
      <WorkspaceGate>
        {(items) => <Browser items={items} category={known.id} />}
      </WorkspaceGate>
    </>
  );
}

function Browser({
  items,
  category,
}: {
  items: RegistryItem[];
  category: CategoryId | undefined;
}) {
  const { base, drafts } = useWorkspace();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const deferredQuery = useDeferredValue(query);
  const searching = deferredQuery.trim() !== '' || filter !== 'all';

  const visible = useMemo(
    () =>
      items.filter((item) => {
        if (!searching && category && categoryOf(item) !== category)
          return false;
        if (!matchesQuery(item, deferredQuery)) return false;
        switch (filter) {
          case 'overridden':
            return isOverridden(item);
          case 'nonDefault':
            return differsFromDefault(item);
          case 'pending':
            return drafts[item.key] !== undefined;
          case 'highRisk':
            return item.risk === 'high';
          default:
            return true;
        }
      }),
    [items, category, deferredQuery, filter, searching, drafts],
  );
  const groups = usableCategories(items);

  return (
    <>
      <div className="settings-toolbar">
        <label className="settings-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <span className="sr-only">Tìm cài đặt</span>
          <input
            type="search"
            placeholder={
              'Tìm trong ' + items.length + ' cài đặt, ví dụ “mật khẩu”'
            }
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="chip-row" role="group" aria-label="Lọc cài đặt">
          {filters.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className="chip"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
              {id === 'pending' && Object.keys(drafts).length > 0
                ? ' (' + Object.keys(drafts).length + ')'
                : ''}
            </button>
          ))}
        </div>
      </div>
      {category && !searching && (
        <nav className="category-tabs" aria-label="Nhóm cài đặt">
          {groups.map(({ id, label }) => (
            <ProgressLink
              key={id}
              href={base + '/' + id}
              aria-current={id === category ? 'page' : undefined}
            >
              {label}
            </ProgressLink>
          ))}
        </nav>
      )}
      {!category && !searching ? (
        <CategoryCards items={items} />
      ) : visible.length === 0 ? (
        <EmptyState
          title="Không có cài đặt nào khớp"
          description={
            category && !searching
              ? 'Cấp này không có cài đặt nào trong nhóm này.'
              : 'Thử từ khoá khác hoặc bỏ bộ lọc.'
          }
        />
      ) : searching ? (
        groups.map(({ id, label }) => {
          const inGroup = visible.filter((item) => categoryOf(item) === id);
          if (!inGroup.length) return null;
          return (
            <div key={id} className="search-group">
              <h2 className="search-group-title">
                {label} <span>{inGroup.length}</span>
              </h2>
              <SectionList items={inGroup} category={id} />
            </div>
          );
        })
      ) : (
        <div className="settings-layout">
          <SectionList items={visible} category={category!} />
          <Toc items={visible} category={category!} />
        </div>
      )}
    </>
  );
}

function CategoryCards({ items }: { items: RegistryItem[] }) {
  const { base, drafts } = useWorkspace();
  return (
    <ul className="category-cards">
      {usableCategories(items).map(({ id, label, hint }) => {
        const inside = items.filter((item) => categoryOf(item) === id);
        const overridden = inside.filter(isOverridden).length;
        const pending = inside.filter((item) => drafts[item.key]).length;
        const toggles = inside.filter(
          (item) => item.layer === 'feature',
        ).length;
        return (
          <li key={id}>
            <ProgressLink href={base + '/' + id} className="category-card">
              <span className="category-card-title">
                {label} <CaretRightIcon size={18} aria-hidden="true" />
              </span>
              <span className="category-card-hint">{hint}</span>
              <span className="category-card-meta">
                {inside.length} cài đặt · {toggles} công tắc
                {overridden > 0 && ' · ' + overridden + ' đã chỉnh'}
                {pending > 0 && (
                  <span className="badge badge-warning">
                    {pending} chưa lưu
                  </span>
                )}
              </span>
            </ProgressLink>
          </li>
        );
      })}
    </ul>
  );
}

const anchor = (section: string, group: string) =>
  'section-' + section + (group ? '-' + group : '');

function SectionList({
  items,
  category,
}: {
  items: RegistryItem[];
  category: CategoryId;
}) {
  const { scope, drafts, setDraft, historyBase } = useWorkspace();
  const sections = sectionsOfCategory(items, category);
  return (
    <div className="settings-sections">
      {sections.map((section) => (
        <section
          key={section.id}
          className="settings-section"
          aria-labelledby={anchor(section.id, '')}
        >
          <h2 id={anchor(section.id, '')}>
            {section.label} <span>{section.count}</span>
          </h2>
          {section.groups.map((group) => (
            <div key={group.id} className="settings-group">
              {(section.groups.length > 1 || group.id !== '') && (
                <h3 id={anchor(section.id, group.id || 'general')}>
                  {group.label}
                </h3>
              )}
              <ul className="setting-rows">
                {group.items.map((item) => (
                  <SettingRow
                    key={item.key}
                    item={item}
                    draft={drafts[item.key]}
                    scope={scope}
                    historyHref={
                      historyBase + '?key=' + encodeURIComponent(item.key)
                    }
                    onDraft={setDraft}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Toc({
  items,
  category,
}: {
  items: RegistryItem[];
  category: CategoryId;
}) {
  const sections = sectionsOfCategory(items, category);
  return (
    <nav className="settings-toc" aria-label="Mục trong trang">
      <p>Trong trang này</p>
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a href={'#' + anchor(section.id, '')}>{section.label}</a>
            {section.groups.length > 1 && (
              <ul>
                {section.groups.map((group) => (
                  <li key={group.id}>
                    <a href={'#' + anchor(section.id, group.id || 'general')}>
                      {group.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
