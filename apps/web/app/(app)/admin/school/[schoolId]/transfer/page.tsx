import type { Metadata } from 'next';
import { TransferView } from '@/features/admin/settings/system-views';

export const metadata: Metadata = { title: 'Nhập cài đặt trường' };

export default async function SchoolTransferPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  return (
    <TransferView
      scope={{ kind: 'school', id: schoolId }}
      title="Cài đặt trường"
    />
  );
}
