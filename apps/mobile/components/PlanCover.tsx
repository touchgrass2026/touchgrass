import {
  type CategoryLike,
  type CoverPhotoName,
  categoryHue,
  categoryHues,
  type MediaVariants,
} from '@touchgrass/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { coverUri } from '../src/features/events/cover';
import { Text } from './ui';

/**
 * A plan's picture (D-231), the same way everywhere: its own uploaded cover, else a real stock photo for its
 * category (served by the web app, see `packages/shared/src/covers.ts`). When there is neither, or the photo
 * fails to load, it is a flat category colour with the plan's title set in type: no gradient, icon, glow or
 * decoration. Mystery plans are a flat dark panel. Decorative: the card around it carries the label.
 *
 * `showTitle` sets the title on the flat colour; leave it off where the card already writes the title over
 * the picture.
 */
export function PlanCover({
  plan,
  size = 'md',
  showTitle = false,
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
  testID?: string;
}) {
  const { t } = useTranslation();
  const uri = coverUri(plan, size);
  const [failed, setFailed] = useState<string | null>(null);
  if (uri && failed !== uri)
    return (
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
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
      style={[StyleSheet.absoluteFill, styles.flat, { backgroundColor: hue.soft }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={testID ? `${testID}-flat` : undefined}
    >
      {plan.mystery ? (
        // A mystery plan has no photo (it would give the activity away): say what it is in type instead.
        <View style={styles.mystery}>
          <Text variant={size === 'sm' ? 'label' : 'title'} style={{ color: hue.text }}>
            {t('events.mysteryCover')}
          </Text>
          {size === 'lg' ? (
            <Text variant="caption" style={{ color: hue.text }}>
              {t('events.mysteryCoverHint')}
            </Text>
          ) : null}
        </View>
      ) : showTitle ? (
        <Text variant="title" numberOfLines={4} style={[styles.title, { color: hue.text }]}>
          {plan.title}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flat: { justifyContent: 'flex-end', padding: 14 },
  title: { letterSpacing: -0.4 },
  // Centred near the top: on the plan screen the sheet covers the lower part of the picture.
  mystery: { flex: 1, justifyContent: 'center', gap: 4, paddingBottom: '30%' },
});
