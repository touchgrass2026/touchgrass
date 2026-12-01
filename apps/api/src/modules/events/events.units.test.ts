import { haversineMeters, LIMITS } from '@touchgrass/shared';
import { describe, expect, it } from 'vitest';
import { canInvite } from './event-invites.service.js';
import {
  balancedAllows,
  canViewEvent,
  checkInWindowOpen,
  defaultSpotForAttendees,
  type EventFacts,
  genderBucket,
  hidesSpot,
  holdsSeat,
  isLateCancel,
  isLocationRevealed,
  keepsInviteOnlySeat,
  materialChanges,
  revealTime,
  rsvpEligibility,
  spotHiddenBy,
  type ViewerFacts,
  waitlistMode,
} from './event.policy.js';
import { randomSlug } from './events.service.js';
import { MYSTERY_AREA_RADIUS_M, mysteryCenter } from './mystery.js';

const NOW = new Date('2026-11-01T10:00:00Z');
const H = 3_600_000;

const event = (o: Partial<EventFacts> = {}): EventFacts => ({
  status: 'published',
  visibility: 'public',
  startsAt: new Date(NOW.getTime() + 24 * H),
  endsAt: new Date(NOW.getTime() + 27 * H),
  capacity: 10,
  balancedMaxSharePct: null,
  mystery: false,
  mysteryRevealMinutesBefore: 120,
  pricePaise: 0,
  spotForAttendees: false,
  ...o,
});

const viewer = (o: Partial<ViewerFacts> = {}): ViewerFacts => ({
  hostRole: null,
  invited: false,
  rsvp: null,
  relationshipToHosts: 'none',
  blockedWithHost: false,
  gender: null,
  verified: false,
  ...o,
});

describe('canViewEvent (F-EVT-03, F-SAF-03)', () => {
  it('hosts always see their plan, even drafts', () => {
    expect(
      canViewEvent(
        viewer({ hostRole: 'co_host' }),
        event({ status: 'draft', visibility: 'invite_only' }),
      ),
    ).toBe(true);
  });
  it('blocks with any host hide the plan, even when invited', () => {
    expect(canViewEvent(viewer({ blockedWithHost: true, invited: true }), event())).toBe(false);
  });
  it('drafts are host-only', () => {
    expect(canViewEvent(viewer({ invited: true }), event({ status: 'draft' }))).toBe(false);
  });
  it.each([
    ['public', 'none', true],
    ['balanced', 'none', true],
    ['friends_of_friends', 'squad', true],
    ['friends_of_friends', 'friend_of_friend', true],
    ['friends_of_friends', 'none', false],
    ['invite_only', 'squad', false],
  ] as const)('%s visible to %s → %s', (visibility, rel, expected) => {
    expect(canViewEvent(viewer({ relationshipToHosts: rel }), event({ visibility }))).toBe(
      expected,
    );
  });
  it('an invite or an RSVP opens invite-only and fof plans', () => {
    expect(canViewEvent(viewer({ invited: true }), event({ visibility: 'invite_only' }))).toBe(
      true,
    );
    expect(
      canViewEvent(viewer({ rsvp: 'waitlisted' }), event({ visibility: 'friends_of_friends' })),
    ).toBe(true);
    expect(canViewEvent(viewer({ rsvp: 'cancelled' }), event({ visibility: 'invite_only' }))).toBe(
      false,
    );
  });
  it('women-only and men-only plans show to everyone, like public ones (D-230)', () => {
    for (const visibility of ['women_only', 'men_only'] as const) {
      const e = event({ visibility });
      expect(canViewEvent(viewer({ gender: 'woman', verified: true }), e)).toBe(true);
      expect(canViewEvent(viewer({ gender: 'woman', verified: false }), e)).toBe(true);
      expect(canViewEvent(viewer({ gender: 'man', verified: true }), e)).toBe(true);
      expect(canViewEvent(viewer(), e)).toBe(true);
      // Blocks and drafts still hide them.
      expect(canViewEvent(viewer({ blockedWithHost: true }), e)).toBe(false);
      expect(canViewEvent(viewer(), event({ visibility, status: 'draft' }))).toBe(false);
    }
  });
  it('invite-only plans: only a seat stands in for an invite (D-230)', () => {
    const e = event({ visibility: 'invite_only' });
    // A plan switched to invite-only keeps the people going (and anyone paying for a held seat)...
    expect(canViewEvent(viewer({ rsvp: 'going' }), e)).toBe(true);
    expect(canViewEvent(viewer({ rsvp: 'checked_in' }), e)).toBe(true);
    expect(canViewEvent(viewer({ rsvp: 'held' }), e)).toBe(true);
    // ...but a "maybe" or a waitlist place from before the switch no longer opens it.
    expect(canViewEvent(viewer({ rsvp: 'interested' }), e)).toBe(false);
    expect(canViewEvent(viewer({ rsvp: 'waitlisted' }), e)).toBe(false);
    expect(canViewEvent(viewer({ rsvp: 'interested', invited: true }), e)).toBe(true);
    // Squad and friends of friends of the host see nothing without an invite.
    expect(canViewEvent(viewer({ relationshipToHosts: 'squad' }), e)).toBe(false);
    expect(canViewEvent(viewer({ relationshipToHosts: 'friend_of_friend' }), e)).toBe(false);
    expect(keepsInviteOnlySeat('going')).toBe(true);
    expect(keepsInviteOnlySeat('interested')).toBe(false);
    expect(keepsInviteOnlySeat(null)).toBe(false);
  });
});

