import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../src/theme/theme';
import { Leaf, Plug, Sprout } from '../icons';
import { Button } from './Button';
import { Icon, type GlyphIcon } from './Icon';
import { FadeIn } from './motion';
import { Text } from './Text';

/** The four states every screen must handle (loading, empty, error, offline). */
export function LoadingState({ label }: { label?: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <FadeIn delay={120} distance={0}>
      <View style={styles.center} accessible accessibilityRole="progressbar" testID="state-loading">
        <ActivityIndicator size="large" color={theme.colors.textMuted} />
        <Text tone="muted">{label ?? t('states.loading')}</Text>
      </View>
    </FadeIn>
  );
}

/**
 * Empty (D-233): one large line glyph from our set (64 pt, muted), one sentence, one action. No illustration.
 */
export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  icon = Sprout,
}: {
  /** `null` leaves the heading out: the body is the one sentence (D-231). */
  title?: string | null;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** The glyph over the sentence; a sprout by default. */
  icon?: GlyphIcon;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <FadeIn style={styles.center} testID="state-empty">
      <Icon icon={icon} size={64} color={theme.colors.textMuted} strokeWidth={1.25} />
      {title === null ? null : <Text variant="heading">{title ?? t('states.emptyTitle')}</Text>}
      <Text tone="muted" style={styles.centerText}>
        {body ?? t('states.emptyBody')}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} variant="secondary" onPress={onAction} />
      ) : null}
    </FadeIn>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={styles.center} testID="state-error" accessibilityRole="alert">
      <Icon icon={Plug} size={64} color={theme.colors.textMuted} strokeWidth={1.25} />
      <Text variant="heading">{t('states.errorTitle')}</Text>
      <Text tone="muted" style={styles.centerText}>
        {message ?? t('states.errorBody')}
      </Text>
      {onRetry ? (
        <Button
          label={t('common.retry')}
          accessibilityHint={t('a11y.retryHint')}
          variant="ghost"
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

export function OfflineState({ onRetry }: { onRetry?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={styles.center} testID="state-offline">
      <Icon icon={Leaf} size={64} color={theme.colors.textMuted} strokeWidth={1.25} />
      <Text variant="heading">{t('states.offlineTitle')}</Text>
      <Text tone="muted" style={styles.centerText}>
        {t('states.offlineBody')}
      </Text>
      {onRetry ? <Button label={t('common.retry')} variant="ghost" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 40,
    paddingHorizontal: 16,
  },
  centerText: { textAlign: 'center' },
});
