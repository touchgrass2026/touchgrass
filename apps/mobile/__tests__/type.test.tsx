import { screen, waitFor } from '@testing-library/react-native';
import { typography } from '@touchgrass/shared';
import * as Haptics from 'expo-haptics';
import { StyleSheet } from 'react-native';
import { initialsOf } from '../components/Avatar';
import { Text } from '../components/ui';
import { haptics } from '../src/lib/haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { DockTabBar } from '../components/DockTabBar';
import { hasNativeModule, hasNativeView } from '../src/lib/native-modules';
import { fontFamilyFor, scriptOf } from '../src/theme/fonts';
import { renderWithProviders } from '../test-utils';

// Which script fonts have loaded: none until a test says so.
let mockLoaded = new Set<string>();
jest.mock('expo-font', () => ({
  ...jest.requireActual<object>('expo-font'),
  isLoaded: (name: string) => mockLoaded.has(name),
  loadAsync: jest.fn(() => Promise.resolve()),
}));

const flat = (id: string) =>
  StyleSheet.flatten(screen.getByTestId(id).props.style) as {
    fontFamily: string;
    fontSize: number;
    lineHeight: number;
    letterSpacing: number;
    color: string;
  };

beforeEach(() => {
  mockLoaded = new Set();
});

describe('type (D-233)', () => {
  it('sets display sizes in Inter Tight and the rest in Inter, by weight', () => {
    expect(fontFamilyFor('700', { display: true })).toBe('InterTight_700Bold');
    expect(fontFamilyFor('600', { display: true })).toBe('InterTight_600SemiBold');
    expect(fontFamilyFor('500')).toBe('Inter_500Medium');
    expect(fontFamilyFor(undefined)).toBe('Inter_400Regular');
    expect(fontFamilyFor('800')).toBe('Inter_800ExtraBold');
  });

  it('uses Anek for Telugu and Hindi once loaded, Inter until then', () => {
    expect(scriptOf('te')).toBe('te');
    expect(scriptOf('hi-IN')).toBe('hi');
    expect(scriptOf('en')).toBeNull();
    expect(fontFamilyFor('600', { language: 'te' })).toBe('Inter_600SemiBold');
    mockLoaded.add('AnekTelugu_400Regular');
    expect(fontFamilyFor('600', { language: 'te' })).toBe('AnekTelugu_600SemiBold');
    expect(fontFamilyFor('700', { display: true, language: 'te' })).toBe('AnekTelugu_700Bold');
    mockLoaded.add('AnekDevanagari_400Regular');
    expect(fontFamilyFor('400', { language: 'hi' })).toBe('AnekDevanagari_400Regular');
  });

  it('kit Text: titles in the display cut with tight tracking, body in Inter', async () => {
    await renderWithProviders(
      <>
        <Text variant="display" testID="d">
          Old City heritage walk
        </Text>
        <Text testID="b">Body</Text>
      </>,
    );
    expect(flat('d')).toMatchObject({ fontFamily: 'InterTight_700Bold', fontSize: 34 });
    expect(flat('d').letterSpacing).toBeLessThan(0);
    expect(flat('b')).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 15 });
    expect(typography.display.fontSize).toBeGreaterThanOrEqual(2 * typography.body.fontSize);
  });

  it('kit Text in Telugu: Anek, 1.5x line height, no negative tracking', async () => {
    mockLoaded.add('AnekTelugu_400Regular');
    await renderWithProviders(
      <Text variant="display" testID="d">
        పాత నగరం నడక
      </Text>,
      { language: 'te' },
    );
    const s = flat('d');
    expect(s.fontFamily).toBe('AnekTelugu_700Bold');
    expect(s.lineHeight).toBeGreaterThanOrEqual(1.5 * s.fontSize);
    expect(s.letterSpacing).toBe(0);
  });

  it('tone="primary" is ink and semibold, never lime running text', async () => {
    await renderWithProviders(
      <>
        <Text tone="primary" testID="p">
          Done
        </Text>
        <Text testID="t">Plain</Text>
      </>,
    );
    expect(flat('p').color).toBe(flat('t').color);
    expect(flat('p').fontFamily).toBe('Inter_600SemiBold');
  });
});

