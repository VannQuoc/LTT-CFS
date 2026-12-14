'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Drawer } from 'vaul';
import { storyClient } from '@/features/auth';
import { useMediaImage } from '@/features/media';
import type { StoryViewer } from '@/shared/api/story-client';
import { fullTime, relativeTime } from '@/shared/lib/time';
import { Avatar, Button, Skeleton } from '@/shared/ui';
import { personName } from './model';

function Row({ viewer }: { viewer: StoryViewer }) {
  const src = useMediaImage(viewer.profile?.avatarMediaId, 160);
  const name = personName(viewer.profile);
  return (
    <li className="person-row">
      <Avatar name={name} src={src} />
      <span>
        {name}
        <span>
          {viewer.profile ? '@' + viewer.profile.handle + ' · ' : ''}
          <time dateTime={viewer.viewedAt} title={fullTime(viewer.viewedAt)}>
            {relativeTime(viewer.viewedAt)}
          </time>
        </span>
      </span>
    </li>
  );
}

/** Ai đã xem story; chỉ tác giả mở được (Plan 2 §8.6). */
export function ViewersSheet({
  storyId,
  open,
  onOpenChange,
}: {
  storyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useInfiniteQuery({
    queryKey: ['stories', 'viewers', storyId],
    queryFn: ({ pageParam, signal }) =>
      storyClient.viewers(storyId, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: open,
    staleTime: 15_000,
  });
  const viewers = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">
            Người đã xem
            {query.isSuccess && viewers.length > 0 && (
              <span className="tab-count">{viewers.length}</span>
            )}
          </Drawer.Title>
          {query.isPending ? (
            <ul className="sheet-list" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <li key={key} className="person-row">
                  <Skeleton className="size-10 rounded-full" />
                  <Skeleton className="h-4 w-32" />
                </li>
              ))}
            </ul>
          ) : query.isError ? (
            <p className="sheet-note">Chưa tải được danh sách người xem.</p>
          ) : viewers.length === 0 ? (
            <p className="sheet-note">
              Chưa ai xem. Người xem sẽ hiện ở đây, chỉ bạn thấy danh sách này.
            </p>
          ) : (
            <ul className="sheet-list">
              {viewers.map((viewer) => (
                <Row key={viewer.userId} viewer={viewer} />
              ))}
            </ul>
          )}
          {query.hasNextPage && (
            <Button
              variant="ghost"
              pending={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Xem thêm
            </Button>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
