import { useEffect, useRef } from 'react';

/** What a dock tab press tells the tab's screen (D-232): whether that tab was already the one showing. */
export interface TabPress {
  wasFocused: boolean;
}

type Listener = (press: TabPress) => void;
const listeners = new Map<string, Set<Listener>>();

/** Called by the dock on every press of a tab, before it navigates. */
export function notifyTabPress(tab: string, press: TabPress): void {
  for (const listener of listeners.get(tab) ?? []) listener(press);
}

/**
 * Lets a tab's screen react to its dock button (D-232): Explore goes back to its list from the map, and scrolls
 * to the top when it is already showing (the usual re-press behaviour).
 */
export function useTabPress(tab: string, onPress: Listener): void {
  const latest = useRef(onPress);
  useEffect(() => {
    latest.current = onPress;
  });
  useEffect(() => {
    const listener: Listener = (press) => {
      latest.current(press);
    };
    const set = listeners.get(tab) ?? new Set<Listener>();
    set.add(listener);
    listeners.set(tab, set);
    return () => {
      set.delete(listener);
    };
  }, [tab]);
}
