'use client';

import { ArrowLeftIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { p1Client } from '@/features/auth';
import { ShareButton } from '@/features/engagement';
import { PostList } from '@/features/feed';
import { P1Error } from '@/shared/api/p1-client';
import { useMediaImage } from '@/features/media';
import { MessageButton } from '@/features/messages';
import { Avatar, Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { FollowButton } from './follow-button';
import { SocialLinks } from './social-links';
import { useMyProfile } from './use-my-profile';

const typeLabels = {
  personal: null,
  school_page: 'Trang trường',
  group_page: 'Trang nhóm',
  confession_page: 'Trang confession',
} as const;

function ProfileSkeleton() {
  return (
    <div className="profile-header" aria-busy="true">
      <Skeleton className="size-20 rounded-full" />
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-full" />
    </div>
  );
}

/** Ảnh bìa và avatar lớn đè lên mép dưới, kiểu hồ sơ Discord (màn `profile` của bản mẫu). */
function ProfileHero({
  name,
  avatarId,
  bannerId,
}: {
  name: string;
  avatarId?: string | null;
  bannerId?: string | null;
}) {
  const avatar = useMediaImage(avatarId, 320);
  const banner = useMediaImage(bannerId, 1080);
  return (
    <div className="profile-hero" data-banner="">
      {/* Chưa có ảnh bìa thì dùng nền màu giấy note mặc định như bản mẫu. */}
      <div className="profile-banner" data-default={bannerId ? undefined : ''}>
        {banner && <img src={banner} alt="" />}
      </div>
      <span className="profile-avatar-ring">
        <Avatar size="xl" name={name} src={avatar} />
      </span>
    </div>
  );
}

export function ProfileView({ handle }: { handle: string }) {
  const router = useRouter();
  const me = useMyProfile();
  const profile = useQuery({
    queryKey: ['profile', 'handle', handle],
    queryFn: ({ signal }) => p1Client.profile(handle, signal),
  });
  const data = profile.data;
  const counts = useQuery({
    queryKey: ['profile-counts', data?.id],
    queryFn: ({ signal }) => p1Client.profileCounts(data!.id, signal),
    enabled: data !== undefined,
  });
  const self = data !== undefined && me.data?.id === data.id;

  if (profile.isPending)
    return (
      <main className="page">
        <ProfileSkeleton />
      </main>
    );

  if (profile.isError || !data)
    return (
      <main className="page">
        {profile.error instanceof P1Error && profile.error.status === 404 ? (
          <EmptyState
            title="Không tìm thấy trang này"
            description="Tên người dùng có thể đã đổi, hoặc trang chỉ hiện cho người cùng trường hay người theo dõi."
            action={
              <Button asChild variant="secondary">
                <Link href="/search">Tìm người khác</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState
            title="Chưa tải được trang cá nhân"
            action={
              <Button
                variant="secondary"
                onClick={() => void profile.refetch()}
              >
                Thử lại
              </Button>
            }
          />
        )}
      </main>
    );

  const typeLabel = typeLabels[data.type];
  return (
    <main className="page" aria-labelledby="profile-name">
      <div className="page-bar">
        <button
          type="button"
          className="icon-control"
          aria-label="Quay lại"
          onClick={() =>
            window.history.length > 1 ? router.back() : router.push('/feed')
          }
        >
          <ArrowLeftIcon size={22} aria-hidden="true" />
        </button>
        <p className="page-bar-title" aria-hidden="true">
          <span className="page-bar-kicker">Trang cá nhân</span>
          {data.displayName}
        </p>
      </div>
      <section className="profile-header">
        <ProfileHero
          name={data.displayName}
          avatarId={data.avatarMediaId}
          bannerId={data.bannerMediaId}
        />
        <div className="profile-identity">
          <h1 id="profile-name" className="profile-name">
            {data.displayName}
          </h1>
          <p className="profile-handle">
            @{data.handle}
            {typeLabel && <span className="profile-type">{typeLabel}</span>}
          </p>
        </div>
        {(data.grade || data.cohort || data.class) && (
          <p className="profile-school">
            {[
              data.class ? 'Lớp ' + data.class.name : null,
              data.grade ? 'Khối ' + data.grade : null,
              data.cohort,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        {data.bio && <p className="profile-bio">{data.bio}</p>}
        <SocialLinks links={data.socialLinks ?? []} />
        <dl className="profile-counts">
          <div>
            <dt>Người theo dõi</dt>
            <dd>{counts.data?.followers ?? '–'}</dd>
          </div>
          {data.type === 'personal' && (
            <div>
              <dt>Đang theo dõi</dt>
              <dd>{counts.data?.following ?? '–'}</dd>
            </div>
          )}
        </dl>
        <div className="profile-actions">
          {self ? (
            <Button
              asChild
              variant="secondary"
              icon={<PencilSimpleIcon size={18} aria-hidden="true" />}
            >
              <Link href="/settings/profile">Sửa hồ sơ</Link>
            </Button>
          ) : (
            <>
              <FollowButton accountId={data.id} />
              {data.type === 'personal' && (
                <MessageButton accountId={data.id} />
              )}
            </>
          )}
          <ShareButton
            path={'/u/' + encodeURIComponent(data.handle)}
            title={data.displayName + ' trên LTT CFS'}
            target={{ kind: 'profile', id: data.id }}
          />
        </div>
      </section>
      <h2 className="section-title">Bài viết</h2>
      <PostList
        queryKey={['posts', 'profile', data.handle]}
        fetchPage={(cursor, signal) =>
          p1Client.profilePosts(data.handle, cursor, signal)
        }
        label={'Bài viết của ' + data.displayName}
        empty={{
          title: self ? 'Bạn chưa đăng bài nào' : 'Chưa có bài viết nào',
          description: self
            ? 'Confession không hiện ở đây để giữ kín tên người viết.'
            : undefined,
        }}
      />
    </main>
  );
}
