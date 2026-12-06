/**
 * Design tokens shared by mobile and web. Since D-233 ("Night Out"): neutral near-black surfaces that step up in
 * lightness instead of casting shadows, warm off-white text, and the logo's lime (#E5FB46) as the one accent,
 * kept for the single primary action on a screen and the dock's Plot button. Photos carry the colour. The app
 * is dark-only; the web follows the system with a light variant built on the same rules.
 * All foreground/background pairs used for text are checked against WCAG AA in tokens.test.ts.
 */
export const palette = {
  lime400: '#E5FB46',
  lime800: '#3D5E0F',
  lime50: '#E3F7B0',
  // Night Out neutrals (D-233): a hint of green, no more.
  ink950: '#0E0F0E',
  ink900: '#161816',
  ink850: '#1F211F',
  ink800: '#2A2C29',
  ink700: '#6E716A',
  chalk100: '#ECECE6',
  stone400: '#A4A79F',
  stone500: '#878A83',
  // Status colours on dark, softened so they don't vibrate on near-black.
  mint400: '#6FD69A',
  amber400: '#F2B84B',
  coral400: '#FF7A6B',
  sky300: '#82C8F2',
  // Light theme.
  bone50: '#F4F5F0',
  bone100: '#ECEDE7',
  bone200: '#E2E3DC',
  bone300: '#DCDDD6',
  graphite500: '#7A7D76',
  graphite550: '#656861',
  graphite600: '#5C5F58',
  red700: '#B91C1C',
  cyan700: '#0E7490',
  ochre700: '#8A5A00',
  white: '#FFFFFF',
} as const;

export interface ColorScheme {
  background: string;
  surface: string;
  /** The raised step: sheets, chips, fields, skeletons. Same value as `surfaceRaised`. */
  surfaceAlt: string;
  /** Sheets, chips, fields and tertiary buttons (D-233). */
  surfaceRaised: string;
  /** Pressed and quiet-selected surfaces, the top step (D-233). Muted text only, never `textFaint`. */
  surfaceHigh: string;
  /** Solid divider for grabbers and rules. */
  border: string;
  /** Card and photo edges: a translucent 1 px line that replaces shadows on dark (D-233). */
  hairline: string;
  /** Edges of form fields: 3:1 against surfaces (WCAG 1.4.11), unlike decorative `border`. */
  inputBorder: string;
  text: string;
  textMuted: string;
  /** Placeholders, timestamps and disabled text only; never on `surfaceHigh`. */
  textFaint: string;
  primary: string;
  onPrimary: string;
  primaryMuted: string;
  /** Secondary buttons (D-233): an off-white fill with dark ink on dark, a quiet grey on light. */
  secondaryFill: string;
  onSecondary: string;
  /** The informational accent (offline banner, info pills). The pink accent is gone (D-233). */
  accent: string;
  onAccent: string;
  danger: string;
  onDanger: string;
  success: string;
  warning: string;
  info: string;
  focus: string;
  overlay: string;
  /** Floating chrome (the dock): the page colour at 86 % (90 % on light), behind a blur where the platform has one (D-233). */
  chrome: string;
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
    surfaceAlt: palette.bone100,
    surfaceRaised: palette.bone100,
    surfaceHigh: palette.bone200,
    border: palette.bone300,
    hairline: 'rgba(14,15,14,0.08)',
    inputBorder: palette.graphite500,
    text: palette.ink950,
    textMuted: palette.graphite600,
    textFaint: palette.graphite550,
    primary: palette.lime800,
    onPrimary: palette.white,
    primaryMuted: palette.lime50,
    secondaryFill: palette.bone200,
    onSecondary: palette.ink950,
    accent: palette.cyan700,
    onAccent: palette.white,
    danger: palette.red700,
    onDanger: palette.white,
    success: palette.lime800,
    warning: palette.ochre700,
    info: palette.cyan700,
    focus: palette.ink950,
    overlay: 'rgba(14,15,14,0.55)',
    chrome: 'rgba(244,245,240,0.9)',
    selected: palette.ink950,
    onSelected: palette.bone50,
    badge: palette.red700,
    onBadge: palette.white,
  },
  dark: {
    background: palette.ink950,
    surface: palette.ink900,
    surfaceAlt: palette.ink850,
    surfaceRaised: palette.ink850,
    surfaceHigh: palette.ink800,
    border: palette.ink800,
    hairline: 'rgba(255,255,255,0.08)',
    inputBorder: palette.ink700,
    text: palette.chalk100,
    textMuted: palette.stone400,
    textFaint: palette.stone500,
    primary: palette.lime400,
    onPrimary: palette.ink950,
    primaryMuted: palette.ink800,
    secondaryFill: palette.chalk100,
    onSecondary: palette.ink950,
    accent: palette.sky300,
    onAccent: palette.ink950,
    danger: palette.coral400,
    onDanger: palette.ink950,
    success: palette.mint400,
    warning: palette.amber400,
    info: palette.sky300,
    focus: palette.chalk100,
    overlay: 'rgba(0,0,0,0.72)',
    chrome: 'rgba(14,15,14,0.86)',
    selected: palette.chalk100,
    onSelected: palette.ink950,
    badge: palette.coral400,
    onBadge: palette.ink950,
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
/**
 * Type scale (D-233): 34 / 24 / 18 / 15 / 13 / 12, so a screen title is at least twice the body. `display` and
 * `title` are set in Inter Tight (the kit `Text` picks the family) at -2 % and -1.5 % tracking; everything else
 * is Inter at normal tracking. Sentence case throughout (D-198).
 */
export const typography = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.68 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.36 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500', letterSpacing: 0 },
  /** Section labels and metadata, sentence case at normal tracking (D-198: no tracked all-caps labels). */
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 },
} as const;
/** Variants set in the display cut (Inter Tight) rather than Inter (D-233). */
export const DISPLAY_VARIANTS: readonly (keyof typeof typography)[] = ['display', 'title'];
/**
 * Colours over photos and artwork (D-202): the same in both themes because the photo, not the theme,
 * is the background. Text on media always sits on `scrim` or a gradient ending in it.
 */
