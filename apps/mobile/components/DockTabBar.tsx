import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { CalendarDays, Compass, MessageCircle, Plus, Users } from './icons';
import { notifyTabPress } from '../src/lib/tab-press';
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

/** The mock's bottom dock: frosted bar, lime active tab, big lime "+" in the centre to plot a plan. */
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
  const plotPress = usePressScale(0.9);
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
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          paddingBottom: Math.max(insets.bottom, 10),
          backgroundColor: theme.colors.background,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      {visible.slice(0, half).map(tab)}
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
            borderColor: theme.colors.background,
            width: 54,
            height: 54,
          },
          plotPress.scaleStyle,
        ]}
      >
        <Icon icon={Plus} size={24} color={theme.colors.onPrimary} strokeWidth={2.6} />
      </AnimatedPressable>
      {visible.slice(half).map(tab)}
    </View>
  );
}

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
  // The active tab is ink, not lime, so the Plot button stays the one lime thing in the dock (D-231).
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
      <Pop trigger={focused} when={focused}>
        <Icon
          icon={ICONS[name as (typeof DOCK_TABS)[number]]}
          size={20}
          color={color}
          strokeWidth={focused ? 2.4 : 1.8}
        />
      </Pop>
      <Text
        variant="caption"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ color, fontWeight: focused ? '700' : '500', fontSize: 12 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
    paddingHorizontal: 12,
    borderTopWidth: 1,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  plot: {
    marginTop: -28,
    borderRadius: 27,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#E5FB46',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
});
