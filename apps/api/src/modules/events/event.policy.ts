import {
  genderOnly,
  type EventStatus,
  type EventVisibility,
  type Gender,
  type HostRole,
  type JoinRequestStatus,
  LIMITS,
  type RsvpStatus,
  type SpotHiddenBy,
  spotForAttendeesByDefault,
} from '@touchgrass/shared';
import { AppError } from '../../common/errors/app-error.js';
import type { Relationship } from '../profiles/profile.policy.js';

export interface EventFacts {
  status: EventStatus;
  visibility: EventVisibility;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  balancedMaxSharePct: number | null;
  mystery: boolean;
  mysteryRevealMinutesBefore: number;
  /** Paid plans keep the exact spot for people who have paid (D-227). */
  pricePaise: number;
  /** The host shows the exact spot only to people holding a seat (D-227). */
  spotForAttendees: boolean;
  /** Held for review by the text filter (F-SAF-06). */
  held?: boolean;
}

export interface ViewerFacts {
  hostRole: HostRole | null;
  invited: boolean;
  rsvp: RsvpStatus | null;
  /** Closest graph distance between the viewer and any host. */
  relationshipToHosts: Relationship;
  blockedWithHost: boolean;
  gender: Gender | null;
  verified: boolean;
  /** Their request to join a private plan, if any (D-179). */
  joinRequest?: JoinRequestStatus | null;
}

export type IneligibleReason =
  | 'CLOSED'
  | 'BLOCKED'
  | 'NOT_INVITED'
  | 'WOMEN_ONLY'
  | 'MEN_ONLY'
  | 'VERIFICATION_REQUIRED'
  | 'APPROVAL_REQUIRED'
  | 'HOST';
export type GenderBucket = 'woman' | 'man' | 'other';

const HAS_SEAT: readonly RsvpStatus[] = ['going', 'checked_in'];

export function holdsSeat(status: RsvpStatus | null): boolean {
  return status !== null && HAS_SEAT.includes(status);
}

/** Women-only and men-only plans are for people whose gender a reviewer has verified. */
export function matchesGenderOnly(
  visibility: EventVisibility,
  who: { gender: Gender | null; verified: boolean },
): boolean {
  const only = genderOnly(visibility);
  return only === null || (who.verified && who.gender === only);
}

/**
 * Who can see an event (F-EVT-03, F-SAF-03). Hosts always; plans held for review and blocks with any host hide
 * it; drafts are host-only. An invite opens invite-only and friends-of-friends plans. Women-only and men-only
 * plans show to everyone like public ones; only joining is for verified members of that gender (D-230).
 * On an invite-only plan only a seat (or one being paid for) stands in for an invite: a "maybe" or a waitlist
 * place from before the host switched it to invite-only no longer opens it (D-230).
 */
export function canViewEvent(v: ViewerFacts, e: EventFacts): boolean {
  if (v.hostRole) return true;
  if (e.held) return false;
  if (v.blockedWithHost) return false;
  if (e.status === 'draft') return false;
  if (v.invited) return true;
  if (e.visibility === 'invite_only') return keepsInviteOnlySeat(v.rsvp);
  if (v.rsvp !== null && v.rsvp !== 'cancelled') return true;
  switch (e.visibility) {
    // Private (`approval`) plans show their basics to everyone; the spot, guest list and chat wait.
    case 'public':
    case 'balanced':
    case 'approval':
    case 'women_only':
    case 'men_only':
      return true;
    case 'friends_of_friends':
      return v.relationshipToHosts === 'squad' || v.relationshipToHosts === 'friend_of_friend';
  }
}

/**
 * A plan switched to invite-only keeps the people already going (D-230): a seat, or a seat held while its
 * payment completes. Nothing else lets an uninvited person in.
 */
export function keepsInviteOnlySeat(status: RsvpStatus | null): boolean {
  return holdsSeat(status) || status === 'held';
}

/**
 * Private plans (D-179): a host has let this person in, by approving their request or inviting them, or they
 * already have a place (a seat, the waitlist or a payment hold).
 */
export function isLetIn(v: Pick<ViewerFacts, 'hostRole' | 'invited' | 'rsvp'>): boolean {
  return (
    v.hostRole !== null ||
    v.invited ||
    holdsSeat(v.rsvp) ||
    v.rsvp === 'waitlisted' ||
    v.rsvp === 'held'
  );
}

/** Whether the viewer may pull up at all; capacity and gender balance are checked separately under lock. */
export function rsvpEligibility(
  v: ViewerFacts,
  e: EventFacts,
  now: Date,
): { ok: true } | { ok: false; reason: IneligibleReason } {
  if (v.hostRole) return { ok: false, reason: 'HOST' };
  if (v.blockedWithHost) return { ok: false, reason: 'BLOCKED' };
  if (e.status !== 'published' || now.getTime() >= e.endsAt.getTime())
    return { ok: false, reason: 'CLOSED' };
  const only = genderOnly(e.visibility);
  if (only !== null && !matchesGenderOnly(e.visibility, v)) {
    return {
      ok: false,
      reason:
        v.gender === only && !v.verified
          ? 'VERIFICATION_REQUIRED'
          : only === 'woman'
            ? 'WOMEN_ONLY'
            : 'MEN_ONLY',
    };
  }
  if (!canViewEvent(v, e)) return { ok: false, reason: 'NOT_INVITED' };
  if (e.visibility === 'approval' && !isLetIn(v)) return { ok: false, reason: 'APPROVAL_REQUIRED' };
  return { ok: true };
}

