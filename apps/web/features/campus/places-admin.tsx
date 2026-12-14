'use client';

import { CheckIcon, MapTrifoldIcon, XIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { campusClient, hasManagedFlag, useAdminAccess } from '@/features/auth';
import type {
  PendingContribution,
  SchoolMap,
  Viewport,
} from '@/shared/api/campus-client';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { priceRange } from './format';
import { basemapReady, CampusMap } from './map';
import { placesKey } from './place-list';

const contributionsKey = (schoolId: string) =>
  [...placesKey(schoolId), 'contributions'] as const;

/**
 * Màn quản lý quán của một trường: người có `MODERATE_PLACES` duyệt đề xuất thêm
 * hoặc sửa quán, người có `MANAGE_CAMPUS_DATA` đặt vùng nhìn mặc định của bản đồ.
 * Máy chủ vẫn kiểm quyền; giao diện chỉ ẩn phần không dùng được.
 */
export function CampusPlacesAdmin({ schoolId }: { schoolId: string }) {
  const { access, pending } = useAdminAccess();
  const school = access.campus.find(({ id }) => id === schoolId);
  const canReview =
    access.system || (!!school && hasManagedFlag(school, 'MODERATE_PLACES'));
  const canMap =
    access.system || (!!school && hasManagedFlag(school, 'MANAGE_CAMPUS_DATA'));
  const map = useQuery({
    queryKey: [...placesKey(schoolId), 'map'],
    queryFn: ({ signal }) => campusClient.map(schoolId, signal),
    staleTime: 10 * 60_000,
  });

  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">Trường</p>
        <h1>Quán và bản đồ</h1>
        <p>
          Đề xuất quán của học sinh chỉ hiện cho mọi người sau khi được duyệt.
          Nền bản đồ đặt ở Cài đặt → Tiện ích học đường → Nền bản đồ.
        </p>
      </header>
      {pending || map.isPending ? (
        <Skeleton className="h-80 w-full" />
      ) : map.isError ? (
        <ErrorState
          title="Chưa tải được dữ liệu bản đồ"
          description="Kiểm tra mạng hoặc thử lại sau."
          action={
            <Button variant="secondary" onClick={() => void map.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <>
          {canReview && (
            <ContributionQueue schoolId={schoolId} map={map.data} />
          )}
          {canMap && <ViewportEditor schoolId={schoolId} map={map.data} />}
          {!canReview && !canMap && (
            <EmptyState
              icon={<MapTrifoldIcon size={28} aria-hidden="true" />}
              title="Bạn chưa có quyền ở mục này"
              description="Cần quyền duyệt quán hoặc quản lý dữ liệu Campus của trường."
            />
          )}
        </>
      )}
    </>
  );
}

function ContributionQueue({
  schoolId,
  map,
}: {
  schoolId: string;
  map: SchoolMap;
}) {
  const client = useQueryClient();
  const queue = useQuery({
    queryKey: contributionsKey(schoolId),
    queryFn: ({ signal }) =>
      campusClient.contributions(schoolId, undefined, signal),
  });
  const decide = useMutation({
    mutationFn: ({
      id,
      outcome,
    }: {
      id: string;
      outcome: 'approved' | 'rejected';
    }) => campusClient.decideContribution(schoolId, id, outcome),
    onSuccess: async (_result, { outcome }) => {
      toast.success(
        outcome === 'approved'
          ? 'Đã duyệt. Quán hiện cho mọi người và người đề xuất nhận thông báo.'
          : 'Đã từ chối đề xuất.',
      );
      await client.invalidateQueries({ queryKey: placesKey(schoolId) });
    },
    onError: () => toast.error('Chưa lưu được quyết định. Thử lại nhé.'),
  });
  const categories = new Map(map.categories.map((c) => [c.id, c.name]));

  return (
    <section aria-labelledby="contributions-title" className="admin-section">
      <h2 id="contributions-title" className="admin-section-title">
        Đề xuất chờ duyệt
      </h2>
      {queue.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : queue.isError ? (
        <ErrorState
          title="Chưa tải được đề xuất"
          description="Có thể bạn chưa có quyền duyệt quán ở trường này."
          action={
            <Button variant="secondary" onClick={() => void queue.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : queue.data.length === 0 ? (
        <EmptyState
          icon={<CheckIcon size={28} aria-hidden="true" />}
          title="Không còn đề xuất nào"
          description="Đề xuất mới của học sinh sẽ hiện ở đây."
        />
      ) : (
        <ul className="row-list">
          {queue.data.map((row) => (
            <li key={row.id}>
              <ContributionCard
                row={row}
                map={map}
                category={categories.get(row.draft.categoryId)}
                busy={decide.isPending && decide.variables?.id === row.id}
                onDecide={(outcome) => decide.mutate({ id: row.id, outcome })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ContributionCard({
  row,
  map,
  category,
  busy,
  onDecide,
}: {
  row: PendingContribution;
  map: SchoolMap;
  category?: string;
  busy: boolean;
  onDecide: (outcome: 'approved' | 'rejected') => void;
}) {
  const { draft } = row;
  const where =
    draft.location.lat.toFixed(6) + ', ' + draft.location.lng.toFixed(6);
  return (
    <article className="detail-card" aria-label={'Đề xuất ' + draft.name}>
      <p className="page-hint">
        {row.placeId ? 'Đề xuất sửa quán đã có' : 'Đề xuất thêm quán mới'}
      </p>
      <h3 className="detail-name">{draft.name}</h3>
      <p className="page-hint">
        {[category, priceRange(draft.priceMin, draft.priceMax), draft.hours]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {basemapReady(map.basemap) ? (
        <CampusMap
          basemap={map.basemap}
          viewport={map.viewport}
          label={'Vị trí đề xuất của ' + draft.name}
          className="is-compact"
          places={[{ id: row.id, name: draft.name, location: draft.location }]}
          selectedId={row.id}
          focus={draft.location}
        />
      ) : null}
      <p className="page-hint">
        Toạ độ {where}
        {draft.mediaIds.length > 0 && ' · ' + draft.mediaIds.length + ' ảnh'}
      </p>
      <div className="detail-actions">
        <Button
          size="sm"
          pending={busy}
          icon={<CheckIcon size={16} aria-hidden="true" />}
          onClick={() => onDecide('approved')}
        >
          Duyệt
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={() => onDecide('rejected')}
        >
          Từ chối
        </Button>
      </div>
    </article>
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

function ViewportEditor({
  schoolId,
  map,
}: {
  schoolId: string;
  map: SchoolMap;
}) {
  const client = useQueryClient();
  const [view, setView] = useState<Viewport | null>(map.viewport);
  const save = useMutation({
    mutationFn: (value: Viewport) => campusClient.setViewport(schoolId, value),
    onSuccess: async () => {
      toast.success('Đã lưu vùng nhìn mặc định của bản đồ.');
      await client.invalidateQueries({ queryKey: placesKey(schoolId) });
    },
    onError: () => toast.error('Chưa lưu được vùng nhìn. Thử lại nhé.'),
  });
  const basemap = map.basemap;
  const ready = basemapReady(basemap);

  return (
    <section aria-labelledby="viewport-title" className="admin-section">
      <h2 id="viewport-title" className="admin-section-title">
        Vùng nhìn mặc định
      </h2>
      <p className="setting-description">
        Khung bản đồ học sinh thấy đầu tiên khi mở trang quán ăn.
        {ready
          ? ' Kéo và zoom bản đồ tới khung bạn muốn rồi bấm lưu.'
          : ' Chưa có nền bản đồ, nên nhập toạ độ bốn cạnh bằng tay.'}
      </p>
      {ready ? (
        <CampusMap
          basemap={basemap}
          viewport={map.viewport}
          label="Bản đồ để chọn vùng nhìn mặc định"
          onViewChange={(next) =>
            setView({
              west: round(next.west),
              south: round(next.south),
              east: round(next.east),
              north: round(next.north),
            })
          }
        />
      ) : (
        <ViewportFields value={view} onChange={setView} />
      )}
      {view && (
        <p className="page-hint">
          Tây {view.west}, nam {view.south}, đông {view.east}, bắc {view.north}
        </p>
      )}
      <Button
        disabled={!view}
        pending={save.isPending}
        onClick={() => view && save.mutate(view)}
      >
        Lưu vùng nhìn
      </Button>
    </section>
  );
}

const sides = [
  ['west', 'Tây (kinh độ nhỏ nhất)'],
  ['south', 'Nam (vĩ độ nhỏ nhất)'],
  ['east', 'Đông (kinh độ lớn nhất)'],
  ['north', 'Bắc (vĩ độ lớn nhất)'],
] as const;

function ViewportFields({
  value,
  onChange,
}: {
  value: Viewport | null;
  onChange: (value: Viewport | null) => void;
}) {
  const [text, setText] = useState(() =>
    Object.fromEntries(
      sides.map(([key]) => [key, value ? String(value[key]) : '']),
    ),
  );
  function update(key: string, next: string) {
    const all = { ...text, [key]: next };
    setText(all);
    const numbers = sides.map(([side]) => Number(all[side]));
    const [west, south, east, north] = numbers as [
      number,
      number,
      number,
      number,
    ];
    const valid =
      sides.every(([side]) => all[side]?.trim()) &&
      numbers.every(Number.isFinite) &&
      west < east &&
      south < north;
    onChange(valid ? { west, south, east, north } : null);
  }
  return (
    <div className="field-pair">
      {sides.map(([key, label]) => (
        <label key={key} className="field">
          <span className="field-label">{label}</span>
          <input
            className="field-input"
            inputMode="decimal"
            value={text[key]}
            onChange={(event) => update(key, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