describe('rsvpEligibility', () => {
  it('reports a stable reason', () => {
    expect(rsvpEligibility(viewer({ hostRole: 'host' }), event(), NOW)).toEqual({
      ok: false,
      reason: 'HOST',
    });
    expect(rsvpEligibility(viewer({ blockedWithHost: true }), event(), NOW)).toEqual({
      ok: false,
      reason: 'BLOCKED',
    });
    expect(rsvpEligibility(viewer(), event({ status: 'cancelled' }), NOW)).toEqual({
      ok: false,
      reason: 'CLOSED',
    });
    expect(rsvpEligibility(viewer(), event({ endsAt: new Date(NOW.getTime() - 1) }), NOW)).toEqual({
      ok: false,
      reason: 'CLOSED',
    });
    expect(
      rsvpEligibility(viewer({ gender: 'woman' }), event({ visibility: 'women_only' }), NOW),
    ).toEqual({ ok: false, reason: 'VERIFICATION_REQUIRED' });
    expect(
      rsvpEligibility(
        viewer({ gender: 'man', verified: true }),
        event({ visibility: 'women_only' }),
        NOW,
      ),
    ).toEqual({ ok: false, reason: 'WOMEN_ONLY' });
    // Men only mirrors it (D-178).
    const menOnly = event({ visibility: 'men_only' });
    expect(rsvpEligibility(viewer({ gender: 'man', verified: true }), menOnly, NOW)).toEqual({
      ok: true,
    });
    expect(rsvpEligibility(viewer({ gender: 'man' }), menOnly, NOW)).toEqual({
      ok: false,
      reason: 'VERIFICATION_REQUIRED',
    });
    expect(rsvpEligibility(viewer({ gender: 'woman', verified: true }), menOnly, NOW)).toEqual({
      ok: false,
      reason: 'MEN_ONLY',
    });
    // Everyone sees them (D-230); only the people they are for may join, invited or not.
    expect(canViewEvent(viewer({ gender: 'woman', verified: true }), menOnly)).toBe(true);
    expect(
      rsvpEligibility(viewer({ gender: 'woman', verified: true, invited: true }), menOnly, NOW),
    ).toEqual({ ok: false, reason: 'MEN_ONLY' });
    expect(rsvpEligibility(viewer({ rsvp: 'interested' }), menOnly, NOW)).toEqual({
      ok: false,
      reason: 'MEN_ONLY',
    });
    expect(rsvpEligibility(viewer(), event({ visibility: 'invite_only' }), NOW)).toEqual({
      ok: false,
      reason: 'NOT_INVITED',
    });
    // A "maybe" from before the plan went invite-only does not let them pull up (D-230).
    expect(
      rsvpEligibility(viewer({ rsvp: 'interested' }), event({ visibility: 'invite_only' }), NOW),
    ).toEqual({ ok: false, reason: 'NOT_INVITED' });
    expect(
      rsvpEligibility(
        viewer({ rsvp: 'waitlisted', relationshipToHosts: 'squad' }),
        event({ visibility: 'invite_only' }),
        NOW,
      ),
    ).toEqual({ ok: false, reason: 'NOT_INVITED' });
    expect(rsvpEligibility(viewer(), event(), NOW)).toEqual({ ok: true });
  });
});

