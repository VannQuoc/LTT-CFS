'use client';

import {
  ClockIcon,
  ForkKnifeIcon,
  MapPinIcon,
  MoneyIcon,
  PencilSimpleLineIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import { campusClient } from '@/features/auth';
import { ShareButton } from '@/features/engagement';
import type { PlaceDetail as Detail } from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import { directionLinks, formatScore, openNow, priceRange } from './format';
import { basemapReady, CampusMap } from './map';
import { OpenBadge, placesKey } from './place-list';
import { PlacePhotos } from './place-photos';
import { SaveToList } from './save-to-list';
import { StarPicker, Stars } from './stars';
import { BackBar, CampusError, SchoolGate } from './use-school';

export function PlaceDetail({ id }: { id: string }) {
  return (
    <main className="page" aria-labelledby="place-title">
      <BackBar title="Quán" titleId="place-title" fallback="/food" />
      <SchoolGate>
        {(schoolId) => <Place schoolId={schoolId} id={id} />}
      </SchoolGate>
    </main>
  );
}

function Place({ schoolId, id }: { schoolId: string; id: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: [...placesKey(schoolId), 'detail', id],
    queryFn: ({ signal }) => campusClient.place(schoolId, id, signal),
  });
  const map = useQuery({
    queryKey: [...placesKey(schoolId), 'map'],
    queryFn: ({ signal }) => campusClient.map(schoolId, signal),
    staleTime: 10 * 60_000,
  });

  if (query.isPending)
    return (
      <div className="row-list" aria-busy="true">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  if (query.isError)
    return (
      <CampusError
        error={query.error}
        onRetry={() => void query.refetch()}
        missing="Không tìm thấy quán này"
      />
    );

  const place = query.data;
  const category = map.data?.categories.find((c) => c.id === place.categoryId);
  const links = directionLinks(place.location);
  return (
    <>
      <section className="detail-card" aria-label="Thông tin quán">
        <div className="detail-head">
          <span className="item-avatar is-food is-large" aria-hidden="true">
            <ForkKnifeIcon size={28} />
          </span>
          <div>
            <h2 className="detail-name">{place.name}</h2>
            {category && <p className="page-hint">{category.name}</p>}
          </div>
        </div>
        <PlacePhotos schoolId={schoolId} placeId={place.id} name={place.name} />
        <div className="score-big">
          <strong>{formatScore(place.rating)}</strong>
          <span>
            <Stars value={place.rating} max={place.scoreScale?.max ?? 5} />
            <span className="page-hint">
              {place.reviewCount === 0
                ? 'Chưa có đánh giá'
                : place.reviewCount + ' đánh giá'}
            </span>
          </span>
        </div>
        <ul className="fact-list">
          <li>
            <MoneyIcon size={18} aria-hidden="true" />
            {priceRange(place.priceMin, place.priceMax)} một phần
          </li>
          {place.hours && (
            <li>
              <ClockIcon size={18} aria-hidden="true" />
              {place.hours}{' '}
              <OpenBadge open={openNow(place.hours, new Date())} />
            </li>
          )}
        </ul>
        {map.data && basemapReady(map.data.basemap) && (
          <CampusMap
            basemap={map.data.basemap}
            viewport={map.data.viewport}
            label={'Vị trí ' + place.name + ' trên bản đồ'}
            className="is-compact"
            places={[place]}
            selectedId={place.id}
            focus={place.location}
          />
        )}
        <div className="detail-actions">
          <Button asChild variant="secondary" size="sm">
            <a href={links.google} target="_blank" rel="noopener noreferrer">
              <MapPinIcon size={16} aria-hidden="true" />
              Google Maps
            </a>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <a href={links.apple} target="_blank" rel="noopener noreferrer">
              <MapPinIcon size={16} aria-hidden="true" />
              Apple Maps
            </a>
          </Button>
          <SaveToList
            schoolId={schoolId}
            draft={{ type: 'place', targetId: place.id }}
          />
          <ShareButton
            path={'/food/' + place.id}
            title={place.name + ' trên LTT CFS'}
            target={{ kind: 'place', id: place.id, schoolId }}
            className="chip"
          >
            Chia sẻ
          </ShareButton>
          <Button asChild variant="ghost" size="sm">
            <Link href={'/food/suggest?place=' + place.id}>
              <PencilSimpleLineIcon size={16} aria-hidden="true" />
              Đề xuất sửa
            </Link>
          </Button>
        </div>
        <Button onClick={() => setOpen(true)}>Đánh giá quán</Button>
      </section>

      <h2 className="section-title">Đánh giá</h2>
      {place.reviews.length === 0 ? (
        <EmptyState
          title="Chưa có đánh giá"
          description="Ăn thử rồi kể cho mọi người nghe nhé."
        />
      ) : (
        <ul className="row-list">
          {place.reviews.map((review, index) => (
            <li key={index}>
              <article className="review-card">
                <header className="review-head">
                  <span className="review-who">Học sinh trong trường</span>
                  <span className="review-rating">
                    <Stars value={review.rating} />
                    <span className="sr-only">{review.rating} điểm</span>
                  </span>
                </header>
                <p className="review-body">{review.body}</p>
              </article>
            </li>
          ))}
        </ul>
      )}
      <PlaceReviewSheet
        open={open}
        onOpenChange={setOpen}
        schoolId={schoolId}
        place={place}
      />
    </>
  );
}

const maxBody = 2000;

function PlaceReviewSheet({
  open,
  onOpenChange,
  schoolId,
  place,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schoolId: string;
  place: Detail;
}) {
  const bodyId = useId();
  const queryClient = useQueryClient();
  // Server cũ chưa trả thang điểm: dùng mặc định của `campus.review.scale`.
  const scale = place.scoreScale ?? { min: 1, max: 5, step: 1 };
  const [rating, setRating] = useState<number | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const submit = useMutation({
    mutationFn: () =>
      campusClient.reviewPlace(schoolId, place.id, {
        rating: rating!,
        body: body.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: placesKey(schoolId) });
      onOpenChange(false);
      setRating(null);
      setBody('');
      toast.success('Đã gửi đánh giá');
    },
    onError: (failure) =>
      setError(
        failure instanceof P1Error && failure.status === 400
          ? 'Đánh giá chưa hợp lệ. Kiểm tra điểm và nội dung.'
          : 'Chưa gửi được. Kiểm tra mạng rồi thử lại.',
      ),
  });

  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">
            Đánh giá {place.name}
          </Drawer.Title>
          <form
            className="sheet-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (rating === null) return setError('Chọn số sao cho quán.');
              if (!body.trim())
                return setError('Viết vài dòng: món nên thử, giá, chỗ ngồi…');
              setError(null);
              submit.mutate();
            }}
          >
            <StarPicker
              label="Điểm"
              value={rating}
              min={scale.min}
              max={scale.max}
              step={scale.step}
              onChange={setRating}
            />
            <div className="field">
              <label htmlFor={bodyId} className="field-label">
                Nhận xét
              </label>
              <textarea
                id={bodyId}
                rows={4}
                maxLength={maxBody}
                className="field-textarea"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Món nên thử, giá, chỗ ngồi, có đông vào giờ ra chơi không…"
              />
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" pending={submit.isPending}>
              Gửi đánh giá
            </Button>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
