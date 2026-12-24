import { LIMITS } from '@touchgrass/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Linking from 'expo-linking';
import { StyleSheet, View } from 'react-native';
import { SosButton } from '../../../components/SosButton';
import { Phone } from '../../../components/icons';
import { Button, Icon, Pressable, Screen, SwitchRow, Text } from '../../../components/ui';
import { errorMessage } from '../../../src/lib/errors';
import { useMe } from '../../../src/features/me/api';
import {
  useLiveShare,
  useMyVerification,
  useSafetySettings,
  useUpdateSafetySettings,
} from '../../../src/features/safety/api';
import { formatTime } from '../../../src/features/events/format';
import { useTheme } from '../../../src/theme/theme';

const TIPS = ['public', 'tell', 'own_way', 'drinks', 'leave', 'report'] as const;
const SAFETY_EMAIL = 'safety@touchgrass.co.in';

/** Safety centre (F-SAF-07): emergency numbers, live location and SOS, verification, tips and reporting. */
export default function SafetyCentreScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const me = useMe();
  const verification = useMyVerification();
  const live = useLiveShare();
  const share = live.data?.share ?? null;
  const settings = useSafetySettings();
  const updateSettings = useUpdateSafetySettings();
  const loadFailed = settings.isError && !settings.data;
  const box = [
    styles.box,
    { backgroundColor: theme.colors.surfaceAlt, borderRadius: theme.radii.md },
  ];

  return (
    <Screen testID="safety-screen">
      <Text>{t('safety.intro')}</Text>

      <Text variant="heading" accessibilityRole="header">
        {t('safety.emergencyTitle')}
      </Text>
      <SosButton testID="safety-sos" />
      {/* Emergency numbers as a plain list with a call icon (D-231), not a box of identical pills. */}
      <View
        style={[styles.list, { borderColor: theme.colors.border, borderRadius: theme.radii.md }]}
      >
        {LIMITS.safety.helplines.map((h, i) => (
          <Pressable
            key={h.key}
            accessibilityRole="button"
            accessibilityLabel={`${t(`safety.helplines.${h.key}`)}: ${t('safety.call', { number: h.number })}`}
            accessibilityHint={t('safety.callHint')}
            onPress={() => void Linking.openURL(`tel:${h.number}`)}
            testID={`helpline-${h.key}`}
            style={[
              styles.line,
              {
                minHeight: theme.minTouchTarget + 8,
                borderTopColor: theme.colors.border,
                borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text style={styles.grow}>{t(`safety.helplines.${h.key}`)}</Text>
            <Text variant="label">{h.number}</Text>
            <Icon icon={Phone} size={18} color={theme.colors.text} />
          </Pressable>
        ))}
      </View>

      <Text variant="heading" accessibilityRole="header">
        {t('safety.shareTitle')}
      </Text>
      {share?.active ? (
        <Text testID="safety-sharing">
          {t('safety.sharing')} ·{' '}
          {t('safety.sharingUntil', { time: formatTime(share.expiresAt, i18n.language) })}
        </Text>
      ) : (
        <Text tone="muted">{t('safety.shareBody')}</Text>
      )}
      <Button
        label={share?.active ? t('safety.sharing') : t('safety.start')}
        onPress={() => {
          router.push('/safety/share');
        }}
        testID="safety-open-share"
      />
      <Button
        label={t('safety.manageContacts')}
        variant="tertiary"
        onPress={() => {
          router.push('/safety/contacts');
        }}
        testID="safety-open-contacts"
      />

      <Text variant="heading" accessibilityRole="header">
        {t('safety.gotHome.sectionTitle')}
      </Text>
      {/* "Got home safe?" after late plans (D-212), kept on the server so the reminder job respects it. */}
      <SwitchRow
        label={t('safety.gotHome.settingLabel')}
        hint={t('safety.gotHome.settingHint')}
        value={
          (updateSettings.isPending ? updateSettings.variables.gotHomeCheck : undefined) ??
          settings.data?.gotHomeCheck ??
          true
        }
        disabled={!settings.data || updateSettings.isPending}
        onChange={(gotHomeCheck) => {
          updateSettings.mutate({ gotHomeCheck });
        }}
        testID="safety-got-home-setting"
      />
      {/* The setting can't be read or saved: say so and offer a retry, rather than a switch that silently won't move. */}
      {loadFailed || updateSettings.isError ? (
        <View style={styles.inline}>
          <Text
            tone="danger"
            accessibilityRole="alert"
            style={styles.grow}
            testID="safety-got-home-error"
          >
            {errorMessage(t, loadFailed ? settings.error : updateSettings.error)}
          </Text>
          {loadFailed ? (
            <Button
              label={t('common.retry')}
              variant="tertiary"
              onPress={() => void settings.refetch()}
              testID="safety-got-home-retry"
            />
          ) : null}
        </View>
      ) : null}

      <Text variant="heading" accessibilityRole="header">
        {t('safety.verifyTitle')}
      </Text>
      <Text>{t('safety.verifyBody')}</Text>
      {verification.data ? (
        <Text testID="safety-verify-status">
          {t('safety.verifyStatus', {
            status: t(`verification.status.${verification.data.status}`),
          })}
        </Text>
      ) : null}
      {me.data && !me.data.verified ? (
        <Button
          label={t('safety.verifyCta')}
          variant="tertiary"
          onPress={() => {
            router.push('/verification');
          }}
          testID="safety-open-verification"
        />
      ) : null}

      <Text variant="heading" accessibilityRole="header">
        {t('safety.tipsTitle')}
      </Text>
      <View style={box}>
        {TIPS.map((tip) => (
          <Text key={tip}>• {t(`safety.tips.${tip}`)}</Text>
        ))}
      </View>

      <Text variant="heading" accessibilityRole="header">
        {t('safety.reportTitle')}
      </Text>
      <Text>{t('safety.reportBody')}</Text>
      <Button
        label={t('safety.reportCta')}
        variant="tertiary"
        onPress={() =>
          void Linking.openURL(
            `mailto:${SAFETY_EMAIL}?subject=${encodeURIComponent(t('safety.reportSubject'))}`,
          )
        }
        testID="safety-report"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  box: { padding: 12, gap: 6 },
});
