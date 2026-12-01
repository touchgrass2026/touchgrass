import type { CalendarFeed, EventDetail, Feed, FeedItem, MapResponse } from '@touchgrass/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RemindersHandlers } from '../src/modules/reminders/reminders.handlers.js';
import { ActivityHandlers } from '../src/modules/social/activity/activity.handlers.js';
import { EventActivityHandlers } from '../src/modules/events/event-activity.handlers.js';
import { DomainEventBus } from '../src/worker/domain-event-bus.js';
import { detail, idem, outboxFor, plot, rsvp, SPOT, verifiedMember } from './event-helpers.js';
import {
  bearer,
  befriend,
  createHarness,
  fromIp,
  type Harness,
  member,
  type Member,
} from './harness.js';

/**
 * Who sees and joins invite-only, women-only and men-only plans (D-230), on every surface a plan reaches:
 * Explore, the map, search, squad activity, notifications, the plan screen and its deep links, the share page,
 * comments, chat, calendars and every way of getting a seat.
 */
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const H = 3_600_000;
const uniqueTitle = (prefix: string) => `${prefix} ${Math.random().toString(36).slice(2, 8)}`;
const get = (m: Member, path: string, query: Record<string, string | number> = {}) =>
  request(h.http)
    .get(path)
    .query(query)
    .set(...bearer(m.token));
const post = (m: Member, path: string, body: object = {}) =>
  request(h.http)
    .post(path)
    .set(...bearer(m.token))
    .set(...idem())
    .send(body);
const patch = (m: Member, path: string, body: object) =>
  request(h.http)
    .patch(path)
    .set(...bearer(m.token))
    .send(body);

