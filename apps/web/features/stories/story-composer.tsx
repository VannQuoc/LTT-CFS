'use client';

import {
  ImageSquareIcon,
  PencilSimpleIcon,
  StarIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { mediaClient, storyClient } from '@/features/auth';
import { uploadMedia } from '@/features/media';
import { P1Error } from '@/shared/api/p1-client';
import { localPreview } from '@/shared/lib/image';
import { storyBackgrounds, storyStyles } from '@/shared/api/story-client';
import type {
  StoryAudience,
  StoryBackground,
  StoryStyle,
} from '@/shared/api/story-client';
import { Button } from '@/shared/ui';
import { CloseFriendsSheet } from './close-friends-sheet';
import { backgroundLabels, ringsKey, styleLabels } from './model';
import { StoryOverlayText } from './overlay-text';
import { videoLimits } from './video-plan';
import type { CompressedVideo } from './video';

const images = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
// Video gốc ở định dạng phổ biến của điện thoại; luôn nén lại thành MP4 trước
// khi tải lên (D-074).
const videos = ['video/mp4', 'video/quicktime', 'video/webm'];
type Stage = 'idle' | 'uploading' | 'processing' | 'posting';
const stageText: Record<Exclude<Stage, 'idle'>, string> = {
  uploading: 'Đang tải lên…',
  processing: 'Đang xử lý…',
  posting: 'Đang đăng…',
};
type Prepared =
  | { state: 'working'; progress: number }
  | { state: 'ready'; result: CompressedVideo }
  | { state: 'failed'; message: string };

class StoryUploadError extends Error {}

function failureText(cause: unknown, video: boolean) {
  if (cause instanceof StoryUploadError) return cause.message;
  if (cause instanceof P1Error) {
    if (cause.status === 404)
      return video ? 'Video story chưa được mở.' : 'Story chưa được mở.';
    if (cause.status === 403)
      return video
        ? 'Video story chưa được mở cho bạn.'
        : 'Bạn chưa đăng được story.';
    if (cause.status === 413) return 'Tệp quá lớn.';
    if (cause.status === 400 || cause.status === 422)
      return video
        ? 'Video chưa đạt yêu cầu của máy chủ. Thử video ngắn hơn nhé.'
        : 'Tệp hoặc chữ chưa hợp lệ.';
    if (cause.status === 429) return 'Bạn đăng nhanh quá, chờ một chút nhé.';
  }
  return 'Chưa đăng được story, thử lại nhé.';
}

/** Tạo story (Plan 2 §8.6): ảnh hoặc video, chữ 4 kiểu, 3 kiểu nền, người xem. */
export function StoryComposer() {
  const router = useRouter();
  const client = useQueryClient();
  const inputId = useId();
  const textId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [text, setText] = useState('');
  const [style, setStyle] = useState<StoryStyle>('rounded');
  const [background, setBackground] = useState<StoryBackground>('pill');
  const [audience, setAudience] = useState<StoryAudience>('everyone');
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [stage, setStage] = useState<Stage>('idle');
  const [prepared, setPrepared] = useState<Prepared>();
  const options = useQuery({
    queryKey: ['media', 'story-video-options'],
    queryFn: ({ signal }) => mediaClient.storyVideoOptions(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const limits = useMemo(() => videoLimits(options.data), [options.data]);
  const accepted = limits ? [...images, ...videos] : images;
  const video = file ? videos.includes(file.type) : false;
  const busy = stage !== 'idle';
  const ready = !video || prepared?.state === 'ready';
  const shown =
    prepared?.state === 'ready' ? prepared.result.video : (file ?? undefined);

  useEffect(() => {
    const url = shown ? localPreview(shown) : undefined;
    setPreview(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [shown]);

  // Nén ngay khi chọn để người dùng xem trước đúng bản sẽ đăng.
  useEffect(() => {
    if (!file || !video || !limits) {
      setPrepared(undefined);
      return;
    }
    let current = true;
    setPrepared({ state: 'working', progress: 0 });
    void import('./video')
      .then(({ compressStoryVideo }) =>
        compressStoryVideo(file, limits, (progress) => {
          if (current) setPrepared({ state: 'working', progress });
        }).then((result) => {
          if (!current) return;
          setPrepared({ state: 'ready', result });
          if (result.plan.trimmed)
            toast(
              'Video dài quá nên chỉ giữ ' +
                Math.floor(limits.maxSeconds) +
                ' giây đầu.',
            );
          if (result.mutedByBrowser)
            toast(
              'Trình duyệt này chưa nén được âm thanh nên video sẽ không có tiếng.',
            );
        }),
      )
      .catch((cause: unknown) => {
        if (!current) return;
        setPrepared({
          state: 'failed',
          message:
            cause instanceof Error && cause.name === 'VideoCompressError'
              ? cause.message
              : 'Chưa nén được video này. Thử video khác nhé.',
        });
      });
    return () => {
      current = false;
    };
  }, [file, video, limits]);

  function close() {
    if (window.history.length > 1) router.back();
    else router.push('/feed');
  }

  async function upload(next: File, label: string) {
    const done = await uploadMedia('story', next, (step) => setStage(step));
    if (done.state === 'rejected')
      throw new StoryUploadError(label + ' không qua kiểm tra của máy chủ.');
    if (done.state !== 'ready')
      throw new StoryUploadError(
        'Tệp xử lý lâu quá. Đợi một lát rồi đăng lại nhé.',
      );
    return done.id;
  }

  async function post() {
    if (!file || busy || !ready) return;
    try {
      setStage('uploading');
      let mediaId: string;
      let posterMediaId: string | undefined;
      if (prepared?.state === 'ready') {
        posterMediaId = await upload(prepared.result.poster, 'Ảnh bìa video');
        mediaId = await upload(prepared.result.video, 'Video');
      } else mediaId = await upload(file, 'Ảnh');
      setStage('posting');
      const value = text.trim();
      await storyClient.create({
        mediaId,
        posterMediaId,
        audience,
        overlay: value ? { text: value, style, background } : undefined,
      });
      void client.invalidateQueries({ queryKey: ringsKey });
      toast('Đã đăng story.');
      router.push('/feed');
    } catch (cause) {
      toast.error(failureText(cause, video));
      setStage('idle');
    }
  }

  return (
    <main className="story-composer" aria-labelledby={textId + '-title'}>
      <header className="story-composer-bar">
        <button
          type="button"
          className="icon-control"
          aria-label="Huỷ tạo story"
          onClick={close}
        >
          <XIcon size={22} aria-hidden="true" />
        </button>
        <h1 id={textId + '-title'}>Tạo story</h1>
        <Button
          onClick={() => void post()}
          pending={busy}
          disabled={!file || !ready}
        >
          {busy ? stageText[stage] : 'Đăng'}
        </Button>
      </header>

      <div className="story-composer-body">
        <div className="story-canvas">
          {preview ? (
            video ? (
              <video
                className="story-media"
                src={preview}
                muted
                loop
                autoPlay
                playsInline
              />
            ) : (
              <img className="story-media" src={preview} alt="Ảnh story" />
            )
          ) : (
            <label htmlFor={inputId} className="story-pick">
              <ImageSquareIcon size={40} aria-hidden="true" />
              <strong>{limits ? 'Chọn ảnh hoặc video' : 'Chọn ảnh'}</strong>
              <span>Hiện trên đầu bảng tin trong 24 giờ</span>
            </label>
          )}
          {text.trim() && (
            <StoryOverlayText
              overlay={{ text: text.trim(), style, background }}
              preview
            />
          )}
          {prepared && prepared.state !== 'ready' && (
            <div
              className="story-compress"
              role="status"
              data-state={prepared.state}
            >
              {prepared.state === 'working' ? (
                <>
                  <strong>
                    Đang nén video {Math.round(prepared.progress * 100)}%
                  </strong>
                  <span>Làm ngay trên máy bạn, chưa gửi đi đâu cả</span>
                  <progress max={1} value={prepared.progress} />
                </>
              ) : (
                <strong>{prepared.message}</strong>
              )}
            </div>
          )}
          {preview && !busy && prepared?.state !== 'working' && (
            <label htmlFor={inputId} className="story-change">
              <PencilSimpleIcon size={16} aria-hidden="true" />
              Đổi tệp
            </label>
          )}
          <input
            id={inputId}
            type="file"
            accept={accepted.join(',')}
            className="sr-only"
            disabled={busy || prepared?.state === 'working'}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              if (picked) {
                if (accepted.includes(picked.type)) setFile(picked);
                else
                  toast.error(
                    limits
                      ? 'Chỉ nhận ảnh JPEG, PNG, WebP, GIF hoặc video MP4, MOV, WebM.'
                      : 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF.',
                  );
              }
              event.target.value = '';
            }}
          />
        </div>

        <fieldset className="story-options" disabled={busy}>
          <label htmlFor={textId} className="field-label">
            Chữ trên story
          </label>
          <input
            id={textId}
            className="story-text-input"
            value={text}
            placeholder="Viết gì đó…"
            onChange={(event) => setText(event.target.value)}
          />
          <div className="chip-list" role="radiogroup" aria-label="Kiểu chữ">
            {storyStyles.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={style === option}
                className="chip story-style-chip"
                data-style={option}
                onClick={() => setStyle(option)}
              >
                {styleLabels[option]}
              </button>
            ))}
          </div>
          <div className="chip-list" role="radiogroup" aria-label="Nền chữ">
            {storyBackgrounds.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={background === option}
                className="chip"
                onClick={() => setBackground(option)}
              >
                {backgroundLabels[option]}
              </button>
            ))}
          </div>

          <span className="field-label">Ai xem được</span>
          <div className="choice-list">
            {(
              [
                {
                  id: 'everyone',
                  label: 'Mọi người',
                  hint: 'Ai đăng nhập cũng xem được, trừ người bạn đã chặn',
                  icon: UsersThreeIcon,
                },
                {
                  id: 'close_friends',
                  label: 'Bạn thân',
                  hint: 'Chỉ người trong danh sách bạn thân',
                  icon: StarIcon,
                },
              ] as const
            ).map(({ id, label, hint, icon: OptionIcon }) => (
              <label key={id} className="choice">
                <input
                  type="radio"
                  name="story-audience"
                  checked={audience === id}
                  onChange={() => setAudience(id)}
                />
                <OptionIcon size={20} aria-hidden="true" />
                <span>
                  <strong>{label}</strong>
                  <span>{hint}</span>
                </span>
              </label>
            ))}
          </div>
          <Button variant="ghost" onClick={() => setFriendsOpen(true)}>
            Sửa danh sách bạn thân
          </Button>
        </fieldset>
      </div>
      <CloseFriendsSheet open={friendsOpen} onOpenChange={setFriendsOpen} />
    </main>
  );
}
