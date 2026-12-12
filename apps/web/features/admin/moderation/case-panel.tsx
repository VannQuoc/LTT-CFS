'use client';

import {
  EyeSlashIcon,
  HandIcon,
  InfoIcon,
  LockKeyIcon,
  TimerIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import { Button, ErrorState, Skeleton } from '@/shared/ui';
import type {
  ActionKind,
  AppealInput,
  CloseInput,
  ModerationCase,
  ModerationHistory,
  ModerationScope,
} from '../api/moderation-client';
import { moderationClient } from '../api/runtime';
import {
  actionHints,
  actionLabels,
  appealResultLabels,
  contentActions,
  escalatedFrom,
  heldByMe,
  heldByOther,
  memberActionBlocked,
  memberActions,
  moderationErrorMessage,
  priorityLabels,
  remaining,
  since,
  stateLabels,
  targetLabels,
  tierLabels,
} from './model';

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const clock = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' });

function useRefresh(id: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['moderation-queue'] }),
      client.invalidateQueries({ queryKey: ['moderation-evidence', id] }),
      client.invalidateQueries({ queryKey: ['moderation-history', id] }),
    ]);
}

/**
 * Giữ cùng mã thao tác khi gửi lại đúng nội dung (mạng chập chờn), đổi mã khi
 * nội dung đổi, để server khử trùng mà không chặn lần xử lý mới.
 */
function useOperationId() {
  const last = useRef<{ payload: string; id: string } | undefined>(undefined);
  return {
    take(payload: unknown) {
      const text = JSON.stringify(payload);
      if (last.current?.payload !== text)
        last.current = { payload: text, id: crypto.randomUUID() };
      return last.current.id;
    },
    reset() {
      last.current = undefined;
    },
  };
}

function Justification({
  rule,
  reason,
  onRule,
  onReason,
  reasonLabel = 'Lý do',
}: {
  rule: string;
  reason: string;
  onRule: (value: string) => void;
  onReason: (value: string) => void;
  reasonLabel?: string;
}) {
  const ruleId = useId();
  const reasonId = useId();
  return (
    <div className="case-fields">
      <label className="case-field" htmlFor={ruleId}>
        <span>Quy định bị vi phạm</span>
        <input
          id={ruleId}
          className="setting-input"
          value={rule}
          maxLength={128}
          required
          placeholder="Ví dụ: Tôn trọng người khác"
          onChange={(event) => onRule(event.target.value)}
        />
      </label>
      <label className="case-field" htmlFor={reasonId}>
        <span>{reasonLabel}</span>
        <textarea
          id={reasonId}
          className="setting-input setting-textarea"
          value={reason}
          maxLength={2000}
          required
          rows={3}
          placeholder="Ghi ngắn điều bạn thấy và vì sao chọn cách xử lý này. Người đăng đọc được khi xem quyết định."
          onChange={(event) => onReason(event.target.value)}
        />
      </label>
    </div>
  );
}

