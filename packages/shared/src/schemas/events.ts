import { z } from 'zod';
import { EventPerk, PaymentStatus, RefundPolicy } from './payments';
import { LIMITS, LOCALE_DEFAULTS } from '../constants';
import { COVER_PHOTOS } from '../covers';
import {
  EventStatus,
  EventType,
  EventVisibility,
  HeldReason,
  HostRole,
  JoinRequestStatus,
  ReliabilityTier,
  RsvpStatus,
} from '../enums';
import { GeoPoint } from './common';
import { Interest, VibeTag } from './catalog';
import { MediaVariants } from './media';
import { PersonCard } from './social';

const E = LIMITS.event;

/** Step-free access, accessible restroom, quiet space (F-A11Y-02). */
export const AccessibilityInfo = z.object({
  stepFree: z.boolean().default(false),
  accessibleRestroom: z.boolean().default(false),
  quietSpace: z.boolean().default(false),
});
export type AccessibilityInfo = z.infer<typeof AccessibilityInfo>;

export const Venue = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string(),
  location: GeoPoint,
  neighbourhoodName: z.string().nullable(),
  indoor: z.boolean(),
  accessibility: AccessibilityInfo,
  isPartner: z.boolean(),
});
export type Venue = z.infer<typeof Venue>;
export const VenueList = z.object({ items: z.array(Venue) });
export type VenueList = z.infer<typeof VenueList>;

export const PlaceSuggestionDto = z.object({
  placeId: z.string(),
  primaryText: z.string(),
  secondaryText: z.string(),
});
export const PlaceSuggestionList = z.object({ items: z.array(PlaceSuggestionDto) });
export const VenueSearchQuery = z.object({
  q: z.string().trim().min(2).max(100),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  session: z.string().min(1).max(100),
});
export type VenueSearchQuery = z.infer<typeof VenueSearchQuery>;
export const VenueSearchResponse = z.object({
  venues: z.array(Venue),
  places: z.array(PlaceSuggestionDto),
});
export type VenueSearchResponse = z.infer<typeof VenueSearchResponse>;
/** "Drop a pin" (D-203): a suggested address for a point, and whether TouchGrass serves that spot. */
export const ReverseGeocodeQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});
export type ReverseGeocodeQuery = z.infer<typeof ReverseGeocodeQuery>;
export const ReverseGeocodeResponse = z.object({
  address: z.string().nullable(),
  served: z.boolean(),
});
export type ReverseGeocodeResponse = z.infer<typeof ReverseGeocodeResponse>;
export const VenueFromPlaceBody = z.object({
  placeId: z.string().min(1).max(300),
  sessionToken: z.string().min(1).max(100),
});
export type VenueFromPlaceBody = z.infer<typeof VenueFromPlaceBody>;

/** Where an event happens: a known venue, or a custom pin with an address. */
export const EventWhere = z.union([
  z.object({ venueId: z.uuid() }),
  z.object({
    point: GeoPoint,
    address: z.string().trim().min(3).max(300),
    placeName: z.string().trim().max(120).nullable().default(null),
  }),
]);
export type EventWhere = z.infer<typeof EventWhere>;

const EventFields = z.object({
  type: EventType.exclude(['crew_session']).default('plan'),
  title: z.string().trim().min(E.titleMinLength).max(E.titleMaxLength),
  description: z.string().trim().max(E.descriptionMaxLength).default(''),
  coverMediaId: z.uuid().nullable().default(null),
  /** A stock cover photo (D-231) when there is no uploaded cover; null shows the category's own photo. */
  coverPhoto: z.enum(COVER_PHOTOS).nullable().default(null),
  categoryInterestId: z.uuid(),
  interestIds: z.array(z.uuid()).max(5).default([]),
  vibeTagIds: z.array(z.uuid()).max(5).default([]),
  where: EventWhere,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  capacity: z.number().int().min(E.minCapacity).max(E.maxCapacity),
  minGroupSize: z.number().int().min(2).max(E.maxCapacity).default(2),
  pricePaise: z.number().int().min(0).max(10_000_000).default(0),
  visibility: EventVisibility.default('public'),
  /** Balanced events: no single gender bucket may exceed this share of capacity. */
  balancedMaxSharePct: z
    .number()
    .int()
    .min(E.balancedMinSharePct)
    .max(E.balancedMaxSharePct)
    .nullable()
    .default(null),
  soloFriendly: z.boolean().default(false),
  smallGroup: z.boolean().default(false),
  mystery: z.boolean().default(false),
  mysteryRevealMinutesBefore: z
    .number()
    .int()
    .min(15)
    .max(24 * 60)
    .default(120),
  allowPlusOnes: z.boolean().default(false),
  /**
   * Show the exact spot only to people holding a seat (D-227). Paid plans always do; left out, women-only,
   * men-only, invite-only and private plans default to it.
   */
  spotForAttendees: z.boolean().optional(),
  /** Group chat for people pulling up (paid plans: those who paid). Hosts can switch it off (D-156). */
  chatEnabled: z.boolean().default(true),
  /** Paid plans only; defaults to full refunds until 24 h before (F-PAY-02). */
  refundPolicy: RefundPolicy.nullable().default(null),
  indoor: z.boolean().default(false),
  accessibility: AccessibilityInfo.default({
    stepFree: false,
    accessibleRestroom: false,
    quietSpace: false,
  }),
  publish: z.boolean().default(true),
});

