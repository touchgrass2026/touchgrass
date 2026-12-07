import { BRAND, colors } from '@touchgrass/shared';
import { ImageResponse } from 'next/og';
import { CARD_DISPLAY, CARD_TEXT, cardFonts } from '../lib/og-card';

export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpengraphImage(): Promise<ImageResponse> {
  const fonts = await cardFonts();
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
        fontFamily: CARD_TEXT,
      }}
    >
      <div
        style={{
          fontFamily: CARD_DISPLAY,
          fontSize: 44,
          fontWeight: 700,
          letterSpacing: -0.5,
          color: colors.dark.primary,
        }}
      >
        {BRAND.name}
      </div>
      <div
        style={{
          fontFamily: CARD_DISPLAY,
          fontSize: 110,
          fontWeight: 700,
          lineHeight: 1.04,
          letterSpacing: -2.2,
        }}
      >
        {BRAND.tagline}
      </div>
      <div style={{ fontSize: 40, fontWeight: 400, marginTop: 24, color: colors.dark.textMuted }}>
        {BRAND.storeSubtitle}
      </div>
    </div>,
    { ...size, fonts },
  );
}
