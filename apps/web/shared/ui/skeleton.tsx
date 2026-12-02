import { cn } from './cn';

/** Skeleton đúng hình dạng nội dung thay cho spinner (Plan 2 §2 mục 11). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block animate-pulse rounded-sm bg-bg-subtle motion-reduce:animate-none',
        className,
      )}
    />
  );
}
