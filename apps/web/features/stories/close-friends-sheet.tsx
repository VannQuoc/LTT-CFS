'use client';

import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import { p1Client, storyClient } from '@/features/auth';
import { Avatar, Button, Skeleton } from '@/shared/ui';

const closeFriendsKey = ['stories', 'close-friends'] as const;

/**
 * Chọn bạn thân cho story "Bạn thân" từ danh sách bạn bè. Lưu là thay cả danh
 * sách (PUT), nên chỉ bật nút Lưu khi đã tải xong danh sách hiện tại.
 */
export function CloseFriendsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const current = useQuery({
    queryKey: closeFriendsKey,
    queryFn: ({ signal }) => storyClient.closeFriends(signal),
    enabled: open,
    retry: false,
  });
  const friends = useInfiniteQuery({
    queryKey: ['community', 'friends'],
    queryFn: ({ pageParam, signal }) => p1Client.friends(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: open,
    staleTime: 60_000,
  });
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) setSelected(null);
    else if (current.data && selected === null)
      setSelected(
        new Set(
          (current.data.accounts ?? []).map(({ accountId }) => accountId),
        ),
      );
  }, [current.data, open, selected]);

  const list = friends.data?.pages.flatMap((page) => page.items) ?? [];
  // Server cũ chỉ trả mã Identity, web không đối chiếu được với bạn bè.
  const unmatched =
    current.data && !current.data.accounts ? current.data.userIds.length : 0;

  async function save() {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await storyClient.setCloseFriends([...selected]);
      void client.invalidateQueries({ queryKey: closeFriendsKey });
      toast('Đã lưu danh sách bạn thân.');
      onOpenChange(false);
    } catch {
      toast.error('Chưa lưu được danh sách bạn thân, thử lại nhé.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">Bạn thân</Drawer.Title>
          <p className="sheet-note">
            Story &quot;Bạn thân&quot; chỉ hiện với những người bạn chọn ở đây.
            Họ không được báo khi bạn thêm hay bỏ.
          </p>
          {unmatched > 0 && (
            <p className="sheet-note">
              Danh sách hiện có {unmatched} người. Lưu sẽ thay bằng những người
              bạn chọn dưới đây.
            </p>
          )}
          {friends.isPending || current.isPending ? (
            <ul className="sheet-list" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <li key={key} className="person-row">
                  <Skeleton className="size-10 rounded-full" />
                  <Skeleton className="h-4 w-32" />
                </li>
              ))}
            </ul>
          ) : friends.isError || current.isError ? (
            <p className="sheet-note">Chưa tải được danh sách bạn bè.</p>
          ) : list.length === 0 ? (
            <p className="sheet-note">
              Bạn chưa có bạn bè nào. Kết bạn từ trang cá nhân của mọi người.
            </p>
          ) : (
            <div className="choice-list close-friends-list">
              {list.map((friend) => (
                <label key={friend.id} className="choice">
                  <input
                    type="checkbox"
                    checked={selected?.has(friend.id) ?? false}
                    onChange={(event) =>
                      setSelected((previous) => {
                        const next = new Set(previous);
                        if (event.target.checked) next.add(friend.id);
                        else next.delete(friend.id);
                        return next;
                      })
                    }
                  />
                  <Avatar size="sm" name={friend.displayName} />
                  <span>
                    <strong>{friend.displayName}</strong>
                    <span>@{friend.handle}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {friends.hasNextPage && (
            <Button
              variant="ghost"
              pending={friends.isFetchingNextPage}
              onClick={() => void friends.fetchNextPage()}
            >
              Xem thêm bạn bè
            </Button>
          )}
          <Button
            onClick={() => void save()}
            pending={saving}
            disabled={!selected || list.length === 0}
          >
            Lưu {selected ? '(' + selected.size + ')' : ''}
          </Button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
