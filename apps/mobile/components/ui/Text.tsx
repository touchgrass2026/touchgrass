import { DISPLAY_VARIANTS, typography } from '@touchgrass/shared';
import { useTranslation } from 'react-i18next';
import { Text as RNText, type TextProps as RNTextProps, StyleSheet } from 'react-native';
import { fontFamilyFor, scriptOf, useFontVersion } from '../../src/theme/fonts';
import { useTheme } from '../../src/theme/theme';

export type TextVariant = keyof typeof typography;

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: 'default' | 'muted' | 'faint' | 'primary' | 'danger' | 'onPrimary';
}

/** Telugu and Devanagari need taller lines than Latin for their vowel signs (D-233). */
const SCRIPT_LINE_HEIGHT = 1.5;

/**
 * Themed text. Font scaling is allowed up to 200% (F-A11Y-01); layouts must wrap rather than truncate.
 *
 * The family follows the weight, the variant and the language (D-233): Inter Tight for `display` and `title`,
 * Inter for the rest, Anek Telugu / Anek Devanagari for Telugu and Hindi (at 1.5× line height and no negative
 * tracking, which would crowd their conjuncts). `tone="primary"` is ink, not lime: the lime is for the one
 * primary action, never for running text (D-233).
 */
export function Text({
  variant = 'body',
  tone = 'default',
  style,
  maxFontSizeMultiplier = 2,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const { i18n } = useTranslation();
  // Re-render once a script font has loaded.
  useFontVersion();
  const color = {
    default: theme.colors.text,
    muted: theme.colors.textMuted,
    faint: theme.colors.textFaint,
    primary: theme.colors.text,
    danger: theme.colors.danger,
    onPrimary: theme.colors.onPrimary,
  }[tone];
  const flat = StyleSheet.flatten(style);
  const base = typography[variant];
  // A weight set by the caller (e.g. fontWeight: '700') picks the matching family.
  const weight = flat?.fontWeight ?? (tone === 'primary' ? '600' : base.fontWeight);
  const language = i18n.language;
  const fontFamily = fontFamilyFor(weight, {
    display: DISPLAY_VARIANTS.includes(variant),
    language,
  });
  const scripted = scriptOf(language) !== null;
  const size = flat?.fontSize ?? base.fontSize;
  const scriptFix = scripted
    ? {
        lineHeight: Math.max(
          flat?.lineHeight ?? base.lineHeight,
          Math.ceil(size * SCRIPT_LINE_HEIGHT),
        ),
        letterSpacing: Math.max(0, flat?.letterSpacing ?? base.letterSpacing),
      }
    : null;
  const role =
    variant === 'display' || variant === 'title' || variant === 'heading' ? 'header' : undefined;
  return (
    <RNText
      accessibilityRole={role}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[base, { color }, style, scriptFix, { fontFamily, fontWeight: weight }]}
      {...rest}
    />
  );
}
