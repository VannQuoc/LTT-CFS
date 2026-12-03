import type { ReactNode } from 'react';
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr';

type StateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
};

/** Trạng thái rỗng: nói điều gì chưa có và việc nên làm tiếp. */
export function EmptyState({ title, description, action, icon }: StateProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon ? <span className="text-fg-muted">{icon}</span> : null}
      <p className="font-heading text-[length:var(--text-17)] font-semibold">
        {title}
      </p>
      {description ? (
        <p className="max-w-80 text-fg-muted">{description}</p>
      ) : null}
      {action}
    </div>
  );
}

/** Trạng thái lỗi: màu không là tín hiệu duy nhất, luôn có icon và chữ (Plan 2 §3.1). */
export function ErrorState({
  title,
  description,
  action,
}: Omit<StateProps, 'icon'>) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 px-6 py-12 text-center"
    >
      <WarningCircleIcon size={24} className="text-danger" aria-hidden="true" />
      <p className="font-heading text-[length:var(--text-17)] font-semibold">
        {title}
      </p>
      {description ? (
        <p className="max-w-80 text-fg-muted">{description}</p>
      ) : null}
      {action}
    </div>
  );
}
