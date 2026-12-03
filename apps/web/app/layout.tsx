import { colors } from '@ltt/design-tokens';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Wordmark } from '@/shared/ui/brand';
import { fontVariables } from './fonts';
import { siteDescription, siteOrigin } from './site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: { default: 'LTT Confession', template: '%s · LTT Confession' },
  description: siteDescription,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: colors.bg.light },
    { media: '(prefers-color-scheme: dark)', color: colors.bg.dark },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={fontVariables}>
      <body>
        <div className="launch-splash" aria-hidden="true">
          <Wordmark />
        </div>
        {children}
      </body>
    </html>
  );
}
