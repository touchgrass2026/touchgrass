import type { ActivityItem, Suggestion } from '@touchgrass/shared';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CrewsList } from '../../../components/CrewsList';
import { PersonRow } from '../../../components/PersonRow';
import { SegmentedTabs } from '../../../components/SegmentedTabs';
import { SquadActions } from '../../../components/SquadActions';
import { Phone } from '../../../components/icons';
import { SuggestionStrip } from '../../../components/SuggestionStrip';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
  Screen,
  SCREEN_GUTTER,
  Text,
  TextField,
} from '../../../components/ui';
import { useSearch } from '../../../src/features/discovery/api';
import { useDebouncedValue } from '../../../src/hooks/use-debounced-value';
import { useIsOffline } from '../../../src/hooks/use-is-offline';
import { useRefreshOnFocus } from '../../../src/hooks/use-refresh-on-focus';
import {
  flatten,
  useActivity,
  useRequests,
  useSquad,
  useSquadAction,
  useSuggestions,
} from '../../../src/features/social/api';
import { errorMessage } from '../../../src/lib/errors';

/** Crews sit in the tab row; Activity opens from the header button (D-230). */
type Section = 'squad' | 'requests' | 'suggestions' | 'crews' | 'activity';

function QueryState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const offline = useIsOffline();
  return offline ? (
    <OfflineState onRetry={onRetry} />
  ) : (
    <ErrorState message={errorMessage(t, error) ?? undefined} onRetry={onRetry} />
  );
}

export function activityText(
  t: (k: string, o?: Record<string, string>) => string,
  item: ActivityItem,
): string {
  return t(`activity.${item.verb}`, {
    actor: item.actor.displayName,
    subject: item.subject?.displayName ?? '',
    object: item.object?.title ?? '',
  });
}

