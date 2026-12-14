'use client';

import {
  ClockIcon,
  ForkKnifeIcon,
  MoneyIcon,
  SignInIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { formatScore, priceRange } from '@/features/campus/format';
import { Stars } from '@/features/campus/stars';
import { ConfessionNote } from '@/features/confession';
import { noteColorSeed } from '@/features/confession/note-color';
import { PostCard } from '@/features/post';
import { SocialLinks } from '@/features/profile/social-links';
import { gatewayFetch } from '@/shared/api/gateway-fetch';
import { createGuestClient } from '@/shared/api/guest-client';
import type { GuestPost, GuestPreview } from '@/shared/api/guest-client';
import { P1Error } from '@/shared/api/p1-client';
import { Avatar, Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';

const guestClient = createGuestClient(gatewayFetch);

/**
 * Trang khách mở từ link chia sẻ (F11): xem ngay không cần đăng nhập, chỉ dữ liệu
 * công khai, lời mời đăng nhập nhẹ và không che nội dung (R7).
 */
export function GuestView({ token }: { token: string }) {
  const query = useQuery({
    queryKey: ['guest', token],
    queryFn: ({ signal }) => guestClient.resolve(token, signal),
    retry: false,
  });

  return (
    <main className="guest-main" aria-labelledby="guest-title">
      {query.isPending ? (
        <div aria-busy="true" className="row-list">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : query.isError ? (
        query.error instanceof P1Error && query.error.status === 404 ? (
          <EmptyState
            title="Link này không còn mở được"
            description="Link có thể đã hết hạn, bị thu hồi, hoặc nội dung không còn công khai. Đăng nhập để xem nếu bạn là học sinh của trường."
            action={<SignInActions />}
          />
        ) : (
          <ErrorState
            title={
              query.error instanceof P1Error && query.error.status === 429
                ? 'Bạn mở hơi nhiều, thử lại sau ít phút nhé'
                : 'Chưa tải được nội dung'
            }
            action={
              <Button variant="secondary" onClick={() => void query.refetch()}>
                Thử lại
              </Button>
            }
          />
        )
      ) : (
        <>
          <Preview data={query.data} />
          <InviteCard kind={query.data.kind} />
        </>
      )}
    </main>
  );
}

function Preview({ data }: { data: GuestPreview }) {
  if (data.kind === 'post')
    return (
      <>
        <h1 id="guest-title" className="sr-only">
          {data.item.author ? 'Bài viết' : 'Confession'}
        </h1>
        <GuestPostCard post={data.item} />
      </>
    );
  if (data.kind === 'place') {
    const place = data.item;
    return (
      <section className="detail-card" aria-labelledby="guest-title">
        <div className="detail-head">
          <span className="item-avatar is-food is-large" aria-hidden="true">
            <ForkKnifeIcon size={28} />
          </span>
          <h1 id="guest-title" className="detail-name">
            {place.name}
          </h1>
        </div>
        <div className="score-big">
          <strong>{formatScore(place.rating)}</strong>
          <span>
            <Stars value={place.rating} />
            <span className="page-hint">
              {place.reviewCount === 0
                ? 'Chưa có đánh giá'
                : place.reviewCount + ' đánh giá'}
            </span>
          </span>
        </div>
        <ul className="fact-list">
          <li>
            <MoneyIcon size={18} aria-hidden="true" />
            {priceRange(place.priceMin, place.priceMax)} một phần
          </li>
          {place.hours && (
            <li>
              <ClockIcon size={18} aria-hidden="true" />
              {place.hours}
            </li>
          )}
        </ul>
      </section>
    );
  }
  const profile = data.item;
  return (
    <>
      <header className="profile-header">
        <Avatar name={profile.displayName} size="lg" />
        <div>
          <h1 id="guest-title" className="profile-name">
            {profile.displayName}
          </h1>
          <p className="profile-handle">@{profile.handle}</p>
        </div>
      </header>
      {profile.bio && <p className="profile-bio">{profile.bio}</p>}
      {profile.socialLinks && profile.socialLinks.length > 0 && (
        <SocialLinks links={profile.socialLinks} />
      )}
      <h2 className="section-title">Bài công khai</h2>
      {data.posts.length === 0 ? (
        <p className="page-hint">Chưa có bài công khai nào.</p>
      ) : (
        <div className="post-list">
          {data.posts.map((post) => (
            <GuestPostCard key={post.id} post={post} headingLevel="h3" />
          ))}
        </div>
      )}
    </>
  );
}

function GuestPostCard({
  post,
  headingLevel = 'h2',
}: {
  post: GuestPost;
  headingLevel?: 'h2' | 'h3';
}) {
  if (!post.author)
    return (
      <ConfessionNote
        body={post.body}
        number={post.confessionNumber}
        colorIndex={noteColorSeed(post)}
        headingLevel={headingLevel}
      />
    );
  return (
    <PostCard
      displayName={post.author.displayName}
      body={post.body}
      headingLevel={headingLevel}
    />
  );
}

function SignInActions() {
  return (
    <div className="guest-actions">
      <Button asChild>
        <Link href="/register">Tạo tài khoản</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link href="/login">
          <SignInIcon size={18} aria-hidden="true" />
          Đăng nhập
        </Link>
      </Button>
    </div>
  );
}

const inviteText: Record<GuestPreview['kind'], string> = {
  post: 'Vào LTT CFS để thả cảm xúc, bình luận và xem thêm confession của trường.',
  profile: 'Vào LTT CFS để theo dõi và nhắn tin cho bạn này.',
  place: 'Vào LTT CFS để xem ảnh, đánh giá và các quán khác quanh trường.',
};

function InviteCard({ kind }: { kind: GuestPreview['kind'] }) {
  return (
    <aside className="guest-invite" aria-label="Lời mời tham gia">
      <p>{inviteText[kind]}</p>
      <SignInActions />
    </aside>
  );
}
