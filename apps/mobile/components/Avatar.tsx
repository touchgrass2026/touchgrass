import { CATEGORY_HUE_NAMES, categoryHues, type MediaVariants } from '@touchgrass/shared';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../src/theme/theme';
import { Text } from './ui';

/** Up to two initials: first letters of the first and last words ("Meera Rao" → "MR", "Ravi" → "R"). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.charAt(0) ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? '') : '';
  return (first + last).toUpperCase() || '·';
}

/** A steady hue per name, so the same person always gets the same initials tint (D-233). */
function hueFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return categoryHues[CATEGORY_HUE_NAMES[h % CATEGORY_HUE_NAMES.length] ?? 'slate'];
}

/**
 * Round avatar. Without a photo (D-233): two initials, semibold, in the hue's light tint on its dark tint, a
 * steady colour per name. Decorative: the row it sits in carries the name.
 */
export function Avatar({
  photo,
  name,
  size = 48,
  ring,
}: {
  photo: MediaVariants | null;
  name: string;
  size?: number;
  /** Border colour, e.g. lime for squad members who are free now. */
  ring?: string;
}) {
  const theme = useTheme();
  const style = [
    styles.base,
    {
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: theme.colors.primaryMuted,
    },
    ring ? { borderWidth: 2, borderColor: ring } : null,
  ];
  const hue = hueFor(name);
  if (photo)
    return (
      <Image
        source={{ uri: photo.sm }}
        style={style}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        accessible={false}
        importantForAccessibility="no"
      />
    );
  return (
    <View
      style={[style, styles.center, { backgroundColor: hue.soft }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        variant="label"
        maxFontSizeMultiplier={1.2}
        style={{
          color: hue.text,
          fontSize: Math.max(10, Math.round(size * 0.36)),
          lineHeight: Math.round(size * 0.5),
        }}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