describe('balanced plans (F-SAF-01)', () => {
  it('only verified gender counts; everyone else is "other"', () => {
    expect(genderBucket('woman', true)).toBe('woman');
    expect(genderBucket('man', true)).toBe('man');
    expect(genderBucket('woman', false)).toBe('other');
    expect(genderBucket('non_binary', true)).toBe('other');
    expect(genderBucket(null, false)).toBe('other');
  });
  it('caps each bucket at the share of capacity', () => {
    const e = event({ visibility: 'balanced', capacity: 10, balancedMaxSharePct: 60 });
    expect(balancedAllows(e, 5, 1)).toBe(true);
    expect(balancedAllows(e, 6, 1)).toBe(false);
    expect(balancedAllows(e, 5, 2)).toBe(false);
    expect(balancedAllows(event(), 100, 1)).toBe(true);
  });
});

describe('mystery reveal (F-EVT-12)', () => {
  const e = event({ mystery: true, mysteryRevealMinutesBefore: 120 });
  const reveal = revealTime(e);
  it('reveals at the configured time to people holding a seat', () => {
    expect(reveal.getTime()).toBe(e.startsAt.getTime() - 2 * H);
    expect(
      isLocationRevealed({ hostRole: null, rsvp: 'going' }, e, new Date(reveal.getTime() - 1)),
    ).toBe(false);
    expect(isLocationRevealed({ hostRole: null, rsvp: 'going' }, e, reveal)).toBe(true);
    expect(isLocationRevealed({ hostRole: null, rsvp: 'checked_in' }, e, reveal)).toBe(true);
  });
  it('never reveals to the waitlist, interested, cancelled or outsiders', () => {
    for (const rsvp of ['waitlisted', 'interested', 'cancelled', null] as const)
      expect(isLocationRevealed({ hostRole: null, rsvp }, e, e.endsAt)).toBe(false);
  });
  it('hosts always know; non-mystery plans are always exact', () => {
    expect(isLocationRevealed({ hostRole: 'welcome_host', rsvp: null }, e, NOW)).toBe(true);
    expect(isLocationRevealed({ hostRole: null, rsvp: null }, event(), NOW)).toBe(true);
  });
  it('the public centre is deterministic, 1–1.7 km away, and the area always contains the spot', () => {
    const exact = { lat: 17.4401, lng: 78.3489 };
    const centroid = { lat: 17.4435, lng: 78.3772 };
    for (let i = 0; i < 300; i += 1) {
      const id = `0192f3a4-5b6c-7d8e-9f01-${String(i).padStart(12, '0')}`;
      const c = mysteryCenter(
        id,
        exact,
        i % 2 === 0 ? centroid : null,
        'test-secret-test-secret-test-secret',
      );
      const d = haversineMeters(c, exact);
      expect(d).toBeGreaterThanOrEqual(LIMITS.mystery.minFuzzMeters - 1);
      expect(d).toBeLessThanOrEqual(MYSTERY_AREA_RADIUS_M - 300 + 1);
      expect(
        mysteryCenter(
          id,
          exact,
          i % 2 === 0 ? centroid : null,
          'test-secret-test-secret-test-secret',
        ),
      ).toEqual(c);
    }
  });
  it('falls back to offsetting the spot when the centroid is far away', () => {
    const exact = { lat: 17.4401, lng: 78.3489 };
    const farCentroid = { lat: 17.6, lng: 78.6 };
    const c = mysteryCenter(
      '0192f3a4-5b6c-7d8e-9f01-000000000001',
      exact,
      farCentroid,
      'another-secret-another-secret-xx',
    );
    const d = haversineMeters(c, exact);
    expect(d).toBeGreaterThanOrEqual(LIMITS.mystery.minFuzzMeters - 1);
    expect(d).toBeLessThanOrEqual(LIMITS.mystery.maxFuzzMeters + 1);
  });
});

