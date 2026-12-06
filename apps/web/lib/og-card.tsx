import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BRAND, categoryHues, type CategoryHue, colors, media, palette } from '@touchgrass/shared';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';

/** Link previews (WhatsApp, Instagram DMs, iMessage) want 1200×630 with large, short text (F-GRW-02). */
export const OG_SIZE = { width: 1200, height: 630 };

/** How long a cover may take to download before the card goes without it. */
const COVER_TIMEOUT_MS = 2500;

/**
 * A plan's picture for the card, as JPEG bytes (the renderer refuses local addresses and can't decode WebP, which
 * is what uploads and stock covers are): its uploaded cover, else its stock photo from /covers. Null when there
 * is none or it can't be read.
 */
export async function coverBytes(e: {
  cover: { md: string } | null;
  coverPhoto?: string | null;
}): Promise<ArrayBuffer | null> {
  try {
    let source: Buffer | null = null;
    if (e.cover) {
      const res = await fetch(e.cover.md, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
      source = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    } else if (e.coverPhoto && /^[a-z0-9-]+$/.test(e.coverPhoto)) {
      source = await readFile(path.join(process.cwd(), 'public', 'covers', `${e.coverPhoto}.webp`));
    }
    if (!source) return null;
    const jpeg = await sharp(source)
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: 'cover' })
      .jpeg({ quality: 82 })
      .toBuffer();
    return jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength);
  } catch {
    return null;
  }
}

/**
 * The share card (D-233): the plan's cover photo full-bleed with a dark scrim over its lower part, the title,
 * then the date and area, and a small lime wordmark at the bottom left. Without a photo it is the category's
 * dark art gradient (the same typographic cover as the app). Never the exact spot.
 */
export function ogCard(
  title: string,
  subtitle: string,
  opts: { photo?: ArrayBuffer | null; hue?: CategoryHue } = {},
): ImageResponse {
  const fit = title.length > 40 ? 60 : 76;
  const hue = opts.hue ?? categoryHues.slate;
  const photo = opts.photo ?? null;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        background: `linear-gradient(160deg, ${hue.art[0]} 0%, ${hue.art[1]} 55%, ${hue.art[2]} 100%)`,
        color: media.text,
      }}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG by next/og, not a page
        <img
          src={photo as unknown as string}
          width={1200}
          height={630}
          style={{ position: 'absolute', inset: 0, width: 1200, height: 630, objectFit: 'cover' }}
          alt=""
        />
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 380,
          background: `linear-gradient(180deg, ${media.clear} 0%, ${photo ? 'rgba(0,0,0,0.72)' : media.clear} 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 72,
          right: 72,
          bottom: 60,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ fontSize: fit, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1.5 }}>
          {title.slice(0, 80)}
        </div>
        <div style={{ fontSize: 32, marginTop: 18, color: colors.dark.text }}>
          {subtitle.slice(0, 90)}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            marginTop: 36,
            fontSize: 28,
            fontWeight: 700,
            color: palette.lime400,
          }}
        >
          {BRAND.name}
        </div>
      </div>
    </div>,
    OG_SIZE,
  );
}
