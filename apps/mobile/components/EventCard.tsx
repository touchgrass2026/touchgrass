import { type EventSummary, type FeedItem, genderOnly, media } from '@touchgrass/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, EyeOff, Heart, People } from './icons';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { localized } from '../src/features/catalog/api';
import {
  capacityLabel,
  formatWhen,
  friendsGoingText,
  locationLabel,
  rsvpLabel,
} from '../src/features/events/format';
import { useTheme } from '../src/theme/theme';
import { Avatar } from './Avatar';
import { CategoryPill } from './CategoryPill';
import { FriendFaces } from './FriendsGoing';
import { PlanCover } from './PlanCover';
import { TopHostBadge } from './TopHostBadge';
import { AnimatedPressable, Icon, Pill, Text, usePressScale } from './ui';

type FeedExtras = Pick<FeedItem, 'preview' | 'via' | 'reasons' | 'distanceMeters' | 'weather'>;

const PHOTO_HEIGHT = 176;

/**
 * A plan in a list (D-231): a real photo (its own cover, or its category's stock photo) with the title and
 * place over a dark scrim, one tag and the distance on top; then when, how many are going, who you know that's
 * going. The whole card is one button whose label reads every fact, so the pills and faces inside are hidden
 * from screen readers. There is no lime on the card: a list of cards is not a list of primary actions.
 */
export function EventCard({
  event,
  onOpen,
  feed,
}: {
  event: EventSummary;
  onOpen: () => void;
  feed?: FeedExtras;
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

  const press = usePressScale(0.98);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={summary}
      accessibilityHint={t('a11y.opensScreen', { screen: event.title })}
      onPress={onOpen}
      testID={`event-${event.slug}`}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
        },
        press.scaleStyle,
      ]}
    >
      <View
        style={styles.photo}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <PlanCover plan={event} size="md" testID={`cover-${event.slug}`} />
        <LinearGradient
          // Title and place sit on the bottom of the photo, always on the dark scrim (AA on any photo).
          colors={[media.scrimTop, media.clear, media.scrim]}
          locations={[0, 0.35, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.topRow}>
          {lead ? (
            <Pill label={lead.label} tone="dark" icon={lead.icon} />
          ) : (
            <CategoryPill category={event.category} testID={`category-${event.slug}`} />
          )}
          {distance ? <Pill label={distance} tone="dark" /> : null}
        </View>
        <View style={styles.photoText}>
          <Text variant="title" numberOfLines={2} style={styles.onPhoto}>
            {event.title}
          </Text>
          <Text variant="caption" numberOfLines={1} style={styles.onPhotoMuted}>
            {where}
          </Text>
        </View>
      </View>

      <View
        style={styles.body}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <View style={styles.row}>
          <Text variant="label" numberOfLines={1} style={styles.grow}>
            {when}
          </Text>
          <View style={styles.row}>
            <Icon icon={People} size={14} color={theme.colors.textMuted} />
            <Text variant="caption" tone="muted">
              {going}
            </Text>
          </View>
        </View>
        {status && !isGoing ? (
          <Text variant="caption" tone={event.status === 'cancelled' ? 'danger' : 'muted'}>
            {status}
          </Text>
        ) : null}
        {event.host.topHost ? <TopHostBadge decorative testID={`top-host-${event.slug}`} /> : null}
        {friends && friendsLine ? (
          <View style={styles.row} testID={`friends-going-${event.slug}`}>
            <FriendFaces people={friends.people} />
            <Text variant="caption" numberOfLines={2} style={styles.grow}>
              {friendsLine}
            </Text>
          </View>
        ) : faces.length > 0 || isGoing ? (
          <View style={styles.row}>
            {faces.length > 0 ? (
              <View style={styles.faces}>
                {faces.slice(0, 3).map((p, i) => (
                  <View key={p.id} style={i > 0 ? styles.overlap : null}>
                    <Avatar
                      photo={p.photo}
                      name={p.displayName}
                      size={24}
                      ring={theme.colors.surface}
                    />
                  </View>
                ))}
              </View>
            ) : null}
            <Text variant="caption" tone="muted" numberOfLines={2} style={styles.grow}>
              {pullingUp ?? ''}
            </Text>
            {isGoing ? (
              <View style={styles.row}>
                <Icon icon={Check} size={14} color={theme.colors.text} strokeWidth={2.4} />
                <Text variant="caption" style={styles.strong}>
                  {t('events.youreGoing')}
                </Text>
              </View>
            ) : null}
          </View>
        ) : extras[0] ? (
          <Text variant="caption" tone="muted" numberOfLines={2}>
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

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  photo: { height: PHOTO_HEIGHT, justifyContent: 'space-between', padding: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  photoText: { gap: 2 },
  onPhoto: { color: media.text, textShadowColor: media.textShadow, textShadowRadius: 8 },
  onPhotoMuted: { color: media.textMuted, textShadowColor: media.textShadow, textShadowRadius: 6 },
  body: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flexGrow: 1, flexShrink: 1 },
  faces: { flexDirection: 'row' },
  overlap: { marginLeft: -8 },
  strong: { fontWeight: '600' },
});