async function feedIds(m: Member): Promise<FeedItem[]> {
  const out: FeedItem[] = [];
  let cursor: string | null = null;
  do {
    const res = await get(m, '/v1/discover/feed', {
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusKm: 3,
      limit: 30,
      ...(cursor ? { cursor } : {}),
    }).expect(200);
    const page = res.body as Feed;
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}
async function mapIds(m: Member): Promise<string[]> {
  const d = 0.05;
  const res = await get(m, '/v1/discover/map', {
    bbox: `${String(SPOT.lng - d)},${String(SPOT.lat - d)},${String(SPOT.lng + d)},${String(SPOT.lat + d)}`,
    zoom: 17,
  }).expect(200);
  return (res.body as MapResponse).pins.map((p) => p.id);
}
async function searchIds(m: Member, q: string): Promise<string[]> {
  const res = await get(m, '/v1/discover/search', { q }).expect(200);
  return (res.body.events as { id: string }[]).map((e) => e.id);
}
async function activityObjects(m: Member): Promise<string[]> {
  const res = await get(m, '/v1/activity').expect(200);
  return (res.body.items as { object: { id: string } | null }[]).flatMap((i) =>
    i.object ? [i.object.id] : [],
  );
}
async function calendarText(m: Member): Promise<string> {
  const feed = (await get(m, '/v1/me/calendar').expect(200)).body as CalendarFeed;
  return (
    await request(h.http)
      .get(new URL(feed.url).pathname)
      .set(...fromIp())
      .expect(200)
  ).text;
}
async function inboxTexts(m: Member): Promise<string> {
  return JSON.stringify((await get(m, '/v1/notifications', { limit: 50 }).expect(200)).body);
}

/** Runs the worker's handlers that fan a plan out (squad activity, notifications) over its outbox rows. */
async function fanOut(eventId: string): Promise<void> {
  const { rows } = await h.pool.query<{
    id: string;
    aggregate_type: string;
    aggregate_id: string;
    event_type: string;
    payload: Record<string, unknown>;
    created_at: Date;
  }>('SELECT * FROM outbox_events WHERE aggregate_id = $1 ORDER BY created_at', [eventId]);
  const bus = new DomainEventBus();
  h.app.get(ActivityHandlers).registerOn(bus);
  h.app.get(EventActivityHandlers).registerOn(bus);
  h.app.get(RemindersHandlers).registerOn(bus);
  for (const r of rows)
    await bus.dispatch({
      eventId: r.id,
      aggregateType: r.aggregate_type,
      aggregateId: r.aggregate_id,
      type: r.event_type,
      payload: r.payload,
      occurredAt: r.created_at.toISOString(),
    });
}

/** Everything someone who may not see the plan must get "not found" (or nothing) from. */
async function expectHidden(m: Member, e: EventDetail, title: string): Promise<void> {
  await detail(h, m, e.id).expect(404);
  await get(m, `/v1/events/by-slug/${e.slug}`).expect(404);
  expect((await feedIds(m)).map((i) => i.id)).not.toContain(e.id);
  expect(await mapIds(m)).not.toContain(e.id);
  expect(await searchIds(m, title)).not.toContain(e.id);
  expect(await activityObjects(m)).not.toContain(e.id);
  expect(await inboxTexts(m)).not.toContain(title);
  expect(await calendarText(m)).not.toContain(title);
  await get(m, `/v1/events/${e.id}/calendar.ics`).expect(404);
  await get(m, `/v1/events/${e.id}/comments`).expect(404);
  await post(m, `/v1/events/${e.id}/comments`, { body: 'Can I come?' }).expect(404);
  expect((await get(m, `/v1/events/${e.id}/chat`)).status).toBe(404);
  await get(m, `/v1/events/${e.id}/attendees`).expect(404);
  // The share page and its link preview show a teaser only: no title, no place.
  const share = await request(h.http)
    .get(`/v1/public/events/${e.slug}`)
    .set(...fromIp())
    .expect(200);
  expect(share.body.access).toBe('teaser');
  expect(JSON.stringify(share.body)).not.toContain(title);
  // No way in: pull up, maybe, the waitlist, a join request or a +1.
  await rsvp(h, m, e.id).expect(404);
  await rsvp(h, m, e.id, { status: 'interested' }).expect(404);
  await rsvp(h, m, e.id, { status: 'going', plusOne: { guest: true } }).expect(404);
  await post(m, `/v1/events/${e.id}/join-request`).expect(404);
  await post(m, `/v1/events/${e.id}/waitlist/claim`).expect(404);
  await post(m, `/v1/events/${e.id}/invite-links`).expect(404);
}

describe('invite-only plans (D-230)', () => {
  it('stay hidden from strangers, the host’s squad and friends of friends on every surface', async () => {
    const host = await verifiedMember(h);
    const squad = await member(h);
    const fof = await member(h);
    const stranger = await member(h);
    const guest = await member(h);
    await befriend(h, host, squad);
    await befriend(h, squad, fof);
    await befriend(h, host, guest);
    // A squad member of the squad member, so a "pulling up" from someone invited could reach them.
    await befriend(h, guest, fof);

    const title = uniqueTitle('Secret supper');
    const secret = await plot(h, host, {
      title,
      visibility: 'invite_only',
      allowPlusOnes: true,
      startsAt: new Date(Date.now() + 30 * H).toISOString(),
      endsAt: new Date(Date.now() + 32 * H).toISOString(),
    });
    await post(host, `/v1/events/${secret.id}/invites`, { userIds: [guest.id] }).expect(200);
    await rsvp(h, guest, secret.id).expect(200);
    await fanOut(secret.id);

    for (const m of [stranger, squad, fof]) await expectHidden(m, secret, title);
    // The invited guest sees and holds it; a +1 they bring is the only other way in.
    await detail(h, guest, secret.id).expect(200);
    expect(await activityObjects(squad)).not.toContain(secret.id);
  });

  it('a plan switched to invite-only keeps who is going, drops everyone else and closes old links', async () => {
    const host = await verifiedMember(h);
    const squad = await member(h);
    const fof = await member(h);
    const stranger = await member(h);
    const goer = await member(h);
    const cohost = await member(h);
    const latecomer = await member(h);
    await befriend(h, host, squad);
    await befriend(h, squad, fof);
    await befriend(h, host, cohost);

    const title = uniqueTitle('Rooftop jam');
    const e = await plot(h, host, {
      title,
      capacity: 4,
      startsAt: new Date(Date.now() + 30 * H).toISOString(),
      endsAt: new Date(Date.now() + 32 * H).toISOString(),
    });
    // While it is public: someone pulls up and makes a share link, a stranger says maybe, a co-host joins
    // and makes a link too, and the squad member lands on the waitlist once it is full.
    await rsvp(h, goer, e.id).expect(200);
    const goerLink = (await post(goer, `/v1/events/${e.id}/invite-links`).expect(201)).body
      .url as string;
    await rsvp(h, stranger, e.id, { status: 'interested' }).expect(200);
    await post(host, `/v1/events/${e.id}/hosts`, { userId: cohost.id, role: 'co_host' }).expect(
      200,
    );
    const cohostLink = (await post(cohost, `/v1/events/${e.id}/invite-links`).expect(201)).body
      .url as string;
    await rsvp(h, fof, e.id).expect(200);
    expect((await rsvp(h, squad, e.id).expect(200)).body.status).toBe('waitlisted');
    await fanOut(e.id);
    // Before the switch everyone sees it.
    expect((await feedIds(squad)).map((i) => i.id)).toContain(e.id);

    // The host switches it to invite-only (with the co-host still on), as in the owner's report.
    const edited = (
      await patch(host, `/v1/events/${e.id}`, { visibility: 'invite_only' }).expect(200)
    ).body as EventDetail;
    expect(edited.visibility).toBe('invite_only');
    const [changed] = await outboxFor(h, e.id, 'event.visibility_changed');
    expect(changed).toMatchObject({ eventId: e.id, from: 'public', to: 'invite_only' });
    expect((changed?.dropped as string[]).sort()).toEqual([squad.id, stranger.id].sort());
    await fanOut(e.id);

    // The stranger's "maybe" and the squad member's waitlist place no longer let them in.
    for (const m of [stranger, squad]) await expectHidden(m, e, title);
    const { rows } = await h.pool.query<{ user_id: string; status: string }>(
      'SELECT user_id, status FROM rsvps WHERE event_id = $1 AND user_id = ANY($2)',
      [e.id, [stranger.id, squad.id]],
    );
    expect(rows.map((r) => r.status)).toEqual(['cancelled', 'cancelled']);

    // People already going keep their seat and see the plan, but cannot invite more people.
    const asFof = await detail(h, fof, e.id).expect(200);
    expect(asFof.body.viewer.rsvp).toBe('going');
    await detail(h, goer, e.id).expect(200);
    await post(goer, `/v1/events/${e.id}/invite-links`).expect(403);
    // The share link the goer made while it was public stops working.
    const goerToken = new URL(goerLink).searchParams.get('i') ?? '';
    await get(latecomer, `/v1/events/by-slug/${e.slug}`, { i: goerToken }).expect(404);
    await rsvp(h, latecomer, e.id).expect(404);

    // A co-host who is removed keeps the seat but loses host rights and the links they made; they never
    // count as invited.
    await request(h.http)
      .delete(`/v1/events/${e.id}/hosts/${cohost.id}`)
      .set(...bearer(host.token))
      .expect(204);
    const asCohost = await detail(h, cohost, e.id).expect(200);
    expect(asCohost.body.viewer).toMatchObject({ isHost: false, rsvp: 'going', invitedBy: null });
    await patch(cohost, `/v1/events/${e.id}`, { title: 'Hijack' }).expect(403);
    await post(cohost, `/v1/events/${e.id}/invite-links`).expect(403);
    const cohostToken = new URL(cohostLink).searchParams.get('i') ?? '';
    await get(latecomer, `/v1/events/by-slug/${e.slug}`, { i: cohostToken }).expect(404);
    const invitedRows = await h.pool.query(
      'SELECT 1 FROM event_invites WHERE event_id = $1 AND invitee_user_id = $2',
      [e.id, cohost.id],
    );
    expect(invitedRows.rowCount).toBe(0);
    // Once they drop out, the plan is gone for them too.
    await request(h.http)
      .delete(`/v1/events/${e.id}/rsvp`)
      .set(...bearer(cohost.token))
      .expect(204);
    await detail(h, cohost, e.id).expect(404);

    // The host's own link still brings people in.
    const hostLink = (await post(host, `/v1/events/${e.id}/invite-links`).expect(201)).body
      .url as string;
    const hostToken = new URL(hostLink).searchParams.get('i') ?? '';
    await get(latecomer, `/v1/events/by-slug/${e.slug}`, { i: hostToken }).expect(200);
    await rsvp(h, latecomer, e.id).expect(200);
  });
});

describe('women-only and men-only plans (D-230)', () => {
  it('show to everyone everywhere; only verified members of that gender get a seat', async () => {
    const host = await verifiedMember(h, { gender: 'man' });
    const man = await verifiedMember(h, { gender: 'man' });
    const unverifiedMan = await member(h, { gender: 'man' });
    const woman = await verifiedMember(h, { gender: 'woman' });
    await befriend(h, man, woman);
    await befriend(h, host, woman);
    const title = uniqueTitle('Mens circle');
    const e = await plot(h, host, {
      title,
      visibility: 'men_only',
      capacity: 2,
      allowPlusOnes: true,
      startsAt: new Date(Date.now() + 30 * H).toISOString(),
      endsAt: new Date(Date.now() + 32 * H).toISOString(),
    });

    for (const m of [woman, unverifiedMan]) {
      const item = (await feedIds(m)).find((i) => i.id === e.id);
      expect(item?.visibility).toBe('men_only');
      expect(await mapIds(m)).toContain(e.id);
      expect(await searchIds(m, title)).toContain(e.id);
      await get(m, `/v1/events/by-slug/${e.slug}`).expect(200);
      await get(m, `/v1/events/${e.id}/comments`).expect(200);
    }
    const share = await request(h.http)
      .get(`/v1/public/events/${e.slug}`)
      .set(...fromIp())
      .expect(200);
    expect(share.body).toMatchObject({ access: 'full', title, onlyFor: 'man' });

    const asWoman = (await detail(h, woman, e.id).expect(200)).body as EventDetail;
    expect(asWoman.viewer).toMatchObject({ canRsvp: false, blockedReason: 'MEN_ONLY' });
    // The exact spot stays with the people going (D-227).
    expect(asWoman.location.kind).toBe('approximate');
    const asUnverified = (await detail(h, unverifiedMan, e.id).expect(200)).body as EventDetail;
    expect(asUnverified.viewer).toMatchObject({
      canRsvp: false,
      blockedReason: 'VERIFICATION_REQUIRED',
    });

    // Pull up, maybe, a +1, co-hosting and comments are refused to anyone the plan is not for.
    const refused = await rsvp(h, woman, e.id).expect(403);
    expect(refused.body.error.details).toEqual({ reason: 'MEN_ONLY' });
    await rsvp(h, woman, e.id, { status: 'interested' }).expect(403);
    expect((await rsvp(h, unverifiedMan, e.id)).body.error.code).toBe('VERIFICATION_REQUIRED');
    await post(woman, `/v1/events/${e.id}/comments`, { body: 'Hi' }).expect(403);
    expect((await get(woman, `/v1/events/${e.id}/comments`).expect(200)).body.canComment).toBe(
      false,
    );
    await post(host, `/v1/events/${e.id}/hosts`, { userId: woman.id, role: 'co_host' }).expect(403);
    const plusOne = await rsvp(h, man, e.id, {
      status: 'going',
      plusOne: { userId: woman.id },
    }).expect(403);
    expect(plusOne.body.error.details).toEqual({ reason: 'PLUS_ONE_INELIGIBLE' });
    await rsvp(h, man, e.id, { status: 'going', plusOne: { guest: true } }).expect(403);
    // Join requests are for private plans only.
    expect((await post(woman, `/v1/events/${e.id}/join-request`)).status).toBe(403);
    // Who is going stays with the people the plan is for.
    await rsvp(h, man, e.id).expect(200);
    const attendees = await get(woman, `/v1/events/${e.id}/attendees`).expect(200);
    expect(attendees.body.items).toEqual([]);
    expect((await detail(h, woman, e.id)).body.friendsGoing.total).toBe(0);
    // Full now: the waitlist is refused too.
    await rsvp(h, woman, e.id).expect(403);
    await post(man, `/v1/events/${e.id}/comments`, { body: 'See you there' }).expect(201);
  });
});
