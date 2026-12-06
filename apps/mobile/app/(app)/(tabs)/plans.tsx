import type { EventSummary } from '@touchgrass/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Plus, Poll } from '../../../components/icons';
import { EventCard } from '../../../components/EventCard';
import { PlanRail } from '../../../components/explore/PlanRail';
import {
  Button,
  EmptyState,
  ErrorState,
  FadeIn,
  Icon,
  IconButton,
  OfflineState,
  Screen,
  SCREEN_GUTTER,
  Text,
} from '../../../components/ui';
import { FeedSkeleton } from '../../../components/FeedSkeleton';
import { useMyEvents } from '../../../src/features/events/api';
import { openPlan } from '../../../src/features/events/open-plan';
import { flatten } from '../../../src/features/social/api';
import { useIsOffline } from '../../../src/hooks/use-is-offline';
import { useRefreshOnFocus } from '../../../src/hooks/use-refresh-on-focus';
import { errorMessage } from '../../../src/lib/errors';

/**
 * Your plans (F-EVT-06, D-158): the next one as a big card, then sideways rows for everything coming up,
 * what you host and what's done; Plot and plan votes up top (F-EVT-01).
 */
export default function PlansScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const offline = useIsOffline();
  const upcoming = useMyEvents('upcoming');
  const hosting = useMyEvents('hosting');
  const past = useMyEvents('past');
  // Fresh when you come back to the tab, and on pull-down (D-215).
  const refresh = (): Promise<unknown> =>
    Promise.all([upcoming.refetch(), hosting.refetch(), past.refetch()]);
  useRefreshOnFocus([refresh]);
  /** Opens a plan with the rest of its row, so the plan screen can swipe through them (D-219). */
  const open = (e: EventSummary, row: readonly EventSummary[]): void => {
    openPlan(router, e.id, row);
  };

  const queries = [upcoming, hosting, past];
  const pending = queries.some((q) => q.isPending);
  const failed = queries.find((q) => q.isError);
  const next = flatten(upcoming.data);
  const rows: { key: 'upcoming' | 'hosting' | 'past'; items: EventSummary[] }[] = [
    { key: 'upcoming', items: next.slice(1) },
    { key: 'hosting', items: flatten(hosting.data) },
    { key: 'past', items: flatten(past.data) },
  ];

  let body;
  if (pending) body = <FeedSkeleton label={t('states.loading')} />;
  else if (failed)
    body = offline ? (
      <OfflineState onRetry={() => void failed.refetch()} />
    ) : (
      <ErrorState
        message={errorMessage(t, failed.error) ?? undefined}
        onRetry={() => void failed.refetch()}
      />
    );
  else if (next.length === 0 && rows.every((r) => r.items.length === 0))
    body = <EmptyState body={t('events.empty')} />;
  else
    body = (
      <>
        {next[0] ? (
          <FadeIn>
            <View testID="plans-next" style={styles.next}>
              <Text variant="heading" accessibilityRole="header">
                {t('events.nextUp')}
              </Text>
              <EventCard
                event={next[0]}
                onOpen={() => {
                  if (next[0]) open(next[0], next);
                }}
              />
            </View>
          </FadeIn>
        ) : null}
        {rows.map((r) =>
          r.items.length > 0 ? (
            <PlanRail
              key={r.key}
              railKey={`mine-${r.key}`}
              title={t(`events.${r.key}`)}
              items={r.items}
              gutter={SCREEN_GUTTER}
              onOpen={(e) => {
                // "Next up" and Upcoming are one row: swiping from either goes through all upcoming plans.
                open(e, r.key === 'upcoming' ? next : r.items);
              }}
            />
          ) : null,
        )}
      </>
    );

  return (
    <Screen testID="plans-screen" onRefresh={refresh}>
      {/* A light header (D-231): the dock's lime + is the one big Plot; votes and Plot are small actions here. */}
      {/* Large title (D-233): the small actions sit on their own row above it, so it never wraps. */}
      <View style={styles.header}>
        <Button
          label={t('proposals.list')}
          variant="tertiary"
          icon={Poll}
          testID="open-proposals"
          onPress={() => {
            router.push('/proposals');
          }}
        />
        <IconButton
          icon={<Icon icon={Plus} size={20} />}
          label={t('events.plot')}
          testID="plot-cta"
          onPress={() => {
            router.push('/plot');
          }}
        />
      </View>
      <Text variant="display" accessibilityRole="header" style={styles.largeTitle}>
        {t('events.title')}
      </Text>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  largeTitle: { marginTop: -16 },
  next: { gap: 10 },
});