function eventRules<T extends z.ZodType<Partial<z.infer<typeof EventFields>>>>(schema: T): T {
  return schema.superRefine((v, ctx) => {
    if (v.startsAt && v.endsAt) {
      const start = new Date(v.startsAt).getTime();
      const end = new Date(v.endsAt).getTime();
      if (end <= start)
        ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Must end after it starts' });
      if (end - start > E.maxDurationHours * 3_600_000)
        ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Too long' });
    }
    if (
      v.smallGroup &&
      v.capacity !== undefined &&
      (v.capacity < E.smallGroupMin || v.capacity > E.smallGroupMax)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['capacity'],
        message: `Small-group events hold ${E.smallGroupMin}–${E.smallGroupMax} people`,
      });
    }
    if (v.visibility === 'balanced' && v.balancedMaxSharePct === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['balancedMaxSharePct'],
        message: 'Balanced events need a ratio cap',
      });
    }
    if (v.minGroupSize !== undefined && v.capacity !== undefined && v.minGroupSize > v.capacity) {
      ctx.addIssue({ code: 'custom', path: ['minGroupSize'], message: 'Cannot exceed capacity' });
    }
  });
}

export const CreateEventBody = eventRules(EventFields);
export type CreateEventBody = z.infer<typeof CreateEventBody>;

type Undefaulted<T extends z.ZodRawShape> = {
  [K in keyof T]: T[K] extends z.ZodDefault<infer Inner> ? Inner : T[K];
};
function withoutDefaults<T extends z.ZodRawShape>(shape: T): Undefaulted<T> {
  return Object.fromEntries(
    Object.entries(shape).map(([key, field]) => [
      key,
      field instanceof z.ZodDefault ? field.unwrap() : field,
    ]),
  ) as Undefaulted<T>;
}
/** Same fields without their create-time defaults, so an edit never resets what it did not mention. */
const EditableFields = z.object(
  withoutDefaults(EventFields.omit({ type: true, publish: true }).shape),
);

export const UpdateEventBody = eventRules(
  EditableFields.partial().refine((v) => Object.keys(v).length > 0, {
    message: 'Provide at least one field',
  }),
);
export type UpdateEventBody = z.infer<typeof UpdateEventBody>;

export const CancelEventBody = z.object({ reason: z.string().trim().max(500).default('') });
export type CancelEventBody = z.infer<typeof CancelEventBody>;

/**
 * Women-only, men-only, invite-only and private plans show the exact spot only to people pulling up unless the
 * host says otherwise (D-227). The plot form and the API share this default.
 */
export function spotForAttendeesByDefault(visibility: EventVisibility): boolean {
  return (
    visibility === 'women_only' ||
    visibility === 'men_only' ||
    visibility === 'invite_only' ||
    visibility === 'approval'
  );
}

/** Why a plan keeps its exact spot from someone (D-227). */
export const SpotHiddenBy = z.enum(['mystery', 'approval', 'paid', 'attendees']);
export type SpotHiddenBy = z.infer<typeof SpotHiddenBy>;

/** Location as the viewer is allowed to see it. Mystery events show only an approximate area until revealed. */
export const EventLocationView = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exact'),
    point: GeoPoint,
    address: z.string(),
    placeName: z.string().nullable(),
    neighbourhoodName: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('approximate'),
    center: GeoPoint,
    radiusMeters: z.number().int(),
    neighbourhoodName: z.string().nullable(),
    revealsAt: z.iso.datetime(),
    /**
     * Why the spot is hidden: a mystery plan before its reveal, a private plan until the host lets you in, a
     * paid plan until you have paid, or a plan whose host shows it only to people pulling up (D-227).
     */
    hiddenBy: SpotHiddenBy.optional(),
  }),
]);
export type EventLocationView = z.infer<typeof EventLocationView>;

