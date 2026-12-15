'use client';

import { HeartIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import type { ReactionSummary } from '@/shared/api/p1-client';
import { cn } from '@/shared/ui';
import {
  applyReaction,
  defaultReaction,
  emptySummary,
  reactionKey,
  reactionKinds,
  reactionLabel,
} from './reaction-model';
import { useReaction } from './reactions';

/** Mốc theo docs/frontend/interactions.md §1 và states.md §3 (`ui.reaction.*`). */
const longPressMs = 350;
const debounceMs = 400;

/**
 * Chạm để thả "thích", nhấn giữ (hoặc Shift+Enter, mũi tên lên) để mở bảng cảm xúc.
 * Cập nhật lạc quan; bấm liên tục chỉ gửi trạng thái cuối, lỗi thì hoàn tác.
 */
export function ReactionButton({ postId }: { postId: string }) {
  const client = useQueryClient();
  const { data } = useReaction(postId);
  const summary = data ?? emptySummary(postId);
  const [open, setOpen] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const pickerId = useId();
  const press = useRef<number | undefined>(undefined);
  const longPressed = useRef(false);
  const pending = useRef<{
    timer: number;
    confirmed: ReactionSummary;
  } | null>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const current = reactionLabel(summary.mine);

  useEffect(
    () => () => {
      window.clearTimeout(press.current);
      if (pending.current) window.clearTimeout(pending.current.timer);
    },
    [],
  );

  useEffect(() => {
    if (open) options.current[focusIndex]?.focus();
  }, [open, focusIndex]);

  function choose(kind: string | null) {
    setOpen(false);
    const before = client.getQueryData<ReactionSummary>(reactionKey(postId));
    const base = before ?? summary;
    const confirmed = pending.current?.confirmed ?? base;
    client.setQueryData(reactionKey(postId), applyReaction(base, kind));
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = {
      confirmed,
      timer: window.setTimeout(() => void send(kind, confirmed), debounceMs),
    };
  }

  async function send(kind: string | null, confirmed: ReactionSummary) {
    pending.current = null;
    if (kind === confirmed.mine) return;
    try {
      const saved = kind
        ? await p1Client.setReaction(postId, kind)
        : await p1Client.clearReaction(postId);
      if (!pending.current) client.setQueryData(reactionKey(postId), saved);
    } catch {
      if (!pending.current) client.setQueryData(reactionKey(postId), confirmed);
      toast.error('Chưa thả được cảm xúc, bạn thử lại nhé.');
    }
  }

  function startPress() {
    longPressed.current = false;
    window.clearTimeout(press.current);
    press.current = window.setTimeout(() => {
      longPressed.current = true;
      setFocusIndex(0);
      setOpen(true);
    }, longPressMs);
  }

  function endPress() {
    window.clearTimeout(press.current);
  }

  return (
    <div
      className="reaction"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className={cn('action-btn', summary.mine && 'is-active')}
        aria-pressed={summary.mine !== null}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? pickerId : undefined}
        aria-label={
          (current ? 'Bỏ ' + current.label.toLowerCase() : 'Thích') +
          (summary.total ? ', ' + summary.total + ' cảm xúc' : '')
        }
        onPointerDown={startPress}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          choose(summary.mine ? null : defaultReaction);
        }}
        onKeyDown={(event) => {
          if (
            (event.key === 'Enter' && event.shiftKey) ||
            event.key === 'ArrowUp'
          ) {
            event.preventDefault();
            setFocusIndex(0);
            setOpen(true);
          }
        }}
      >
        {current && current.kind !== defaultReaction ? (
          <span aria-hidden="true" className="reaction-emoji">
            {current.emoji}
          </span>
        ) : (
          <HeartIcon
            size={20}
            weight={summary.mine ? 'fill' : 'regular'}
            aria-hidden="true"
          />
        )}
        {summary.total > 0 && (
          <span className="act-count">{summary.total}</span>
        )}
        <span className="act-label" aria-hidden="true">
          {current?.label ?? 'Thích'}
        </span>
      </button>
      {open && (
        <div
          id={pickerId}
          role="menu"
          aria-label="Chọn cảm xúc"
          className="reaction-picker"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
            } else if (
              event.key === 'ArrowRight' ||
              event.key === 'ArrowLeft'
            ) {
              event.preventDefault();
              const step = event.key === 'ArrowRight' ? 1 : -1;
              setFocusIndex(
                (index) =>
                  (index + step + reactionKinds.length) % reactionKinds.length,
              );
            }
          }}
        >
          {reactionKinds.map((item, index) => (
            <button
              key={item.kind}
              ref={(node) => {
                options.current[index] = node;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={summary.mine === item.kind}
              aria-label={item.label}
              title={item.label}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() =>
                choose(summary.mine === item.kind ? null : item.kind)
              }
            >
              <span aria-hidden="true">{item.emoji}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