describe('avatar initials (D-233)', () => {
  it('uses the first and last words, at most two letters', () => {
    expect(initialsOf('Meera Rao')).toBe('MR');
    expect(initialsOf('Priya R.')).toBe('PR');
    expect(initialsOf('ravi')).toBe('R');
    expect(initialsOf('Anil Kumar Varma')).toBe('AV');
    expect(initialsOf('  ')).toBe('·');
  });
});

describe('haptics (D-233)', () => {
  it('buzzes for a seat, a check-in, a destructive confirm and a refresh only', async () => {
    haptics.refresh();
    haptics.pulledUp();
    haptics.checkedIn();
    haptics.destructive();
    await waitFor(() => {
      expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    });
    await waitFor(() => {
      expect(Haptics.notificationAsync).toHaveBeenCalledWith(
        Haptics.NotificationFeedbackType.Success,
      );
    });
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Warning,
    );
  });

  it('does nothing on an older app build without the haptics module (over-the-air safe)', async () => {
    jest.mocked(hasNativeModule).mockReturnValue(false);
    jest.mocked(Haptics.impactAsync).mockClear();
    jest.mocked(Haptics.notificationAsync).mockClear();
    haptics.pulledUp();
    haptics.checkedIn();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });
});

describe('dock glass (D-234)', () => {
  const routes = ['discover', 'plans', 'chats', 'squad'].map((name) => ({
    key: `${name}-k`,
    name,
  }));
  const props = {
    state: { index: 0, routes },
    descriptors: Object.fromEntries(routes.map((r) => [r.key, { options: { title: r.name } }])),
    emitter: { emit: () => ({ defaultPrevented: false }) },
    navigateToTab: jest.fn(),
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  } as unknown as BottomTabBarProps;

  it("blurs under the tint when the build ships expo-blur's native view", async () => {
    await renderWithProviders(<DockTabBar {...props} />);
    expect(hasNativeView).toHaveBeenCalledWith('ExpoBlur', 'ExpoBlurView');
    expect(screen.getByTestId('dock-blur')).toBeOnTheScreen();
    expect(screen.getByTestId('dock-tint')).toBeOnTheScreen();
  });

  it('keeps the tint alone on an older build without the view (over-the-air safe)', async () => {
    jest.mocked(hasNativeView).mockReturnValue(false);
    try {
      await renderWithProviders(<DockTabBar {...props} />);
      expect(screen.queryByTestId('dock-blur')).toBeNull();
      expect(screen.getByTestId('dock-tint')).toBeOnTheScreen();
      expect(screen.getByTestId('dock-plot')).toBeOnTheScreen();
    } finally {
      jest.mocked(hasNativeView).mockReturnValue(true);
    }
  });

  describe('hasNativeView', () => {
    const real = jest.requireActual<typeof import('../src/lib/native-modules')>(
      '../src/lib/native-modules',
    );
    const g = globalThis as { expo?: unknown };
    let saved: unknown;
    beforeEach(() => {
      saved = g.expo;
    });
    afterEach(() => {
      g.expo = saved;
    });

    it('asks the native view registry', () => {
      const getViewConfig = jest.fn((m: string, v?: string) =>
        m === 'ExpoBlur' && v === 'ExpoBlurView' ? { validAttributes: {} } : null,
      );
      g.expo = { getViewConfig };
      expect(real.hasNativeView('ExpoBlur', 'ExpoBlurView')).toBe(true);
      expect(real.hasNativeView('ExpoBlur', 'ExpoBlurTargetView')).toBe(false);
    });

    it('says no when the registry throws', () => {
      g.expo = {
        getViewConfig: () => {
          throw new Error('no view');
        },
      };
      expect(real.hasNativeView('ExpoBlur', 'ExpoBlurView')).toBe(false);
    });
  });
});