function Minutes({
  value,
  onChange,
  label,
  hint,
  required,
  max,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  hint: string;
  required: boolean;
  max?: number;
}) {
  const id = useId();
  return (
    <label className="case-field" htmlFor={id}>
      <span>{label}</span>
      <span className="setting-number">
        <input
          id={id}
          className="setting-input"
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          step={1}
          required={required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="setting-unit">phút</span>
      </span>
      <span className="setting-description">{hint}</span>
    </label>
  );
}

function Section({
  title,
  children,
  icon,
}: {
  title: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <section className="case-section">
      <h3 className="case-section-title">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function useEvidence(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['moderation-evidence', id],
    queryFn: ({ signal }) => moderationClient.evidence(id, signal),
    staleTime: 30_000,
    retry: false,
    enabled,
  });
}

function Evidence({ evidence }: { evidence: ReturnType<typeof useEvidence> }) {
  if (evidence.isPending)
    return (
      <div className="settings-loading">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  if (evidence.isError)
    return (
      <ErrorState
        title="Chưa đọc được bằng chứng"
        description={moderationErrorMessage(evidence.error)}
        action={
          <Button variant="secondary" onClick={() => void evidence.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  const data = evidence.data;
  return (
    <>
      {data.context?.post != null && (
        <div className="case-context">
          <p className="case-label">Bài gốc</p>
          <p className="case-body">{data.context.post}</p>
        </div>
      )}
      {data.evidence ? (
        <figure className="case-evidence">
          <figcaption className="case-evidence-head">
            <span className="case-label">
              Bản bị báo cáo (phiên bản {data.evidence.version})
            </span>
            <span
              className={
                'badge ' +
                (data.evidence.state === 'visible' ? '' : 'badge-warning')
              }
            >
              {stateLabels[data.evidence.state] ?? data.evidence.state}
            </span>
            {data.evidence.anonymous && (
              <span className="badge">
                <LockKeyIcon size={12} aria-hidden="true" /> Ẩn danh
              </span>
            )}
          </figcaption>
          <blockquote className="case-body">{data.evidence.body}</blockquote>
        </figure>
      ) : (
        <p className="setting-warning">
          <InfoIcon size={16} aria-hidden="true" /> Nội dung đã bị dọn trước khi
          ghim. Bạn vẫn có thể kết luận hồ sơ dựa trên số báo cáo.
        </p>
      )}
      {(data.context?.comments.length ?? 0) > 0 && (
        <div className="case-context">
          <p className="case-label">Bình luận xung quanh</p>
          <ul className="case-comments">
            {data.context!.comments.map((comment) => (
              <li key={comment.id}>{comment.body}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function useHistory(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['moderation-history', id],
    queryFn: ({ signal }) => moderationClient.history(id, signal),
    staleTime: 30_000,
    retry: false,
    enabled,
  });
}

function HistoryList({ history }: { history: ModerationHistory | undefined }) {
  if (!history) return null;
  if (!history.actions.length && !history.appeal)
    return (
      <p className="setting-description">Chưa có xử lý nào cho hồ sơ này.</p>
    );
  return (
    <ol className="case-history">
      {history.actions.map((action, index) => (
        <li key={index}>
          <p className="manage-name">
            {actionLabels[action.kind] ?? action.kind}
            <span className="setting-description">
              {timeFormat.format(new Date(action.at))}
            </span>
          </p>
          <p className="setting-description">
            {action.rule} · {action.reason}
          </p>
        </li>
      ))}
    </ol>
  );
}

function ActionForm({
  item,
  anonymous,
  onDone,
}: {
  item: ModerationCase;
  anonymous: boolean | undefined;
  onDone: () => Promise<unknown>;
}) {
  const [kind, setKind] = useState<ActionKind>('hide');
  const [rule, setRule] = useState('');
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const operation = useOperationId();
  const name = useId();
  const blocked = memberActionBlocked(anonymous);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const durationMinutes = kind === 'timeout' ? Number(minutes) : undefined;
    const payload = {
      kind,
      rule: rule.trim(),
      reason: reason.trim(),
      ...(durationMinutes !== undefined && { durationMinutes }),
    };
    setSaving(true);
    setError(undefined);
    try {
      await moderationClient.action(item.id, {
        ...payload,
        operationId: operation.take(payload),
      });
      operation.reset();
      toast.success('Đã áp dụng: ' + actionLabels[kind] + '.');
      setReason('');
      await onDone();
    } catch (cause) {
      setError(moderationErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const option = (value: ActionKind) => {
    const disabled = blocked && (value === 'timeout' || value === 'ban');
    return (
      <label
        key={value}
        className="action-option"
        data-checked={kind === value ? true : undefined}
        data-disabled={disabled ? true : undefined}
      >
        <input
          type="radio"
          name={name}
          value={value}
          checked={kind === value}
          disabled={disabled}
          onChange={() => setKind(value)}
        />
        <span className="action-option-text">
          <span className="manage-name">{actionLabels[value]}</span>
          <span className="setting-description">{actionHints[value]}</span>
        </span>
      </label>
    );
  };

  return (
    <form className="case-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="action-group">
        <legend className="case-label">Với nội dung</legend>
        {contentActions.map(option)}
      </fieldset>
      <fieldset className="action-group">
        <legend className="case-label">Với người đăng</legend>
        {blocked && (
          <p className="setting-description">
            <LockKeyIcon size={14} aria-hidden="true" /> Nội dung ẩn danh: chỉ
            cảnh cáo được, không hạn chế hay cấm để không lộ người đăng.
          </p>
        )}
        {memberActions.map(option)}
      </fieldset>
      {kind === 'timeout' && (
        <Minutes
          label="Thời gian hạn chế"
          hint="Người đăng được tương tác lại sau số phút này."
          value={minutes}
          onChange={setMinutes}
          required
        />
      )}
      <Justification
        rule={rule}
        reason={reason}
        onRule={setRule}
        onReason={setReason}
      />
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
      <div className="case-form-actions">
        <Button
          type="submit"
          variant={kind === 'ban' || kind === 'remove' ? 'danger' : 'primary'}
          pending={saving}
          disabled={!rule.trim() || !reason.trim()}
        >
          {actionLabels[kind]}
        </Button>
      </div>
    </form>
  );
}

function CloseForm({
  item,
  history,
  onDone,
}: {
  item: ModerationCase;
  history: ModerationHistory | undefined;
  onDone: () => Promise<unknown>;
}) {
  const last = history?.actions.at(-1);
  const sanctioned =
    history?.actions.some(({ kind }) =>
      ['warn', 'timeout', 'ban'].includes(kind),
    ) ?? false;
  const [outcome, setOutcome] = useState<CloseInput['outcome']>(
    history?.actions.length ? 'violation' : 'no_violation',
  );
  const [rule, setRule] = useState(last?.rule ?? '');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const name = useId();
  const effective = sanctioned ? 'violation' : outcome;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await moderationClient.close(item.id, {
        outcome: effective,
        rule: rule.trim(),
        reason: reason.trim(),
      });
      toast.success('Đã đóng hồ sơ.');
      await onDone();
    } catch (cause) {
      setError(moderationErrorMessage(cause));
      setSaving(false);
    }
  }

  return (
    <form className="case-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="action-group action-group-row">
        <legend className="case-label">Kết luận</legend>
        {(['violation', 'no_violation'] as const).map((value) => {
          const disabled = sanctioned && value === 'no_violation';
          return (
            <label
              key={value}
              className="action-option"
              data-checked={effective === value ? true : undefined}
              data-disabled={disabled ? true : undefined}
            >
              <input
                type="radio"
                name={name}
                checked={effective === value}
                disabled={disabled}
                onChange={() => setOutcome(value)}
              />
              <span className="action-option-text">
                <span className="manage-name">
                  {value === 'violation' ? 'Có vi phạm' : 'Không vi phạm'}
                </span>
                <span className="setting-description">
                  {value === 'violation'
                    ? 'Giữ các xử lý đã áp dụng; nội dung ẩn tạm sẽ hiện lại, nội dung đã gỡ giữ nguyên.'
                    : 'Nội dung ẩn tạm hoặc đã gỡ sẽ hiện lại.'}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {sanctioned && (
        <p className="setting-description">
          Đã cảnh cáo hoặc xử phạt người đăng nên chỉ kết luận “Có vi phạm”.
        </p>
      )}
      <Justification
        rule={rule}
        reason={reason}
        onRule={setRule}
        onReason={setReason}
        reasonLabel="Lý do kết luận"
      />
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
      <div className="case-form-actions">
        <Button
          type="submit"
          pending={saving}
          disabled={!rule.trim() || !reason.trim()}
        >
          Đóng hồ sơ
        </Button>
      </div>
    </form>
  );
}

function AppealForm({
  item,
  history,
  onDone,
}: {
  item: ModerationCase;
  history: ModerationHistory | undefined;
  onDone: () => Promise<unknown>;
}) {
  const [result, setResult] = useState<AppealInput['result']>('uphold');
  const [rule, setRule] = useState(
    history?.actions.find(({ kind }) => kind !== 'close')?.rule ?? '',
  );
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const name = useId();
  const timeout = history?.actions.some(({ kind }) => kind === 'timeout');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await moderationClient.review(item.id, {
        result,
        rule: rule.trim(),
        reason: reason.trim(),
        ...(result === 'reduce' &&
          minutes !== '' && { durationMinutes: Number(minutes) }),
      });
      toast.success('Đã gửi quyết định kháng nghị.');
      await onDone();
    } catch (cause) {
      setError(moderationErrorMessage(cause));
      setSaving(false);
    }
  }

  const hints: Record<AppealInput['result'], string> = {
    uphold: 'Quyết định cũ đúng, giữ nguyên.',
    reduce: timeout
      ? 'Rút ngắn thời gian hạn chế, hoặc để trống số phút để hạ xuống cảnh cáo.'
      : 'Hạ hình phạt xuống cảnh cáo, nội dung đã gỡ được khôi phục.',
    overturn: 'Quyết định cũ sai: khôi phục nội dung và gỡ mọi hình phạt.',
  };

  return (
    <form className="case-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="action-group">
        <legend className="case-label">Quyết định</legend>
        {(['uphold', 'reduce', 'overturn'] as const).map((value) => (
          <label
            key={value}
            className="action-option"
            data-checked={result === value ? true : undefined}
          >
            <input
              type="radio"
              name={name}
              checked={result === value}
              onChange={() => setResult(value)}
            />
            <span className="action-option-text">
              <span className="manage-name">{appealResultLabels[value]}</span>
              <span className="setting-description">{hints[value]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {result === 'reduce' && timeout && (
        <Minutes
          label="Thời gian hạn chế mới"
          hint="Phải ngắn hơn lần xử lý trước. Để trống để chỉ cảnh cáo."
          value={minutes}
          onChange={setMinutes}
          required={false}
        />
      )}
      <Justification
        rule={rule}
        reason={reason}
        onRule={setRule}
        onReason={setReason}
        reasonLabel="Lý do quyết định"
      />
      {error && (
        <p className="setting-error" role="alert">
          {error}
        </p>
      )}
      <div className="case-form-actions">
        <Button
          type="submit"
          pending={saving}
          disabled={!rule.trim() || !reason.trim()}
        >
          Gửi quyết định
        </Button>
      </div>
    </form>
  );
}

/** Chi tiết một hồ sơ: nhận giữ, xem bằng chứng, xử lý, kết luận hoặc duyệt kháng nghị. */
export function CasePanel({
  item,
  view,
  appeals,
  now,
  onClosed,
}: {
  item: ModerationCase;
  view: ModerationScope;
  appeals: boolean;
  now: number;
  onClosed: () => void;
}) {
  const refresh = useRefresh(item.id);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string>();
  const mine = heldByMe(item, now);
  const other = heldByOther(item, now);
  const escalated = escalatedFrom(item, view);
  const history = useHistory(item.id, mine);
  const evidence = useEvidence(item.id, mine);

  async function claim() {
    setClaiming(true);
    setClaimError(undefined);
    try {
      await moderationClient.claim(item.id);
      await refresh();
    } catch (cause) {
      setClaimError(moderationErrorMessage(cause));
      await refresh();
    } finally {
      setClaiming(false);
    }
  }

  async function finished() {
    await refresh();
    onClosed();
  }

  return (
    <article className="case-panel" aria-labelledby={'case-' + item.id}>
      <header className="case-head">
        <div className="setting-badges">
          <span
            className={
              'badge ' +
              (item.priority === 'urgent'
                ? 'badge-danger'
                : item.priority === 'high'
                  ? 'badge-warning'
                  : '')
            }
          >
            {priorityLabels[item.priority] ?? item.priority}
          </span>
          {item.overdue && <span className="badge badge-danger">Quá hạn</span>}
          {escalated && (
            <span className="badge">Chuyển lên từ cấp {escalated}</span>
          )}
          {appeals && <span className="badge badge-accent">Kháng nghị</span>}
        </div>
        <h2 id={'case-' + item.id}>
          {targetLabels[item.targetType] ?? item.targetType} bị báo cáo
        </h2>
        <p className="setting-description">
          {item.reportCount} người báo cáo · mở {since(item.openedAt, now)} (
          {timeFormat.format(new Date(item.openedAt))}) · phạm vi{' '}
          {tierLabels[item.scope.tier]}
        </p>
      </header>

      {item.guidance && (
        <p className="case-guidance" role="note">
          <WarningIcon size={18} aria-hidden="true" />
          <span>{item.guidance}</span>
        </p>
      )}

      {mine ? (
        <p className="case-claim" data-held>
          <TimerIcon size={18} aria-hidden="true" />
          <span>
            Bạn đang giữ hồ sơ, còn{' '}
            <strong>{remaining(item.claimedUntil, now)}</strong>.
          </span>
          <Button
            variant="ghost"
            size="sm"
            pending={claiming}
            onClick={() => void claim()}
          >
            Giữ thêm
          </Button>
        </p>
      ) : (
        <div className="case-claim">
          <HandIcon size={18} aria-hidden="true" />
          <span>
            {other
              ? 'Người khác đang xử lý tới ' +
                clock.format(new Date(item.claimedUntil!)) +
                '. Hết thời gian giữ thì bạn nhận được.'
              : 'Nhận hồ sơ để xem nội dung bị báo cáo và xử lý. Mỗi lần xem bằng chứng đều được ghi nhật ký.'}
          </span>
          <Button
            size="sm"
            pending={claiming}
            disabled={other}
            onClick={() => void claim()}
          >
            Nhận xử lý
          </Button>
        </div>
      )}
      {claimError && (
        <p className="setting-error" role="alert">
          {claimError}
        </p>
      )}

      {mine && (
        <>
          <Section
            title="Nội dung bị báo cáo"
            icon={<EyeSlashIcon size={18} aria-hidden="true" />}
          >
            <Evidence evidence={evidence} />
          </Section>
          {appeals && history.data?.appeal && (
            <Section title="Đơn kháng nghị">
              <blockquote className="case-body">
                {history.data.appeal.body ??
                  'Người gửi đã xoá tài khoản nên nội dung đơn không còn.'}
              </blockquote>
            </Section>
          )}
          <Section title="Đã xử lý">
            {history.isError ? (
              <p className="setting-error">
                {moderationErrorMessage(history.error)}
              </p>
            ) : (
              <HistoryList history={history.data} />
            )}
          </Section>
          {appeals ? (
            <Section title="Duyệt kháng nghị">
              {history.isPending ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <AppealForm
                  item={item}
                  history={history.data}
                  onDone={finished}
                />
              )}
            </Section>
          ) : (
            <>
              <Section title="Xử lý">
                <ActionForm
                  item={item}
                  anonymous={evidence.data?.evidence?.anonymous}
                  onDone={refresh}
                />
              </Section>
              <Section title="Kết luận và đóng hồ sơ">
                {history.isPending ? (
                  <Skeleton className="h-40 w-full" />
                ) : (
                  <CloseForm
                    key={history.data?.actions.length ?? 0}
                    item={item}
                    history={history.data}
                    onDone={finished}
                  />
                )}
              </Section>
            </>
          )}
        </>
      )}
    </article>
  );
}
