import {
  AnekDevanagari_400Regular,
  AnekDevanagari_500Medium,
  AnekDevanagari_600SemiBold,
  AnekDevanagari_700Bold,
} from '@expo-google-fonts/anek-devanagari';
import {
  AnekTelugu_400Regular,
  AnekTelugu_500Medium,
  AnekTelugu_600SemiBold,
  AnekTelugu_700Bold,
} from '@expo-google-fonts/anek-telugu';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { InterTight_600SemiBold, InterTight_700Bold } from '@expo-google-fonts/inter-tight';
import { isLoaded, loadAsync } from 'expo-font';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * The app's type (D-233): Inter for the interface, Inter Tight (its tighter display cut) for display and title
 * sizes, both loaded at launch. Telugu and Hindi are set in Anek Telugu / Anek Devanagari, which carry Latin too
 * (names and plan titles stay readable inside a Telugu sentence); they load when that language is in use.
 */
export const FONT_FILES = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  InterTight_600SemiBold,
  InterTight_700Bold,
};

/** Script fonts by language (D-233). */
export const SCRIPT_FONT_FILES = {
  te: { AnekTelugu_400Regular, AnekTelugu_500Medium, AnekTelugu_600SemiBold, AnekTelugu_700Bold },
  hi: {
    AnekDevanagari_400Regular,
    AnekDevanagari_500Medium,
    AnekDevanagari_600SemiBold,
    AnekDevanagari_700Bold,
  },
} as const;
export type ScriptLanguage = keyof typeof SCRIPT_FONT_FILES;
const SCRIPT_PREFIX: Record<ScriptLanguage, string> = { te: 'AnekTelugu', hi: 'AnekDevanagari' };

/** The script a UI language is written in, when it needs its own font (Telugu, Hindi). */
export function scriptOf(language: string | undefined): ScriptLanguage | null {
  const base = (language ?? '').split('-')[0];
  return base === 'te' || base === 'hi' ? base : null;
}

// Script fonts load after launch; every kit Text re-renders once they have (a tiny external store).
let version = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const snapshot = (): number => version;

/** Whether a language's script font is ready to draw with. */
export function scriptFontReady(script: ScriptLanguage): boolean {
  return isLoaded(`${SCRIPT_PREFIX[script]}_400Regular`);
}

/** Re-renders when a script font finishes loading. */
export function useFontVersion(): number {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * Loads the script font for `language` if it needs one. Until it is ready, text falls back to Inter (and the
 * system's own Telugu or Devanagari glyphs), so nothing waits on it.
 */
export function useScriptFonts(language: string | undefined): void {
  const script = scriptOf(language);
  useEffect(() => {
    if (!script || scriptFontReady(script)) return;
    let live = true;
    loadAsync(SCRIPT_FONT_FILES[script]).then(
      () => {
        if (!live) return;
        version += 1;
        for (const l of listeners) l();
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [script]);
}

function weightName(w: number): '400Regular' | '500Medium' | '600SemiBold' | '700Bold' {
  if (w >= 700) return '700Bold';
  if (w >= 600) return '600SemiBold';
  if (w >= 500) return '500Medium';
  return '400Regular';
}

/**
 * Custom fonts on iOS and Android are one family per weight, so a `fontWeight` alone would fall back to the
 * system font. Maps a weight to the matching family: Inter Tight for display sizes, Anek for Telugu and Hindi
 * once loaded, Inter otherwise.
 */
export function fontFamilyFor(
  weight: string | number | undefined,
  options: { display?: boolean; language?: string } = {},
): string {
  const w = Number(weight ?? 400);
  const script = scriptOf(options.language);
  if (script && scriptFontReady(script)) return `${SCRIPT_PREFIX[script]}_${weightName(w)}`;
  if (options.display) return w >= 700 ? 'InterTight_700Bold' : 'InterTight_600SemiBold';
  if (w >= 800) return 'Inter_800ExtraBold';
  return `Inter_${weightName(w)}`;
}
