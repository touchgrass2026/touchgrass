import { StyleSheet, View } from 'react-native';
import { useTheme } from '../src/theme/theme';
import { Skeleton } from './ui';

/**
 * Loading placeholder for the plan feed, shaped like the cards it stands in for (D-233): a 4:5 photo frame
 * with the title and meta lines over its lower part, then the line under it, in the raised surface. No
 * spinner, no shimmer.
 */
export function FeedSkeleton({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      testID="state-loading"
      style={styles.list}
    >
      {[0, 1].map((i) => (
        <View key={i} style={styles.card}>
          <Skeleton style={[styles.photo, { borderRadius: theme.radii.lg }]} />
          <Skeleton style={styles.line} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 28 },
  card: { gap: 10 },
  photo: { width: '100%', aspectRatio: 4 / 5 },
  line: { height: 14, width: '55%', borderRadius: 4 },
});
