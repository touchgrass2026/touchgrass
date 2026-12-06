import { BRAND, colors } from '@touchgrass/shared';
import { ImageResponse } from 'next/og';

export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage(): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        // Night Out (D-233): the dark page, chalk type, the lime only in the wordmark.
        background: colors.dark.background,
        color: colors.dark.text,
      }}
    >
      <div style={{ fontSize: 44, fontWeight: 700, color: colors.dark.primary }}>{BRAND.name}</div>
      <div style={{ fontSize: 110, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
        {BRAND.tagline}
      </div>
      <div style={{ fontSize: 40, marginTop: 24, color: colors.dark.textMuted }}>
        {BRAND.storeSubtitle}
      </div>
    </div>,
    size,
  );
}
