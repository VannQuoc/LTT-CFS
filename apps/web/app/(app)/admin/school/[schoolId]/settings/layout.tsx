import type { ReactNode } from 'react';
import { SettingsWorkspace } from '@/features/admin/settings/settings-workspace';

export default async function SchoolSettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  const base = '/admin/school/' + encodeURIComponent(schoolId);
  return (
    <SettingsWorkspace
      scope={{ kind: 'school', id: schoolId }}
      base={base + '/settings'}
      historyBase={base + '/history'}
      title="Cài đặt trường"
    >
      {children}
    </SettingsWorkspace>
  );
}
