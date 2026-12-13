import type { Metadata } from 'next';
import { SchoolPicker } from '@/features/admin/settings/school-picker';

export const metadata: Metadata = { title: 'Cài đặt trường' };

export default function SchoolSettingsEntry() {
  return <SchoolPicker />;
}
