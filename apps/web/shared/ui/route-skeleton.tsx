import { Skeleton } from './skeleton';

export function RouteSkeleton() {
  return (
    <section
      className="route-skeleton"
      aria-busy="true"
      aria-label="Đang tải nội dung"
    >
      <Skeleton className="h-7 w-44" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </section>
  );
}
