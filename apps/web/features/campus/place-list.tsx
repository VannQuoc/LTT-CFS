'use client';

import {
  CaretRightIcon,
  ForkKnifeIcon,
  NavigationArrowIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { campusClient } from '@/features/auth';
import type { GeoPoint, Place, PlaceSearch } from '@/shared/api/campus-client';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import {
  distanceLabel,
  distanceMeters,
  formatScore,
  openNow,
  priceRange,
} from './format';
import { basemapReady, CampusMap } from './map';
import { BackBar, CampusError, SchoolGate } from './use-school';

export const placesKey = (schoolId: string) =>
  ['campus', schoolId, 'places'] as const;

/** Bán kính "Gần tôi"; nhỏ hơn `campus.api.limits.radiusMeters` mặc định. */
const nearMeters = 1500;
const budgets = [
  { label: 'Dưới 20k', max: 20_000 },
  { label: 'Dưới 35k', max: 35_000 },
];

/**
 * Quán quanh trường dạng danh sách có lọc (Plan 2 §8.7). Khi admin đã cấu hình nền
 * bản đồ tự host (`campus.map.basemap`) thì có thêm chế độ bản đồ dùng chung bộ lọc;
 * danh sách vẫn là đường chính trên điện thoại.
 */
export function PlaceList() {
  return (
    <main className="page" aria-labelledby="food-title">
      <BackBar
        title="Ăn gì quanh trường"
        titleId="food-title"
        fallback="/explore"
        action={
          <Button asChild size="sm" variant="secondary">
            <Link href="/food/suggest">
              <PlusIcon size={16} aria-hidden="true" />
              Thêm quán
            </Link>
          </Button>
        }
      />
      <SchoolGate>{(schoolId) => <Places schoolId={schoolId} />}</SchoolGate>
    </main>
  );
}

function Places({ schoolId }: { schoolId: string }) {
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [here, setHere] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const map = useQuery({
    queryKey: [...placesKey(schoolId), 'map'],
    queryFn: ({ signal }) => campusClient.map(schoolId, signal),
    staleTime: 10 * 60_000,
  });
  const search: PlaceSearch = {
    ...(categoryId ? { categoryId } : {}),
    ...(maxPrice !== null ? { maxPrice } : {}),
    ...(here ? { near: { ...here, meters: nearMeters } } : {}),
  };
  // Vị trí của bạn không vào khoá cache hay URL; chỉ đi trong thân yêu cầu.
  const places = useQuery({
    queryKey: [
      ...placesKey(schoolId),
      'search',
      categoryId,
      maxPrice,
      here !== null,
    ],
    queryFn: ({ signal }) =>
      campusClient.searchPlaces(schoolId, search, signal),
    staleTime: here ? 0 : 60_000,
  });

  const categories = useMemo(
    () => new Map((map.data?.categories ?? []).map((c) => [c.id, c])),
    [map.data],
  );
  const rows = (places.data ?? [])
    .map((place) => ({
      place,
      open: openNow(place.hours, now),
      distance: here ? distanceMeters(here, place.location) : null,
    }))
    .filter((row) => !openOnly || row.open === true)
    .sort((a, b) =>
      a.distance !== null && b.distance !== null
        ? a.distance - b.distance
        : (b.place.rating ?? 0) - (a.place.rating ?? 0),
    );
  const basemap = map.data?.basemap;
  const hasMap = basemapReady(basemap);
  const showMap = hasMap && view === 'map';
  const selected = rows.find((row) => row.place.id === selectedId);

  function toggleNear() {
    if (here) {
      setHere(null);
      return;
    }
    if (!('geolocation' in navigator)) {
      toast.error('Trình duyệt này không lấy được vị trí.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setHere({ lat: coords.latitude, lng: coords.longitude });
      },
      () => {
        setLocating(false);
        toast.error(
          'Chưa lấy được vị trí. Kiểm tra quyền vị trí của trình duyệt.',
        );
      },
      { enableHighAccuracy: false, maximumAge: 120_000, timeout: 10_000 },
    );
  }

  return (
    <>
      {hasMap && (
        <div className="segmented" role="radiogroup" aria-label="Cách xem quán">
          {(['list', 'map'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={view === option}
              onClick={() => setView(option)}
            >
              {option === 'list' ? 'Danh sách' : 'Bản đồ'}
            </button>
          ))}
        </div>
      )}
      <div className="filter-row" role="group" aria-label="Lọc quán">
        <button
          type="button"
          className="chip"
          aria-pressed={here !== null}
          aria-busy={locating || undefined}
          onClick={toggleNear}
        >
          <NavigationArrowIcon size={16} aria-hidden="true" />
          {locating ? 'Đang tìm…' : 'Gần tôi'}
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={openOnly}
          onClick={() => setOpenOnly(!openOnly)}
        >
          Đang mở
        </button>
        {budgets.map(({ label, max }) => (
          <button
            key={max}
            type="button"
            className="chip"
            aria-pressed={maxPrice === max}
            onClick={() => setMaxPrice(maxPrice === max ? null : max)}
          >
            {label}
          </button>
        ))}
      </div>
      {categories.size > 0 && (
        <div className="filter-row" role="group" aria-label="Loại quán">
          <button
            type="button"
            className="chip"
            aria-pressed={categoryId === null}
            onClick={() => setCategoryId(null)}
          >
            Tất cả
          </button>
          {[...categories.values()].map((category) => (
            <button
              key={category.id}
              type="button"
              className="chip"
              aria-pressed={categoryId === category.id}
              onClick={() =>
                setCategoryId(categoryId === category.id ? null : category.id)
              }
            >
              {category.name}
            </button>
          ))}
        </div>
      )}
      {here && (
        <p className="page-hint">
          Vị trí chỉ dùng trên máy bạn để lọc quán trong{' '}
          {distanceLabel(nearMeters)}, không lưu lại.
        </p>
      )}

      {showMap && (
        <>
          <CampusMap
            basemap={basemap}
            viewport={map.data?.viewport ?? null}
            label="Bản đồ quán quanh trường"
            places={rows.map(({ place }) => place)}
            selectedId={selectedId}
            onSelect={setSelectedId}
            here={here}
          />
          {selected ? (
            <PlaceRow
              place={selected.place}
              category={categories.get(selected.place.categoryId)?.name}
              open={selected.open}
              distance={selected.distance}
            />
          ) : (
            <p className="page-hint">
              Chạm vào một chấm để xem quán. Thiếu quán nào thì bấm “Thêm quán”.
            </p>
          )}
        </>
      )}
      {showMap ? null : places.isPending ? (
        <div className="row-list" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : places.isError ? (
        <CampusError
          error={places.error}
          onRetry={() => void places.refetch()}
          missing="Chưa có bản đồ quán ăn"
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ForkKnifeIcon size={28} aria-hidden="true" />}
          title="Không có quán phù hợp"
          description="Bỏ bớt bộ lọc, hoặc thêm quán bạn biết để mọi người cùng biết."
          action={
            <Button asChild variant="secondary">
              <Link href="/food/suggest">Thêm quán</Link>
            </Button>
          }
        />
      ) : (
        <ul className="row-list">
          {rows.map(({ place, open, distance }) => (
            <li key={place.id}>
              <PlaceRow
                place={place}
                category={categories.get(place.categoryId)?.name}
                open={open}
                distance={distance}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function OpenBadge({ open }: { open: boolean | null }) {
  if (open === null) return null;
  return (
    <span className="open-badge" data-open={open ? '' : undefined}>
      {open ? 'Đang mở' : 'Đã đóng'}
    </span>
  );
}

function PlaceRow({
  place,
  category,
  open,
  distance,
}: {
  place: Place;
  category?: string;
  open: boolean | null;
  distance: number | null;
}) {
  const meta = [
    category,
    priceRange(place.priceMin, place.priceMax),
    distance !== null ? distanceLabel(distance) : null,
  ].filter(Boolean);
  return (
    <Link href={'/food/' + place.id} className="item-row">
      <span className="item-avatar is-food" aria-hidden="true">
        <ForkKnifeIcon size={22} />
      </span>
      <span className="item-text">
        <strong>{place.name}</strong>
        <span>{meta.join(' · ')}</span>
        <OpenBadge open={open} />
      </span>
      <span className="item-score">
        <strong>{formatScore(place.rating)}</strong>
        <span className="page-hint">
          {place.reviewCount === 0 ? 'mới' : place.reviewCount + ' đánh giá'}
        </span>
      </span>
      <CaretRightIcon size={18} aria-hidden="true" />
    </Link>
  );
}
