'use client';

import {
  LockSimpleIcon,
  MaskHappyIcon,
  PaperPlaneTiltIcon,
  PencilSimpleLineIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Button } from '@/shared/ui';
import type { CreatePost } from '@/shared/api/p1-client';

type Mode = 'named' | 'anonymous';

export function Composer({
  publish,
  locked,
  announce,
}: {
  publish: (post: CreatePost) => Promise<boolean>;
  locked: boolean;
  announce: (message: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('named');
  const [drafts, setDrafts] = useState<Record<Mode, string>>({
    named: '',
    anonymous: '',
  });
  const anonymous = mode === 'anonymous';
  const draft = drafts[mode];
  const label = anonymous ? 'Gửi confession' : 'Đăng bài';

  function changeMode(next: Mode) {
    setMode(next);
    if (draft.trim() && next === 'named') {
      announce(
        'Đã chuyển sang bài viết thường, bài sẽ hiện tên bạn. Bản nháp confession vẫn được giữ.',
      );
    }
  }

  return (
    <form
      className="composer"
      data-anonymous={anonymous}
      id="composer"
      tabIndex={-1}
      onSubmit={async (event) => {
        event.preventDefault();
        if (locked || !draft.trim()) return;
        if (await publish({ body: draft.trim(), anonymous })) {
          setDrafts((previous) => ({ ...previous, [mode]: '' }));
        }
      }}
    >
      <fieldset disabled={locked}>
        <legend className="sr-only">Chế độ hiển thị danh tính</legend>
        <div className="segments">
          <label>
            <input
              type="radio"
              name="post-mode"
              value="named"
              checked={!anonymous}
              onChange={() => changeMode('named')}
            />
            <PencilSimpleLineIcon size={20} aria-hidden="true" /> Bài viết
          </label>
          <label>
            <input
              type="radio"
              name="post-mode"
              value="anonymous"
              checked={anonymous}
              onChange={() => changeMode('anonymous')}
            />
            <MaskHappyIcon size={20} aria-hidden="true" /> Confession
          </label>
        </div>
        <label htmlFor="post-body" className="sr-only">
          {anonymous ? 'Nội dung confession' : 'Nội dung bài viết'}
        </label>
        <textarea
          id="post-body"
          value={draft}
          rows={3}
          aria-describedby="composer-privacy"
          placeholder={
            anonymous
              ? 'Có chuyện gì bạn muốn gửi ẩn danh?'
              : 'Hôm nay ở trường có gì vui?'
          }
          onChange={(event) =>
            setDrafts({ ...drafts, [mode]: event.target.value })
          }
        />
        {anonymous && (
          <p className="composer-destination">
            Gửi tới <strong>LTT Confession</strong>
          </p>
        )}
        <div className="composer-footer">
          <p id="composer-privacy">
            {anonymous && <LockSimpleIcon size={16} aria-hidden="true" />}
            {anonymous
              ? 'Danh tính của bạn được ẩn khi đăng.'
              : 'Bài viết sẽ hiện tên của bạn.'}
          </p>
          <Button
            type="submit"
            disabled={!draft.trim()}
            pending={locked}
            icon={<PaperPlaneTiltIcon size={20} aria-hidden="true" />}
          >
            {label}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
