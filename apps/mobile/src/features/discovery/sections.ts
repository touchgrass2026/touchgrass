import { type FeedItem, zonedParts } from '@touchgrass/shared';

export type RailKey = 'squad' | 'tonight';

export interface FeedSections {
  /** Few plans (D-220): one plain list, no rows above it, so nothing repeats. */
  quiet: boolean;
  /**
   * At most two short sideways rows above the list (D-231): "Your squad is going", then "Tonight". Each plan sits
   * in one row at most.
   */
  rails: { key: RailKey; items: FeedItem[] }[];
  /** Everything not in a row, in ranked order: the main list of Explore. */
  rest: FeedItem[];
}

/** A short row: a few plans and a "See all". */
const RAIL_MAX = 8;
/** With more than six plans Explore shows rows above the list; six or fewer is one plain list (D-220). */
export const QUIET_BELOW = 7;
/** A row needs at least this many plans of its own. */
const RAIL_MIN = 3;

const sameDay = (a: Date, b: Date, tz: string): boolean => {
  const x = zonedParts(a, tz);
  const y = zonedParts(b, tz);
  return x.year === y.year && x.month === y.month && x.day === y.day;
};

/** The rows, most meaningful first: a plan goes to the first row it fits (D-220). */
function themes(now: Date): { key: RailKey; test: (i: FeedItem) => boolean }[] {
  return [
    { key: 'squad', test: (i) => i.reasons.includes('squad_going') || i.via !== null },
    { key: 'tonight', test: (i) => sameDay(new Date(i.startsAt), now, i.timezone) },
  ];
}

/** Short tags for what else makes a plan special, besides the row it sits in (D-220). */
export const TAG_KEYS = ['squad', 'tonight', 'solo', 'free'] as const;
export type PlanTag = (typeof TAG_KEYS)[number];
export function planTags(
  item: FeedItem,
  except: RailKey | null,
  now: Date = new Date(),
): PlanTag[] {
  const tests: Record<PlanTag, (i: FeedItem) => boolean> = {
    squad: (i) => i.reasons.includes('squad_going') || i.via !== null,
    tonight: (i) => sameDay(new Date(i.startsAt), now, i.timezone),
    solo: (i) => i.soloFriendly,
    free: (i) => i.pricePaise === 0,
  };
  return TAG_KEYS.filter((k) => k !== except && tests[k](item)).slice(0, 2);
}

/**
 * Explore's layout (D-155, D-220, D-231), from the ranked feed the viewer already has (no extra request, same
 * privacy). One main vertical list is the content; above it at most two short rows, "Your squad is going" and
 * "Tonight", each only with three plans of its own and never repeating a plan. `skip` drops a row the filters
 * already make redundant (the Tonight chip, the Squad going filter). With six plans or fewer there are no rows,
 * just the list. Dates are judged in each plan's own city time zone.
 */
export function buildSections(
  items: FeedItem[],
  now: Date = new Date(),
  skip: readonly RailKey[] = [],
): FeedSections {
  if (items.length < QUIET_BELOW) return { quiet: true, rails: [], rest: items };
  const used = new Set<string>();
  const rails: FeedSections['rails'] = [];
  for (const theme of themes(now)) {
    if (skip.includes(theme.key)) continue;
    const fits = items.filter((i) => !used.has(i.id) && theme.test(i)).slice(0, RAIL_MAX);
    if (fits.length < RAIL_MIN) continue;
    for (const i of fits) used.add(i.id);
    rails.push({ key: theme.key, items: fits });
  }
  return { quiet: false, rails, rest: items.filter((i) => !used.has(i.id)) };
}
