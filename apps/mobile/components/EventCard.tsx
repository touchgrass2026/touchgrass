import { type EventSummary, type FeedItem, genderOnly, media } from '@touchgrass/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, EyeOff, Heart } from './icons';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { localized } from '../src/features/catalog/api';
import {
  capacityLabel,
  formatWhen,
  friendsGoingText,
  hiddenSpotNote,
  locationLabel,
  rsvpLabel,
} from '../src/features/events/format';
import { useTheme } from '../src/theme/theme';
import { Avatar } from './Avatar';
import { CategoryPill } from './CategoryPill';
import { FriendFaces } from './FriendsGoing';
import { PlanCover } from './PlanCover';
import { AnimatedPressable, Icon, Pill, Text, usePressScale } from './ui';

type FeedExtras = Pick<FeedItem, 'preview' | 'via' | 'reasons' | 'distanceMeters' | 'weather'>;

/**
 * A plan in a list (D-231, D-233): a portrait (4:5) photo, full-bleed in a 16 pt frame (its own cover, or its
 * category's stock photo), one tag top-left, and the title, when and where on a scrim over its lower 45 %.
 * Under it, on the page: who you know that's going, then the count and at most one status. No box around it,
 * no border on the photo, no lime: a list of cards is not a list of primary actions. The whole card is one
 * button whose label reads every fact, so the pills and faces inside are hidden from screen readers.
 */
export type EventCardLayout = 'poster' | 'wide' | 'row';

