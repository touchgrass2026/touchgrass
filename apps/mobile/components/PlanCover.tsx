import {
  type CategoryLike,
  type CoverPhotoName,
  categoryHue,
  categoryHues,
  type MediaVariants,
} from '@touchgrass/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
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
      {showTitle && !plan.mystery ? (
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
});
