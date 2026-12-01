import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AttendeeList,
  CheckInResult,
  ClaimPlusOneResult,
  type CreateEventBody,
  EventDetail,
  EventList,
  InviteeList,
  InviteLink,
  InviteUsersResult,
  JoinRequestList,
  MyJoinRequest,
  ReverseGeocodeResponse,
  RsvpResult,
  Ticket,
  type UpdateEventBody,
  Venue,
  VenueList,
  VenueSearchResponse,
  type GeoPoint,
  type HostRole,
} from '@touchgrass/shared';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { useEffect } from 'react';
import { z } from 'zod';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { ApiError } from '../../lib/api-client';
import { useApi } from '../../providers/api-context';
import { useBrowseStore } from '../../stores/browse-store';

const Empty = z.undefined();
export type MyEventsScope = 'upcoming' | 'hosting' | 'past';

export const EVENT_KEYS = {
  all: ['events'] as const,
  mine: (scope: MyEventsScope) => ['events', 'mine', scope] as const,
  detail: (id: string) => ['events', 'detail', id] as const,
  slug: (slug: string) => ['events', 'slug', slug] as const,
  attendees: (id: string) => ['events', 'attendees', id] as const,
  invitees: (id: string) => ['events', 'invitees', id] as const,
  joinRequests: (id: string) => ['events', 'join-requests', id] as const,
  ticket: (id: string) => ['events', 'ticket', id] as const,
  savedVenues: ['venues', 'saved'] as const,
};

const idem = (prefix: string): string => `${prefix}-${Crypto.randomUUID()}`;

