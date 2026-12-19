'use client';

import {
  GlobeHemisphereEastIcon,
  GraduationCapIcon,
  LockSimpleIcon,
  UsersFourIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { p1Client, useAccount, useActingAccount } from '@/features/auth';
import { ImagePicker, useImageUpload } from '@/features/media';
import { useMyProfile } from '@/features/profile';
import { P1Error } from '@/shared/api/p1-client';
import type { PostExpiry } from '@/shared/api/p1-client';
import { Avatar, Button, cn } from '@/shared/ui';
import { audienceChoices, expiryChoices } from './audience';
import type { AudienceIcon, Kind } from './audience';

/** Giới hạn hiển thị bộ đếm; server vẫn kiểm theo khoá config của Content. */
const maxChars = 2000;
/** Trần của hợp đồng (`mediaAssetIds`); server có thể giới hạn chặt hơn. */
const maxImages = 10;
const draftKey = (kind: Kind) => 'ltt-compose-draft-' + kind;
const icons: Record<AudienceIcon, Icon> = {
  public: GlobeHemisphereEastIcon,
  school: GraduationCapIcon,
  followers: UsersThreeIcon,
  group: UsersFourIcon,
};

function readDraft(kind: Kind) {
  try {
    return sessionStorage.getItem(draftKey(kind)) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(kind: Kind, value: string) {
  try {
    if (value) sessionStorage.setItem(draftKey(kind), value);
    else sessionStorage.removeItem(draftKey(kind));
  } catch {
    // Trình duyệt chặn sessionStorage thì bỏ qua, bản nháp vẫn còn trong ô nhập.
  }
}

function failureText(cause: unknown, kind: Kind) {
  if (cause instanceof P1Error) {
    if (cause.status === 400 || cause.status === 422)
      return 'Nội dung chưa hợp lệ. Kiểm tra độ dài rồi gửi lại.';
    if (cause.status === 403)
      return kind === 'confession'
        ? 'Bạn chưa gửi được confession tới nơi này. Có thể bạn chưa vào nhóm trường hoặc confession đang tạm đóng.'
        : 'Bạn chưa có quyền đăng tới nơi này.';
    if (cause.status === 429)
      return 'Bạn gửi hơi nhanh, đợi một chút rồi thử lại nhé.';
  }
  return 'Chưa gửi được. Bản nháp vẫn còn, bạn thử lại nhé.';
}

export function ComposeForm() {
  const params = useSearchParams();
  const router = useRouter();
  const client = useQueryClient();
  const account = useAccount();
  const profile = useMyProfile();
  const { acting, accounts, setActing } = useActingAccount();
  const [kind, setKind] = useState<Kind>(
    params.get('type') === 'post' ? 'post' : 'confession',
  );
  const [drafts, setDrafts] = useState<Record<Kind, string>>({
    confession: '',
    post: '',
  });
  const [audience, setAudience] = useState<Record<Kind, string>>({
    confession: 'public',
    post: 'public',
  });
  const [expiry, setExpiry] = useState<PostExpiry | null>(null);
  const images = useImageUpload('post', maxImages);
  const [state, setState] = useState<'idle' | 'pending' | 'slow'>('idle');
  const sending = useRef(false);
  const fieldId = useId();
  const counterId = useId();
  const privacyId = useId();
  const schoolId = profile.data?.schoolId ?? null;
  // Trang đầu đủ cho hầu hết học sinh (`community.group.pageSize`).
  const memberships = useQuery({
    queryKey: ['memberships', 'me'],
    queryFn: ({ signal }) => p1Client.myMemberships(undefined, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const draft = drafts[kind];
  const length = draft.trim().length;
  const tooLong = draft.length > maxChars;
  const confession = kind === 'confession';
  const ownName =
    (account.status === 'ready' && account.account.displayName) || 'Bạn';
  // Confession luôn ẩn danh nên không bao giờ đăng thay trang.
  const actAs = confession ? null : acting;
  const name = actAs?.name ?? ownName;

  useEffect(() => {
    setDrafts({ confession: readDraft('confession'), post: readDraft('post') });
  }, []);

  function update(value: string) {
    setDrafts((previous) => ({ ...previous, [kind]: value }));
    writeDraft(kind, value);
  }

  function switchKind(next: Kind) {
    setKind(next);
    router.replace('/compose?type=' + next, { scroll: false });
  }

  const options = audienceChoices(
    kind,
    memberships.data?.items ?? null,
    schoolId,
  );
  // Lựa chọn cũ không còn hợp lệ (mất quyền, đổi loại bài) thì về công khai.
  const selected =
    options.find((option) => option.id === audience[kind]) ?? options[0]!;

  function buildAudience() {
    return selected.audience;
  }

  async function submit() {
    if (sending.current || !length || tooLong || images.busy) return;
    sending.current = true;
    setState('pending');
    const slow = window.setTimeout(() => setState('slow'), 4000);
    try {
      const saved = await p1Client.createPost(
        {
          body: draft.trim(),
          anonymous: confession,
          audience: buildAudience(),
          ...(images.readyIds.length ? { mediaIds: images.readyIds } : {}),
          ...(expiry ? { expiry } : {}),
        },
        actAs?.id,
      );
      writeDraft(kind, '');
      setDrafts((previous) => ({ ...previous, [kind]: '' }));
      setExpiry(null);
      for (const item of images.items) images.remove(item.key);
      void client.invalidateQueries({ queryKey: ['posts'] });
      toast(confession ? 'Đã gửi confession.' : 'Đã đăng bài viết.', {
        action: {
          label: 'Xem',
          onClick: () => router.push('/p/' + encodeURIComponent(saved.id)),
        },
      });
      router.push(confession ? '/feed?tab=confessions' : '/feed');
    } catch (cause) {
      toast.error(failureText(cause, kind));
    } finally {
      window.clearTimeout(slow);
      sending.current = false;
      setState('idle');
    }
  }

  const pending = state !== 'idle';

  return (
    <form
      className="compose"
      data-kind={kind}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="compose-bar">
        <Button
          variant="ghost"
          onClick={() =>
            window.history.length > 1 ? router.back() : router.push('/feed')
          }
        >
          Huỷ
        </Button>
        <div className="segmented" role="radiogroup" aria-label="Loại bài">
          {(['confession', 'post'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={kind === option}
              disabled={pending}
              onClick={() => switchKind(option)}
            >
              {option === 'confession' ? 'Confession' : 'Bài viết'}
            </button>
          ))}
        </div>
        <Button
          type="submit"
          pending={pending}
          disabled={!length || tooLong || images.busy}
        >
          {state === 'slow'
            ? 'Mạng chậm…'
            : pending
              ? 'Đang gửi…'
              : confession
                ? 'Gửi'
                : 'Đăng'}
        </Button>
      </div>

      <h1 className="sr-only">{confession ? 'Viết confession' : 'Viết bài'}</h1>

      {confession ? (
        <div className="compose-note">
          <span className="note-tape" aria-hidden="true" />
          <label htmlFor={fieldId} className="compose-note-label">
            Confession mới
          </label>
          <textarea
            id={fieldId}
            value={draft}
            rows={7}
            maxLength={maxChars + 200}
            placeholder="Có điều gì bạn muốn nói mà chưa dám?"
            aria-describedby={counterId + ' ' + privacyId}
            disabled={pending}
            onChange={(event) => update(event.target.value)}
          />
          <span
            id={counterId}
            className={cn('compose-counter', tooLong && 'is-over')}
          >
            {draft.length}/{maxChars}
          </span>
        </div>
      ) : (
        <div className="compose-post">
          <Avatar name={name} />
          <div className="compose-post-field">
            <label htmlFor={fieldId} className="compose-post-name">
              {name}
            </label>
            <textarea
              id={fieldId}
              value={draft}
              rows={6}
              maxLength={maxChars + 200}
              placeholder="Hôm nay ở trường có gì vui?"
              aria-describedby={counterId + ' ' + privacyId}
              disabled={pending}
              onChange={(event) => update(event.target.value)}
            />
            <span
              id={counterId}
              className={cn('compose-counter', tooLong && 'is-over')}
            >
              {draft.length}/{maxChars}
            </span>
          </div>
        </div>
      )}

      <div className="compose-images">
        <ImagePicker label="Ảnh" upload={images} max={maxImages} />
      </div>

      {!confession && accounts.length > 0 && (
        <fieldset className="compose-section" disabled={pending}>
          <legend>Đăng với tư cách</legend>
          <div className="choice-list">
            {[
              { id: null, name: ownName, hint: 'Tên của bạn' },
              ...accounts.map((page) => ({
                id: page.id,
                name: page.name,
                hint: 'Trang bạn quản lý',
              })),
            ].map((option) => (
              <label key={option.id ?? 'me'} className="choice">
                <input
                  type="radio"
                  name="act-as"
                  checked={(acting?.id ?? null) === option.id}
                  onChange={() => setActing(option.id)}
                />
                <Avatar size="sm" name={option.name} />
                <span>
                  <strong>{option.name}</strong>
                  <span>{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="compose-section" disabled={pending}>
        <legend>{confession ? 'Gửi tới' : 'Ai xem được'}</legend>
        <div className="choice-list">
          {options.map(({ id, label, hint, icon }) => {
            const OptionIcon = icons[icon];
            return (
              <label key={id} className="choice">
                <input
                  type="radio"
                  name={'audience-' + kind}
                  value={id}
                  checked={selected.id === id}
                  onChange={() =>
                    setAudience((previous) => ({ ...previous, [kind]: id }))
                  }
                />
                <OptionIcon size={20} aria-hidden="true" />
                <span>
                  <strong>{label}</strong>
                  <span>{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {options.length === 1 && profile.isSuccess && (
          <p className="compose-hint">
            Khai báo trường trong hồ sơ để đăng riêng cho trường.
          </p>
        )}
      </fieldset>

      <fieldset className="compose-section" disabled={pending}>
        <legend>Tự xoá</legend>
        <div className="chip-list" role="radiogroup" aria-label="Tự xoá sau">
          {expiryChoices.map((option) => (
            <button
              key={option.id ?? 'never'}
              type="button"
              role="radio"
              className="chip"
              aria-checked={expiry === option.id}
              onClick={() => setExpiry(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {expiry && (
          <p className="compose-hint">
            Hết hạn thì bài biến mất khỏi bảng tin và mọi trang, rồi được xoá
            hẳn.
          </p>
        )}
      </fieldset>

      <p id={privacyId} className="compose-privacy">
        <LockSimpleIcon size={16} aria-hidden="true" />
        {confession
          ? 'Tên và ảnh của bạn được ẩn với mọi người. Thời gian đăng được làm tròn. Viết #hashtag để mọi người dễ tìm; confession không gắn thẻ bạn bè.'
          : actAs
            ? 'Bài viết hiện tên trang ' +
              actAs.name +
              ', không hiện tên bạn. Viết #hashtag hoặc @tên để nhắc bạn bè.'
            : 'Bài viết hiện tên của bạn. Viết #hashtag hoặc @tên để nhắc bạn bè.'}
      </p>
    </form>
  );
}
