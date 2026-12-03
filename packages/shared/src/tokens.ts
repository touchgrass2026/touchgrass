/**
 * Design tokens shared by mobile and web: the "matcha" look. Deep forest-black surfaces, frosted cards and a
 * lime (#E5FB46, the logo's colour) accent; the app is dark-only, the web follows the system with a light variant.
 * All foreground/background pairs used for text are checked against WCAG AA in tokens.test.ts.
 */
export const palette = {
  lime400: '#E5FB46',
  lime800: '#3D5E0F',
  lime100: '#EEF6DC',
  lime50: '#E3F7B0',
  forest950: '#0B130E',
  forest900: '#142017',
  forest850: '#1B2B1F',
  forest800: '#26382B',
  forest700: '#5F7565',
  emerald400: '#34D399',
  pink400: '#F472B6',
  pink700: '#BE185D',
  coral400: '#FF6B6B',
  red700: '#B91C1C',
  cyan400: '#22D3EE',
  cyan700: '#0E7490',
  bone50: '#F4F5F0',
  sage300: '#A3B3A7',
  sage600: '#526055',
  sage500: '#6E7C70',
  sage200: '#D7DDD3',
  white: '#FFFFFF',
} as const;

export interface ColorScheme {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  /** Edges of form fields: 3:1 against surfaces (WCAG 1.4.11), unlike decorative `border`. */
  inputBorder: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primaryMuted: string;
  accent: string;
  onAccent: string;
  danger: string;
  onDanger: string;
  success: string;
  info: string;
  focus: string;
  overlay: string;
  /**
   * Selected chips and segments (D-231): neutral ink, never the lime. The lime `primary` is kept for the one
   * primary action on a surface.
   */
  selected: string;
  onSelected: string;
  /** Unread counts on the bell and tabs (D-231): a semantic red, not the brand lime. */
  badge: string;
  onBadge: string;
}

export const colors: Record<'light' | 'dark', ColorScheme> = {
  light: {
    background: palette.bone50,
    surface: palette.white,
    surfaceAlt: palette.lime100,
    border: palette.sage200,
    inputBorder: palette.sage500,
    text: palette.forest950,
    textMuted: palette.sage600,
    primary: palette.lime800,
    onPrimary: palette.white,
    primaryMuted: palette.lime50,
    accent: palette.pink700,
    onAccent: palette.white,
    danger: palette.red700,
    onDanger: palette.white,
    success: palette.lime800,
    info: palette.cyan700,
    focus: palette.lime800,
    overlay: 'rgba(11,19,14,0.55)',
    selected: palette.forest950,
    onSelected: palette.bone50,
    badge: palette.red700,
    onBadge: palette.white,
  },
  dark: {
    background: palette.forest950,
    surface: palette.forest900,
    surfaceAlt: palette.forest850,
    border: palette.forest800,
    inputBorder: palette.forest700,
    text: palette.bone50,
    textMuted: palette.sage300,
    primary: palette.lime400,
    onPrimary: palette.forest950,
    primaryMuted: palette.forest800,
    accent: palette.pink400,
    onAccent: palette.forest950,
    danger: palette.coral400,
    onDanger: palette.forest950,
    success: palette.emerald400,
    info: palette.cyan400,
    focus: palette.lime400,
    overlay: 'rgba(0,0,0,0.72)',
    selected: palette.bone50,
    onSelected: palette.forest950,
    badge: palette.coral400,
    onBadge: palette.forest950,
  },
};

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;
/**
 * Corner radii by role (D-231): not everything is a pill. Chips and small tags `chip`, inputs, search and
 * buttons `md`, cards and photos `lg`, sheets `xl`; `pill` only for avatars, counters and the dock's Plot button.
 */
export const radii = { sm: 8, chip: 10, md: 12, lg: 16, xl: 22, pill: 999 } as const;
export const typography = {
  // Compact, refined scale (D-153): modest sizes, tight tracking on titles, airy line height, tracked labels.
  display: { fontSize: 28, lineHeight: 34, fontWeight: '600', letterSpacing: -0.8 },
  title: { fontSize: 21, lineHeight: 27, fontWeight: '600', letterSpacing: -0.4 },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 14, lineHeight: 19, fontWeight: '600', letterSpacing: 0.1 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500', letterSpacing: 0.1 },
  /** Section labels, sentence case at normal tracking (D-198: no tracked all-caps labels). */
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0.1 },
} as const;
/**
 * Colours over photos and artwork (D-202): the same in both themes because the photo, not the theme,
 * is the background. Text on media always sits on `scrim` or a gradient ending in it.
 */
export const media = {
  text: '#FFFFFF',
  textMuted: '#E5E7EB',
  textShadow: 'rgba(0,0,0,0.6)',
  scrim: 'rgba(0,0,0,0.6)',
  scrimTop: 'rgba(0,0,0,0.45)',
  clear: 'rgba(0,0,0,0)',
  chip: 'rgba(0,0,0,0.65)',
  chipBorder: 'rgba(255,255,255,0.2)',
  dot: 'rgba(255,255,255,0.5)',
} as const;
/**
 * Category hues (D-204): a small, fixed set that tells kinds of plans apart on the dark app surfaces (map pins,
 * category tags, artwork). Informational only: the lime `primary` stays the one colour on actions and selected
 * states, and a hue is always paired with the category's label or glyph, never shown alone.
 * - `solid`: marker fill and icons (3:1 or better on every dark surface and on `soft`).
 * - `soft`: tag background, opaque so it also reads over photos.
 * - `text`: label text on `soft` and on the surfaces (4.5:1 or better).
 * - `onSolid`: glyphs and text drawn on `solid`.
 * - `art`: the three gradient stops behind a plan without a cover photo, lit at the top and quiet at the bottom.
 * Contrast is checked in tokens.test.ts.
 */
