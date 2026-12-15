import type { HostEarnings, HostPlanEarnings } from '@touchgrass/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
  Screen,
  Text,
} from '../../../components/ui';
import { PayoutMethodCard } from '../../../components/hosting/PayoutMethodCard';
import { formatDay } from '../../../src/features/events/format';
import { payoutLine } from '../../../src/features/payments/payout-line';
import { useHostEarnings } from '../../../src/features/payments/api';
import { money } from '../../../src/features/payments/format';
import { useIsOffline } from '../../../src/hooks/use-is-offline';
import { errorMessage } from '../../../src/lib/errors';
import { useTheme } from '../../../src/theme/theme';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text tone={strong ? 'default' : 'muted'} variant={strong ? 'label' : 'body'}>
        {label}
      </Text>
      <Text variant={strong ? 'heading' : 'body'} style={styles.amount}>
        {value}
      </Text>
    </View>
  );
}

function PlanCard({ p }: { p: HostPlanEarnings }) {
  const { t, i18n } = useTranslation();
  const m = (n: number): string => money(n, i18n.language);
  const held = p.payout?.status === 'on_hold';
  return (
    <Card testID={`earning-${p.eventId}`}>
      <Text variant="heading" accessibilityRole="header">
        {p.title}
      </Text>
      <Text tone="muted">{formatDay(new Date(p.startsAt), i18n.language)}</Text>
      <Row label={t('hosting.ticketsSold')} value={String(p.ticketsSold)} />
      <Row label={t('hosting.cancelled')} value={String(p.cancelled)} />
      <Row label={t('hosting.refunded')} value={m(p.refundedPaise)} />
      <Row label={t('hosting.gross')} value={m(p.grossPaise)} />
      <Row label={t('hosting.feeAndGst')} value={`− ${m(p.feePaise + p.gstPaise)}`} />
      {p.payout && p.payout.carryOverPaise > 0 ? (
        <Row label={t('hosting.carryOver')} value={`− ${m(p.payout.carryOverPaise)}`} />
      ) : null}
      <Row label={t('hosting.netEarnings')} value={m(p.netPaise)} strong />
      <Text
        tone={held ? 'danger' : 'default'}
        testID={`payout-status-${p.eventId}`}
        accessibilityLiveRegion="polite"
      >
        {payoutLine(t, p, i18n.language)}
      </Text>
    </Card>
  );
}

function Totals({ e }: { e: HostEarnings }) {
  const { t, i18n } = useTranslation();
  const m = (n: number): string => money(n, i18n.language);
  return (
    <Card testID="payout-totals">
      <Row label={t('hosting.earned')} value={m(e.totals.earnedPaise)} strong />
      <Row label={t('hosting.paidOutTotal')} value={m(e.totals.paidOutPaise)} />
      <Row label={t('hosting.pendingTotal')} value={m(e.totals.pendingPaise)} />
      {e.totals.owedBackPaise > 0 ? (
        <Text tone="muted">{t('hosting.owedBack', { amount: m(e.totals.owedBackPaise) })}</Text>
      ) : null}
    </Card>
  );
}

/**
 * Host earnings (D-236): totals at the top, the payout method, then every paid plan with its tickets, refunds,
 * fee and GST, what the host gets and where the payout stands.
 */
export default function PayoutsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const offline = useIsOffline();
  const q = useHostEarnings();
  if (q.isPending) return <LoadingState />;
  if (q.isError)
    return offline ? (
      <OfflineState onRetry={() => void q.refetch()} />
    ) : (
      <ErrorState
        message={errorMessage(t, q.error) ?? undefined}
        onRetry={() => void q.refetch()}
      />
    );
  const e = q.data;
  return (
    <Screen testID="payouts-screen">
      <Text variant="title" accessibilityRole="header">
        {t('hosting.earnings')}
      </Text>
      <Text tone="muted">{t('hosting.earningsBody')}</Text>
      <Totals e={e} />
      {e.payoutMethod !== 'route' ? (
        <PayoutMethodCard
          details={e.details}
          onEdit={() => {
            router.push('/hosting/payout-details');
          }}
        />
      ) : null}
      {e.plans.length === 0 ? (
        <EmptyState body={t('hosting.noPaidPlans')} />
      ) : (
        <View style={{ gap: theme.spacing.md }}>
          {e.plans.map((p) => (
            <PlanCard key={p.eventId} p={p} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  amount: { fontVariant: ['tabular-nums'] },
});
