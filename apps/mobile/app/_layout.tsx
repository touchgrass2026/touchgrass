import { useFonts } from 'expo-font';
import { useTranslation } from 'react-i18next';
import { type ErrorBoundaryProps, type Href, Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { LaunchAnimation } from '../components/LaunchAnimation';
import { UpdateBanner } from '../components/UpdateBanner';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef } from 'react';
import { readAppEnvironment } from '../src/config';
import { reportError, setCrashUser, startCrashReporting } from '../src/lib/crash-reporting';
import { createQueryClient } from '../src/lib/query-client';
import { clearOfflineCache, persistOfflineCache } from '../src/lib/query-persist';
import { createSessionClient } from '../src/lib/session-client';
import { AppProviders } from '../src/providers/app-providers';
import { useAuthFlowStore } from '../src/stores/auth-flow-store';
import { type AppArea, appArea, useAuthStore } from '../src/stores/auth-store';
import { useSettingsStore } from '../src/stores/settings-store';
import { FONT_FILES, useScriptFonts } from '../src/theme/fonts';
import { useTheme } from '../src/theme/theme';
import { ErrorState, Screen } from '../components/ui';

void SplashScreen.preventAutoHideAsync();
startCrashReporting(readAppEnvironment());

/**
 * Any screen that throws while rendering lands here instead of a blank screen (D-239): the error is reported
 * and the person can try again.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error);
    void SplashScreen.hideAsync();
  }, [error]);
  return (
    <Screen testID="screen-crashed">
      <ErrorState
        onRetry={() => {
          void retry();
        }}
      />
    </Screen>
  );
}

/** Where each area starts. Stack.Protected removes the other areas' screens from the navigator entirely. */
export function landingRoute(
  area: AppArea,
  tutorialComplete: boolean,
): '/' | '/start' | '/tutorial' | '/discover' | null {
  switch (area) {
    case 'loading':
      return null;
    case 'public':
      return '/';
    case 'onboarding':
      return '/start';
    case 'app':
      return tutorialComplete ? '/discover' : '/tutorial';
  }
}

function RootNavigator() {
  const router = useRouter();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.session?.user);
  const area = appArea(status, user);
  const previous = useRef<AppArea>('loading');

  useEffect(() => {
    void useAuthStore.getState().hydrate();
  }, []);
  useEffect(() => {
    setCrashUser(user?.id ?? null);
  }, [user?.id]);

  useEffect(() => {
    if (area === previous.current) return;
    previous.current = area;
    const target = landingRoute(area, user?.tutorialComplete ?? false);
    if (target) router.replace(target);
  }, [area, router, user?.tutorialComplete]);

  // A shared plan/crew link opened while signed out opens once the person is in (after the tutorial).
  const pendingLink = useAuthFlowStore((s) => s.pendingLink);
  const ready = area === 'app' && (user?.tutorialComplete ?? false);
  useEffect(() => {
    if (!ready || !pendingLink) return;
    useAuthFlowStore.getState().setPendingLink(null);
    router.push(pendingLink as Href);
  }, [ready, pendingLink, router]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={area === 'public' || area === 'loading'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={area === 'onboarding'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={area === 'app'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Deep links work in every area; each screen decides what a signed-out visitor sees. */}
      <Stack.Screen name="e/[slug]" options={{ headerShown: true, title: '' }} />
      <Stack.Screen name="claim/[token]" options={{ headerShown: true, title: '' }} />
      <Stack.Screen name="u/[id]" />
      <Stack.Screen name="c/[id]" />
      <Stack.Screen name="invite/[code]" />
    </Stack>
  );
}

export default function RootLayout() {
  const env = useMemo(() => readAppEnvironment(), []);
  const queryClient = useMemo(() => createQueryClient(), []);
  const apiClient = useMemo(() => createSessionClient(env.apiUrl, env.appVersion), [env]);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const authStatus = useAuthStore((s) => s.status);
  // A font that fails to load falls back to the system font rather than blocking the app.
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (settingsHydrated && authStatus !== 'loading' && fontsReady) void SplashScreen.hideAsync();
  }, [settingsHydrated, authStatus, fontsReady]);

  // Offline cache (F-PLT-04): restored at launch, dropped on sign-out so nobody sees another person's data.
  useEffect(() => persistOfflineCache(queryClient), [queryClient]);
  useEffect(() => {
    if (authStatus !== 'signedOut') return;
    queryClient.clear();
    void clearOfflineCache();
  }, [authStatus, queryClient]);

  return (
    <AppProviders queryClient={queryClient} apiClient={apiClient} appVersion={env.appVersion}>
      <ThemedStatusBar />
      <ScriptFonts />
      {fontsReady ? <RootNavigator /> : null}
      {fontsReady ? <LaunchAnimation /> : null}
      {fontsReady ? <UpdateBanner /> : null}
    </AppProviders>
  );
}

/** Loads Anek Telugu / Anek Devanagari when the app is in Telugu or Hindi (D-233). */
function ScriptFonts() {
  const { i18n } = useTranslation();
  useScriptFonts(i18n.language);
  return null;
}

/** Status bar text contrasts with the current theme (light text on dark, dark text on light). */
function ThemedStatusBar() {
  const theme = useTheme();
  return <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />;
}
