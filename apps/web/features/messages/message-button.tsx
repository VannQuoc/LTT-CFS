'use client';

import { ChatCircleDotsIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { messagingClient } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { Button } from '@/shared/ui';

/** Mở chat 1-1; server trả lại đoạn chat cũ nếu đã có. */
export function MessageButton({ accountId }: { accountId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="secondary"
      pending={pending}
      icon={<ChatCircleDotsIcon size={18} aria-hidden="true" />}
      onClick={async () => {
        setPending(true);
        try {
          const conversation = await messagingClient.startDirect(accountId);
          router.push('/messages/' + encodeURIComponent(conversation.id));
        } catch (cause) {
          toast.error(
            cause instanceof P1Error && cause.status === 403
              ? 'Người này chưa nhận tin nhắn từ bạn.'
              : 'Chưa mở được đoạn chat, bạn thử lại nhé.',
          );
          setPending(false);
        }
      }}
    >
      Nhắn tin
    </Button>
  );
}
