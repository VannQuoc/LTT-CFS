import type { Metadata } from 'next';
import { TransferView } from '@/features/admin/settings/system-views';

export const metadata: Metadata = { title: 'Nhập cài đặt nhóm' };

export default async function GroupTransferPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return (
    <TransferView scope={{ kind: 'group', id: groupId }} title="Cài đặt nhóm" />
  );
}