describe('timing rules', () => {
  const e = event({
    startsAt: new Date(NOW.getTime() + H),
    endsAt: new Date(NOW.getTime() + 2 * H),
  });
  it('check-in opens 30 min before and closes 2 h after the start (or at the end)', () => {
    expect(checkInWindowOpen(e, new Date(NOW.getTime() + 29 * 60_000))).toBe(false);
    expect(checkInWindowOpen(e, new Date(NOW.getTime() + 30 * 60_000))).toBe(true);
    expect(checkInWindowOpen(e, new Date(NOW.getTime() + 2 * H))).toBe(true);
    expect(checkInWindowOpen(e, new Date(NOW.getTime() + 2 * H + 1))).toBe(false);
    expect(checkInWindowOpen({ ...e, status: 'cancelled' }, new Date(NOW.getTime() + H))).toBe(
      false,
    );
  });
  it('late cancel within 3 h; broadcast waitlist within 6 h', () => {
    expect(isLateCancel(e, NOW)).toBe(true);
    expect(isLateCancel(event(), NOW)).toBe(false);
    expect(waitlistMode(e, NOW)).toBe('broadcast');
    expect(waitlistMode(event(), NOW)).toBe('sequential');
  });
  it('seat holders are going or checked in', () => {
    expect(holdsSeat('going')).toBe(true);
    expect(holdsSeat('checked_in')).toBe(true);
    expect(holdsSeat('waitlisted')).toBe(false);
    expect(holdsSeat(null)).toBe(false);
  });
  it('material changes are time, place and price', () => {
    const base = {
      startsAt: NOW,
      endsAt: new Date(NOW.getTime() + H),
      locationKey: 'a',
      pricePaise: 0,
    };
    expect(materialChanges(base, { ...base })).toEqual([]);
    expect(
      materialChanges(base, {
        ...base,
        startsAt: new Date(NOW.getTime() + 1),
        locationKey: 'b',
        pricePaise: 100,
        endsAt: new Date(NOW.getTime() + 2 * H),
      }),
    ).toEqual(['startsAt', 'endsAt', 'location', 'price']);
  });
});

describe('who may invite (F-EVT-04)', () => {
  it('hosts always; people going for open plans; nobody else', () => {
    expect(
      canInvite(
        { status: 'published', visibility: 'invite_only' },
        { hostRole: 'host', rsvp: 'going' },
      ),
    ).toBe(true);
    expect(
      canInvite({ status: 'draft', visibility: 'public' }, { hostRole: 'host', rsvp: 'going' }),
    ).toBe(true);
    expect(
      canInvite({ status: 'draft', visibility: 'public' }, { hostRole: null, rsvp: 'going' }),
    ).toBe(false);
    expect(
      canInvite({ status: 'published', visibility: 'public' }, { hostRole: null, rsvp: 'going' }),
    ).toBe(true);
    expect(
      canInvite(
        { status: 'published', visibility: 'friends_of_friends' },
        { hostRole: null, rsvp: 'checked_in' },
      ),
    ).toBe(true);
    expect(
      canInvite(
        { status: 'published', visibility: 'invite_only' },
        { hostRole: null, rsvp: 'going' },
      ),
    ).toBe(false);
    expect(
      canInvite(
        { status: 'published', visibility: 'women_only' },
        { hostRole: null, rsvp: 'going' },
      ),
    ).toBe(false);
    expect(
      canInvite(
        { status: 'published', visibility: 'public' },
        { hostRole: null, rsvp: 'waitlisted' },
      ),
    ).toBe(false);
    expect(
      canInvite({ status: 'cancelled', visibility: 'public' }, { hostRole: 'host', rsvp: 'going' }),
    ).toBe(false);
  });
});

