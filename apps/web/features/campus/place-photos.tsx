'use client';

import { useQuery } from '@tanstack/react-query';
import { campusClient } from '@/features/auth';
import { placesKey } from './place-list';

/** Dải ảnh quán; URL do Media cấp ngắn hạn nên không giữ cache lâu. */
export function PlacePhotos({
  schoolId,
  placeId,
  name,
}: {
  schoolId: string;
  placeId: string;
  name: string;
}) {
  const photos = useQuery({
    queryKey: [...placesKey(schoolId), 'photos', placeId],
    queryFn: ({ signal }) => campusClient.photos(schoolId, placeId, signal),
    staleTime: 60_000,
  });
  const ready = (photos.data ?? []).filter(
    (photo) => photo.state === 'ready' && photo.variants.length > 0,
  );
  if (ready.length === 0) return null;
  return (
    <ul className="photo-strip" aria-label={'Ảnh của ' + name}>
      {ready.map((photo, index) => {
        const sorted = [...photo.variants].sort((a, b) => a.width - b.width);
        const first = sorted[0]!;
        return (
          <li key={photo.id}>
            <img
              src={first.url}
              srcSet={sorted.map((v) => v.url + ' ' + v.width + 'w').join(', ')}
              sizes="(min-width: 1024px) 320px, 70vw"
              width={first.width}
              height={first.height}
              alt={'Ảnh ' + (index + 1) + ' của ' + name}
              loading="lazy"
              decoding="async"
            />
          </li>
        );
      })}
    </ul>
  );
}
