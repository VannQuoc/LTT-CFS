'use client';

import {
  ImageSquareIcon,
  PencilSimpleIcon,
  StarIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { storyClient } from '@/features/auth';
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

const accepted = 'image/jpeg,image/png,image/webp,image/gif,video/mp4';
type Stage = 'idle' | 'uploading' | 'processing' | 'posting';
const stageText: Record<Exclude<Stage, 'idle'>, string> = {
  uploading: 'Đang tải lên…',
  processing: 'Đang xử lý…',
  posting: 'Đang đăng…',
};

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
      return 'Tệp hoặc chữ chưa hợp lệ.';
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
  const video = file?.type === 'video/mp4';
  const busy = stage !== 'idle';

  useEffect(() => {
    const url = file ? localPreview(file) : undefined;
    setPreview(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  function close() {
    if (window.history.length > 1) router.back();
    else router.push('/feed');
  }

  async function post() {
    if (!file || busy) return;
    try {
      setStage('uploading');
      const done = await uploadMedia('story', file, (next) => setStage(next));
      if (done.state === 'rejected')
        throw new StoryUploadError(
          video
            ? 'Video không qua kiểm tra: có thể quá dài, quá nặng hoặc sai khung hình.'
            : 'Ảnh không qua kiểm tra.',
        );
      if (done.state !== 'ready')
        throw new StoryUploadError(
          'Tệp xử lý lâu quá. Đợi một lát rồi đăng lại nhé.',
        );
      setStage('posting');
      const value = text.trim();
      await storyClient.create({
        mediaId: done.id,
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
        <Button onClick={() => void post()} pending={busy} disabled={!file}>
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
              <strong>Chọn ảnh hoặc video</strong>
              <span>Hiện trên đầu bảng tin trong 24 giờ</span>
            </label>
          )}
          {text.trim() && (
            <StoryOverlayText
              overlay={{ text: text.trim(), style, background }}
              preview
            />
          )}
          {preview && !busy && (
            <label htmlFor={inputId} className="story-change">
              <PencilSimpleIcon size={16} aria-hidden="true" />
              Đổi tệp
            </label>
          )}
          <input
            id={inputId}
            type="file"
            accept={accepted}
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              if (picked) {
                if (accepted.split(',').includes(picked.type)) setFile(picked);
                else
                  toast.error(
                    'Chỉ nhận ảnh JPEG, PNG, WebP, GIF hoặc video MP4.',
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
