import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { VenueRowWithSave } from '../../components/SaveVenueToggle';
import { EventCard } from '../../components/EventCard';
import { PersonRow } from '../../components/PersonRow';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  Screen,
  Text,
  TextField,
} from '../../components/ui';
import { localized, useInterests } from '../../src/features/catalog/api';
import { type SearchType, useSearch } from '../../src/features/discovery/api';
import {
  clearRecentSearches,
  readRecentSearches,
  rememberSearch,
} from '../../src/features/discovery/recent-searches';
import { errorMessage } from '../../src/lib/errors';
import { openPlan } from '../../src/features/events/open-plan';

const DEBOUNCE_MS = 300;

const SUGGESTED_INTERESTS = 12;
const TYPES: SearchType[] = ['all', 'events', 'people', 'venues', 'crews'];
const TYPE_LABEL: Record<SearchType, string> = {
  all: 'discover.resultsAll',
  events: 'discover.resultsEvents',
  people: 'discover.resultsPeople',
  venues: 'discover.resultsPlaces',
  crews: 'discover.resultsCrews',
};

/**
 * Search plans, people, places and crews (F-DSC-09). Results follow the same visibility rules as browsing.
 * Before anything is typed, and when a search finds nothing, the screen offers the person's recent searches
 * and popular interests to tap (D-183).
 */
export default function SearchScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const interests = useInterests();
  const [recent, setRecent] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<SearchType>('all');
  const q = useSearch(query, type);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);

  useEffect(() => {
    void readRecentSearches().then(setRecent);
  }, []);
  const remember = (value: string): void => {
    void rememberSearch(value).then(setRecent);
  };
  /** Runs a suggested search at once, without waiting for the typing delay. */
  const run = (value: string): void => {
    setText(value);
    setQuery(value);
    remember(value);
  };
  const ideas = (interests.data?.items ?? [])
    .slice(0, SUGGESTED_INTERESTS)
    .map((i) => localized(i.name, i18n.language));
  const suggestions = (
    <View style={styles.wrap} testID="search-suggestions">
      {recent.length > 0 ? (
        <>
          <View style={styles.head}>
            <Text variant="heading" accessibilityRole="header" style={styles.grow}>
              {t('discover.recentSearches')}
            </Text>
            <Button
              label={t('discover.clearRecent')}
              variant="ghost"
              onPress={() => {
                setRecent([]);
                void clearRecentSearches();
              }}
              testID="search-clear-recent"
            />
          </View>
          {recent.map((r) => (
            <ListRow
              key={r}
              label={r}
              testID={`search-recent-${r}`}
              onPress={() => {
                run(r);
              }}
            />
          ))}
        </>
      ) : null}
      {ideas.length > 0 ? (
        <>
          <Text variant="heading" accessibilityRole="header">
            {t('discover.trySearching')}
          </Text>
          <View style={styles.ideas}>
            {ideas.map((name) => (
              <Chip
                key={name}
                label={name}
                kind="radio"
                selected={false}
                onToggle={() => {
                  run(name);
                }}
                testID={`search-idea-${name}`}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );

  const data = q.data;
  const nothing =
    data &&
    data.events.length === 0 &&
    data.people.length === 0 &&
    data.venues.length === 0 &&
    data.crews.length === 0;
  return (
    <Screen testID="search-screen">
      {/* The screen is titled Search: the field needs no second visible "Search" (D-231). */}
      <TextField
        label={t('discover.search')}
        hideLabel
        placeholder={t('discover.searchPlaceholder')}
        value={text}
        onChangeText={setText}
        autoFocus
        returnKeyType="search"
        onSubmitEditing={() => {
          setQuery(text);
          remember(text);
        }}
        testID="search-input"
      />
      {/* What to look for: compact chips on one line, not a segmented track that truncates labels. */}
      <View
        style={styles.types}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('discover.searchFor')}
      >
        {TYPES.map((k) => (
          <Chip
            key={k}
            kind="radio"
            label={t(TYPE_LABEL[k])}
            selected={type === k}
            onToggle={() => {
              setType(k);
            }}
            testID={`search-type-${k}`}
          />
        ))}
      </View>
      {query.trim().length < 2 ? (
        suggestions
      ) : q.isPending ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState
          message={errorMessage(t, q.error) ?? undefined}
          onRetry={() => void q.refetch()}
        />
      ) : nothing ? (
        <>
          <EmptyState body={t('discover.noResults', { q: query.trim() })} />
          {suggestions}
        </>
      ) : (
        <>
          {data && data.events.length > 0 ? (
            <View style={styles.wrap} testID="search-plans">
              <Text variant="heading" accessibilityRole="header" testID="search-plans-title">
                {t('discover.resultsEvents')}
              </Text>
              {data.events.map((e) => (
                <EventCard
                  key={e.id}
                  event={e}
                  onOpen={() => {
                    remember(query);
                    openPlan(router, e.id, data.events);
                  }}
                />
              ))}
            </View>
          ) : null}
          {data && data.people.length > 0 ? (
            <Text variant="heading" accessibilityRole="header">
              {t('discover.resultsPeople')}
            </Text>
          ) : null}
          {data?.people.map((p) => (
            <PersonRow
              key={p.id}
              person={p}
              onOpen={() => {
                remember(query);
                router.push({ pathname: '/users/[id]', params: { id: p.id } });
              }}
            />
          ))}
          {data && data.venues.length > 0 ? (
            <Text variant="heading" accessibilityRole="header">
              {t('discover.resultsPlaces')}
            </Text>
          ) : null}
          {data?.venues.map((v) => (
            <VenueRowWithSave key={v.id} venueId={v.id} name={v.name}>
              <ListRow
                label={v.name}
                detail={[v.neighbourhoodName, v.address].filter(Boolean).join(' · ')}
                stacked
                testID={`venue-${v.id}`}
                onPress={() => {
                  router.push({ pathname: '/plot', params: { venueId: v.id, venueName: v.name } });
                }}
              />
            </VenueRowWithSave>
          ))}
          {data && data.crews.length > 0 ? (
            <Text variant="heading" accessibilityRole="header">
              {t('discover.resultsCrews')}
            </Text>
          ) : null}
          {data?.crews.map((c) => (
            <ListRow
              key={c.id}
              label={c.name}
              detail={t('crews.members', { count: c.memberCount })}
              testID={`crew-${c.id}`}
              onPress={() => {
                router.push({ pathname: '/crews/[id]', params: { id: c.id } });
              }}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center' },
  grow: { flexGrow: 1, flexShrink: 1 },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  types: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6 },
});
