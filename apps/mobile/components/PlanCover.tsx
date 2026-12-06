import {
  type CategoryLike,
  type CoverPhotoName,
  categoryHue,
  categoryHues,
  media,
  type MediaVariants,
} from '@touchgrass/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { coverUri } from '../src/features/events/cover';
import { useTheme } from '../src/theme/theme';
import { Lock } from './icons';
import { Icon, Text } from './ui';

/**
 * A plan's picture (D-231, D-233), the same way everywhere: its own uploaded cover, else a real stock photo for
 * its category (served by the web app, see `packages/shared/src/covers.ts`), drawn over the raised surface
 * while it loads. When there is neither, or the photo fails to load, it is a typographic cover: the category's
 * dark `art` gradient (lit at the top, near-black at the bottom) with the plan's title set large in Inter Tight.
 * No icon, glow or decoration. Mystery plans use the neutral slate art and say "Mystery plan". Decorative:
 * the card around it carries the label.
 *
 * `showTitle` sets the title on the art; leave it off where the card already writes the title over the
 * picture.
 */
export function PlanCover({
  plan,
  size = 'md',
  showTitle = false,
  mysteryNote,
  testID,
}: {
  plan: {
    title: string;
    cover: MediaVariants | null;
    coverPhoto?: CoverPhotoName | null;
    mystery?: boolean;
    category?: CategoryLike | null;
  };
  size?: 'sm' | 'md' | 'lg';
  showTitle?: boolean;
  /** For a mystery plan: the area and when the spot is revealed; defaults to the general explanation. */
  mysteryNote?: string | null;
  testID?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const uri = coverUri(plan, size);
  const [failed, setFailed] = useState<string | null>(null);
  if (uri && failed !== uri)
    return (
      <Image
        source={{ uri }}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surfaceRaised }]}
        contentFit="cover"
        transition={150}
        accessible={false}
        importantForAccessibility="no"
        accessibilityIgnoresInvertColors
        onError={() => {
          setFailed(uri);
        }}
        testID={testID ? `${testID}-photo` : undefined}
      />
    );
  const hue = plan.mystery ? categoryHues.slate : categoryHue(plan.category ?? null);
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.flat, { backgroundColor: hue.art[2] }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={testID ? `${testID}-flat` : undefined}
    >
      <LinearGradient
        colors={[hue.art[0], hue.art[1], hue.art[2]]}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
      {plan.mystery ? (
        // A mystery plan has no photo (it would give the activity away): a typographic poster says what it is.
        // Calm and small (D-233): a lock, the words at title size, then where and when it is revealed.
        <View style={[styles.mystery, size === 'sm' ? styles.mysterySmall : null]}>
          <Icon icon={Lock} size={size === 'sm' ? 22 : 20} color={media.textMuted} />
          {size === 'sm' ? null : (
            <Text variant="title" style={{ color: media.text }}>
              {t('events.mysteryCover')}
            </Text>
          )}
          {size !== 'sm' ? (
            <Text variant="overline" style={styles.mysteryNote}>
              {mysteryNote ?? t('events.mysteryCoverHint')}
            </Text>
          ) : null}
        </View>
      ) : showTitle ? (
        <Text
          variant={size === 'lg' ? 'display' : 'title'}
          numberOfLines={4}
          style={[styles.title, { color: media.text }]}
        >
          {plan.title}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flat: { justifyContent: 'flex-end', padding: 16 },
  title: { fontWeight: '700' },
  // In the upper part: cards write their title over the bottom, and the plan screen's sheet covers it.
  mystery: { flex: 1, justifyContent: 'flex-start', gap: 6, paddingTop: '22%', maxWidth: 300 },
  mysterySmall: { paddingTop: 0, justifyContent: 'center', alignItems: 'center' },
  mysteryNote: { color: media.textMuted, fontWeight: '400' },
});
