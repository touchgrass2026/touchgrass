import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { CalendarDays, Compass, MessageCircle, Plus, Users } from './icons';
import { notifyTabPress } from '../src/lib/tab-press';
import { DOCK_HEIGHT, dockBottom } from '../src/theme/dock';
import { useTheme } from '../src/theme/theme';
import { type GuideStep, useGuideTarget } from './guide/targets';
import { AnimatedPressable, Icon, type GlyphIcon, Pop, Text, usePressScale } from './ui';

/** Tabs shown in the dock, in order; the Plot button sits in the middle. Profile and settings open from headers. */
export const DOCK_TABS = ['discover', 'plans', 'chats', 'squad'] as const;
const ICONS: Record<(typeof DOCK_TABS)[number], GlyphIcon> = {
  discover: Compass,
  plans: CalendarDays,
  chats: MessageCircle,
  squad: Users,
};

/**
 * The dock (D-233): a floating bar over the tab screens, on blurred glass tinted to 86 % of the page colour so
 * labels keep their contrast over any photo scrolling underneath. Sentence-case labels, the active tab in ink
 * with a short lime bar above it, and the lime Plot button in the middle: the only lime in the dock.
 */
export function DockTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const plotPress = usePressScale(0.94);
  // Each dock button registers its on-screen box for the first-launch tour (D-205).
  const plotTarget = useGuideTarget('plot');
  const visible = DOCK_TABS.map((name) => state.routes.find((r) => r.name === name)).filter(
    (r): r is (typeof state.routes)[number] => r !== undefined,
  );

  const tab = (route: (typeof state.routes)[number]) => {
    const focused = state.routes[state.index]?.key === route.key;
    const title = descriptors[route.key]?.options.title;
    return (
      <DockTab
        key={route.key}
        name={route.name}
        label={typeof title === 'string' ? title : route.name}
        focused={focused}
        onPress={() => {
          // The tab's screen hears every press (D-232): Explore returns from the map to its list, and scrolls
          // to the top when it is already showing.
          notifyTabPress(route.name, { wasFocused: focused });
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
      />
    );
  };

  const half = Math.ceil(visible.length / 2);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.float, { bottom: dockBottom(insets.bottom) }]}
      testID="dock"
    >
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            height: DOCK_HEIGHT,
            borderRadius: theme.radii.xl,
            borderColor: theme.colors.hairline,
          },
        ]}
      >
        {/* Blur only here and on sheets (D-233), always under a strong tint so the labels stay legible. */}
        <BlurView
          intensity={40}
          tint={theme.scheme === 'dark' ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.chrome }]}
          accessible={false}
          importantForAccessibility="no"
        />
        {visible.slice(0, half).map(tab)}
        <View style={styles.plotSlot}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t('events.plot')}
            accessibilityHint={t('a11y.opensScreen', { screen: t('events.plot') })}
            testID="dock-plot"
            ref={plotTarget.ref}
            collapsable={false}
            onLayout={plotTarget.onLayout}
            onPress={() => {
              router.push('/plot');
            }}
            onPressIn={plotPress.onPressIn}
            onPressOut={plotPress.onPressOut}
            style={[
              styles.plot,
              {
                backgroundColor: theme.colors.primary,
                width: PLOT_SIZE,
                height: PLOT_SIZE,
                borderRadius: PLOT_SIZE / 2,
              },
              plotPress.scaleStyle,
            ]}
          >
            <Icon icon={Plus} size={24} color={theme.colors.onPrimary} strokeWidth={2.4} />
          </AnimatedPressable>
        </View>
        {visible.slice(half).map(tab)}
      </View>
    </View>
  );
}

/** The Plot button: a lime circle sitting inside the dock (no glow, no lift). */
const PLOT_SIZE = 48;

/** One dock tab; registers itself as a tour target (D-205). */
function DockTab({
  name,
  label,
  focused,
  onPress,
}: {
  name: string;
  label: string;
  focused: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const target = useGuideTarget(name as GuideStep);
  // The active tab is ink with a short lime bar above it (D-233); the rest muted.
  const color = focused ? theme.colors.text : theme.colors.textMuted;
  return (
    <Pressable
      ref={target.ref}
      collapsable={false}
      onLayout={target.onLayout}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      testID={`dock-${name}`}
      onPress={onPress}
      style={[styles.tab, { minHeight: theme.minTouchTarget }]}
    >
      <View
        style={[
          styles.indicator,
          { backgroundColor: focused ? theme.colors.primary : 'transparent' },
        ]}
        accessible={false}
        importantForAccessibility="no"
      />
      <Pop trigger={focused} when={focused}>
        <Icon
          icon={ICONS[name as (typeof DOCK_TABS)[number]]}
          size={20}
          color={color}
          strokeWidth={focused ? 2.2 : 1.75}
        />
      </Pop>
      <Text
        variant="caption"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ color, fontWeight: focused ? '600' : '500', fontSize: 11, lineHeight: 14 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  float: { position: 'absolute', left: 16, right: 16 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tab: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 3 },
  indicator: { position: 'absolute', top: 0, width: 18, height: 2, borderRadius: 1 },
  plotSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  plot: { alignItems: 'center', justifyContent: 'center' },
});
