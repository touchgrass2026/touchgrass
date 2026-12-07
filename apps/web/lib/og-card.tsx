import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BRAND, categoryHues, type CategoryHue, colors, media, palette } from '@touchgrass/shared';
import { ImageResponse } from 'next/og';
import { createRequire } from 'node:module';

/** Link previews (WhatsApp, Instagram DMs, iMessage) want 1200×630 with large, short text (F-GRW-02). */
export const OG_SIZE = { width: 1200, height: 630 };

/** How long a cover may take to download before the card goes without it. */
const COVER_TIMEOUT_MS = 2500;

/**
 * A plan's picture for the card, as JPEG bytes (the renderer refuses local addresses and can't decode WebP, which
 * is what uploads and stock covers are): its uploaded cover, else its stock photo from /covers. Null when there
 * is none or it can't be read.
 */
type Sharp = typeof import('sharp').default;

/**
 * `sharp` is loaded at request time from the app's own node_modules, not bundled: Turbopack links bundled
 * externals under a hashed name inside `.next`, which the production image does not carry (D-233). If it can't
 * load, cards fall back to the photo-free design instead of failing.
 */
function loadSharp(): Sharp | null {
  try {
    // CommonJS: require('sharp') is the function itself.
    return createRequire(path.join(process.cwd(), 'package.json'))('sharp') as Sharp;
  } catch {
    return null;
  }
}

/** A face for the card renderer (Satori reads TTF, OTF and WOFF; not WOFF2). */
interface CardFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 600 | 700;
  style: 'normal';
}

/**
 * The card's type (D-234), the app's own faces: Inter Tight 700 for the title and wordmark, Inter 400/600 for the
 * rest. Without them Satori falls back to its default font, whose word spacing is far too wide at title size.
 * The WOFF files come from the pinned `@fontsource` packages (OFL, licences in each package) and are read from
 * node_modules at request time like `sharp`, never bundled under a hashed name. Latin and Latin Extended subsets;
 * a card renders with whatever loaded.
 */
const CARD_FACES: { name: string; pkg: string; file: string; weight: CardFont['weight'] }[] = [
  {
    name: 'Inter Tight',
    pkg: '@fontsource/inter-tight',
    file: 'inter-tight-latin-700-normal',
    weight: 700,
  },
  {
    name: 'Inter Tight',
    pkg: '@fontsource/inter-tight',
    file: 'inter-tight-latin-ext-700-normal',
    weight: 700,
  },
  { name: 'Inter', pkg: '@fontsource/inter', file: 'inter-latin-400-normal', weight: 400 },
  { name: 'Inter', pkg: '@fontsource/inter', file: 'inter-latin-ext-400-normal', weight: 400 },
  { name: 'Inter', pkg: '@fontsource/inter', file: 'inter-latin-600-normal', weight: 600 },
  { name: 'Inter', pkg: '@fontsource/inter', file: 'inter-latin-ext-600-normal', weight: 600 },
];

async function readFaces(): Promise<CardFont[]> {
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const faces = await Promise.all(
    CARD_FACES.map(async (f): Promise<CardFont | null> => {
      try {
        const buf = await readFile(require.resolve(`${f.pkg}/files/${f.file}.woff`));
        const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return { name: f.name, data, weight: f.weight, style: 'normal' };
      } catch {
        return null;
      }
    }),
  );
  return faces.filter((f): f is CardFont => f !== null);
}

let faces: Promise<CardFont[]> | null = null;

/** The card faces, read once per process (a failed read is retried next time). */
export function cardFonts(): Promise<CardFont[]> {
  faces ??= readFaces().then((list) => {
    if (list.length < CARD_FACES.length) faces = null;
    return list;
  });
  return faces;
}

/** Display type for the cards: Inter Tight, the app's display cut. */
export const CARD_DISPLAY = 'Inter Tight';
/** Text type for the cards. */
export const CARD_TEXT = 'Inter';

/**
 * Photo cards as JPEG (D-233): a full-bleed photo makes a ~1 MB PNG, and WhatsApp drops previews much over
 * ~300 KB. Falls back to the PNG if sharp can't load.
 */
export async function asJpeg(card: ImageResponse): Promise<Response> {
  const sharp = loadSharp();
  if (!sharp) return card;
  const png = Buffer.from(await card.arrayBuffer());
  const jpeg = await sharp(png).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' },
  });
}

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
    const sharp = loadSharp();
    if (!source || !sharp) return null;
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
export async function ogCard(
  title: string,
  subtitle: string,
  opts: { photo?: ArrayBuffer | null; hue?: CategoryHue } = {},
): Promise<ImageResponse> {
  const fonts = await cardFonts();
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
        fontFamily: CARD_TEXT,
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
        <div
          style={{
            fontFamily: CARD_DISPLAY,
            fontSize: fit,
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: -fit * 0.02,
          }}
        >
          {title.slice(0, 80)}
        </div>
        <div style={{ fontSize: 32, fontWeight: 400, marginTop: 18, color: colors.dark.text }}>
          {subtitle.slice(0, 90)}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            marginTop: 36,
            fontFamily: CARD_DISPLAY,
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: -0.3,
            color: palette.lime400,
          }}
        >
          {BRAND.name}
        </div>
      </div>
    </div>,
    { ...OG_SIZE, fonts },
  );
}