/** Only verified gender counts for balanced events (F-SAF-01); everyone else shares the "other" bucket. */
export function genderBucket(gender: Gender | null, verified: boolean): GenderBucket {
  if (verified && gender === 'woman') return 'woman';
  if (verified && gender === 'man') return 'man';
  return 'other';
}

/** Balanced events: no bucket may hold more than `pct`% of capacity (each bucket, including "other"). */
export function balancedAllows(
  e: Pick<EventFacts, 'visibility' | 'capacity' | 'balancedMaxSharePct'>,
  bucketSeats: number,
  adding: number,
): boolean {
  if (e.visibility !== 'balanced' || e.balancedMaxSharePct === null) return true;
  const cap = Math.floor((e.capacity * e.balancedMaxSharePct) / 100);
  return bucketSeats + adding <= cap;
}

/** What decides whether a plan's true spot is public. */
export type SpotFacts = Pick<
  EventFacts,
  'mystery' | 'visibility' | 'pricePaise' | 'spotForAttendees'
>;

/**
 * Women-only, men-only, invite-only and private plans keep the exact spot for people pulling up unless the
 * host says otherwise (D-227).
 */
export function defaultSpotForAttendees(visibility: EventVisibility): boolean {
  return spotForAttendeesByDefault(visibility);
}

/**
 * Why a plan's true spot is not public, strongest reason first: a mystery plan (F-EVT-12), a private plan
 * (D-179), a paid plan (people who have not paid would just walk in, D-227), or a host who shows it only to
 * people pulling up (D-227). Null when anyone who can see the plan can see its spot.
 */
export function spotHiddenBy(e: SpotFacts): SpotHiddenBy | null {
  if (e.mystery) return 'mystery';
  if (e.visibility === 'approval') return 'approval';
  if (e.pricePaise > 0) return 'paid';
  if (e.spotForAttendees) return 'attendees';
  return null;
}

/** Plans whose true spot is not public; they publish a fuzzed centre instead (feeds, maps, share pages). */
export function hidesSpot(e: SpotFacts): boolean {
  return spotHiddenBy(e) !== null;
}

/**
 * The true spot is shown to hosts always. A mystery spot is revealed to people going once the reveal time has
 * come (F-EVT-12); a private plan's spot only to people going (D-179); a paid plan's only to people holding a
 * seat, which on a paid plan means they have paid (a seat is `held` until the payment is confirmed); a plan
 * kept for attendees only to people holding a seat (D-227).
 */
export function isLocationRevealed(
  v: Pick<ViewerFacts, 'hostRole' | 'rsvp'>,
  e: SpotFacts & Pick<EventFacts, 'startsAt' | 'mysteryRevealMinutesBefore'>,
  now: Date,
): boolean {
  if (!hidesSpot(e) || v.hostRole) return true;
  if (!holdsSeat(v.rsvp)) return false;
  return !e.mystery || now.getTime() >= revealTime(e).getTime();
}

export function revealTime(e: Pick<EventFacts, 'startsAt' | 'mysteryRevealMinutesBefore'>): Date {
  return new Date(e.startsAt.getTime() - e.mysteryRevealMinutesBefore * 60_000);
}

export function checkInWindowOpen(
  e: Pick<EventFacts, 'startsAt' | 'endsAt' | 'status'>,
  now: Date,
): boolean {
  const t = now.getTime();
  const opens = e.startsAt.getTime() - LIMITS.checkIn.windowBeforeMs;
  const closes = Math.min(e.startsAt.getTime() + LIMITS.checkIn.windowAfterMs, e.endsAt.getTime());
  return e.status === 'published' && t >= opens && t <= closes;
}

/** Cancelling within 3 h of the start counts as a late cancel for reliability (F-SAF-02). */
export function isLateCancel(e: Pick<EventFacts, 'startsAt'>, now: Date): boolean {
  return e.startsAt.getTime() - now.getTime() < LIMITS.reliability.lateCancelWindowMs;
}

/** Within 6 h of the start, freed spots go to the whole waitlist at once (F-EVT-08). */
export function waitlistMode(
  e: Pick<EventFacts, 'startsAt'>,
  now: Date,
): 'sequential' | 'broadcast' {
  return e.startsAt.getTime() - now.getTime() <= LIMITS.waitlist.lastMinuteThresholdMs
    ? 'broadcast'
    : 'sequential';
}

export const MATERIAL_FIELDS = ['startsAt', 'endsAt', 'where', 'pricePaise'] as const;

/** Changes attendees must be told about (F-EVT-16). */
export function materialChanges(
  before: { startsAt: Date; endsAt: Date; locationKey: string; pricePaise: number },
  after: typeof before,
): string[] {
  const changed: string[] = [];
  if (before.startsAt.getTime() !== after.startsAt.getTime()) changed.push('startsAt');
  if (before.endsAt.getTime() !== after.endsAt.getTime()) changed.push('endsAt');
  if (before.locationKey !== after.locationKey) changed.push('location');
  if (before.pricePaise !== after.pricePaise) changed.push('price');
  return changed;
}

/** The refusal for someone a women-only or men-only plan is not for (hosting, co-hosting, +1s). */
export function genderOnlyError(
  visibility: EventVisibility,
  message = 'Women-only and men-only plans are hosted and joined by verified members of that gender',
): AppError {
  return new AppError('NOT_ELIGIBLE', message, {
    reason: genderOnly(visibility) === 'man' ? 'MEN_ONLY' : 'WOMEN_ONLY',
  });
}
