'use client';

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChatCircleTextIcon,
  FlagIcon,
  GavelIcon,
  ShieldWarningIcon,
} from '@phosphor-icons/react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  tokenSubject,
  useAdminAccess,
  useManagementScopes,
  useSession,
} from '@/features/auth';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import type { ModerationCase, ModerationScope } from '../api/moderation-client';
import { moderationClient } from '../api/runtime';
import { CasePanel } from './case-panel';
import {
  escalatedFrom,
  heldByMe,
  heldByOther,
  moderationErrorMessage,
  priorityLabels,
  queuesFor,
  since,
  targetLabels,
} from './model';

/** Đồng hồ cập nhật mỗi giây cho đếm ngược thời gian giữ hồ sơ. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export const queueKey = (scope: ModerationScope, appeals: boolean) => [
  'moderation-queue',
  scope.tier,
  'scopeId' in scope ? scope.scopeId : null,
  appeals,
];

/** `/admin/moderation`: chọn hàng đợi; chỉ có một thì vào thẳng. */
export function QueuePicker() {
  const { access, pending } = useAdminAccess();
  const router = useRouter();
  const queues = queuesFor(access);
  const only = queues.length === 1 ? queues[0]!.href : undefined;

  useEffect(() => {
    if (only) router.replace(only);
  }, [only, router]);

  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">Kiểm duyệt</p>
        <h1>Hàng đợi báo cáo</h1>
        <p>
          Mỗi hàng đợi là một phạm vi bạn được giao kiểm duyệt. Hồ sơ quá hạn ở
          cấp dưới tự chuyển lên cấp trên.
        </p>
      </header>
      {pending ? (
        <div className="settings-loading">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : queues.length === 0 ? (
        <EmptyState
          icon={<ShieldWarningIcon size={32} aria-hidden="true" />}
          title="Bạn chưa được giao kiểm duyệt"
          description="Khi trường hoặc nhóm giao quyền kiểm duyệt, hàng đợi sẽ hiện ở đây."
        />
      ) : (
        <ul className="category-cards">
          {queues.map((queue) => (
            <li key={queue.href}>
              <ProgressLink className="category-card" href={queue.href}>
                <span className="category-card-title">
                  <span>{queue.name}</span>
                  <FlagIcon size={20} aria-hidden="true" />
                </span>
                <span className="category-card-hint">{queue.hint}</span>
                <span className="category-card-meta">
                  Mở hàng đợi <ArrowRightIcon size={14} aria-hidden="true" />
                </span>
              </ProgressLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function useScopeName(scope: ModerationScope) {
  const scopes = useManagementScopes();
  if (scope.tier === 'platform') return 'Toàn hệ thống';
  const list =
    scope.tier === 'school' ? scopes.data?.schools : scopes.data?.groups;
  return (
    list?.find(({ id }) => id === scope.scopeId)?.name ??
    (scope.tier === 'school' ? 'Trường' : 'Nhóm')
  );
}

function CaseRow({
  item,
  view,
  now,
  selected,
  href,
}: {
  item: ModerationCase;
  view: ModerationScope;
  now: number;
  selected: boolean;
  href: string;
}) {
  const escalated = escalatedFrom(item, view);
  return (
    <li>
      <ProgressLink
        href={href}
        className="case-row"
        data-priority={item.priority}
        aria-current={selected ? 'true' : undefined}
      >
        <span className="case-row-head">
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
          <span className="case-row-title">
            {item.targetType === 'comment' ? (
              <ChatCircleTextIcon size={16} aria-hidden="true" />
            ) : (
              <FlagIcon size={16} aria-hidden="true" />
            )}
            {targetLabels[item.targetType] ?? item.targetType}
          </span>
          <span className="case-row-time">{since(item.openedAt, now)}</span>
        </span>
        <span className="case-row-meta">
          <span>{item.reportCount} báo cáo</span>
          {item.overdue && <span className="badge badge-danger">Quá hạn</span>}
          {escalated && (
            <span className="badge">Chuyển lên từ cấp {escalated}</span>
          )}
          {heldByMe(item, now) && (
            <span className="badge badge-accent">Bạn đang giữ</span>
          )}
          {heldByOther(item, now) && (
            <span className="badge">Người khác đang xử lý</span>
          )}
          {!item.evidenceAvailable && (
            <span className="badge">Thiếu bằng chứng</span>
          )}
        </span>
      </ProgressLink>
    </li>
  );
}

/** Một hàng đợi: danh sách hồ sơ bên trái, hồ sơ đang mở bên phải. */
export function QueueView({ scope }: { scope: ModerationScope }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const appeals = params.get('view') === 'appeals';
  const selectedId = params.get('case') ?? undefined;
  const name = useScopeName(scope);
  const now = useNow();
  const session = useSession();
  const subject = session ? tokenSubject(session.accessToken) : undefined;

  const queue = useInfiniteQuery({
    queryKey: [...queueKey(scope, appeals), subject],
    queryFn: ({ pageParam, signal }) =>
      moderationClient.queue(scope, appeals, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    refetchInterval: 30_000,
  });
  const items = queue.data?.pages.flatMap((page) => page.items) ?? [];
  const selected = items.find((item) => item.id === selectedId);

  const link = (next: { view?: string; case?: string }) => {
    const search = new URLSearchParams();
    const view = 'view' in next ? next.view : appeals ? 'appeals' : undefined;
    if (view) search.set('view', view);
    if (next.case) search.set('case', next.case);
    const text = search.toString();
    return pathname + (text ? '?' + text : '');
  };

  return (
    <>
      <header className="admin-page-head">
        <p className="admin-eyebrow">Kiểm duyệt</p>
        <h1>{name}</h1>
        <p>
          Hồ sơ xếp theo mức ưu tiên rồi thời điểm mở. Nhận một hồ sơ để xem nội
          dung bị báo cáo; trong lúc bạn giữ, người khác không xử lý trùng.
        </p>
      </header>
      <nav className="category-tabs" aria-label="Loại hồ sơ">
        <ProgressLink
          href={link({ view: undefined })}
          aria-current={appeals ? undefined : 'page'}
        >
          <FlagIcon size={16} aria-hidden="true" /> Báo cáo đang chờ
        </ProgressLink>
        <ProgressLink
          href={link({ view: 'appeals' })}
          aria-current={appeals ? 'page' : undefined}
        >
          <GavelIcon size={16} aria-hidden="true" /> Kháng nghị
        </ProgressLink>
      </nav>

      <div
        className="moderation-layout"
        data-open={selected ? true : undefined}
      >
        <section className="case-list-pane" aria-label="Danh sách hồ sơ">
          {queue.isError ? (
            <ErrorState
              title="Chưa tải được hàng đợi"
              description={moderationErrorMessage(queue.error, true)}
              action={
                <Button
                  variant="secondary"
                  onClick={() => void queue.refetch()}
                >
                  Thử lại
                </Button>
              }
            />
          ) : queue.isPending ? (
            <div className="settings-loading">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<ShieldWarningIcon size={32} aria-hidden="true" />}
              title={
                appeals ? 'Không có kháng nghị đang chờ' : 'Hàng đợi trống'
              }
              description={
                appeals
                  ? 'Kháng nghị bạn từng tham gia xử lý sẽ do người khác xem lại nên không hiện ở đây.'
                  : 'Chưa có báo cáo nào cần xử lý. Danh sách tự làm mới mỗi 30 giây.'
              }
            />
          ) : (
            <>
              <p className="case-list-count" aria-live="polite">
                {items.length}
                {queue.hasNextPage ? '+' : ''} hồ sơ
              </p>
              <ul className="case-list">
                {items.map((item) => (
                  <CaseRow
                    key={item.id}
                    item={item}
                    view={scope}
                    now={now}
                    selected={item.id === selectedId}
                    href={link({ case: item.id })}
                  />
                ))}
              </ul>
              {queue.hasNextPage && (
                <Button
                  variant="secondary"
                  pending={queue.isFetchingNextPage}
                  onClick={() => void queue.fetchNextPage()}
                >
                  Tải thêm
                </Button>
              )}
            </>
          )}
        </section>
        <section className="case-pane" aria-label="Hồ sơ đang mở">
          {selected ? (
            <>
              <ProgressLink className="inline-action case-back" href={link({})}>
                <ArrowLeftIcon size={16} aria-hidden="true" /> Về danh sách
              </ProgressLink>
              <CasePanel
                key={selected.id}
                item={selected}
                view={scope}
                appeals={appeals}
                now={now}
                onClosed={() => router.replace(link({}))}
              />
            </>
          ) : (
            <EmptyState
              title={
                selectedId && !queue.isPending
                  ? 'Hồ sơ không còn trong hàng đợi'
                  : 'Chọn một hồ sơ'
              }
              description={
                selectedId && !queue.isPending
                  ? 'Có thể người khác vừa xử lý xong. Chọn hồ sơ khác trong danh sách.'
                  : 'Chi tiết, bằng chứng và các nút xử lý sẽ hiện ở đây.'
              }
            />
          )}
        </section>
      </div>
    </>
  );
}