export interface CategoryHue {
  solid: string;
  soft: string;
  text: string;
  onSolid: string;
  art: readonly [string, string, string];
}
export const CATEGORY_HUE_NAMES = [
  'green',
  'coral',
  'amber',
  'teal',
  'sky',
  'violet',
  'rose',
  'slate',
] as const;
export type CategoryHueName = (typeof CATEGORY_HUE_NAMES)[number];
export const categoryHues: Record<CategoryHueName, CategoryHue> = {
  green: {
    solid: '#5FD38D',
    soft: '#223E2E',
    text: '#BDF0CF',
    onSolid: palette.forest950,
    art: ['#2F6B4A', '#183A29', '#0B130E'],
  },
  coral: {
    solid: '#FF8A75',
    soft: '#452E29',
    text: '#FFD0C6',
    onSolid: palette.forest950,
    art: ['#9A4F42', '#562A23', '#1A0C0A'],
  },
  amber: {
    solid: '#F5B83D',
    soft: '#43381C',
    text: '#FCE3AE',
    onSolid: palette.forest950,
    art: ['#8C6A26', '#4C3914', '#181108'],
  },
  teal: {
    solid: '#2DD4BF',
    soft: '#173E39',
    text: '#B3F2E8',
    onSolid: palette.forest950,
    art: ['#1F6E66', '#123F3B', '#061614'],
  },
  sky: {
    solid: '#5CC2F5',
    soft: '#223A45',
    text: '#C3E8FB',
    onSolid: palette.forest950,
    art: ['#2F6690', '#183A55', '#08131D'],
  },
  violet: {
    solid: '#B49CFF',
    soft: '#353247',
    text: '#E0D6FF',
    onSolid: palette.forest950,
    art: ['#5E4B9C', '#33285A', '#110C1F'],
  },
  rose: {
    solid: '#FB7F9C',
    soft: '#442C31',
    text: '#FFCBD7',
    onSolid: palette.forest950,
    art: ['#94485E', '#532633', '#1C0B10'],
  },
  // The neutral hue: plans without a clear category, mystery plans and map clusters.
  slate: {
    solid: '#A3B3A7',
    soft: '#313734',
    text: '#DCE3DD',
    onSolid: palette.forest950,
    art: ['#4A5650', '#28302C', '#0E1210'],
  },
};
/**
 * Story card backgrounds (D-212): gradients drawn from the category hues plus the brand's own matcha, and a row
 * of solid colours. Each carries the ink its text is set in; tokens.test.ts checks it against every stop. Photo
 * backgrounds (a plan's cover, or the member's own picture) use `media.text` on the `media` scrims instead.
 */
export interface StoryFill {
  colors: readonly [string, string];
  ink: string;
}
export const STORY_GRADIENT_NAMES = [
  'sunset',
  'dusk',
  'lagoon',
  'bloom',
  'matcha',
  'night',
] as const;
export type StoryGradientName = (typeof STORY_GRADIENT_NAMES)[number];
export const storyGradients: Record<StoryGradientName, StoryFill> = {
  // amber to coral
  sunset: { colors: [categoryHues.amber.solid, categoryHues.coral.solid], ink: palette.forest950 },
  // violet to sky
  dusk: { colors: [categoryHues.violet.solid, categoryHues.sky.solid], ink: palette.forest950 },
  // teal to green
  lagoon: { colors: [categoryHues.teal.solid, categoryHues.green.solid], ink: palette.forest950 },
  // rose to violet
  bloom: { colors: [categoryHues.rose.solid, categoryHues.violet.solid], ink: palette.forest950 },
  // dark matcha
  matcha: { colors: [categoryHues.green.art[1], palette.forest950], ink: palette.bone50 },
  // deep sky to night violet
  night: { colors: [categoryHues.sky.art[1], categoryHues.violet.art[2]], ink: palette.bone50 },
};
export const STORY_SOLID_NAMES = ['lime', 'forest', 'bone', 'coral', 'sky', 'violet'] as const;
export type StorySolidName = (typeof STORY_SOLID_NAMES)[number];
export const storySolids: Record<StorySolidName, { color: string; ink: string }> = {
  lime: { color: palette.lime400, ink: palette.forest950 },
  forest: { color: palette.forest950, ink: palette.bone50 },
  bone: { color: palette.bone50, ink: palette.forest950 },
  coral: { color: categoryHues.coral.solid, ink: palette.forest950 },
  sky: { color: categoryHues.sky.solid, ink: palette.forest950 },
  violet: { color: categoryHues.violet.solid, ink: palette.forest950 },
};
export const motion = { fast: 150, normal: 250, slow: 400, signalPulse: 2400 } as const;
/** Minimum touch target (pt) for F-A11Y-01. */
export const MIN_TOUCH_TARGET = 44;

/** Relative luminance per WCAG 2.x. */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) throw new RangeError(`Expected #RRGGBB, got ${hex}`);
  const n = parseInt(m[1], 16);
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}
