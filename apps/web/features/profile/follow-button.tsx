'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import type { Relation } from '@/shared/api/p1-client';
import { Button } from '@/shared/ui';

const relationKey = (id: string) => ['relation', id] as const;

/** Theo dõi hoặc bỏ theo dõi, cập nhật lạc quan; tài khoản riêng tư chuyển sang "Đã gửi". */
export function FollowButton({ accountId }: { accountId: string }) {
  const client = useQueryClient();
  const busy = useRef(false);
  const relation = useQuery({
    queryKey: relationKey(accountId),
    queryFn: ({ signal }) => p1Client.relation(accountId, signal),
  });
  const following = relation.data?.following ?? 'none';

  function setFollowing(value: Relation['following']) {
    client.setQueryData<Relation | undefined>(relationKey(accountId), (data) =>
      data ? { ...data, following: value } : data,
    );
  }

  async function toggle() {
    if (busy.current || !relation.data) return;
    busy.current = true;
    const before = following;
    try {
      if (before === 'none') {
        setFollowing('active');
        const result = await p1Client.follow(accountId);
        setFollowing(result.status);
        if (result.status === 'pending')
          toast('Đã gửi yêu cầu theo dõi. Bạn sẽ thấy bài khi họ đồng ý.');
      } else {
        setFollowing('none');
        await p1Client.unfollow(accountId);
      }
      void client.invalidateQueries({
        queryKey: ['profile-counts', accountId],
      });
    } catch {
      setFollowing(before);
      toast.error('Chưa cập nhật được, bạn thử lại nhé.');
    } finally {
      busy.current = false;
    }
  }

  if (relation.data?.blocked) return null;
  return (
    <Button
      variant={following === 'none' ? 'primary' : 'secondary'}
      pending={relation.isPending}
      aria-pressed={following !== 'none'}
      onClick={() => void toggle()}
    >
      {following === 'active'
        ? 'Đang theo dõi'
        : following === 'pending'
          ? 'Đã gửi yêu cầu'
          : relation.data?.followsMe
            ? 'Theo dõi lại'
            : 'Theo dõi'}
    </Button>
  );
}