export function useMyEvents(scope: MyEventsScope) {
  const { client } = useApi();
  return useInfiniteQuery({
    queryKey: EVENT_KEYS.mine(scope),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.request(
        `/v1/events/mine?scope=${scope}&limit=20${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
        EventList,
        { signal },
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Cached lists that can hold a plan: Explore, the map, search and weekend picks, my plans, crews. */
const LIST_ROOTS = new Set(['discover', 'events', 'crews', 'proposals']);

/** A copy of `data` without any object whose `id` is `id` in any array, or `data` itself when nothing went. */
export function withoutPlan(data: unknown, id: string): unknown {
  if (Array.isArray(data)) {
    let changed = false;
    const out: unknown[] = [];
    for (const item of data) {
      if (typeof item === 'object' && item !== null && (item as { id?: unknown }).id === id) {
        changed = true;
        continue;
      }
      const next = withoutPlan(item, id);
      if (next !== item) changed = true;
      out.push(next);
    }
    return changed ? out : data;
  }
  if (typeof data === 'object' && data !== null) {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      const next = withoutPlan(v, id);
      if (next !== v) changed = true;
      out[k] = next;
    }
    return changed ? out : data;
  }
  return data;
}

/**
 * The API says this plan is gone for this viewer (cancelled for them, made invite-only, blocked; D-230): drop it
 * from every cached list now, including the ones restored from the offline cache, and refresh Explore.
 */
export function forgetPlan(qc: QueryClient, id: string): void {
  qc.setQueriesData(
    {
      predicate: (q) =>
        typeof q.queryKey[0] === 'string' &&
        LIST_ROOTS.has(q.queryKey[0]) &&
        !(q.queryKey[1] === 'detail' && q.queryKey[2] === id),
    },
    (data: unknown) => withoutPlan(data, id),
  );
  void qc.invalidateQueries({ queryKey: ['discover'] });
  // Open swipe decks drop it too, so the person doesn't swipe onto an error card.
  useBrowseStore.getState().forget(id);
}

const isGone = (err: unknown): boolean => err instanceof ApiError && err.status === 404;

/** `pollEveryMs` refetches until `pollUntil` holds for the loaded plan (e.g. a ticket waiting for its scan). */
export function useEvent(
  id: string,
  opts: { pollEveryMs?: number; pollUntil?: (event: EventDetail) => boolean } = {},
) {
  const { client } = useApi();
  const qc = useQueryClient();
  const { pollEveryMs, pollUntil } = opts;
  const query = useQuery({
    queryKey: EVENT_KEYS.detail(id),
    queryFn: ({ signal }) => client.request(`/v1/events/${id}`, EventDetail, { signal }),
    refetchInterval: (query) => {
      if (!pollEveryMs) return false;
      const data = query.state.data;
      return data && pollUntil?.(data) ? false : pollEveryMs;
    },
  });
  const gone = isGone(query.error);
  useEffect(() => {
    if (gone) forgetPlan(qc, id);
  }, [gone, id, qc]);
  return query;
}

/**
 * Loads plans ahead of time into the same cache `useEvent` reads (D-219: the plan deck fetches the cards
 * either side of the visible one, so a swipe lands on a loaded plan).
 */
export function usePrefetchEvents(ids: readonly string[]): void {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const key = ids.join(',');
  useEffect(() => {
    for (const id of key ? key.split(',') : [])
      // A failed prefetch is fine: the card shows its own error and retry once it is the visible one.
      queryClient
        .query({
          queryKey: EVENT_KEYS.detail(id),
          queryFn: ({ signal }) => client.request(`/v1/events/${id}`, EventDetail, { signal }),
          // Swiping back and forth shouldn't refetch the card just left.
          staleTime: 30_000,
        })
        .catch((err: unknown) => {
          if (isGone(err)) forgetPlan(queryClient, id);
        });
  }, [client, key, queryClient]);
}

/** Opening a share link; an `i` invite token records who invited you before visibility is checked. */
export function useEventBySlug(slug: string, inviteToken: string | null) {
  const { client } = useApi();
  return useQuery({
    queryKey: EVENT_KEYS.slug(slug),
    queryFn: ({ signal }) =>
      client.request(
        `/v1/events/by-slug/${encodeURIComponent(slug)}${inviteToken ? `?i=${encodeURIComponent(inviteToken)}` : ''}`,
        EventDetail,
        { signal },
      ),
  });
}

export function useAttendees(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: EVENT_KEYS.attendees(id),
    queryFn: ({ signal }) => client.request(`/v1/events/${id}/attendees`, AttendeeList, { signal }),
  });
}

export function useInvitees(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: EVENT_KEYS.invitees(id),
    queryFn: ({ signal }) => client.request(`/v1/events/${id}/invitees`, InviteeList, { signal }),
  });
}

/**
 * Roughly where the phone is, only when location access was already granted (never asks): it helps flag staged
 * check-ins (D-227). Rounded to about 110 m before it leaves the phone.
 */
async function coarseHere(): Promise<{ lat: string; lng: string } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos = await Location.getLastKnownPositionAsync();
    return pos
      ? { lat: pos.coords.latitude.toFixed(3), lng: pos.coords.longitude.toFixed(3) }
      : null;
  } catch {
    return null;
  }
}

/** The rotating check-in ticket (D-227): fetched again as each 30-second code rotates. */
export function useTicket(id: string, enabled: boolean) {
  const { client } = useApi();
  return useQuery({
    queryKey: EVENT_KEYS.ticket(id),
    enabled,
    queryFn: async ({ signal }) => {
      const here = await coarseHere();
      const qs = here ? `?lat=${here.lat}&lng=${here.lng}` : '';
      return client.request(`/v1/events/${id}/ticket${qs}`, Ticket, { signal });
    },
    staleTime: 0,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      return Math.max(1000, new Date(data.rotatesAt).getTime() - Date.now() + 250);
    },
  });
}

/** Any event change can move counts, lists and the viewer state everywhere, so refresh all event queries. */
function useEventMutation<TInput, TOut>(
  fn: (input: TInput) => Promise<TOut>,
  /** Other cached roots the change shows up in (an edit can change who sees the plan on Explore, D-230). */
  alsoRefresh: readonly string[] = [],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (out) => {
      for (const root of alsoRefresh) await qc.invalidateQueries({ queryKey: [root] });
      const parsed = EventDetail.safeParse(out);
      if (parsed.success) qc.setQueryData(EVENT_KEYS.detail(parsed.data.id), parsed.data);
      const nested = z.object({ event: EventDetail }).safeParse(out);
      if (nested.success)
        qc.setQueryData(EVENT_KEYS.detail(nested.data.event.id), nested.data.event);
      await qc.invalidateQueries({ queryKey: EVENT_KEYS.all });
    },
  });
}

export type RsvpInput =
  | { status: 'going' | 'interested'; plusOne?: { userId: string } | { guest: true } | null }
  | { status: 'cancel' }
  | { status: 'claim' };

export function useRsvp(id: string) {
  const { client } = useApi();
  return useEventMutation(async (input: RsvpInput) => {
    if (input.status === 'cancel') {
      await client.request(`/v1/events/${id}/rsvp`, Empty, { method: 'DELETE' });
      return null;
    }
    if (input.status === 'claim')
      return client.request(`/v1/events/${id}/waitlist/claim`, RsvpResult, {
        method: 'POST',
        idempotencyKey: idem('claim'),
      });
    return client.request(`/v1/events/${id}/rsvp`, RsvpResult, {
      method: 'PUT',
      body: { status: input.status, plusOne: input.plusOne ?? null },
      idempotencyKey: idem('rsvp'),
    });
  });
}

/** Pass one key per form so a retried submit returns the same plan instead of creating a second one. */
export function useCreateEvent(idempotencyKey?: string) {
  const { client } = useApi();
  return useEventMutation((body: CreateEventBody) =>
    client.request('/v1/events', EventDetail, {
      method: 'POST',
      body,
      idempotencyKey: idempotencyKey ?? idem('plot'),
    }),
  );
}

export function useUpdateEvent(id: string) {
  const { client } = useApi();
  return useEventMutation(
    (body: UpdateEventBody) =>
      client.request(`/v1/events/${id}`, EventDetail, { method: 'PATCH', body }),
    ['discover'],
  );
}

export function useCancelEvent(id: string) {
  const { client } = useApi();
  return useEventMutation((reason: string) =>
    client.request(`/v1/events/${id}/cancel`, EventDetail, {
      method: 'POST',
      body: { reason },
      idempotencyKey: idem('cancel'),
    }),
  );
}

export function useInvite(id: string) {
  const { client } = useApi();
  return useEventMutation((userIds: string[]) =>
    client.request(`/v1/events/${id}/invites`, InviteUsersResult, {
      method: 'POST',
      body: { userIds },
    }),
  );
}

/** Private plans (D-179): ask the host to join, or take the request back before they answer. */
export function useJoinRequest(id: string) {
  const { client } = useApi();
  return useEventMutation(async (action: 'ask' | 'withdraw') => {
    if (action === 'withdraw') {
      await client.request(`/v1/events/${id}/join-request`, Empty, { method: 'DELETE' });
      return null;
    }
    return client.request(`/v1/events/${id}/join-request`, MyJoinRequest, { method: 'POST' });
  });
}

/** Hosts: people waiting for an answer, oldest first. */
export function useJoinRequests(id: string) {
  const { client } = useApi();
  return useInfiniteQuery({
    queryKey: EVENT_KEYS.joinRequests(id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.request(
        `/v1/events/${id}/join-requests${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
        JoinRequestList,
        { signal },
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Hosts: let someone in, or not. */
export function useDecideJoinRequest(id: string) {
  const { client } = useApi();
  return useEventMutation(async (input: { userId: string; approve: boolean }) => {
    await client.request(
      `/v1/events/${id}/join-requests/${input.userId}/${input.approve ? 'approve' : 'decline'}`,
      Empty,
      { method: 'POST' },
    );
    return null;
  });
}

export function useInviteLink(id: string) {
  const { client } = useApi();
  return useMutation({
    mutationFn: () =>
      client.request(`/v1/events/${id}/invite-links`, InviteLink, { method: 'POST' }),
  });
}

export function useHosts(id: string) {
  const { client } = useApi();
  return useEventMutation(
    async (
      input:
        | { action: 'add'; userId: string; role: Exclude<HostRole, 'host'> }
        | { action: 'remove'; userId: string },
    ) => {
      if (input.action === 'add')
        return client.request(`/v1/events/${id}/hosts`, EventDetail, {
          method: 'POST',
          body: { userId: input.userId, role: input.role },
        });
      await client.request(`/v1/events/${id}/hosts/${input.userId}`, Empty, { method: 'DELETE' });
      return null;
    },
  );
}

export function useCheckIn(id: string) {
  const { client } = useApi();
  return useEventMutation((body: { qr: string } | { code: string } | { point: GeoPoint }) =>
    client.request(`/v1/events/${id}/check-in`, CheckInResult, { method: 'POST', body }),
  );
}

export function useClaimPlusOne() {
  const { client } = useApi();
  return useEventMutation((token: string) =>
    client.request('/v1/plus-ones/claim', ClaimPlusOneResult, {
      method: 'POST',
      body: { token },
      idempotencyKey: idem('plus-one'),
    }),
  );
}

// ---------- venues (F-EVT-02) ----------

/** Typing pauses this long before a search goes out (D-203). */
export const PLACE_SEARCH_DEBOUNCE_MS = 250;

/** Searches once typing settles; the last results stay up while the next search runs (no flicker). */
export function useVenueSearch(query: string, near: GeoPoint, sessionToken: string) {
  const { client } = useApi();
  const q = useDebouncedValue(query.trim(), PLACE_SEARCH_DEBOUNCE_MS);
  return useQuery({
    queryKey: ['venues', 'search', q, near.lat, near.lng],
    enabled: q.length >= 2,
    queryFn: ({ signal }) =>
      client.request(
        `/v1/venues/search?q=${encodeURIComponent(q)}&lat=${near.lat}&lng=${near.lng}&session=${encodeURIComponent(sessionToken)}`,
        VenueSearchResponse,
        { signal },
      ),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

/** "Drop a pin" (D-203): a suggested address for the spot and whether TouchGrass serves it. */
export function useReverseGeocode(point: GeoPoint | null) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['venues', 'reverse-geocode', point?.lat, point?.lng],
    enabled: point !== null,
    queryFn: ({ signal }) =>
      client.request(
        `/v1/venues/reverse-geocode?lat=${String(point?.lat)}&lng=${String(point?.lng)}`,
        ReverseGeocodeResponse,
        { signal },
      ),
    staleTime: 10 * 60_000,
  });
}

export function useVenueFromPlace() {
  const { client } = useApi();
  return useMutation({
    mutationFn: (input: { placeId: string; sessionToken: string }) =>
      client.request('/v1/venues/from-place', Venue, { method: 'POST', body: input }),
  });
}

export function useSavedVenues() {
  const { client } = useApi();
  return useQuery({
    queryKey: EVENT_KEYS.savedVenues,
    queryFn: ({ signal }) => client.request('/v1/venues/saved', VenueList, { signal }),
  });
}

export function useSaveVenue() {
  const { client } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { venueId: string; saved: boolean }) =>
      client.request(`/v1/venues/saved/${input.venueId}`, Empty, {
        method: input.saved ? 'PUT' : 'DELETE',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: EVENT_KEYS.savedVenues }),
  });
}
