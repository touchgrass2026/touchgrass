import { screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Platform } from 'react-native';
import TabsLayout from '../app/(app)/(tabs)/_layout';
import { useDockBlurTargets } from '../components/DockGlass';
import { hasNativeView } from '../src/lib/native-modules';
import { renderWithProviders, resetStores } from '../test-utils';

interface MockTabsProps {
  tabBar: (props: object) => ReactElement;
  screenLayout?: (args: object) => ReactElement;
}

/**
 * A tabs navigator double that renders the focused scene through `screenLayout` (as the real navigator does)
 * and the dock beside it, so the test sees what the layout wires together.
 */
jest.mock('expo-router', () => {
  const { createElement, Fragment } = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const base = jest.requireActual<{ expoRouterMock: object }>('../test/router-mock').expoRouterMock;
  const routes = ['discover', 'plans', 'chats', 'squad'].map((name) => ({
    key: `${name}-k`,
    name,
  }));
  function Tabs({ tabBar, screenLayout }: MockTabsProps) {
    const route = routes[0];
    const scene = createElement(Text, { testID: 'scene' }, 'Explore');
    return createElement(
      Fragment,
      null,
      screenLayout ? screenLayout({ route, children: scene }) : scene,
      tabBar({
        state: { index: 0, routes },
        descriptors: Object.fromEntries(routes.map((r) => [r.key, { options: { title: r.name } }])),
        emitter: { emit: () => ({ defaultPrevented: false }) },
        navigateToTab: () => undefined,
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
      }),
    );
  }
  return { ...base, Tabs: Object.assign(Tabs, { Screen: () => null }) };
});

const realOS = Platform.OS;
beforeEach(() => {
  resetStores();
});
afterEach(() => {
  Platform.OS = realOS;
  jest.mocked(hasNativeView).mockReset();
  jest.mocked(hasNativeView).mockReturnValue(true);
});

describe('dock blur on Android (D-235)', () => {
  it('wraps the tab scene in a blur target and points the dock blur at it when the build has the views', async () => {
    Platform.OS = 'android';
    await renderWithProviders(<TabsLayout />);
    expect(hasNativeView).toHaveBeenCalledWith('ExpoBlur', 'ExpoBlurView');
    expect(hasNativeView).toHaveBeenCalledWith('ExpoBlur', 'ExpoBlurTargetView');
    const target = screen.getByTestId('dock-blur-target');
    expect(within(target).getByTestId('scene')).toBeOnTheScreen();
    const node = useDockBlurTargets.getState().nodes['discover-k'];
    expect(node).toBeTruthy();
    const blur = screen.getByTestId('dock-blur');
    const props = blur.props as { blurTarget?: { current: unknown }; blurMethod?: string };
    expect(props.blurTarget?.current).toBe(node);
    expect(props.blurMethod).toBe('dimezisBlurViewSdk31Plus');
    expect(screen.getByTestId('dock-tint')).toBeOnTheScreen();
  });

  it('renders the scene without a wrapper and the dock with the tint alone on a build without the views', async () => {
    Platform.OS = 'android';
    jest.mocked(hasNativeView).mockReturnValue(false);
    await renderWithProviders(<TabsLayout />);
    expect(screen.queryByTestId('dock-blur-target')).toBeNull();
    expect(screen.getByTestId('scene')).toBeOnTheScreen();
    expect(screen.queryByTestId('dock-blur')).toBeNull();
    expect(screen.getByTestId('dock-tint')).toBeOnTheScreen();
    expect(screen.getByTestId('dock-plot')).toBeOnTheScreen();
  });

  it('needs the target view too: a build with only the blur view keeps the tint', async () => {
    Platform.OS = 'android';
    jest.mocked(hasNativeView).mockImplementation((_module, view) => view !== 'ExpoBlurTargetView');
    await renderWithProviders(<TabsLayout />);
    expect(screen.queryByTestId('dock-blur-target')).toBeNull();
    expect(screen.queryByTestId('dock-blur')).toBeNull();
    expect(screen.getByTestId('dock-tint')).toBeOnTheScreen();
  });

  it('iOS stays as before: blur without a target, scenes unwrapped', async () => {
    Platform.OS = 'ios';
    await renderWithProviders(<TabsLayout />);
    expect(screen.queryByTestId('dock-blur-target')).toBeNull();
    const props = screen.getByTestId('dock-blur').props as { blurTarget?: unknown };
    expect(props.blurTarget).toBeUndefined();
  });

  it('drops a scene’s target when it unmounts', () => {
    const { register } = useDockBlurTargets.getState();
    const node = {} as Parameters<typeof register>[1];
    register('plans-k', node);
    expect(useDockBlurTargets.getState().nodes['plans-k']).toBe(node);
    register('plans-k', null);
    expect(useDockBlurTargets.getState().nodes).not.toHaveProperty('plans-k');
  });
});
