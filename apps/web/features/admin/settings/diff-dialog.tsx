'use client';

import { ArrowRightIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/shared/ui';

export type DiffEntry = {
  key: string;
  label: string;
  context: string;
  before: string;
  after: string;
  highRisk: boolean;
};

/** Bảng khác biệt trước khi ghi; khoá rủi ro cao bắt nhập lý do (Plan 2 §8.11). */
export function DiffDialog({
  title,
  entries,
  confirmLabel,
  saving,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  entries: readonly DiffEntry[];
  confirmLabel: string;
  saving: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (reason: string | undefined) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const highRisk = entries.some((entry) => entry.highRisk);
  const missingReason = highRisk && !reason.trim();

  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement;
    node?.showModal();
    return () => {
      node?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog diff-dialog"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <h2 id={heading}>{title}</h2>
      <ul className="diff-list">
        {entries.map((entry) => (
          <li key={entry.key} data-risk={entry.highRisk ? 'high' : undefined}>
            <p className="diff-label">
              {entry.label}
              {entry.highRisk && (
                <span className="badge badge-danger">Rủi ro cao</span>
              )}
            </p>
            <p className="diff-context">{entry.context}</p>
            <p className="diff-values">
              <span className="diff-before">{entry.before}</span>
              <ArrowRightIcon size={14} aria-label="thành" />
              <span className="diff-after">{entry.after}</span>
            </p>
          </li>
        ))}
      </ul>
      <label className="diff-reason" htmlFor={reasonId}>
        <span>
          Lý do thay đổi
          {highRisk
            ? ' (bắt buộc vì có cài đặt rủi ro cao)'
            : ' (không bắt buộc)'}
        </span>
        <textarea
          id={reasonId}
          className="setting-input setting-textarea"
          rows={2}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ví dụ: tăng giới hạn cho đợt thi học kỳ"
        />
      </label>
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <Button
          variant="secondary"
          autoFocus
          disabled={saving}
          onClick={onClose}
        >
          Xem lại
        </Button>
        <Button
          variant={highRisk ? 'danger' : 'primary'}
          disabled={missingReason || saving}
          onClick={() => onConfirm(reason.trim() || undefined)}
        >
          {saving ? 'Đang lưu…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
