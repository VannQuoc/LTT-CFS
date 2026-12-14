'use client';

import {
  EyeIcon,
  PauseIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  StarIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { storyClient } from '@/features/auth';
import { useMediaImage } from '@/features/media';
import { useMyProfile } from '@/features/profile';
import type { Story } from '@/shared/api/story-client';
import { fullTime, relativeTime } from '@/shared/lib/time';
import { Avatar, Button } from '@/shared/ui';
import {
  nextAuthor,
  personName,
  previousAuthor,
  ringsKey,
  startIndex,
  storyTiming,
} from './model';
import { StoryOverlayText } from './overlay-text';
import { ReplyBar } from './reply-bar';
import { useStoryRings } from './story-strip';
import { ViewersSheet } from './viewers-sheet';

const authorKey = (id: string) => ['stories', 'author', id] as const;

function StoryMedia({
  story,
  paused,
  muted,
  onReady,
  onVideo,
}: {
  story: Story;
  paused: boolean;
  muted: boolean;
  onReady: () => void;
  onVideo: (video: HTMLVideoElement | null) => void;
}) {
  // URL ký ngắn hạn; Media chưa cấp được thì hỏi lại sau ít giây.
  const asset = useQuery({
    queryKey: ['stories', 'asset', story.id],
    queryFn: ({ signal }) => storyClient.asset(story.id, signal),
    staleTime: 30_000,
    retry: false,
    refetchInterval: (query) => (query.state.data?.url === null ? 2000 : false),
  });
  // Có poster thì chắc chắn là video, kể cả khi backend chưa gửi `mediaType`.
  const [kind, setKind] = useState(
    story.mediaType ?? (asset.data?.posterUrl ? 'video' : 'image'),
  );
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = video.current;
    if (!node) return;
    if (paused) node.pause();
    else void node.play().catch(() => undefined);
  }, [paused, kind, asset.data?.url]);

  const url = asset.data?.url;
  if (asset.isError)
    return <p className="story-media-error">Story này không còn xem được.</p>;
  if (!url) return <span className="story-media-wait" aria-hidden="true" />;
  return kind === 'video' ? (
    <video
      ref={(node) => {
        video.current = node;
        onVideo(node);
      }}
      key={url}
      className="story-media"
      src={url}
      poster={asset.data?.posterUrl ?? undefined}
      muted={muted}
      playsInline
      autoPlay={!paused}
      onLoadedData={onReady}
    />
  ) : (
    <img
      key={url}
      className="story-media"
      src={url}
      alt=""
      draggable={false}
      onLoad={onReady}
      // Server chưa báo loại tệp (mediaType) thì ảnh lỗi nghĩa là video.
      onError={() => !story.mediaType && setKind('video')}
    />
  );
}

function AuthorAvatar({ story }: { story: Story }) {
  const src = useMediaImage(story.author?.avatarMediaId, 160);
  return <Avatar size="sm" name={personName(story.author)} src={src} />;
}

/**
 * Trình xem story toàn màn hình (Plan 2 §8.6): chạm trái/phải, giữ để dừng, vuốt
 * xuống để đóng, phím mũi tên và Esc; trả lời bằng tin nhắn.
 */