export const EventHost = z.object({ person: PersonCard, role: HostRole });
export type EventHost = z.infer<typeof EventHost>;

export const ViewerState = z.object({
  rsvp: RsvpStatus.nullable(),
  /** The viewer's request to join a private plan, if they made one (D-179). */
  joinRequest: JoinRequestStatus.nullable().optional(),
  isHost: z.boolean(),
  hostRole: HostRole.nullable(),
  invitedBy: PersonCard.nullable(),
  /** Open waitlist offer the viewer can claim. */
  offer: z
    .object({ expiresAt: z.iso.datetime(), mode: z.enum(['sequential', 'broadcast']) })
    .nullable(),
  plusOne: z
    .object({
      kind: z.enum(['member', 'guest']),
      person: PersonCard.nullable(),
      claimed: z.boolean(),
    })
    .nullable(),
  /** 1-based place in line while waitlisted. */
  waitlistPosition: z.number().int().nullable(),
  canRsvp: z.boolean(),
  /** Why the viewer cannot pull up (stable code), if they cannot. */
  blockedReason: z.string().nullable(),
  canCheckIn: z.boolean(),
  /** Set while repeat no-shows keep the viewer out of popular plans (F-SAF-02). */
  cooldownUntil: z.iso.datetime().nullable(),
  /** The viewer's checkout for a paid plan while it is open or after paying (F-PAY-01). */
  payment: z
    .object({
      id: z.uuid(),
      status: PaymentStatus,
      holdExpiresAt: z.iso.datetime(),
      amountPaise: z.number().int(),
    })
    .nullable(),
});
export type ViewerState = z.infer<typeof ViewerState>;

/** Badges about the plan's primary host (D-210). */
export const EventHostBadges = z.object({ topHost: z.boolean().default(false) });
export type EventHostBadges = z.infer<typeof EventHostBadges>;

/**
 * Squad members holding a seat (D-210): up to three faces and how many in all. Only friends who show in
 * who's-going lists and are not blocked either way are shown or counted.
 */
export const FriendsGoing = z.object({
  people: z.array(PersonCard).max(3),
  total: z.number().int().min(0),
});
export type FriendsGoing = z.infer<typeof FriendsGoing>;
export const NO_FRIENDS_GOING: FriendsGoing = { people: [], total: 0 };

