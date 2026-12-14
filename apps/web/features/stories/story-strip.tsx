'use client';

import { PlusIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { storyClient } from '@/features/auth';
import { useMediaImage } from '@/features/media';
import { useMyProfile } from '@/features/profile';
import type { StoryPerson, StoryRing } from '@/shared/api/story-client';
import { Avatar, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { personName, ringsKey } from './model';

/**
 * Dải story của người xem. 404 nghĩa là quản trị chưa bật `release.stories`, khi
 * đó cả dải lẫn lối tạo story đều ẩn (screens.md, "Tính năng tắt").
 */
export function useStoryRings() {
  return useQuery({
    queryKey: ringsKey,
    queryFn: ({ signal }) => storyClient.rings(undefined, signal),
    staleTime: 30_000,
    retry: false,
  });
}

function RingAvatar({
  person,
  name,
}: {
  person: StoryPerson | undefined;
  name: string;
}) {
  const src = useMediaImage(person?.avatarMediaId, 160);
  return <Avatar size="lg" name={name} src={src} />;
}

function Ring({ ring, label }: { ring: StoryRing; label?: string }) {
  const name = personName(ring.author);
  return (
    <li>
      <ProgressLink
        href={'/stories/' + encodeURIComponent(ring.authorId)}
        className="story-ring"
        data-unseen={ring.unseen || undefined}
        aria-label={
          'Story của ' + (label ?? name) + (ring.unseen ? ', có tin mới' : '')
        }
      >
        <span className="story-ring-frame">
          <RingAvatar person={ring.author} name={name} />
        </span>
        <span className="story-ring-name">{label ?? name}</span>
      </ProgressLink>
    </li>
  );
}

export function StoryStrip() {
  const rings = useStoryRings();
  const profile = useMyProfile();
  const me = profile.data;
  const myAvatar = useMediaImage(me?.avatarMediaId, 160);

  if (rings.isError) return null;
  if (rings.isPending)
    return (
      <ul className="story-strip" aria-busy="true" aria-label="Đang tải story">
        {[0, 1, 2, 3].map((key) => (
          <li key={key} className="story-ring">
            <Skeleton className="size-16 rounded-full" />
            <Skeleton className="h-3 w-12" />
          </li>
        ))}
      </ul>
    );

  const items = rings.data.items;
  const mine = me ? items.find((ring) => ring.authorId === me.id) : undefined;
  const others = items.filter((ring) => ring !== mine);

  return (
    <nav aria-label="Story">
      <ul className="story-strip">
        {mine ? (
          <Ring ring={mine} label="Tin của bạn" />
        ) : (
          <li>
            <ProgressLink
              href="/stories/new"
              className="story-ring"
              aria-label="Tạo story"
            >
              <span className="story-ring-frame" data-add="">
                <Avatar
                  size="lg"
                  name={me?.displayName ?? 'Bạn'}
                  src={myAvatar}
                />
                <span className="story-ring-plus" aria-hidden="true">
                  <PlusIcon size={14} weight="bold" />
                </span>
              </span>
              <span className="story-ring-name">Tin của bạn</span>
            </ProgressLink>
          </li>
        )}
        {others.map((ring) => (
          <Ring key={ring.authorId} ring={ring} />
        ))}
      </ul>
    </nav>
  );
}
