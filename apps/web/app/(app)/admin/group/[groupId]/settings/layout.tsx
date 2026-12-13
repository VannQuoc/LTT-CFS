import type { ReactNode } from 'react';
import { SettingsWorkspace } from '@/features/admin/settings/settings-workspace';

export default async function GroupSettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const base = '/admin/group/' + encodeURIComponent(groupId);
  return (
    <SettingsWorkspace
      scope={{ kind: 'group', id: groupId }}
      base={base + '/settings'}
      historyBase={base + '/history'}
      title="Cài đặt nhóm"
    >
      {children}
    </SettingsWorkspace>
  );
}
