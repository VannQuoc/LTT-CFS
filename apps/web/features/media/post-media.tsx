'use client';

import { useQueries } from '@tanstack/react-query';
import { mediaClient } from '@/features/auth';
import { cn } from '@/shared/ui';
import { pickVariant } from './use-media-image';

/**
 * Ảnh đính kèm của bài: một ảnh hiện trọn khung, hai đến bốn ảnh xếp lưới, nhiều
 * hơn thì ô cuối ghi số ảnh còn lại. Ảnh chưa sẵn sàng hoặc bị ẩn thì bỏ qua.
 */
export function PostMedia({
  ids,
  className,
}: {
  ids: readonly string[] | undefined;
  className?: string;
}) {
  const list = ids ?? [];
  const assets = useQueries({
    queries: list.map((id) => ({
      queryKey: ['media', 'asset', id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        mediaClient.asset(id, signal),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  if (list.length === 0) return null;
  const width = list.length === 1 ? 960 : 480;
  const shown = assets
    .map((query, index) => ({
      id: list[index]!,
      asset: query.data,
      pending: query.isPending,
    }))
    .filter(
      ({ asset, pending }) =>
        pending || (asset?.state === 'ready' && asset.variants.length > 0),
    );
  if (shown.length === 0) return null;
  const visible = shown.slice(0, 4);
  const rest = shown.length - visible.length;
  return (
    <div
      className={cn('post-media', className)}
      data-count={Math.min(visible.length, 4)}
    >
      {visible.map(({ id, asset }, index) => {
        const variant = pickVariant(asset, width);
        const last = index === visible.length - 1 && rest > 0;
        return (
          <span key={id} className="post-media-tile">
            {variant ? (
              <img
                src={variant.url}
                alt=""
                loading="lazy"
                decoding="async"
                width={variant.width}
                height={variant.height}
              />
            ) : (
              <span className="post-media-wait" aria-hidden="true" />
            )}
            {last && (
              <span
                className="post-media-more"
                aria-label={'Còn ' + rest + ' ảnh'}
              >
                +{rest}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
