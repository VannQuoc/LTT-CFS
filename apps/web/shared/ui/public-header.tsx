import type { ReactNode } from 'react';
import { BrandLink } from './brand';
import { ThemeSwitch } from '@/features/appearance';

export function PublicHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="public-header">
      <div className="public-header-inner">
        <BrandLink />
        <div className="public-header-actions">
          {children}
          <ThemeSwitch />
        </div>
      </div>
    </header>
  );
}