describe('slugs', () => {
  it('slugs are 8 unambiguous base62 characters', () => {
    // Enough samples that every alphabet character shows up, so a stray ambiguous one cannot slip through.
    const all = Array.from({ length: 2000 }, () => randomSlug()).join('');
    expect(all).toMatch(/^[A-Za-z2-9]+$/);
    expect(all).not.toMatch(/[01OIlo]/);
    expect(randomSlug()).toHaveLength(8);
  });
});

describe('hidden spots (D-227)', () => {
  const going = { hostRole: null, rsvp: 'going' } as const;
  const outsider = { hostRole: null, rsvp: null } as const;
  it('a free public plan shows its spot to everyone who can see it', () => {
    expect(spotHiddenBy(event())).toBeNull();
    expect(hidesSpot(event())).toBe(false);
    expect(isLocationRevealed(outsider, event(), NOW)).toBe(true);
  });
  it('a paid plan hides its spot from anyone without a paid seat', () => {
    const paid = event({ pricePaise: 50_000 });
    expect(spotHiddenBy(paid)).toBe('paid');
    expect(isLocationRevealed(outsider, paid, NOW)).toBe(false);
    for (const rsvp of ['held', 'waitlisted', 'interested', 'cancelled'] as const)
      expect(isLocationRevealed({ hostRole: null, rsvp }, paid, NOW)).toBe(false);
  });
  it('people holding a seat on a paid plan (they have paid) and hosts see the spot', () => {
    const paid = event({ pricePaise: 50_000 });
    expect(isLocationRevealed(going, paid, NOW)).toBe(true);
    expect(isLocationRevealed({ hostRole: null, rsvp: 'checked_in' }, paid, NOW)).toBe(true);
    expect(isLocationRevealed({ hostRole: 'co_host', rsvp: null }, paid, NOW)).toBe(true);
  });
  it('a host can keep a free plan’s spot for people pulling up', () => {
    const kept = event({ spotForAttendees: true });
    expect(spotHiddenBy(kept)).toBe('attendees');
    expect(isLocationRevealed(outsider, kept, NOW)).toBe(false);
    expect(isLocationRevealed(going, kept, NOW)).toBe(true);
  });
  it('mystery outranks private, private outranks paid, paid outranks attendees-only', () => {
    expect(
      spotHiddenBy(
        event({ mystery: true, visibility: 'approval', pricePaise: 1, spotForAttendees: true }),
      ),
    ).toBe('mystery');
    expect(spotHiddenBy(event({ visibility: 'approval', pricePaise: 1 }))).toBe('approval');
    expect(spotHiddenBy(event({ pricePaise: 1, spotForAttendees: true }))).toBe('paid');
  });
  it('a paid mystery plan still waits for the reveal, even for people who paid', () => {
    const e = event({ mystery: true, pricePaise: 50_000 });
    expect(isLocationRevealed(going, e, NOW)).toBe(false);
    expect(isLocationRevealed(going, e, revealTime(e))).toBe(true);
  });
  it('women-only, men-only, invite-only and private plans keep the spot for attendees by default', () => {
    for (const v of ['women_only', 'men_only', 'invite_only', 'approval'] as const)
      expect(defaultSpotForAttendees(v)).toBe(true);
    for (const v of ['public', 'friends_of_friends', 'balanced'] as const)
      expect(defaultSpotForAttendees(v)).toBe(false);
  });
});
