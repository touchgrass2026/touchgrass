import type { FeedItem } from '@touchgrass/shared';
import { buildSections, planTags, QUIET_BELOW } from './sections';

const now = new Date('2026-11-04T06:00:00.000Z'); // Wednesday 11:30 IST
const plan = (n: number, over: Partial<FeedItem> = {}): FeedItem =>
  ({
    id: `0192f3a4-5b6c-7d8e-9f01-${String(n).padStart(12, '0')}`,
    startsAt: '2026-11-10T12:00:00.000Z',
    timezone: 'Asia/Kolkata',
    reasons: [],
    via: null,
    soloFriendly: false,
    smallGroup: false,
    mystery: false,
    pricePaise: 50000,
    distanceMeters: 20000,
    ...over,
  }) as FeedItem;
const ids = (items: FeedItem[]): string[] => items.map((i) => i.id.slice(-2));
/** Every plan id shown anywhere on Explore, in order. */
const shown = (s: ReturnType<typeof buildSections>): string[] => [
  ...s.rails.flatMap((r) => r.items.map((i) => i.id)),
  ...s.rest.map((i) => i.id),
];
const TONIGHT = '2026-11-04T14:00:00.000Z'; // 19:30 IST today

describe('Explore sections (D-220, D-231)', () => {
  it('with few plans, is one plain list: no rows, nothing twice', () => {
    // The tester's case: two plans that are squad, solo and free all at once used to fill three rows.
    const items = [
      plan(1, { reasons: ['squad_going'], soloFriendly: true, pricePaise: 0 }),
      plan(2, { reasons: ['squad_going'], soloFriendly: true, pricePaise: 0 }),
    ];
    expect(buildSections(items, now)).toEqual({ quiet: true, rails: [], rest: items });
    // Six plans or fewer: one list. More than six: rows can come back.
    const six = Array.from({ length: 6 }, (_, n) => plan(n + 1, { reasons: ['squad_going'] }));
    expect(QUIET_BELOW).toBe(7);
    expect(buildSections(six, now).quiet).toBe(true);
    const full = buildSections([...six, plan(7)], now);
    expect(full.quiet).toBe(false);
    expect(full.rails.map((r) => r.key)).toEqual(['squad']);
  });

  it('never shows a plan twice, and shows every plan once', () => {
    const items = Array.from({ length: 20 }, (_, n) =>
      plan(n + 1, {
        reasons: n % 2 === 0 ? ['squad_going', 'interests'] : ['nearby'],
        startsAt: n % 3 === 0 ? TONIGHT : '2026-11-10T12:00:00.000Z',
      }),
    );
    const all = shown(buildSections(items, now));
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(items.map((i) => i.id).sort());
  });

  it('has at most two short rows, squad then tonight, each with three plans of its own', () => {
    const items = [
      // Squad plans that are also tonight: they belong to the squad row only.
      plan(1, { reasons: ['squad_going'], startsAt: TONIGHT }),
      plan(2, { via: {} as FeedItem['via'], startsAt: TONIGHT }),
      plan(3, { reasons: ['squad_going'] }),
      plan(4, { startsAt: TONIGHT }),
      plan(5, { startsAt: '2026-11-04T16:00:00.000Z' }),
      plan(6, { startsAt: '2026-11-04T17:00:00.000Z' }), // 22:30 IST today
      // Past midnight IST is not tonight: the main list.
      plan(7, { startsAt: '2026-11-04T19:00:00.000Z' }),
      // Solo, small and free plans no longer get rows of their own.
      plan(8, { soloFriendly: true, smallGroup: true, pricePaise: 0 }),
      plan(9, { soloFriendly: true, smallGroup: true, pricePaise: 0 }),
      plan(10, { soloFriendly: true, smallGroup: true, pricePaise: 0 }),
    ];
    const s = buildSections(items, now);
    expect(s.rails.map((r) => [r.key, ids(r.items)])).toEqual([
      ['squad', ['01', '02', '03']],
      ['tonight', ['04', '05', '06']],
    ]);
    expect(ids(s.rest)).toEqual(['07', '08', '09', '10']);
  });

  it('a row with fewer than three plans of its own stays in the list', () => {
    const items = [
      plan(1, { reasons: ['squad_going'] }),
      plan(2, { reasons: ['squad_going'] }),
      ...[3, 4, 5, 6, 7].map((n) => plan(n)),
    ];
    const s = buildSections(items, now);
    expect(s.rails).toEqual([]);
    expect(s.rest).toEqual(items);
  });

  it('drops a row the filters already cover, and caps a row at eight', () => {
    const items = Array.from({ length: 12 }, (_, n) =>
      plan(n + 1, { reasons: ['squad_going'], startsAt: TONIGHT }),
    );
    const all = buildSections(items, now);
    expect(all.rails.map((r) => [r.key, r.items.length])).toEqual([
      ['squad', 8],
      ['tonight', 4],
    ]);
    const tonightOnly = buildSections(items, now, ['squad']);
    expect(tonightOnly.rails.map((r) => r.key)).toEqual(['tonight']);
    expect(buildSections(items, now, ['squad', 'tonight']).rails).toEqual([]);
  });

  it('tags say what else makes a plan special, besides its own row', () => {
    const p = plan(1, {
      reasons: ['squad_going'],
      soloFriendly: true,
      pricePaise: 0,
      startsAt: TONIGHT,
    });
    expect(planTags(p, 'squad', now)).toEqual(['tonight', 'solo']);
    expect(planTags(p, null, now)).toEqual(['squad', 'tonight']);
    expect(planTags(plan(2), null, now)).toEqual([]);
  });
});