export const EventSummary = z.object({
  id: z.uuid(),
  slug: z.string(),
  type: EventType,
  status: EventStatus,
  title: z.string(),
  cover: MediaVariants.nullable(),
  /**
   * The stock photo to show when there is no uploaded cover (D-231): the host's pick or the category's own;
   * null for mystery plans and categories without one (the title-on-colour look).
   */
  coverPhoto: z.enum(COVER_PHOTOS).nullish(),
  /** The host picked `coverPhoto` themselves (Plot shows it as chosen, not as the suggestion). */
  coverPhotoPicked: z.boolean().optional(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  /** The plan's city time zone (IANA); times are shown in it (F-GRW-03). */
  timezone: z.string().default(LOCALE_DEFAULTS.timezone),
  location: EventLocationView,
  visibility: EventVisibility,
  capacity: z.number().int(),
  goingCount: z.number().int(),
  spotsLeft: z.number().int(),
  waitlistCount: z.number().int(),
  pricePaise: z.number().int(),
  soloFriendly: z.boolean(),
  smallGroup: z.boolean(),
  mystery: z.boolean(),
  indoor: z.boolean(),
  accessibility: AccessibilityInfo,
  category: Interest.nullable(),
  /** The primary host's badges; never names them, so mystery and private plans are unaffected. */
  host: EventHostBadges.default({ topHost: false }),
  viewer: ViewerState,
});
export type EventSummary = z.infer<typeof EventSummary>;

export const EventDetail = EventSummary.extend({
  /** Hosts of a private plan: how many people are waiting for an answer (D-179). Zero for everyone else. */
  pendingJoinRequests: z.number().int().optional(),
  description: z.string(),
  hosts: z.array(EventHost),
  interests: z.array(Interest),
  vibeTags: z.array(VibeTag),
  minGroupSize: z.number().int(),
  allowPlusOnes: z.boolean(),
  /** The host keeps a group chat for this plan (D-156). */
  chatEnabled: z.boolean(),
  /** The exact spot shows only to people holding a seat (D-227). */
  spotForAttendees: z.boolean().optional(),
  balancedMaxSharePct: z.number().int().nullable(),
  /** Percentage (0–100) of going attendees coming without squad or +1 (F-EVT-10). */
  soloPercent: z.number().int(),
  cancelledReason: z.string().nullable(),
  shareUrl: z.url(),
  refundPolicy: RefundPolicy.nullable(),
  /** Perks at partner venues (F-PAY-04). */
  perks: z.array(EventPerk),
  /** Lore album (F-AFT-04) when the viewer may see it. */
  lore: z
    .object({
      count: z.number().int(),
      canAdd: z.boolean(),
      /** Closes 7 days after the plan ends (D-218). */
      closesAt: z.iso.datetime().optional(),
    })
    .nullable(),
  /** Set for crew sessions (F-ENG-02). */
  crew: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** Held for review by the text filter: only its hosts can see it until then (F-SAF-06). */
  held: z.boolean(),
  /** Why it is held, for its hosts' explanation (D-228); null when it is not held. */
  heldReason: HeldReason.nullable().default(null),
  /** Squad members going (D-210), shown near "Who's pulling up". */
  friendsGoing: FriendsGoing.default(NO_FRIENDS_GOING),
});
export type EventDetail = z.infer<typeof EventDetail>;

export const EventList = z.object({
  items: z.array(EventSummary),
  nextCursor: z.string().nullable(),
});
export type EventList = z.infer<typeof EventList>;

export const PlusOneInput = z.union([
  z.object({ userId: z.uuid() }),
  z.object({ guest: z.literal(true) }),
]);
export const RsvpBody = z.object({
  status: z.enum(['going', 'interested']),
  plusOne: PlusOneInput.nullable().default(null),
});
export type RsvpBody = z.infer<typeof RsvpBody>;
export const RsvpResult = z.object({
  status: RsvpStatus,
  /** Guest +1 claim link (share with the non-member friend). */
  plusOneClaimUrl: z.url().nullable(),
  event: EventDetail,
});
export type RsvpResult = z.infer<typeof RsvpResult>;

export const Attendee = z.object({
  person: PersonCard,
  status: RsvpStatus,
  firstTime: z.boolean(),
  plusOneOf: z.uuid().nullable(),
  isHost: z.boolean(),
  /** Hosts see attendees' reliability tiers (F-SAF-02); null for everyone else. */
  reliabilityTier: ReliabilityTier.nullable(),
});
export type Attendee = z.infer<typeof Attendee>;
export const AttendeeList = z.object({ items: z.array(Attendee), hiddenCount: z.number().int() });
export type AttendeeList = z.infer<typeof AttendeeList>;

export const InviteUsersBody = z.object({
  userIds: z.array(z.uuid()).min(1).max(LIMITS.event.maxInviteBatch),
});
export type InviteUsersBody = z.infer<typeof InviteUsersBody>;
export const InviteLink = z.object({ url: z.url(), expiresAt: z.iso.datetime() });
export const InviteeStatus = z.object({
  person: PersonCard,
  invited: z.boolean(),
  rsvp: RsvpStatus.nullable(),
});
export const InviteeList = z.object({ items: z.array(InviteeStatus) });
export type InviteeList = z.infer<typeof InviteeList>;

export const AddHostBody = z.object({ userId: z.uuid(), role: HostRole.exclude(['host']) });
export type AddHostBody = z.infer<typeof AddHostBody>;

/**
 * A check-in ticket (D-227): the QR payload and the short code are signed for this person, this plan and a
 * 30-second step, so they rotate and a screenshot stops working. Fetch a fresh one at `rotatesAt`.
 */
export const Ticket = z.object({
  qr: z.string(),
  /** Short numeric code for when the camera can't read the QR; rotates with it. */
  code: z.string().regex(/^\d{6}$/),
  eventId: z.uuid(),
  validFrom: z.iso.datetime(),
  validUntil: z.iso.datetime(),
  rotatesAt: z.iso.datetime(),
  rotateEveryMs: z.number().int().positive(),
});
export type Ticket = z.infer<typeof Ticket>;
/** Optional coarse location sent with a ticket request; it only feeds the fake-headcount checks (D-227). */
export const TicketQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});
export type TicketQuery = z.infer<typeof TicketQuery>;
export const TicketCode = z.string().regex(/^\d{6}$/);
export const CheckInBody = z.union([
  /** A host scans a ticket QR; `point` is where the host's phone is, when it can tell. */
  z.object({ qr: z.string().min(10).max(500), point: GeoPoint.optional() }),
  /** A host types the short code. */
  z.object({ code: TicketCode, point: GeoPoint.optional() }),
  /** The person checks themselves in at the spot. */
  z.object({ point: GeoPoint }),
]);
export type CheckInBody = z.infer<typeof CheckInBody>;
export const CheckInMethod = z.enum(['qr', 'geofence', 'code']);
export type CheckInMethod = z.infer<typeof CheckInMethod>;
export const CheckInResult = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  checkedInAt: z.iso.datetime(),
  method: CheckInMethod,
});
export type CheckInResult = z.infer<typeof CheckInResult>;