/** Squad hub (F-SOC-02..04): squad, requests, people you might know, crews, and what the squad is up to. */
export default function SquadScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [section, setSection] = useState<Section>('squad');
  // Find anyone by name and add them (D-215); while searching, results replace the tab's list.
  const [query, setQuery] = useState('');
  const searching = query.trim().length >= 2;
  const found = useSearch(useDebouncedValue(query, 250), 'people');
  const squad = useSquad();
  const requests = useRequests();
  const suggestions = useSuggestions();
  const activity = useActivity();
  // Fresh when you come back to the tab, and on pull-down (D-215).
  const refresh = (): Promise<unknown> =>
    Promise.all([squad.refetch(), requests.refetch(), suggestions.refetch(), activity.refetch()]);
  useRefreshOnFocus([refresh]);
  const dismiss = useSquadAction();
  // People requested from "Suggested" stay on the list showing "Requested" (the server stops suggesting them).
  const [requested, setRequested] = useState<Map<string, Suggestion>>(new Map());
  const suggestionItems = (() => {
    const live = suggestions.data?.items ?? [];
    const ids = new Set(live.map((s) => s.person.id));
    return [...live, ...[...requested.values()].filter((s) => !ids.has(s.person.id))];
  })();
  const open = (id: string): void => {
    router.push({ pathname: '/users/[id]', params: { id } });
  };
  // The empty squad state already offers "find friends", so the shortcut is not duplicated.
  const squadIsEmpty = section === 'squad' && squad.isSuccess && flatten(squad.data).length === 0;
  const incoming = requests.data?.items.filter((r) => r.direction === 'incoming').length ?? 0;
  const fmt = new Intl.DateTimeFormat(`${i18n.language}-IN`, {
    dateStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  });

  let body;
  if (section === 'squad') {
    if (squad.isPending) body = <LoadingState />;
    else if (squad.isError)
      body = <QueryState error={squad.error} onRetry={() => void squad.refetch()} />;
    else {
      const people = flatten(squad.data);
      body =
        people.length === 0 ? (
          <EmptyState
            body={t('squad.empty')}
            actionLabel={t('squad.findContacts')}
            onAction={() => {
              router.push('/contacts');
            }}
          />
        ) : (
          <>
            {people.map((p) => (
              <PersonRow
                key={p.id}
                person={p}
                onOpen={() => {
                  open(p.id);
                }}
              />
            ))}
            {squad.hasNextPage ? (
              <Button
                label={t('common.seeAll')}
                variant="ghost"
                loading={squad.isFetchingNextPage}
                onPress={() => void squad.fetchNextPage()}
              />
            ) : null}
          </>
        );
    }
  } else if (section === 'requests') {
    if (requests.isPending) body = <LoadingState />;
    else if (requests.isError)
      body = <QueryState error={requests.error} onRetry={() => void requests.refetch()} />;
    else if (requests.data.items.length === 0)
      body = <EmptyState body={t('squad.requestsEmpty')} />;
    else
      body = requests.data.items.map((r) => (
        <PersonRow
          key={r.person.id}
          person={r.person}
          detail={r.direction === 'incoming' ? t('squad.incoming') : t('squad.outgoing')}
          onOpen={() => {
            open(r.person.id);
          }}
          actions={
            <SquadActions
              userId={r.person.id}
              relationship={r.direction === 'incoming' ? 'request_received' : 'request_sent'}
              compact
            />
          }
        />
      ));
  } else if (section === 'suggestions') {
    if (suggestions.isPending) body = <LoadingState />;
    else if (suggestions.isError)
      body = <QueryState error={suggestions.error} onRetry={() => void suggestions.refetch()} />;
    else if (suggestionItems.length === 0) body = <EmptyState body={t('squad.suggestionsEmpty')} />;
    else
      body = suggestionItems.map((s) => (
        <PersonRow
          key={s.person.id}
          person={s.person}
          detail={s.reasons.map((r) => t(`squad.reasons.${r}`)).join(' · ')}
          onOpen={() => {
            open(s.person.id);
          }}
          actions={
            <>
              <SquadActions
                userId={s.person.id}
                relationship={requested.has(s.person.id) ? 'request_sent' : 'none'}
                compact
                onChange={(next) => {
                  setRequested((m) => {
                    const copy = new Map(m);
                    if (next === 'request_sent') copy.set(s.person.id, s);
                    else copy.delete(s.person.id);
                    return copy;
                  });
                }}
              />
              <Button
                label={t('squad.dismiss')}
                variant="ghost"
                loading={dismiss.isPending && dismiss.variables.userId === s.person.id}
                disabled={dismiss.isPending}
                onPress={() => {
                  dismiss.mutate({ action: 'dismiss', userId: s.person.id });
                }}
                testID={`dismiss-${s.person.id}`}
              />
            </>
          }
        />
      ));
  } else if (section === 'crews') {
    body = <CrewsList scopeTestIDPrefix="crews-scope" />;
  } else {
    if (activity.isPending) body = <LoadingState />;
    else if (activity.isError)
      body = <QueryState error={activity.error} onRetry={() => void activity.refetch()} />;
    else {
      const items = flatten(activity.data);
      body =
        items.length === 0 ? (
          <EmptyState body={t('squad.activityEmpty')} />
        ) : (
          <>
            {items.map((item) => (
              <PersonRow
                key={item.id}
                person={item.actor}
                detail={`${activityText(t, item)} · ${fmt.format(new Date(item.createdAt))}`}
                onOpen={() => {
                  open(item.actor.id);
                }}
              />
            ))}
            {activity.hasNextPage ? (
              <Button
                label={t('common.seeAll')}
                variant="ghost"
                loading={activity.isFetchingNextPage}
                onPress={() => void activity.fetchNextPage()}
              />
            ) : null}
          </>
        );
    }
  }

  if (searching) {
    if (found.isPending) body = <LoadingState />;
    else if (found.isError)
      body = <QueryState error={found.error} onRetry={() => void found.refetch()} />;
    else if (found.data.people.length === 0)
      body = <EmptyState body={t('squad.findNoOne', { q: query.trim() })} />;
    else
      body = found.data.people.map((p) => (
        <PersonRow
          key={p.id}
          person={p}
          onOpen={() => {
            open(p.id);
          }}
          actions={<SquadActions userId={p.id} relationship={p.relationship} compact />}
        />
      ));
  }

  return (
    <Screen testID="squad-screen" onRefresh={refresh}>
      {/* Title with Activity as a compact header action; Crews has its own tab (D-230). */}
      <View style={styles.header}>
        <Text variant="display" accessibilityRole="header" style={styles.grow}>
          {t('squad.title')}
        </Text>
        <Button
          label={t('squad.tabActivity')}
          variant="tertiary"
          selected={section === 'activity'}
          onPress={() => {
            setQuery('');
            setSection('activity');
          }}
          testID="open-activity"
        />
      </View>
      {!searching && section !== 'suggestions' && (suggestions.data?.items.length ?? 0) > 0 ? (
        <SuggestionStrip
          items={suggestions.data?.items.slice(0, 10) ?? []}
          gutter={SCREEN_GUTTER}
          onOpen={open}
        />
      ) : null}
      <TextField
        label={t('squad.findPeople')}
        placeholder={t('squad.findPeoplePlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        testID="find-people"
      />
      {searching ? null : (
        <SegmentedTabs<Section>
          value={section}
          onChange={setSection}
          tabs={[
            { key: 'squad', label: t('squad.tabSquad') },
            { key: 'requests', label: t('squad.tabRequests'), badge: incoming },
            { key: 'suggestions', label: t('squad.tabSuggestions') },
            { key: 'crews', label: t('squad.tabCrews') },
          ]}
        />
      )}
      {squadIsEmpty || searching || section === 'crews' ? null : (
        // A quiet link, not another full-width pill (D-231).
        <Button
          label={t('squad.findContacts')}
          variant="quiet"
          icon={Phone}
          style={styles.start}
          onPress={() => {
            router.push('/contacts');
          }}
          testID="open-contacts"
        />
      )}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  start: { alignSelf: 'flex-start' },
});
