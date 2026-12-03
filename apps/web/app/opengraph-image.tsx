import { colors } from '@ltt/design-tokens';
import { ImageResponse } from 'next/og';
import { siteDescription } from './site';

export const alt = 'LTT Confession · THPT Lý Tự Trọng';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function SocialImage() {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 24,
        width: '100%',
        height: '100%',
        padding: 96,
        backgroundColor: colors['bg-subtle'].light,
        color: colors.fg.light,
        borderTop: '16px solid ' + colors.accent.light,
      }}
    >
      <div style={{ display: 'flex', fontSize: 76, fontWeight: 700 }}>
        LTT Confession
      </div>
      <div style={{ display: 'flex', fontSize: 34, maxWidth: 850 }}>
        {siteDescription}
      </div>
    </div>,
    size,
  );
}
