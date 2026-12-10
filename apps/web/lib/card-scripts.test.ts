import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { clip, escapeMarkup, needsShaping, scriptsIn, woffToSfnt } from './card-scripts';

describe('share card scripts (D-235)', () => {
  it('finds Telugu and Devanagari by their Unicode blocks', () => {
    expect(scriptsIn('Old City heritage walk', 'Sat 14 Dec · Charminar')).toEqual([]);
    expect(scriptsIn('చార్మినార్ నడక')).toEqual(['telugu']);
    expect(scriptsIn('पुरानी हवेली की सैर')).toEqual(['devanagari']);
    expect(scriptsIn('Chai', 'కాఫీ और चाय')).toEqual(['telugu', 'devanagari']);
  });

  it('covers each block end to end and nothing next to it', () => {
    expect(scriptsIn('ఀ')).toEqual(['telugu']);
    expect(scriptsIn('౿')).toEqual(['telugu']);
    expect(scriptsIn('ऀ')).toEqual(['devanagari']);
    expect(scriptsIn('ॿ')).toEqual(['devanagari']);
    // Bengali (U+0980) and Kannada (U+0C80) sit right after the two blocks.
    expect(scriptsIn('ঀಀࣿ')).toEqual([]);
  });

  it('only shapes lines that need it', () => {
    expect(needsShaping('Gachibowli')).toBe(false);
    expect(needsShaping('Sat 14 Dec · గచ్చిబౌలి')).toBe(true);
  });

  it('clips by whole characters, never between a consonant and its vowel sign', () => {
    expect(clip('Short', 80)).toBe('Short');
    expect(clip('abcdef', 3)).toBe('abc');
    // "కి" is KA + vowel sign I: two code units, one character.
    const clipped = clip('కికికి', 2);
    expect(clipped).toBe('కికి');
    expect(clip('हिंदी', 1)).not.toMatch(/^ह$/);
  });

  it('escapes markup specials', () => {
    expect(escapeMarkup(`Tom & Jerry's <"walk">`)).toBe(
      'Tom &amp; Jerry&apos;s &lt;&quot;walk&quot;&gt;',
    );
  });

  it('unwraps a WOFF into a font file with the same tables', () => {
    const require = createRequire(import.meta.url);
    const woff = readFileSync(
      require.resolve('@fontsource/anek-telugu/files/anek-telugu-telugu-700-normal.woff'),
    );
    const sfnt = woffToSfnt(woff);
    expect(sfnt.readUInt32BE(0)).toBe(woff.readUInt32BE(4));
    const tables = sfnt.readUInt16BE(4);
    expect(tables).toBe(woff.readUInt16BE(12));
    expect(sfnt.length).toBe(woff.readUInt32BE(16));
    const tags = Array.from({ length: tables }, (_, i) =>
      sfnt.toString('latin1', 12 + i * 16, 16 + i * 16),
    );
    expect(tags).toEqual(expect.arrayContaining(['cmap', 'glyf', 'GSUB']));
    expect(() => woffToSfnt(Buffer.from('not a font at all, really not'))).toThrow();
  });
});
