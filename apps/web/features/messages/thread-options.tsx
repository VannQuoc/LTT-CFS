'use client';

import {
  ArchiveIcon,
  BellIcon,
  BellSlashIcon,
  SignOutIcon,
  UserIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import { messagingClient } from '@/features/auth';
import type { Conversation } from '@/shared/api/messaging-client';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { isMuted } from './model';

// Các mốc tắt tiếng cho người dùng chọn; server giới hạn bằng
// `messaging.conversation.limits.muteDays`.
const muteChoices = [
  { label: '1 giờ', hours: 1 },
  { label: '8 giờ', hours: 8 },
  { label: '1 ngày', hours: 24 },
  { label: '7 ngày', hours: 24 * 7 },
];

function Option({
  icon: OptionIcon,
  label,
  onClick,
  danger,
}: {
  icon: Icon;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        className="menu-row"
        data-danger={danger || undefined}
        onClick={onClick}
      >
        <OptionIcon size={20} aria-hidden="true" />
        <span>{label}</span>
      </button>
    </li>
  );
}

/** Sheet tuỳ chọn: xem hồ sơ, tắt tiếng, lưu trữ, rời nhóm. */
export function ThreadOptions({
  open,
  onOpenChange,
  conversation,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: Conversation;
  onChange: (change: Partial<Conversation>) => void;
}) {
  const router = useRouter();
  const [muting, setMuting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const muted = isMuted(conversation);
  const handle = conversation.peer?.handle;

  async function update(
    change: { archived?: boolean; mutedUntil?: string | null },
    done: string,
  ) {
    onOpenChange(false);
    setMuting(false);
    try {
      await messagingClient.update(conversation.id, change);
      onChange(change);
      toast(done);
    } catch {
      toast.error('Chưa lưu được, bạn thử lại nhé.');
    }
  }

  return (
    <>
      <Drawer.Root
        open={open}
        onOpenChange={(value) => {
          onOpenChange(value);
          if (!value) setMuting(false);
        }}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="sheet-overlay" />
          <Drawer.Content className="sheet" aria-describedby={undefined}>
            <Drawer.Handle className="sheet-handle" />
            <Drawer.Title className="sheet-title">
              {muting ? 'Tắt tiếng trong' : 'Tuỳ chọn'}
            </Drawer.Title>
            {muting ? (
              <ul className="menu-group">
                {muteChoices.map((choice) => (
                  <Option
                    key={choice.hours}
                    icon={BellSlashIcon}
                    label={choice.label}
                    onClick={() =>
                      void update(
                        {
                          mutedUntil: new Date(
                            Date.now() + choice.hours * 3_600_000,
                          ).toISOString(),
                        },
                        'Đã tắt tiếng ' + choice.label + '.',
                      )
                    }
                  />
                ))}
              </ul>
            ) : (
              <ul className="menu-group">
                {handle && (
                  <Option
                    icon={UserIcon}
                    label="Xem trang cá nhân"
                    onClick={() =>
                      router.push('/u/' + encodeURIComponent(handle))
                    }
                  />
                )}
                {muted ? (
                  <Option
                    icon={BellIcon}
                    label="Bật lại thông báo"
                    onClick={() =>
                      void update({ mutedUntil: null }, 'Đã bật lại thông báo.')
                    }
                  />
                ) : (
                  <Option
                    icon={BellSlashIcon}
                    label="Tắt tiếng"
                    onClick={() => setMuting(true)}
                  />
                )}
                <Option
                  icon={ArchiveIcon}
                  label={conversation.archived ? 'Bỏ lưu trữ' : 'Lưu trữ'}
                  onClick={() =>
                    void update(
                      { archived: !conversation.archived },
                      conversation.archived
                        ? 'Đã đưa về đoạn chat.'
                        : 'Đã lưu trữ. Tin mới vẫn tới, bạn xem ở mục Lưu trữ.',
                    )
                  }
                />
                {conversation.type === 'group' &&
                  conversation.state === 'active' && (
                    <Option
                      icon={SignOutIcon}
                      label="Rời nhóm"
                      danger
                      onClick={() => {
                        onOpenChange(false);
                        setLeaving(true);
                      }}
                    />
                  )}
              </ul>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      {leaving && (
        <ConfirmDialog
          title="Rời nhóm này?"
          description="Bạn sẽ không nhận tin mới. Tin cũ tới lúc rời vẫn còn trong lịch sử của bạn."
          confirmLabel="Rời nhóm"
          onClose={() => setLeaving(false)}
          onConfirm={async () => {
            setLeaving(false);
            try {
              await messagingClient.leave(conversation.id);
              onChange({ state: 'left' });
              toast('Đã rời nhóm.');
            } catch {
              toast.error('Chưa rời được, bạn thử lại nhé.');
            }
          }}
        />
      )}
    </>
  );
}
