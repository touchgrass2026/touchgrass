import { StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { fireEvent, screen } from '@testing-library/react-native';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  OfflineState,
  Pressable,
  Text,
} from '../components/ui';
import { renderWithProviders } from '../test-utils';

describe('Button', () => {
  it('exposes role, label and state, and meets the 44pt target', async () => {
    const onPress = jest.fn();
    await renderWithProviders(<Button label="Pull up" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Pull up' });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    // Filled buttons are taller than the minimum (D-151); every button meets the 44 pt target.
    const style = StyleSheet.flatten(button.props.style) as { minHeight: number; minWidth: number };
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(button).not.toBeDisabled();
  });
  it('is disabled and busy while loading', async () => {
    const onPress = jest.fn();
    await renderWithProviders(<Button label="Pay" loading onPress={onPress} variant="secondary" />);
    const button = screen.getByRole('button', { name: 'Pay' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
  it('renders ghost and danger variants', async () => {
    await renderWithProviders(
      <>
        <Button label="Skip" variant="ghost" />
        <Button label="Block" variant="danger" disabled />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Block' })).toBeDisabled();
    expect(screen.getByText('Skip')).toBeOnTheScreen();
  });
});

describe('Text', () => {
  it('marks headings for screen readers and caps font scaling at 200%', async () => {
    await renderWithProviders(
      <>
        <Text variant="title">Plans</Text>
        <Text tone="danger">Oops</Text>
      </>,
    );
    expect(screen.getByRole('header', { name: 'Plans' })).toBeOnTheScreen();
    expect(screen.getByText('Oops').props.maxFontSizeMultiplier).toBe(2);
  });
});

describe('state views', () => {
  it('renders loading, empty, error and offline states with actions', async () => {
    const onRetry = jest.fn();
    const onAction = jest.fn();
    await renderWithProviders(
      <>
        <LoadingState />
        <EmptyState actionLabel="Plot a plan" onAction={onAction} />
        <ErrorState onRetry={onRetry} />
        <OfflineState onRetry={onRetry} />
      </>,
    );
    expect(screen.getByRole('progressbar', { name: 'Loading…' })).toBeOnTheScreen();
    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
    expect(screen.getByText('That didn’t work')).toBeOnTheScreen();
    expect(screen.getByText("You're offline")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Plot a plan' }));
    for (const retry of screen.getAllByRole('button', { name: 'Try again' }))
      await fireEvent.press(retry);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
  it('renders custom copy and hides actions without handlers', async () => {
    await renderWithProviders(
      <>
        <EmptyState title="No plans" body="Plot one" />
        <ErrorState message="Server sad" />
        <OfflineState />
        <LoadingState label="Fetching" />
      </>,
    );
    expect(screen.getByText('No plans')).toBeOnTheScreen();
    expect(screen.getByText('Server sad')).toBeOnTheScreen();
    expect(screen.getByText('Fetching')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('OfflineBanner', () => {
  it('appears only when the device is offline', async () => {
    await renderWithProviders(<OfflineBanner />);
    expect(screen.queryByText('Offline. Some things may be out of date.')).toBeNull();
    const online = NetInfo.useNetInfo();
    jest.mocked(NetInfo.useNetInfo).mockReturnValue({ ...online, isConnected: false });
    try {
      await renderWithProviders(<OfflineBanner />);
      expect(
        screen.getByRole('alert', { name: 'Offline. Some things may be out of date.' }),
      ).toBeOnTheScreen();
    } finally {
      jest.mocked(NetInfo.useNetInfo).mockReturnValue(online);
    }
  });
});

describe('EmptyState (D-233)', () => {
  it('leads with a large line glyph, then one sentence and one action', async () => {
    const onAction = jest.fn();
    await renderWithProviders(
      <EmptyState title={null} body="No plans yet." actionLabel="Plot" onAction={onAction} />,
    );
    expect(screen.getByTestId('state-empty')).toBeOnTheScreen();
    expect(screen.getByText('No plans yet.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Plot' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('Pressable (D-202, D-233)', () => {
  const styleOf = (id: string) =>
    StyleSheet.flatten(screen.getByTestId(id).props.style) as {
      padding?: number;
      margin?: number;
      opacity?: number;
      transform?: unknown[];
    };

  it('dims and shrinks while held, without changing its layout', async () => {
    await renderWithProviders(
      <Pressable
        testID="p"
        accessibilityRole="button"
        accessibilityLabel="Open"
        style={{ padding: 12 }}
      >
        <Text>Open</Text>
      </Pressable>,
    );
    expect(styleOf('p').padding).toBe(12);
    expect(styleOf('p').opacity).toBeUndefined();
    // The press scale is a transform, so siblings never move.
    expect(styleOf('p').transform).toHaveLength(1);
    await fireEvent(screen.getByTestId('p'), 'pressIn');
    expect(styleOf('p')).toMatchObject({ padding: 12, opacity: 0.88 });
    await fireEvent(screen.getByTestId('p'), 'pressOut');
    expect(styleOf('p').opacity).toBeUndefined();
  });

  it('keeps a style function and gives no feedback when disabled', async () => {
    const fn = ({ pressed }: { pressed: boolean }) => ({ margin: pressed ? 2 : 0 });
    await renderWithProviders(
      <>
        <Pressable testID="fn" accessibilityRole="button" accessibilityLabel="A" style={fn} />
        <Pressable
          testID="off"
          accessibilityRole="button"
          accessibilityLabel="B"
          style={{ padding: 12 }}
          disabled
        />
      </>,
    );
    expect(styleOf('fn').margin).toBe(0);
    await fireEvent(screen.getByTestId('fn'), 'pressIn');
    expect(styleOf('fn')).toMatchObject({ margin: 2, opacity: 0.88 });
    expect(styleOf('off').opacity).toBeUndefined();
  });

  it('still presses through to its handler', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <Pressable accessibilityRole="button" accessibilityLabel="Open" onPress={onPress}>
        <Text>Open</Text>
      </Pressable>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
