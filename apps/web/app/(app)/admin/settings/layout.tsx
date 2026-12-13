import type { ReactNode } from 'react';
import { SettingsWorkspace } from '@/features/admin/settings/settings-workspace';

export default function PlatformSettingsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <SettingsWorkspace
      scope={{ kind: 'platform' }}
      base="/admin/settings"
      historyBase="/admin/history"
      title="Cài đặt hệ thống"
    >
      {children}
    </SettingsWorkspace>
  );
}
