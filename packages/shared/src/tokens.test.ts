import { describe, expect, it } from 'vitest';
import {
  CATEGORY_HUE_NAMES,
  categoryHues,
  colors,
  contrastRatio,
  media,
  STORY_GRADIENT_NAMES,
  STORY_SOLID_NAMES,
  storyGradients,
  storySolids,
  palette,
  relativeLuminance,
  typography,
} from './tokens';

/** An `rgba(r,g,b,a)` colour laid over an opaque `#RRGGBB` one, as `#RRGGBB`. */
function over(rgba: string, base: string): string {
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(rgba);
  if (!m) throw new RangeError(rgba);
  const a = Number(m[4]);
  const b = parseInt(base.slice(1), 16);
  const ch = (i: number, shift: number): string =>
    Math.round(Number(m[i]) * a + ((b >> shift) & 255) * (1 - a))
      .toString(16)
      .padStart(2, '0');
  return `#${ch(1, 16)}${ch(2, 8)}${ch(3, 0)}`;
}

describe('design tokens', () => {
  it('computes WCAG contrast', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(() => relativeLuminance('green')).toThrow(RangeError);
  });
  for (const scheme of ['light', 'dark'] as const) {
    const c = colors[scheme];
    const pairs: [string, string, string][] = [
      ['text/background', c.text, c.background],
      ['text/surface', c.text, c.surface],
      ['textMuted/surface', c.textMuted, c.surface],
      ['textMuted/background', c.textMuted, c.background],
      ['onPrimary/primary', c.onPrimary, c.primary],
      ['onAccent/accent', c.onAccent, c.accent],
      ['onDanger/danger', c.onDanger, c.danger],
      ['text/surfaceAlt', c.text, c.surfaceAlt],
      // tone="primary" / tone="danger" text (links, statuses, errors) on every surface (Phase 12 audit).
      ['primary/surface', c.primary, c.surface],
      ['primary/background', c.primary, c.background],
      ['danger/surface', c.danger, c.surface],
      ['danger/background', c.danger, c.background],
      ['textMuted/surfaceAlt', c.textMuted, c.surfaceAlt],
      // Selected chips and unread badges (D-231).
      ['onSelected/selected', c.onSelected, c.selected],
      ['onBadge/badge', c.onBadge, c.badge],
      // Night Out (D-233): every step of the surface scale, secondary buttons, faint text and statuses.
      ['text/surfaceRaised', c.text, c.surfaceRaised],
      ['text/surfaceHigh', c.text, c.surfaceHigh],
      ['textMuted/surfaceRaised', c.textMuted, c.surfaceRaised],
      ['textMuted/surfaceHigh', c.textMuted, c.surfaceHigh],
      ['textFaint/background', c.textFaint, c.background],
      ['textFaint/surface', c.textFaint, c.surface],
      ['textFaint/surfaceRaised (placeholders)', c.textFaint, c.surfaceRaised],
      ['onSecondary/secondaryFill', c.onSecondary, c.secondaryFill],
      ['success/background', c.success, c.background],
      ['success/surface', c.success, c.surface],
      ['warning/background', c.warning, c.background],
      ['warning/surface', c.warning, c.surface],
      ['info/background', c.info, c.background],
      ['info/surface', c.info, c.surface],
      ['text/chrome over white', c.text, over(c.chrome, '#FFFFFF')],
      ['text/chrome over black', c.text, over(c.chrome, '#000000')],
      ['textMuted/chrome over white', c.textMuted, over(c.chrome, '#FFFFFF')],
      ['textMuted/chrome over black', c.textMuted, over(c.chrome, '#000000')],
    ];
    // Non-text contrast (WCAG 1.4.11): focus rings and the borders that outline inputs.
    for (const [name, fg, bg] of [
      ['focus/background', c.focus, c.background],
      ['focus/surface', c.focus, c.surface],
      ['inputBorder/surface', c.inputBorder, c.surface],
      ['inputBorder/background', c.inputBorder, c.background],
      ['selected/surface', c.selected, c.surface],
      ['badge/background', c.badge, c.background],
      ['inputBorder/surfaceRaised', c.inputBorder, c.surfaceRaised],
    ] as const) {
      it(`${scheme}: ${name} meets 3:1 for UI components`, () => {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3);
      });
    }
    for (const [name, fg, bg] of pairs) {
      it(`${scheme}: ${name} meets WCAG AA (4.5:1)`, () => {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  describe('Night Out (D-233)', () => {
    const d = colors.dark;
    it('steps the dark surfaces up in lightness, from a near-black page (never pure black)', () => {
      const steps = [d.background, d.surface, d.surfaceRaised, d.surfaceHigh].map(
        relativeLuminance,
      );
      for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1] ?? 1);
      expect(d.background.toUpperCase()).not.toBe('#000000');
      expect(d.surfaceAlt).toBe(d.surfaceRaised);
    });
    it('keeps the dark surfaces neutral: no channel more than a few levels off the others', () => {
      for (const hex of [d.background, d.surface, d.surfaceRaised, d.surfaceHigh]) {
        const n = parseInt(hex.slice(1), 16);
        const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        expect(Math.max(...ch) - Math.min(...ch)).toBeLessThanOrEqual(3);
      }
    });
    it('has one brand accent: lime is the primary only, the pink is gone', () => {
      for (const scheme of ['light', 'dark'] as const) {
        const c = colors[scheme];
        const others = Object.entries(c as unknown as Record<string, string>)
          .filter(([k]) => k !== 'primary')
          .map(([, v]) => v.toUpperCase());
        expect(others).not.toContain(palette.lime400);
        expect(others).not.toContain('#F472B6');
        expect(others).not.toContain('#BE185D');
      }
    });
    it('draws card edges with a translucent hairline, not a solid stroke', () => {
      expect(d.hairline).toBe('rgba(255,255,255,0.08)');
      expect(colors.light.hairline).toMatch(/^rgba\(/);
    });
    it('makes a screen title at least twice the body size, with tight display tracking', () => {
      expect(typography.display.fontSize).toBeGreaterThanOrEqual(2 * typography.body.fontSize);
      expect(typography.display.letterSpacing / typography.display.fontSize).toBeCloseTo(-0.02, 3);
      expect(typography.body.letterSpacing).toBe(0);
      expect(
        Object.values(typography)
          .map((v) => v.fontSize)
          .sort((a, b) => b - a),
      ).toEqual([34, 24, 18, 15, 15, 13, 12]);
    });
  });

  // Category hues (D-204) live on the app's dark surfaces only.
  describe('category hues', () => {
    const d = colors.dark;
    const surfaces = [
      ['background', d.background],
      ['surface', d.surface],
      ['surfaceAlt', d.surfaceAlt],
      ['surfaceHigh', d.surfaceHigh],
    ] as const;
    for (const name of CATEGORY_HUE_NAMES) {
      const h = categoryHues[name];
      it(`${name}: tag text reads on its tint and on every surface (4.5:1)`, () => {
        expect(contrastRatio(h.text, h.soft)).toBeGreaterThanOrEqual(4.5);
        for (const [, bg] of surfaces)
          expect(contrastRatio(h.text, bg)).toBeGreaterThanOrEqual(4.5);
      });
      it(`${name}: glyphs and text on the solid fill (4.5:1)`, () => {
        expect(contrastRatio(h.onSolid, h.solid)).toBeGreaterThanOrEqual(4.5);
      });
      it(`${name}: the solid stands out as an icon or pin on its tint and every surface (3:1)`, () => {
        expect(contrastRatio(h.solid, h.soft)).toBeGreaterThanOrEqual(3);
        for (const [, bg] of surfaces) expect(contrastRatio(h.solid, bg)).toBeGreaterThanOrEqual(3);
      });
      it(`${name}: white text reads on the artwork below its top stop (4.5:1)`, () => {
        expect(contrastRatio(media.text, h.art[1])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(media.text, h.art[2])).toBeGreaterThanOrEqual(4.5);
      });
    }
    it('never reuses the lime primary, so actions keep the only lime', () => {
      for (const name of CATEGORY_HUE_NAMES) {
        const h = categoryHues[name];
        expect([h.solid, h.soft, h.text].map((x) => x.toUpperCase())).not.toContain(
          palette.lime400,
        );
      }
    });
  });
  describe('story card backgrounds (D-212)', () => {
    for (const name of STORY_GRADIENT_NAMES) {
      it(`${name}: the card's text reads on both stops (4.5:1)`, () => {
        const g = storyGradients[name];
        for (const stop of g.colors) expect(contrastRatio(g.ink, stop)).toBeGreaterThanOrEqual(4.5);
      });
    }
    it('every gradient is dark and photo-adjacent, never a bright UI gradient (D-233)', () => {
      for (const name of STORY_GRADIENT_NAMES)
        for (const stop of storyGradients[name].colors)
          expect(relativeLuminance(stop)).toBeLessThan(0.1);
    });
    for (const name of STORY_SOLID_NAMES) {
      it(`${name}: the card's text reads on the solid (4.5:1)`, () => {
        const s = storySolids[name];
        expect(contrastRatio(s.ink, s.color)).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});
