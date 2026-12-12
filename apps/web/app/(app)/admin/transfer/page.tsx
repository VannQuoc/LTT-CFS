import type { Metadata } from 'next';
import { TransferView } from '@/features/admin/settings/system-views';

export const metadata: Metadata = { title: 'Xuất và nhập cài đặt' };

export default function PlatformTransferPage() {
  return <TransferView scope={{ kind: 'platform' }} title="Cài đặt hệ thống" />;
}