export const media = {
  text: '#FFFFFF',
  textMuted: '#E5E7EB',
  textShadow: 'rgba(0,0,0,0.6)',
  /** The bottom of a photo under text (D-233): transparent to this over the lower 45 %. */
  scrim: 'rgba(0,0,0,0.65)',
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
    onSolid: palette.ink950,
    art: ['#2F6B4A', '#183A29', '#0B130E'],
  },
  coral: {
    solid: '#FF8A75',
    soft: '#452E29',
    text: '#FFD0C6',
    onSolid: palette.ink950,
    art: ['#9A4F42', '#562A23', '#1A0C0A'],
  },
  amber: {
    solid: '#F5B83D',
    soft: '#43381C',
    text: '#FCE3AE',
    onSolid: palette.ink950,
    art: ['#8C6A26', '#4C3914', '#181108'],
  },
  teal: {
    solid: '#2DD4BF',
    soft: '#173E39',
    text: '#B3F2E8',
    onSolid: palette.ink950,
    art: ['#1F6E66', '#123F3B', '#061614'],
  },
  sky: {
    solid: '#5CC2F5',
    soft: '#223A45',
    text: '#C3E8FB',
    onSolid: palette.ink950,
    art: ['#2F6690', '#183A55', '#08131D'],
  },
  violet: {
    solid: '#B49CFF',
    soft: '#353247',
    text: '#E0D6FF',
    onSolid: palette.ink950,
    art: ['#5E4B9C', '#33285A', '#110C1F'],
  },
  rose: {
    solid: '#FB7F9C',
    soft: '#442C31',
    text: '#FFCBD7',
    onSolid: palette.ink950,
    art: ['#94485E', '#532633', '#1C0B10'],
  },
  // The neutral hue: plans without a clear category, mystery plans and map clusters.
  slate: {
    solid: '#A3B3A7',
    soft: '#313734',
    text: '#DCE3DD',
    onSolid: palette.ink950,
    art: ['#4A5650', '#28302C', '#0E1210'],
  },
};
/**
 * Story card backgrounds (D-212, D-233): dark gradients drawn from the category art plus the brand's own matcha,
 * and a row of solid colours. Each carries the ink its text is set in; tokens.test.ts checks it against every stop. Photo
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
// Since D-233 every story fill is dark and photo-adjacent (the category art's lower stops), with chalk text: no
// bright UI gradients. The names are kept so stories already posted keep a background.
export const storyGradients: Record<StoryGradientName, StoryFill> = {
  // amber dusk into coral night
  sunset: { colors: [categoryHues.amber.art[1], categoryHues.coral.art[2]], ink: palette.chalk100 },
  // violet into night sky
  dusk: { colors: [categoryHues.violet.art[1], categoryHues.sky.art[2]], ink: palette.chalk100 },
  // deep teal into green night
  lagoon: { colors: [categoryHues.teal.art[1], categoryHues.green.art[2]], ink: palette.chalk100 },
  // rose into violet night
  bloom: { colors: [categoryHues.rose.art[1], categoryHues.violet.art[2]], ink: palette.chalk100 },
  // dark matcha
  matcha: { colors: [categoryHues.green.art[1], palette.ink950], ink: palette.chalk100 },
  // deep sky to night violet
  night: { colors: [categoryHues.sky.art[1], categoryHues.violet.art[2]], ink: palette.chalk100 },
};
export const STORY_SOLID_NAMES = ['lime', 'forest', 'bone', 'coral', 'sky', 'violet'] as const;
export type StorySolidName = (typeof STORY_SOLID_NAMES)[number];
/** Solid story backgrounds: the brand lime, ink, chalk, and three deep hues (D-233: no bright fills). */
export const storySolids: Record<StorySolidName, { color: string; ink: string }> = {
  lime: { color: palette.lime400, ink: palette.ink950 },
  forest: { color: palette.ink950, ink: palette.chalk100 },
  bone: { color: palette.chalk100, ink: palette.ink950 },
  coral: { color: categoryHues.coral.art[1], ink: palette.chalk100 },
  sky: { color: categoryHues.sky.art[1], ink: palette.chalk100 },
  violet: { color: categoryHues.violet.art[1], ink: palette.chalk100 },
};
/**
 * Durations in ms (D-233): press feedback 110, screens and sheets 240, nothing over 400 except a shared cover
 * transition; `signalPulse` is the slow skeleton breath.
 */
export const motion = { press: 110, fast: 150, normal: 240, slow: 400, signalPulse: 2400 } as const;
/** Press feedback for every pressable (D-233): dim to this opacity and shrink to this scale. */
export const PRESS = { opacity: 0.88, scale: 0.97 } as const;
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
