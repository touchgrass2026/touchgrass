import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BRAND, categoryHues, type CategoryHue, colors, media, palette } from '@touchgrass/shared';
import { ImageResponse } from 'next/og';
import { createRequire } from 'node:module';
import {
  type CardScript,
  clip,
  escapeMarkup,
  needsShaping,
  scriptsIn,
  woffToSfnt,
} from './card-scripts';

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

type FaceFile = { name: string; pkg: string; file: string; weight: CardFont['weight'] };

/** A pinned `@fontsource` WOFF file, resolved in the app's own node_modules at request time. */
function fontPath(f: FaceFile): string {
  return createRequire(path.join(process.cwd(), 'package.json')).resolve(
    `${f.pkg}/files/${f.file}.woff`,
  );
}

async function readFaceList(list: FaceFile[]): Promise<CardFont[]> {
  const faces = await Promise.all(
    list.map(async (f): Promise<CardFont | null> => {
      try {
        const buf = await readFile(fontPath(f));
        const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return { name: f.name, data, weight: f.weight, style: 'normal' };
      } catch {
        return null;
      }
    }),
  );
  return faces.filter((f): f is CardFont => f !== null);
}

function readFaces(): Promise<CardFont[]> {
  return readFaceList(CARD_FACES);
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
 * Telugu and Devanagari on the cards (D-235): Anek Telugu and Anek Devanagari 400/700 (the app's Indian faces,
 * D-233), from the pinned `@fontsource` packages (OFL). Each script's own subset plus Anek's Latin, so a Latin
 * word inside a Telugu or Hindi title matches it. Loaded only when a card's text has that script.
 */
const SCRIPT_FACES: Record<CardScript, FaceFile[]> = {
  telugu: (['telugu', 'latin', 'latin-ext'] as const).flatMap((subset) =>
    ([400, 700] as const).map((weight) => ({
      name: 'Anek Telugu',
      pkg: '@fontsource/anek-telugu',
      file: `anek-telugu-${subset}-${weight}-normal`,
      weight,
    })),
  ),
  devanagari: (['devanagari', 'latin', 'latin-ext'] as const).flatMap((subset) =>
    ([400, 700] as const).map((weight) => ({
      name: 'Anek Devanagari',
      pkg: '@fontsource/anek-devanagari',
      file: `anek-devanagari-${subset}-${weight}-normal`,
      weight,
    })),
  ),
};

const scriptFaces = new Map<CardScript, Promise<CardFont[]>>();

/**
 * The script faces for Satori, read once per process. Satori falls back to them per glyph, but it does not shape
 * text: Telugu conjuncts come apart and Devanagari vowel signs land after their consonant. So these only draw a
 * line when the shaping path below is unavailable (no `sharp`); legible, if not well formed, beats empty boxes.
 */
function satoriScriptFaces(scripts: CardScript[]): Promise<CardFont[]> {
  return Promise.all(
    scripts.map((s) => {
      let read = scriptFaces.get(s);
      if (!read) {
        read = readFaceList(SCRIPT_FACES[s]).then((list) => {
          if (list.length < SCRIPT_FACES[s].length) scriptFaces.delete(s);
          return list;
        });
        scriptFaces.set(s, read);
      }
      return read;
    }),
  ).then((lists) => lists.flat());
}

/** Where the unwrapped script fonts are written for the text engine (it only loads fonts from files). */
const FONT_DIR = path.join(tmpdir(), 'touchgrass-card-fonts');

const shapingReady = new Map<CardScript, Promise<boolean>>();

/**
 * Registers a script's faces with libvips' text engine (Pango with HarfBuzz, inside `sharp`), once per process:
 * each WOFF is unwrapped to a TTF under the temp directory and loaded through a one-character render (libvips
 * keeps every `fontfile` it has seen for later renders). False when sharp or a font is missing.
 */
function shapingFonts(sharp: Sharp, script: CardScript): Promise<boolean> {
  const known = shapingReady.get(script);
  if (known) return known;
  const ready = (async () => {
    await mkdir(FONT_DIR, { recursive: true });
    for (const face of SCRIPT_FACES[script]) {
      const ttf = path.join(FONT_DIR, `${face.file}.ttf`);
      const exists = await stat(ttf).then(
        (st) => st.size > 0,
        () => false,
      );
      if (!exists) {
        const tmp = `${ttf}.${process.pid}.tmp`;
        await writeFile(tmp, woffToSfnt(await readFile(fontPath(face))));
        await rename(tmp, ttf);
      }
      await sharp({ text: { text: '.', fontfile: ttf, font: `${face.name} 8` } })
        .png()
        .toBuffer();
    }
    return true;
  })().catch(() => {
    shapingReady.delete(script);
    return false;
  });
  shapingReady.set(script, ready);
  return ready;
}

/** A line drawn by the shaping engine, as PNG bytes for an `<img>` on the card. */
interface ShapedLine {
  data: ArrayBuffer;
  width: number;
  height: number;
}

/**
 * One block of card text set by Pango (proper conjuncts and vowel-sign placement), wrapped at word boundaries to
 * `width`, transparent around the glyphs. Null if it fails; the card then falls back to Satori's own text.
 */
async function shapeLine(
  sharp: Sharp,
  text: string,
  o: { size: number; bold: boolean; color: string; width: number },
): Promise<ShapedLine | null> {
  try {
    const { data, info } = await sharp({
      text: {
        text: `<span foreground="${o.color}">${escapeMarkup(text)}</span>`,
        font: `Anek Telugu, Anek Devanagari ${o.bold ? 'Bold' : 'Regular'} ${o.size}`,
        width: o.width,
        dpi: 72,
        rgba: true,
        wrap: 'word',
      },
    })
      .png()
      .toBuffer({ resolveWithObject: true });
    return {
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      width: info.width,
      height: info.height,
    };
  } catch {
    return null;
  }
}

/** A card text block: Satori's text, or the shaped picture of it when it has Telugu or Devanagari. */
type CardLine = { kind: 'text'; text: string } | { kind: 'shaped'; line: ShapedLine };

async function cardLine(
  text: string,
  sharp: Sharp | null,
  ready: boolean,
  o: { size: number; bold: boolean; color: string; width: number },
): Promise<CardLine> {
  if (!sharp || !ready || !needsShaping(text)) return { kind: 'text', text };
  const line = await shapeLine(sharp, text, o);
  return line ? { kind: 'shaped', line } : { kind: 'text', text };
}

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

/** The text column: the card's width less its 72 px margins. */
const TEXT_WIDTH = OG_SIZE.width - 144;

/** A shaped text block on the card, at its own pixel size. */
function ShapedImg({ line }: { line: ShapedLine }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG by next/og, not a page
    <img
      src={line.data as unknown as string}
      width={line.width}
      height={line.height}
      style={{ width: line.width, height: line.height }}
      alt=""
    />
  );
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
  const shownTitle = clip(title, 80);
  const shownSubtitle = clip(subtitle, 90);
  // Telugu and Devanagari faces only when the text has them (D-235).
  const scripts = scriptsIn(shownTitle, shownSubtitle);
  const sharp = scripts.length > 0 ? loadSharp() : null;
  const [latin, indic, ready] = await Promise.all([
    cardFonts(),
    scripts.length > 0 ? satoriScriptFaces(scripts) : Promise.resolve([]),
    sharp
      ? Promise.all(scripts.map((s) => shapingFonts(sharp, s))).then((r) => r.every(Boolean))
      : Promise.resolve(false),
  ]);
  const fonts = [...latin, ...indic];
  const fit = title.length > 40 ? 60 : 76;
  const hue = opts.hue ?? categoryHues.slate;
  const photo = opts.photo ?? null;
  const [titleLine, subtitleLine] = await Promise.all([
    cardLine(shownTitle, sharp, ready, {
      size: fit,
      bold: true,
      color: media.text,
      width: TEXT_WIDTH,
    }),
    cardLine(shownSubtitle, sharp, ready, {
      size: 32,
      bold: false,
      color: colors.dark.text,
      width: TEXT_WIDTH,
    }),
  ]);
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
        {titleLine.kind === 'shaped' ? (
          <ShapedImg line={titleLine.line} />
        ) : (
          <div
            style={{
              fontFamily: CARD_DISPLAY,
              fontSize: fit,
              fontWeight: 700,
              lineHeight: 1.04,
              letterSpacing: -fit * 0.02,
            }}
          >
            {titleLine.text}
          </div>
        )}
        {subtitleLine.kind === 'shaped' ? (
          <div style={{ display: 'flex', marginTop: 18 }}>
            <ShapedImg line={subtitleLine.line} />
          </div>
        ) : (
          <div style={{ fontSize: 32, fontWeight: 400, marginTop: 18, color: colors.dark.text }}>
            {subtitleLine.text}
          </div>
        )}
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
