import type { FeedSort, FeedWhen, GeoPoint } from '@touchgrass/shared';

/** Everything the Discover screen can filter on (F-DSC-02); serialised to the API's query string. */
export interface DiscoverFilters {
  when: FeedWhen;
  sort: FeedSort;
  radiusKm: number;
  categoryId: string | null;
  vibeTagIds: string[];
  free: boolean;
  smallGroup: boolean;
  soloFriendly: boolean;
  womenOnly: boolean;
  squadGoing: boolean;
  indoor: boolean;
  stepFree: boolean;
}

/**
 * Distance in plain words (D-231), not bare kilometres. "Whole city" is the default, so a plan across town still
 * shows; people narrow it from there.
 */
export const DISTANCES = [
  { key: 'walkable', km: 2 },
  { key: 'nearby', km: 5 },
  { key: 'acrossTown', km: 15 },
  { key: 'wholeCity', km: 50 },
] as const;
export type DistanceKey = (typeof DISTANCES)[number]['key'];
export const WHOLE_CITY_KM = 50;

/** The distance choice for a radius (an older saved radius maps to the nearest wider choice). */
export function distanceFor(km: number): (typeof DISTANCES)[number] {
  return DISTANCES.find((d) => d.km >= km) ?? DISTANCES[3];
}

export const SORTS = ['recommended', 'soonest', 'nearest'] as const;

export const DEFAULT_FILTERS: DiscoverFilters = {
  when: 'any',
  sort: 'recommended',
  radiusKm: WHOLE_CITY_KM,
  categoryId: null,
  vibeTagIds: [],
  free: false,
  smallGroup: false,
  soloFriendly: false,
  womenOnly: false,
  squadGoing: false,
  indoor: false,
  stepFree: false,
};

export const TOGGLES = [
  'free',
  'smallGroup',
  'soloFriendly',
  'squadGoing',
  'womenOnly',
  'indoor',
  'stepFree',
] as const;
export type Toggle = (typeof TOGGLES)[number];

/** A filter set in the Filters sheet, as it shows in the removable chips on Explore (D-231). */
export type ActiveFilter =
  | { kind: 'toggle'; key: Toggle }
  | { kind: 'distance'; key: DistanceKey }
  | { kind: 'category'; id: string }
  | { kind: 'vibe'; id: string };

/**
 * What the Filters sheet narrows, in the order its chips show on Explore. Time is not here: it is set in one
 * place only, the Explore chips (D-231); sort is an order, not a filter.
 */
export function activeFilters(f: DiscoverFilters): ActiveFilter[] {
  const out: ActiveFilter[] = TOGGLES.filter((k) => f[k]).map((key) => ({ kind: 'toggle', key }));
  if (f.radiusKm !== DEFAULT_FILTERS.radiusKm)
    out.push({ kind: 'distance', key: distanceFor(f.radiusKm).key });
  if (f.categoryId) out.push({ kind: 'category', id: f.categoryId });
  for (const id of f.vibeTagIds) out.push({ kind: 'vibe', id });
  return out;
}

/** The filters with one removed (the x on its chip). */
export function withoutFilter(f: DiscoverFilters, a: ActiveFilter): DiscoverFilters {
  switch (a.kind) {
    case 'toggle':
      return { ...f, [a.key]: false };
    case 'distance':
      return { ...f, radiusKm: DEFAULT_FILTERS.radiusKm };
    case 'category':
      return { ...f, categoryId: null };
    case 'vibe':
      return { ...f, vibeTagIds: f.vibeTagIds.filter((id) => id !== a.id) };
  }
}

/** The sheet's filters, reset; the time chip and the order stay as they are. */
export function clearSheetFilters(f: DiscoverFilters): DiscoverFilters {
  return { ...DEFAULT_FILTERS, when: f.when, sort: f.sort };
}

/** Number of filters set in the sheet (shown on the Filters button); moods count once. */
export function activeFilterCount(f: DiscoverFilters): number {
  const all = activeFilters(f);
  return all.filter((a) => a.kind !== 'vibe').length + (f.vibeTagIds.length > 0 ? 1 : 0);
}

/** Query parameters shared by the feed and the map (sort/radius only apply to the feed). */
export function filterParams(f: DiscoverFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.when !== 'any') p.set('when', f.when);
  if (f.categoryId) p.set('categoryId', f.categoryId);
  if (f.vibeTagIds.length > 0) p.set('vibeTagIds', f.vibeTagIds.join(','));
  for (const k of TOGGLES) if (f[k]) p.set(k, 'true');
  return p;
}

export function feedParams(f: DiscoverFilters, location: GeoPoint | null): URLSearchParams {
  const p = filterParams(f);
  p.set('sort', f.sort);
  p.set('radiusKm', String(f.radiusKm));
  if (location) {
    p.set('lat', location.lat.toFixed(5));
    p.set('lng', location.lng.toFixed(5));
  }
  return p;
}

/** Map region → API bounding box and an approximate web-mercator zoom level. */
export function regionToBox(r: {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}): {
  bbox: string;
  zoom: number;
} {
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
  const latD = Math.min(r.latitudeDelta, 2);
  const lngD = Math.min(r.longitudeDelta, 2);
  const box = [
    clamp(r.longitude - lngD / 2, -180, 180),
    clamp(r.latitude - latD / 2, -90, 90),
    clamp(r.longitude + lngD / 2, -180, 180),
    clamp(r.latitude + latD / 2, -90, 90),
  ].map((v) => v.toFixed(4));
  const zoom = clamp(Math.round(Math.log2(360 / Math.max(r.longitudeDelta, 1e-6))), 3, 20);
  return { bbox: box.join(','), zoom };
}
