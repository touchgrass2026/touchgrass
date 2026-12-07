import { type EventDetail, media } from '@touchgrass/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { coverEntrance } from '../../src/features/events/cover-entrance';
import { formatWhen } from '../../src/features/events/format';
import { rememberScrollOffset, useKeyboardLift } from '../../src/hooks/use-keyboard-lift';
import { useTheme, TOUCH_TARGET } from '../../src/theme/theme';
import { EventTogetherTools } from '../at-event/EventTogetherTools';
import { CategoryPill } from '../CategoryPill';
import { EventComments } from '../EventComments';
import { EventDetailView } from '../EventDetailView';
import { ChevronDown, ShareIcon, type GlyphIcon } from '../icons';
import { PlanCover } from '../PlanCover';
import { CoverEnter, Icon, Pressable, Skeleton, Text } from '../ui';

/** The cover is a 4:5 portrait, like the cards on Explore (D-233). */
const MEDIA_ASPECT = 4 / 5;

/** Round button over the plan's photo (close, share): a dark glass chip so it reads on any cover. */
function MediaButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: GlyphIcon;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={[
        styles.mediaButton,
        {
          width: TOUCH_TARGET,
          height: TOUCH_TARGET,
          borderRadius: TOUCH_TARGET / 2,
          backgroundColor: media.chip,
          borderColor: media.chipBorder,
        },
      ]}
    >
      <Icon icon={icon} size={20} color={media.text} />
    </Pressable>
  );
}

/** The cover (or the category's stock photo, D-231) full-bleed at the top of a card, with a scrim for the top bar. */
function PlanMedia({
  event,
}: {
  event: Pick<EventDetail, 'id' | 'title' | 'cover' | 'coverPhoto' | 'mystery' | 'category'>;
}) {
  // Opened by tapping its card: the photo grows into place (D-234).
  const [enter] = useState(() => coverEntrance.take(event.id));
  return (
    <View style={styles.media}>
      {/* Decorative: the sheet below reads the plan's title and details. */}
      <CoverEnter play={enter} style={StyleSheet.absoluteFill} testID="cover-enter">
        <View style={StyleSheet.absoluteFill} testID={event.cover ? undefined : 'event-art'}>
          <PlanCover plan={event} size="lg" />
        </View>
      </CoverEnter>
      <LinearGradient colors={[media.scrimTop, media.clear]} style={styles.topScrim} />
    </View>
  );
}

/** The sheet's top edge: rounded over the photo. No drag handle, since it doesn't drag (D-233). */
function SheetTop() {
  return <View style={styles.sheetTop} accessible={false} importantForAccessibility="no" />;
}

/**
 * One plan as a District-style card (D-219): the cover full-bleed on top with close and share over it, the
 * plan's details in a sheet that scrolls on its own, and the main action (Pull up) pinned at the bottom.
 */
