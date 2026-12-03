import type { ReactNode } from 'react';
import { SocialShell } from '@/features/shell/social-shell';

export default function SocialLayout({ children }: { children: ReactNode }) {
  return <SocialShell>{children}</SocialShell>;
}
