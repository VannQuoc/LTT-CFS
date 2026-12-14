'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CrosshairIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { campusClient } from '@/features/auth';
import { ImagePicker, useImageUpload } from '@/features/media';
import type { GeoPoint } from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { Button, Input, Skeleton } from '@/shared/ui';
import { parseCoordinates } from './format';
import { basemapReady, CampusMap } from './map';
import { placesKey } from './place-list';
import { BackBar, CampusError, SchoolGate } from './use-school';

/** Theo `campus.api.limits` mặc định; máy chủ vẫn là nơi kiểm thật. */
const maxName = 160;
const maxHours = 2000;
const maxPhotos = 8;
const thousands = z
  .string()
  .trim()
  .regex(/^\d{1,4}$/u, 'Nhập số nghìn đồng, ví dụ 25.');

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nhập tên quán.')
      .max(maxName, 'Tên quán dài tối đa ' + maxName + ' ký tự.'),
    categoryId: z.string().min(1, 'Chọn loại quán.'),
    priceMin: thousands,
    priceMax: thousands,
    hours: z.string().trim().max(maxHours),
    location: z
      .string()
      .trim()
      .min(1, 'Thêm vị trí quán.')
      .refine(
        (value) => parseCoordinates(value) !== null,
        'Dán toạ độ dạng 10.0341, 105.7835 hoặc link Google Maps có toạ độ.',
      ),
  })
  .refine((v) => Number(v.priceMin) <= Number(v.priceMax), {
    path: ['priceMax'],
    message: 'Giá cao nhất cần lớn hơn hoặc bằng giá thấp nhất.',
  });
type Values = z.input<typeof schema>;

export function SuggestPlace() {
  const placeId = useSearchParams().get('place') ?? undefined;
  return (
    <main className="page" aria-labelledby="suggest-title">
      <BackBar
        title={placeId ? 'Đề xuất sửa quán' : 'Thêm quán'}
        titleId="suggest-title"
        fallback="/food"
      />
      <SchoolGate>
        {(schoolId) => <SuggestForm schoolId={schoolId} placeId={placeId} />}
      </SchoolGate>
    </main>
  );
}