export function StoryViewer({ authorId }: { authorId: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const profile = useMyProfile();
  const rings = useStoryRings();
  const list = useQuery({
    queryKey: authorKey(authorId),
    queryFn: ({ signal }) => storyClient.byAuthor(authorId, signal),
    staleTime: 15_000,
    retry: false,
  });
  const items = list.data?.items ?? [];
  const [index, setIndex] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [typing, setTyping] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ready, setReady] = useState(false);
  const [isVideo, setIsVideo] = useState(false);
  const bar = useRef<HTMLSpanElement>(null);
  const elapsed = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const marked = useRef(new Set<string>());
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);

  const mine = profile.data?.id === authorId;
  const story = index === null ? undefined : items[index];
  const paused = held || userPaused || typing || viewersOpen || hidden;

  useEffect(() => {
    if (list.data && index === null) setIndex(startIndex(list.data.items));
  }, [list.data, index]);

  const close = useCallback(() => {
    void client.invalidateQueries({ queryKey: ringsKey });
    if (window.history.length > 1) router.back();
    else router.push('/feed');
  }, [client, router]);

  const goAuthor = useCallback(
    (next: string | null) => {
      if (!next) return close();
      void client.invalidateQueries({ queryKey: ringsKey });
      router.replace('/stories/' + encodeURIComponent(next));
    },
    [client, close, router],
  );

  const next = useCallback(() => {
    if (index === null) return;
    if (index < items.length - 1) setIndex(index + 1);
    else goAuthor(nextAuthor(rings.data?.items ?? [], authorId));
  }, [authorId, goAuthor, index, items.length, rings.data]);

  const previous = useCallback(() => {
    if (index === null) return;
    if (index > 0) setIndex(index - 1);
    else {
      const before = previousAuthor(rings.data?.items ?? [], authorId);
      if (before) goAuthor(before);
      else elapsed.current = 0;
    }
  }, [authorId, goAuthor, index, rings.data]);

  // Đổi story thì chạy lại từ đầu và chờ tệp tải xong.
  useEffect(() => {
    elapsed.current = 0;
    setReady(false);
    setIsVideo(false);
    videoRef.current = null;
    bar.current?.style.setProperty('--story-progress', '0');
  }, [story?.id]);

  // Đánh dấu đã xem một lần cho mỗi story của người khác.
  useEffect(() => {
    if (!story || !ready || mine || story.seen) return;
    if (marked.current.has(story.id)) return;
    marked.current.add(story.id);
    void storyClient
      .viewed(story.id)
      .then(() =>
        client.setQueryData(
          authorKey(authorId),
          (data: { items: Story[] } | undefined) =>
            data && {
              items: data.items.map((item) =>
                item.id === story.id ? { ...item, seen: true } : item,
              ),
            },
        ),
      )
      .catch(() => marked.current.delete(story.id));
  }, [authorId, client, mine, ready, story]);

  // Thanh tiến trình: ảnh theo nhịp cố định, video theo thời lượng thật.
  useEffect(() => {
    if (!story || !ready || paused) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const video = videoRef.current;
      let ratio: number;
      if (video && video.duration > 0) {
        ratio = video.currentTime / video.duration;
        if (video.ended) ratio = 1;
      } else {
        elapsed.current += now - last;
        ratio = elapsed.current / storyTiming.imageMs;
      }
      last = now;
      bar.current?.style.setProperty('--story-progress', String(ratio));
      if (ratio >= 1) next();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [next, paused, ready, story]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [role="dialog"]')) return;
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') previous();
      else if (event.key === 'Escape') close();
      else if (event.key === ' ') {
        event.preventDefault();
        setUserPaused((value) => !value);
      } else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, next, previous]);

  function pointerDown(event: React.PointerEvent) {
    if (event.button !== 0) return;
    const timer = window.setTimeout(() => setHeld(true), storyTiming.holdMs);
    press.current = { x: event.clientX, y: event.clientY, timer };
  }
  function pointerUp(event: React.PointerEvent<HTMLElement>) {
    const start = press.current;
    press.current = null;
    if (!start) return;
    window.clearTimeout(start.timer);
    if (held) return setHeld(false);
    if (event.clientY - start.y > storyTiming.swipeClosePx) return close();
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) previous();
    else next();
  }

  if (list.isError || (list.isSuccess && items.length === 0))
    return (
      <main className="story-viewer" data-empty="">
        <p>Story này đã hết hạn hoặc bạn không còn xem được.</p>
        <Button variant="secondary" onClick={close}>
          Đóng
        </Button>
      </main>
    );

  return (
    <main className="story-viewer" aria-label="Xem story">
      <div className="story-stage">
        {story && (
          <StoryMedia
            key={story.id}
            story={story}
            paused={paused}
            muted={muted}
            onReady={() => setReady(true)}
            onVideo={(node) => {
              videoRef.current = node;
              if (node) setIsVideo(true);
            }}
          />
        )}
        {story?.overlay && <StoryOverlayText overlay={story.overlay} />}
        <div
          className="story-tap"
          aria-hidden="true"
          onPointerDown={pointerDown}
          onPointerUp={pointerUp}
          onPointerCancel={() => {
            if (press.current) window.clearTimeout(press.current.timer);
            press.current = null;
            setHeld(false);
          }}
          onContextMenu={(event) => event.preventDefault()}
        />

        <header className="story-top">
          <ol className="story-progress" aria-label="Tiến trình story">
            {items.map((item, position) => (
              <li
                key={item.id}
                data-state={
                  index === null || position > index
                    ? 'next'
                    : position < index
                      ? 'done'
                      : 'current'
                }
              >
                <span ref={position === index ? bar : undefined} />
              </li>
            ))}
          </ol>
          {story && (
            <div className="story-author">
              <AuthorAvatar story={story} />
              {story.author?.handle ? (
                <Link
                  href={'/u/' + encodeURIComponent(story.author.handle)}
                  className="story-author-name"
                >
                  {personName(story.author)}
                </Link>
              ) : (
                <span className="story-author-name">
                  {mine ? 'Tin của bạn' : personName(story.author)}
                </span>
              )}
              <time
                dateTime={story.createdAt}
                title={fullTime(story.createdAt)}
              >
                {relativeTime(story.createdAt)}
              </time>
              {story.audience === 'close_friends' && (
                <span className="story-badge">
                  <StarIcon size={12} weight="fill" aria-hidden="true" />
                  Bạn thân
                </span>
              )}
              <span className="story-controls">
                {isVideo || story.mediaType === 'video' ? (
                  <button
                    type="button"
                    className="icon-control"
                    aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                    onClick={() => setMuted((value) => !value)}
                  >
                    {muted ? (
                      <SpeakerSlashIcon size={20} aria-hidden="true" />
                    ) : (
                      <SpeakerHighIcon size={20} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="icon-control"
                  aria-label={userPaused ? 'Phát tiếp' : 'Tạm dừng'}
                  onClick={() => setUserPaused((value) => !value)}
                >
                  {userPaused ? (
                    <PlayIcon size={20} weight="fill" aria-hidden="true" />
                  ) : (
                    <PauseIcon size={20} weight="fill" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="icon-control"
                  aria-label="Đóng story"
                  onClick={close}
                >
                  <XIcon size={22} aria-hidden="true" />
                </button>
              </span>
            </div>
          )}
        </header>
      </div>

      {story && (
        <footer className="story-bottom">
          {mine ? (
            <button
              type="button"
              className="story-viewers-button"
              onClick={() => setViewersOpen(true)}
            >
              <EyeIcon size={20} aria-hidden="true" />
              Người đã xem
            </button>
          ) : (
            <ReplyBar story={story} onFocusChange={setTyping} />
          )}
        </footer>
      )}
      {story && mine && (
        <ViewersSheet
          storyId={story.id}
          open={viewersOpen}
          onOpenChange={setViewersOpen}
        />
      )}
    </main>
  );
}
