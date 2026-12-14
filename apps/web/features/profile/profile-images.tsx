'use client';

import { CameraIcon, CircleNotchIcon, TrashIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import { useImageUpload, useMediaImage } from '@/features/media';
import { acceptedImages } from '@/features/media/use-image-upload';
import type { MyProfile } from '@/shared/api/p1-client';
import { Avatar, Button } from '@/shared/ui';
import { myProfileKey } from './use-my-profile';

type Slot = 'avatarMediaId' | 'bannerMediaId';

/** Một ô ảnh: chọn tệp, tải qua Media, ảnh sẵn sàng thì lưu vào hồ sơ. */
function useProfileImage(profile: MyProfile, slot: Slot) {
  const client = useQueryClient();
  const upload = useImageUpload(
    slot === 'avatarMediaId' ? 'avatar' : 'cover',
    1,
  );
  const [saving, setSaving] = useState(false);
  const item = upload.items[0];
  const { remove } = upload;

  async function save(id: string | null) {
    setSaving(true);
    try {
      const saved = await p1Client.updateMyProfile({ [slot]: id });
      client.setQueryData(myProfileKey, saved);
      void client.invalidateQueries({ queryKey: ['profile', 'handle'] });
      toast(id ? 'Đã đổi ảnh.' : 'Đã gỡ ảnh.');
    } catch {
      toast.error('Chưa lưu được ảnh, bạn thử lại nhé.');
    } finally {
      setSaving(false);
    }
  }

  // Ảnh vừa xử lý xong thì gắn vào hồ sơ đúng một lần, rồi dọn ô tải.
  const savedFor = useRef<string>(undefined);
  useEffect(() => {
    if (!item) return;
    if (item.status === 'failed') {
      toast.error(item.error ?? 'Chưa tải được ảnh này.');
      remove(item.key);
      return;
    }
    if (item.status !== 'ready' || !item.id || savedFor.current === item.key)
      return;
    savedFor.current = item.key;
    void save(item.id).finally(() => remove(item.key));
    // Chỉ chạy lại khi trạng thái ảnh đổi; `savedFor` chặn lưu hai lần.
  }, [item, remove]);

  return {
    preview: item?.preview,
    busy: Boolean(item) || saving,
    pick: (files: FileList | null) => files && upload.add(files),
    clear: () => void save(null),
    current: profile[slot] ?? null,
  };
}

function PickButton({
  label,
  busy,
  onPick,
}: {
  label: string;
  busy: boolean;
  onPick: (files: FileList | null) => void;
}) {
  const id = useId();
  return (
    <>
      <input
        id={id}
        type="file"
        accept={acceptedImages}
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          onPick(event.target.files);
          event.target.value = '';
        }}
      />
      <label htmlFor={id} className="chip" aria-disabled={busy || undefined}>
        {busy ? (
          <CircleNotchIcon size={16} className="spin" aria-hidden="true" />
        ) : (
          <CameraIcon size={16} aria-hidden="true" />
        )}
        {busy ? 'Đang tải…' : label}
      </label>
    </>
  );
}

/** Ảnh bìa và ảnh đại diện ở đầu trang Sửa hồ sơ. */
export function ProfileImages({ profile }: { profile: MyProfile }) {
  const avatar = useProfileImage(profile, 'avatarMediaId');
  const banner = useProfileImage(profile, 'bannerMediaId');
  const avatarUrl = useMediaImage(avatar.current, 320);
  const bannerUrl = useMediaImage(banner.current, 1080);
  const bannerSrc = banner.preview ?? bannerUrl;
  const avatarSrc = avatar.preview ?? avatarUrl;

  return (
    <section className="profile-images" aria-label="Ảnh hồ sơ">
      <div className="profile-banner" data-empty={!bannerSrc || undefined}>
        {bannerSrc && <img src={bannerSrc} alt="Ảnh bìa hiện tại" />}
      </div>
      <div className="profile-images-row">
        <span className="profile-avatar-ring">
          <Avatar size="lg" name={profile.displayName} src={avatarSrc} />
        </span>
        <div className="profile-images-actions">
          <div className="profile-image-group">
            <span className="field-label">Ảnh đại diện</span>
            <div className="profile-image-buttons">
              <PickButton
                label={avatar.current ? 'Đổi ảnh' : 'Chọn ảnh'}
                busy={avatar.busy}
                onPick={avatar.pick}
              />
              {avatar.current && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={avatar.busy}
                  icon={<TrashIcon size={16} aria-hidden="true" />}
                  onClick={avatar.clear}
                >
                  Gỡ
                </Button>
              )}
            </div>
          </div>
          <div className="profile-image-group">
            <span className="field-label">Ảnh bìa</span>
            <div className="profile-image-buttons">
              <PickButton
                label={banner.current ? 'Đổi ảnh bìa' : 'Chọn ảnh bìa'}
                busy={banner.busy}
                onPick={banner.pick}
              />
              {banner.current && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={banner.busy}
                  icon={<TrashIcon size={16} aria-hidden="true" />}
                  onClick={banner.clear}
                >
                  Gỡ
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