export function PlanCard({
  event,
  onClose,
  initialScrollY = 0,
  onScrollY,
  scrollY,
}: {
  event: EventDetail;
  onClose: () => void;
  /** Where this card's sheet was scrolled to last time it was the visible one. */
  initialScrollY?: number;
  onScrollY?: (y: number) => void;
  /** Follows the sheet's vertical scroll, so the deck can grow this card to full screen (D-221). */
  scrollY?: Animated.Value;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  // The comment box (and anything typed in) stays above the keyboard, like every Screen (D-222, D-223).
  const cardRef = useRef<HostInstance | null>(null);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const lift = useKeyboardLift(cardRef, scrollRef);
  return (
    <EventDetailView
      event={event}
      afterRsvp={<EventTogetherTools event={event} />}
      card={({ body, action, share }) => (
        <View
          ref={cardRef}
          collapsable={false}
          style={[styles.card, { backgroundColor: theme.colors.surface, paddingBottom: lift }]}
          testID="plan-card"
        >
          <Animated.ScrollView
            ref={scrollRef}
            style={styles.fill}
            contentOffset={{ x: 0, y: initialScrollY }}
            onScroll={
              scrollY
                ? // JS driver: the card's insets and corners it drives are layout props.
                  Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
                    useNativeDriver: false,
                    listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
                      rememberScrollOffset(scrollRef.current, e.nativeEvent.contentOffset.y);
                      onScrollY?.(e.nativeEvent.contentOffset.y);
                    },
                  })
                : (e: NativeSyntheticEvent<NativeScrollEvent>) => {
                    rememberScrollOffset(scrollRef.current, e.nativeEvent.contentOffset.y);
                    onScrollY?.(e.nativeEvent.contentOffset.y);
                  }
            }
            scrollEventThrottle={16}
            // Inside a sideways pager: Android needs nested scrolling, iOS locks to the first direction.
            nestedScrollEnabled
            directionalLockEnabled
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            testID="plan-card-scroll"
          >
            <PlanMedia event={event} />
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: theme.colors.surface,
                  borderTopLeftRadius: theme.radii.xl,
                  borderTopRightRadius: theme.radii.xl,
                  marginTop: -theme.radii.xl,
                  paddingHorizontal: theme.spacing.lg,
                  paddingBottom: theme.spacing.xl,
                },
              ]}
            >
              <SheetTop />
              {body}
              <EventComments eventId={event.id} />
            </View>
          </Animated.ScrollView>
          <View style={styles.topBar} pointerEvents="box-none">
            <MediaButton
              icon={ChevronDown}
              label={t('planPager.close')}
              onPress={onClose}
              testID="plan-card-close"
            />
            <MediaButton
              icon={ShareIcon}
              label={t('events.share')}
              onPress={share}
              testID="plan-card-share"
            />
          </View>
          {action ? (
            <View
              style={[
                styles.footer,
                {
                  backgroundColor: theme.colors.surface,
                  borderTopColor: theme.colors.hairline,
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.md,
                },
              ]}
              testID="plan-card-action"
            >
              {action}
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

/**
 * A neighbouring card while it peeks at the edge (D-219): the same cover and heading as the full card, but
 * nothing to tap and hidden from screen readers, so only the visible plan exposes its buttons and test ids.
 * `event` is undefined while it loads.
 */
export function PlanCardPreview({
  event,
  language,
}: {
  event: EventDetail | undefined;
  language: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surface }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={event ? 'plan-card-preview' : 'plan-card-loading'}
    >
      {event ? (
        <PlanMedia event={event} />
      ) : (
        <Skeleton style={[styles.media, { borderRadius: 0 }]} />
      )}
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: theme.radii.xl,
            borderTopRightRadius: theme.radii.xl,
            marginTop: -theme.radii.xl,
            paddingHorizontal: theme.spacing.lg,
          },
        ]}
      >
        <SheetTop />
        {event ? (
          <>
            <CategoryPill category={event.category} />
            <Text variant="display" numberOfLines={2}>
              {event.title}
            </Text>
            <Text variant="heading" style={styles.when}>
              {formatWhen(event.startsAt, language, event.timezone)}
            </Text>
          </>
        ) : (
          <>
            <Skeleton style={styles.lineShort} />
            <Skeleton style={styles.lineLong} />
          </>
        )}
      </View>
    </View>
  );
}

/** Stand-in for a card further away than the neighbours: nothing loads until it comes close. */
export function PlanCardPlaceholder({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surface }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Skeleton style={[styles.media, { borderRadius: 0 }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { flex: 1, overflow: 'hidden' },
  media: { width: '100%', aspectRatio: MEDIA_ASPECT, overflow: 'hidden' },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  sheet: { gap: 12, paddingTop: 10 },
  sheetTop: { height: 8 },
  when: { fontWeight: '500' },
  topBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  mediaButton: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  lineShort: { height: 14, width: '40%' },
  lineLong: { height: 24, width: '80%' },
});
