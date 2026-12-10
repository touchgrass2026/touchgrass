import { inflateSync } from 'node:zlib';

/**
 * Which Indian scripts a share card's text uses (D-235). Cards load the Telugu and Devanagari faces only when the
 * text needs them, so an all-Latin card costs nothing extra.
 */
export type CardScript = 'telugu' | 'devanagari';

/** Unicode blocks: Telugu U+0C00–U+0C7F, Devanagari U+0900–U+097F. */
const SCRIPT_RANGES: Record<CardScript, RegExp> = {
  telugu: /[ఀ-౿]/u,
  devanagari: /[ऀ-ॿ]/u,
};

/** The scripts present in any of the texts, in a stable order (Telugu, then Devanagari). */
export function scriptsIn(...texts: string[]): CardScript[] {
  const all = texts.join('\n');
  return (Object.keys(SCRIPT_RANGES) as CardScript[]).filter((s) => SCRIPT_RANGES[s].test(all));
}

/** Whether a line needs a shaping text engine (conjuncts, vowel signs) rather than the card renderer's own. */
export function needsShaping(text: string): boolean {
  return scriptsIn(text).length > 0;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * At most `max` user-perceived characters. A plain `slice` can cut a Telugu or Devanagari syllable between its
 * consonant and its vowel sign, which leaves a dangling mark on the card.
 */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  let count = 0;
  for (const { segment } of graphemes.segment(text)) {
    if (count === max) break;
    out += segment;
    count += 1;
  }
  return out;
}

/** Text for Pango markup: the five XML specials escaped. */
export function escapeMarkup(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** WOFF 1.0 to the plain font file it wraps (W3C WOFF §5): the text engine's FreeType build reads TTF, not WOFF. */
export function woffToSfnt(woff: Buffer): Buffer {
  if (woff.readUInt32BE(0) !== 0x774f4646) throw new Error('not a WOFF file');
  const numTables = woff.readUInt16BE(12);
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= numTables) entrySelector += 1;
  const searchRange = 2 ** entrySelector * 16;
  const header = Buffer.alloc(12 + numTables * 16);
  header.writeUInt32BE(woff.readUInt32BE(4), 0);
  header.writeUInt16BE(numTables, 4);
  header.writeUInt16BE(searchRange, 6);
  header.writeUInt16BE(entrySelector, 8);
  header.writeUInt16BE(numTables * 16 - searchRange, 10);
  const chunks: Buffer[] = [header];
  let offset = header.length;
  for (let i = 0; i < numTables; i += 1) {
    const entry = 44 + i * 20;
    const at = woff.readUInt32BE(entry + 4);
    const compLength = woff.readUInt32BE(entry + 8);
    const origLength = woff.readUInt32BE(entry + 12);
    const raw = woff.subarray(at, at + compLength);
    const data = compLength < origLength ? inflateSync(raw) : raw;
    const dir = 12 + i * 16;
    header.writeUInt32BE(woff.readUInt32BE(entry), dir);
    header.writeUInt32BE(woff.readUInt32BE(entry + 16), dir + 4);
    header.writeUInt32BE(offset, dir + 8);
    header.writeUInt32BE(origLength, dir + 12);
    const pad = (4 - (data.length % 4)) % 4;
    chunks.push(data, Buffer.alloc(pad));
    offset += data.length + pad;
  }
  return Buffer.concat(chunks);
}