function SuggestForm({
  schoolId,
  placeId,
}: {
  schoolId: string;
  placeId?: string;
}) {
  const router = useRouter();
  const categoryId = useId();
  const hoursId = useId();
  const [locating, setLocating] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const photos = useImageUpload('campus', maxPhotos);
  const map = useQuery({
    queryKey: [...placesKey(schoolId), 'map'],
    queryFn: ({ signal }) => campusClient.map(schoolId, signal),
    staleTime: 10 * 60_000,
  });
  const current = useQuery({
    queryKey: [...placesKey(schoolId), 'detail', placeId],
    queryFn: ({ signal }) => campusClient.place(schoolId, placeId!, signal),
    enabled: placeId !== undefined,
  });
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      categoryId: '',
      priceMin: '',
      priceMax: '',
      hours: '',
      location: '',
    },
  });

  // Bản sửa gửi toàn bộ dữ liệu quán (docs/api/campus.md), nên nạp sẵn bản hiện tại.
  useEffect(() => {
    const place = current.data;
    if (!place) return;
    reset({
      name: place.name,
      categoryId: place.categoryId,
      priceMin: String(Math.round(place.priceMin / 1000)),
      priceMax: String(Math.round(place.priceMax / 1000)),
      hours: place.hours,
      location: place.location.lat + ', ' + place.location.lng,
    });
  }, [current.data, reset]);

  if (map.isPending || (placeId && current.isPending))
    return <Skeleton className="h-80 w-full" />;
  if (map.isError || current.isError)
    return (
      <CampusError
        error={map.error ?? current.error}
        onRetry={() => {
          void map.refetch();
          void current.refetch();
        }}
        missing="Chưa thêm quán được ở trường này"
      />
    );

  const picked = parseCoordinates(watch('location'));
  const pickPoint = (point: GeoPoint) =>
    setValue('location', point.lat.toFixed(6) + ', ' + point.lng.toFixed(6), {
      shouldValidate: true,
      shouldDirty: true,
    });

  function fillMyLocation() {
    if (!('geolocation' in navigator)) {
      toast.error('Trình duyệt này không lấy được vị trí.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        pickPoint({ lat: coords.latitude, lng: coords.longitude });
      },
      () => {
        setLocating(false);
        toast.error(
          'Chưa lấy được vị trí. Bạn có thể dán toạ độ từ Google Maps.',
        );
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    if (photos.busy) {
      setFailure('Đợi ảnh tải xong rồi gửi nhé.');
      return;
    }
    const location = parseCoordinates(values.location) as GeoPoint;
    try {
      await campusClient.suggestPlace(
        schoolId,
        {
          categoryId: values.categoryId,
          name: values.name.trim(),
          location,
          priceMin: Number(values.priceMin) * 1000,
          priceMax: Number(values.priceMax) * 1000,
          hours: values.hours.trim(),
          // Bản sửa thay cả bộ ảnh khi duyệt, nên giữ ảnh cũ và thêm ảnh mới.
          mediaIds: [
            ...(current.data?.mediaIds ?? []),
            ...photos.readyIds,
          ].slice(0, maxPhotos),
        },
        placeId,
      );
      toast.success(
        'Đã gửi đề xuất. Ban quản lý duyệt xong bạn sẽ nhận thông báo.',
      );
      router.push(placeId ? '/food/' + placeId : '/food');
    } catch (error) {
      setFailure(
        error instanceof P1Error && error.status === 400
          ? 'Thông tin chưa hợp lệ. Kiểm tra lại tên, giá và vị trí.'
          : error instanceof P1Error && error.status === 403
            ? 'Tài khoản của bạn chưa được đề xuất quán hoặc đính kèm ảnh ở trường này.'
            : 'Chưa gửi được. Kiểm tra mạng rồi thử lại.',
      );
    }
  });

  const categories = map.data.categories;
  const basemap = map.data.basemap;
  const hasMap = basemapReady(basemap);

  return (
    <form noValidate className="settings-form" onSubmit={onSubmit}>
      <p className="page-hint">
        Đề xuất được ban quản lý trường duyệt trước khi hiện cho mọi người.
      </p>
      <Input
        label="Tên quán"
        error={errors.name?.message}
        {...register('name')}
      />
      <div className="field">
        <label htmlFor={categoryId} className="field-label">
          Loại quán
        </label>
        <select
          id={categoryId}
          className="field-select"
          aria-invalid={errors.categoryId ? true : undefined}
          {...register('categoryId')}
        >
          <option value="">Chọn loại</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        {errors.categoryId && (
          <p className="field-note is-error">{errors.categoryId.message}</p>
        )}
      </div>
      <div className="field-pair">
        <Input
          label="Giá thấp nhất (nghìn đồng)"
          inputMode="numeric"
          error={errors.priceMin?.message}
          {...register('priceMin')}
        />
        <Input
          label="Giá cao nhất (nghìn đồng)"
          inputMode="numeric"
          error={errors.priceMax?.message}
          {...register('priceMax')}
        />
      </div>
      <div className="field">
        <label htmlFor={hoursId} className="field-label">
          Giờ mở cửa
        </label>
        <input
          id={hoursId}
          className="field-input"
          placeholder="Ví dụ 6:00–9:30, 15:00–19:00"
          {...register('hours')}
        />
      </div>
      {hasMap && (
        <div className="field">
          <span className="field-label">Chọn vị trí trên bản đồ</span>
          <CampusMap
            basemap={basemap}
            viewport={map.data.viewport}
            label="Bản đồ chọn vị trí quán. Chạm để đặt ghim, kéo ghim để chỉnh."
            className="is-picker"
            pick={{ value: picked, onChange: pickPoint }}
          />
          <p className="field-note">
            Chạm vào đúng chỗ quán để đặt ghim, kéo ghim để chỉnh cho chính xác.
          </p>
        </div>
      )}
      <Input
        label="Vị trí"
        placeholder="10.0341, 105.7835"
        hint={
          hasMap
            ? 'Toạ độ tự điền khi bạn chạm bản đồ. Cũng có thể dán toạ độ hay link Google Maps.'
            : 'Đứng ở quán rồi bấm “Dùng vị trí hiện tại”, hoặc dán toạ độ hay link Google Maps.'
        }
        error={errors.location?.message}
        {...register('location')}
      />
      <Button
        type="button"
        variant="secondary"
        pending={locating}
        icon={<CrosshairIcon size={18} aria-hidden="true" />}
        onClick={fillMyLocation}
      >
        Dùng vị trí hiện tại
      </Button>
      <ImagePicker
        label="Ảnh quán"
        upload={photos}
        max={maxPhotos - (current.data?.mediaIds.length ?? 0)}
      />
      {failure && (
        <p className="form-error" role="alert">
          {failure}
        </p>
      )}
      <Button type="submit" pending={isSubmitting}>
        Gửi đề xuất
      </Button>
    </form>
  );
}