/** Minimal public projection for share pages and link previews (F-EVT-17, F-WEB-01). */
export const PublicEventView = z.discriminatedUnion('access', [
  z.object({
    access: z.literal('full'),
    slug: z.string(),
    title: z.string(),
    description: z.string(),
    cover: MediaVariants.nullable(),
    /** The stock photo shown when there is no uploaded cover (D-231). */
    coverPhoto: z.enum(COVER_PHOTOS).nullish(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    timezone: z.string().default(LOCALE_DEFAULTS.timezone),
    type: EventType.default('plan'),
    cityName: z.string().nullable().default(null),
    areaName: z.string().nullable(),
    hostName: z.string(),
    goingCount: z.number().int(),
    spotsLeft: z.number().int(),
    pricePaise: z.number().int(),
    mystery: z.boolean(),
    /** Why the share page can only name the area (D-227); null when the plan's spot is public in the app. */
    spotHidden: SpotHiddenBy.nullable().default(null),
    /** Men-only / women-only plans (D-230): everyone can see them, only verified members of that gender join. */
    onlyFor: z.enum(['woman', 'man']).nullable().default(null),
    status: EventStatus,
  }),
  z.object({
    access: z.literal('teaser'),
    slug: z.string(),
    hostName: z.string(),
    startsAt: z.iso.datetime(),
    timezone: z.string().default(LOCALE_DEFAULTS.timezone),
    status: EventStatus,
  }),
]);
export type PublicEventView = z.infer<typeof PublicEventView>;

export const MyEventsQuery = z.object({
  scope: z.enum(['upcoming', 'hosting', 'past']).default('upcoming'),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MyEventsQuery = z.infer<typeof MyEventsQuery>;

/** Guest +1 claim (F-EVT-07): a non-member friend joins with the link their friend shared. */
export const ClaimPlusOneBody = z.object({ token: z.string().min(20).max(200) });
export type ClaimPlusOneBody = z.infer<typeof ClaimPlusOneBody>;
export const PlusOnePreview = z.object({
  inviterName: z.string(),
  event: PublicEventView,
});
export type PlusOnePreview = z.infer<typeof PlusOnePreview>;
export const ClaimPlusOneResult = z.object({ eventId: z.uuid(), slug: z.string() });
export type ClaimPlusOneResult = z.infer<typeof ClaimPlusOneResult>;
export const InviteUsersResult = z.object({ invited: z.number().int() });
export type InviteUsersResult = z.infer<typeof InviteUsersResult>;
export const BySlugQuery = z.object({ i: z.string().min(10).max(100).optional() });
export type BySlugQuery = z.infer<typeof BySlugQuery>;

/** A person asking to join a private plan, as its hosts see them (D-179). */
export const JoinRequest = z.object({
  person: PersonCard,
  status: JoinRequestStatus,
  requestedAt: z.iso.datetime(),
});
export type JoinRequest = z.infer<typeof JoinRequest>;
export const JoinRequestList = z.object({
  items: z.array(JoinRequest),
  nextCursor: z.string().nullable(),
});
export type JoinRequestList = z.infer<typeof JoinRequestList>;
export const JoinRequestListQuery = z.object({ cursor: z.string().optional() });
export type JoinRequestListQuery = z.infer<typeof JoinRequestListQuery>;
export const MyJoinRequest = z.object({ status: JoinRequestStatus.nullable(), event: EventDetail });
export type MyJoinRequest = z.infer<typeof MyJoinRequest>;
