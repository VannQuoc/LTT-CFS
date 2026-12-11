import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { AppearanceProvider } from '@/features/appearance';
import {
  appearanceCookie,
  readAppearanceCookie,
} from '@/features/appearance/model/cache';
import { appearanceAttributes } from '@/features/appearance/model/preferences';
import { Wordmark } from '@/shared/ui/brand';
import { Toaster } from '@/shared/ui/toaster';
import { fontVariables } from './fonts';
import { siteDescription, siteOrigin } from './site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: { default: 'LTT CFS', template: '%s · LTT CFS' },
  description: siteDescription,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const initial = readAppearanceCookie(
    (await cookies()).get(appearanceCookie)?.value,
  );
  return (
    <html
      lang="vi"
      className={fontVariables}
      {...appearanceAttributes(initial)}
    >
      <body>
        <AppearanceProvider initial={initial}>
          <div className="launch-splash-timing" aria-hidden="true">
            <div className="launch-splash">
              <Wordmark />
            </div>
          </div>
          {children}
          <Toaster />
        </AppearanceProvider>
      </body>
    </html>
  );
}
