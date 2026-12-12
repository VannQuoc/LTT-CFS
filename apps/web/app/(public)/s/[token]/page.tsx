import type { Metadata } from 'next';
import { GuestView } from '@/features/guest';
import { QueryProvider } from '@/shared/api/query-provider';
import { PublicHeader } from '@/shared/ui/public-header';

// Trang khách luôn noindex (F11.R2, Plan 2 §6); không lộ nội dung trong metadata.
export const metadata: Metadata = {
  title: 'Được chia sẻ với bạn',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function GuestSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <div className="guest-page">
      <PublicHeader />
      <QueryProvider>
        <GuestView token={token} />
      </QueryProvider>
    </div>
  );
}
