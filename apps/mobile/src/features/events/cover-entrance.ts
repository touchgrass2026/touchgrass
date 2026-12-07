/**
 * The card-to-plan transition (D-234). A plan card tapped in a list arms its plan here; the plan screen's cover
 * takes the arming once, the first time it shows, and settles from the card's scale into place while the screen
 * fades in. Deep links, notifications and swiping to the next plan open without it.
 */
let armed: { id: string; at: number } | null = null;

/** Arming older than this is stale (the screen never showed the cover), so it no longer animates. */
const STALE_MS = 4000;

export const coverEntrance = {
  /** A card for plan `id` was tapped. */
  arm(id: string, now: number = Date.now()): void {
    armed = { id, at: now };
  },
  /** Whether plan `id`'s cover should play the entrance; true at most once per tap. */
  take(id: string, now: number = Date.now()): boolean {
    if (!armed || armed.id !== id) return false;
    const fresh = now - armed.at <= STALE_MS;
    armed = null;
    return fresh;
  },
  reset(): void {
    armed = null;
  },
};
