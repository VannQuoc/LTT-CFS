'use client';

import { useQuery } from '@tanstack/react-query';
import { mediaClient } from '@/features/auth';
import type { MediaAsset } from '@/shared/api/media-client';

/** Bản nhỏ nhất đủ rộng; không có thì lấy bản lớn nhất. */
export function pickVariant(asset: MediaAsset | undefined, width: number) {
  const variants = [...(asset?.variants ?? [])].sort(
    (a, b) => a.width - b.width,
  );
  return variants.find((item) => item.width >= width) ?? variants.at(-1);
}

/**
 * URL ảnh theo ID Media. Ảnh hồ sơ nằm ở kho công khai nên ai có quyền xem hồ sơ
 * cũng đọc được; ảnh chưa sẵn sàng hoặc bị ẩn trả không có bản nào.
 */
export function useMediaImage(id: string | null | undefined, width: number) {
  const query = useQuery({
    queryKey: ['media', 'asset', id],
    queryFn: ({ signal }) => mediaClient.asset(id!, signal),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return id ? pickVariant(query.data, width)?.url : undefined;
}