export function EventCard({
  event,
  onOpen,
  feed,
  layout = 'poster',
}: {
  event: EventSummary;
  onOpen: () => void;
  feed?: FeedExtras;
  /**
   * `poster` (default): the 4:5 photo with the text on it. `wide`: the same at 16:10, for the calmer part of a
   * long list. `row`: a square thumbnail beside the text, the densest (D-233).
   */
  layout?: EventCardLayout;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const status = rsvpLabel(t, event);
  // Women-only and men-only plans are marked the same way, each with its own label.
  const onlyFor = genderOnly(event.visibility) !== null;
  const onlyLabel = onlyFor ? t(`events.visibility.${event.visibility}`) : null;
  const tags = [
    event.type === 'curated' ? t('share.curated') : null,
    onlyLabel,
    event.soloFriendly ? t('events.soloFriendly') : null,
    event.smallGroup ? t('events.smallGroup') : null,
    event.mystery ? t('events.mystery') : null,
  ].filter((x): x is string => x !== null);
  const when = formatWhen(event.startsAt, i18n.language, event.timezone);
  const where = locationLabel(t, event.location);
  const distance = feed ? distanceLabel(t, feed.distanceMeters) : null;
  const going = t('discover.pulledUpCount', { going: event.goingCount, capacity: event.capacity });
  const faces = feed?.preview.people ?? [];
  // "Ananya & Kabir +4 more pulling up": the names you know, then how many others.
  const more = feed ? feed.preview.total - Math.min(faces.length, 2) : 0;
  const pullingUp =
    faces.length > 0
      ? t('discover.pullingUp', {
          names: [
            faces
              .slice(0, 2)
              .map((p) => p.displayName)
              .join(' & '),
            more > 0 ? t('discover.previewMore', { count: more }) : null,
          ]
            .filter(Boolean)
            .join(' '),
        })
      : null;
  // Friends going (D-210) lead when there are any; otherwise the general preview above.
  const friends = feed?.preview.friends;
  const friendsLine = friends ? friendsGoingText(t, friends) : null;
  const topHost = event.host.topHost ? t('events.topHost') : null;
  const extras = feed ? feedDetails(t, feed) : [];
  const categoryName = event.category ? localized(event.category.name, i18n.language) : null;
  const summary = [
    event.title,
    event.mystery ? null : categoryName,
    when,
    where,
    capacityLabel(t, event),
    status,
    ...tags,
    topHost,
    friendsLine ?? pullingUp,
    distance,
    ...extras,
  ]
    .filter(Boolean)
    .join(', ');
  const isGoing = event.viewer.rsvp === 'going';
  // One tag on the photo: what most changes who it is for, else the category.
  const lead = event.mystery
    ? { label: t('events.mystery'), icon: EyeOff }
    : onlyFor
      ? { label: onlyLabel ?? '', icon: Heart }
      : event.type === 'curated'
        ? { label: t('share.curated'), icon: undefined }
        : null;

  const press = usePressScale();
  const place = [where, distance].filter(Boolean).join(' · ');
  // Under the photo: the count, then at most one status (D-233).
  const status1 = status && !isGoing ? status : null;
  const facts = [going, status1 ?? topHost].filter((x): x is string => x !== null);
  const tone = event.status === 'cancelled' ? 'danger' : 'muted';
  if (layout === 'row')
    return (
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={summary}
        accessibilityHint={t('a11y.opensScreen', { screen: event.title })}
        onPress={onOpen}
        testID={`event-${event.slug}`}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={[styles.rowCard, press.scaleStyle]}
      >
        <View
          style={[
            styles.thumb,
            { borderRadius: theme.radii.md, backgroundColor: theme.colors.surfaceRaised },
          ]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <PlanCover plan={event} size="sm" testID={`cover-${event.slug}`} />
        </View>
        <View
          style={styles.rowText}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Text variant="overline" numberOfLines={1} style={styles.when}>
            {when}
          </Text>
          <Text variant="heading" numberOfLines={2}>
            {event.title}
          </Text>
          <Text variant="overline" tone="muted" numberOfLines={1} style={styles.regular}>
            {place}
          </Text>
          <Text variant="overline" tone={tone} numberOfLines={1} style={styles.regular}>
            {isGoing ? `${t('events.youreGoing')} · ` : ''}
            {friendsLine ?? facts.join(' · ')}
          </Text>
        </View>
      </AnimatedPressable>
    );
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={summary}
      accessibilityHint={t('a11y.opensScreen', { screen: event.title })}
      onPress={onOpen}
      testID={`event-${event.slug}`}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[styles.card, press.scaleStyle]}
    >
      <View
        style={[
          styles.photo,
          layout === 'wide' ? styles.photoWide : null,
          { borderRadius: theme.radii.lg, backgroundColor: theme.colors.surfaceRaised },
        ]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <PlanCover
          plan={event}
          size="md"
          mysteryNote={
            event.mystery
              ? hiddenSpotNote(t, event.location, (iso) => formatWhen(iso, i18n.language))
              : null
          }
          testID={`cover-${event.slug}`}
        />
        <LinearGradient
          // Text sits on the lower part of the photo, always on the scrim (D-233: clear to 65 % black over the
          // lower 45 %, nothing over the top half).
          colors={[media.clear, media.scrim]}
          style={styles.scrim}
        />
        <View style={styles.topRow}>
          {lead ? (
            <Pill label={lead.label} tone="dark" icon={lead.icon} />
          ) : (
            <CategoryPill category={event.category} onMedia testID={`category-${event.slug}`} />
          )}
        </View>
        <View style={styles.photoText}>
          <Text
            variant={layout === 'wide' ? 'heading' : 'title'}
            numberOfLines={2}
            style={styles.onPhoto}
          >
            {event.title}
          </Text>
          <Text variant="overline" numberOfLines={1} style={styles.onPhotoWhen}>
            {when}
          </Text>
          <Text variant="overline" numberOfLines={1} style={styles.onPhotoMuted}>
            {place}
          </Text>
        </View>
      </View>

      <View
        style={styles.body}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {friends && friendsLine ? (
          <View style={styles.row} testID={`friends-going-${event.slug}`}>
            <FriendFaces people={friends.people} />
            <Text variant="overline" numberOfLines={2} style={[styles.grow, styles.regular]}>
              {friendsLine}
            </Text>
          </View>
        ) : faces.length > 0 && pullingUp ? (
          <View style={styles.row}>
            <View style={styles.faces}>
              {faces.slice(0, 3).map((p, i) => (
                <View key={p.id} style={i > 0 ? styles.overlap : null}>
                  <Avatar
                    photo={p.photo}
                    name={p.displayName}
                    size={22}
                    ring={theme.colors.background}
                  />
                </View>
              ))}
            </View>
            <Text
              variant="overline"
              tone="muted"
              numberOfLines={2}
              style={[styles.grow, styles.regular]}
            >
              {pullingUp}
            </Text>
          </View>
        ) : null}
        <View style={styles.row}>
          {isGoing ? (
            <View style={styles.row}>
              <Icon icon={Check} size={14} color={theme.colors.text} strokeWidth={2.2} />
              <Text variant="overline">{t('events.youreGoing')}</Text>
            </View>
          ) : null}
          <Text
            variant="overline"
            tone={tone}
            numberOfLines={1}
            style={[styles.grow, styles.regular]}
          >
            {facts.map((f, i) => (
              <Fragment key={f}>
                {i > 0 ? ' · ' : ''}
                <Text
                  variant="overline"
                  tone={tone}
                  style={styles.regular}
                  testID={f === topHost ? `top-host-${event.slug}` : undefined}
                >
                  {f}
                </Text>
              </Fragment>
            ))}
          </Text>
        </View>
        {!friendsLine && faces.length === 0 && extras[0] ? (
          <Text variant="overline" tone="muted" numberOfLines={2} style={styles.regular}>
            {extras[0]}
          </Text>
        ) : null}
      </View>
    </AnimatedPressable>
  );
}

function distanceLabel(
  t: (k: string, o?: Record<string, unknown>) => string,
  meters: number,
): string {
  return meters < 1000
    ? t('discover.metersAway', { m: Math.max(50, Math.round(meters / 50) * 50) })
    : t('discover.distanceAway', { km: (meters / 1000).toFixed(1) });
}

function feedDetails(
  t: (k: string, o?: Record<string, unknown>) => string,
  f: FeedExtras,
): string[] {
  const lines: string[] = [];
  if (f.via) lines.push(t('discover.via', { name: f.via.displayName }));
  if (f.reasons.length > 0)
    lines.push(
      f.reasons
        .slice(0, 3)
        .map((r) => t(`discover.reasons.${r}`))
        .join(' · '),
    );
  if (f.weather?.advice) lines.push(t(`discover.advice_${f.weather.advice}`));
  return lines;
}

/** Explore's plan photos are portrait, like a poster (D-233). */
const PHOTO_RATIO = 4 / 5;
/** The calmer list card (D-233). */
const WIDE_RATIO = 16 / 10;

const styles = StyleSheet.create({
  card: { gap: 10 },
  photo: {
    width: '100%',
    aspectRatio: PHOTO_RATIO,
    justifyContent: 'space-between',
    padding: 14,
    overflow: 'hidden',
  },
  photoWide: { aspectRatio: WIDE_RATIO, padding: 12 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  rowCard: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumb: { width: 96, height: 96, overflow: 'hidden' },
  rowText: { flex: 1, gap: 2 },
  when: { fontWeight: '500' },
  topRow: { flexDirection: 'row', justifyContent: 'flex-start', gap: 8 },
  photoText: { gap: 2 },
  onPhoto: { color: media.text, marginBottom: 4 },
  onPhotoWhen: { color: media.text, fontWeight: '500' },
  onPhotoMuted: { color: media.textMuted, fontWeight: '400' },
  body: { paddingHorizontal: 2, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flexGrow: 1, flexShrink: 1 },
  regular: { fontWeight: '400' },
  faces: { flexDirection: 'row' },
  overlap: { marginLeft: -7 },
});
