import { createContext, useContext } from 'react';

/** The floating dock's own height (D-233). */
export const DOCK_HEIGHT = 64;
/** Space kept between the dock and the bottom edge when the phone has no home indicator. */
export const DOCK_MIN_BOTTOM = 12;

/** Where the dock sits above the bottom edge, given the safe-area inset. */
export function dockBottom(insetBottom: number): number {
  return Math.max(insetBottom - 4, DOCK_MIN_BOTTOM);
}

/** How much a tab screen's content must leave free at the bottom so its last item clears the dock. */
export function dockInset(insetBottom: number): number {
  return dockBottom(insetBottom) + DOCK_HEIGHT + 12;
}

/**
 * The floating dock (D-233) sits over the tab screens instead of below them, so content scrolls under its
 * blurred glass. Tab screens read this to pad their bottom; anything outside the tabs gets 0.
 */
export const DockInsetContext = createContext(0);

export function useDockInset(): number {
  return useContext(DockInsetContext);
}
