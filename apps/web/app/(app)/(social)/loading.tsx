import { RouteSkeleton } from '@/shared/ui/route-skeleton';

export default function Loading() {
  return (
    <>
      <div className="route-progress" />
      <RouteSkeleton />
    </>
  );
}
