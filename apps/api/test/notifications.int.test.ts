import type {
  CalendarFeed,
  CrewDetail,
  NotificationPage,
  PublicCrewView,
  PublicProfileView,
  QuietHours,
  WeekendPicks,
} from '@touchgrass/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakePushSender } from '../src/adapters/push/fake.push.js';
import { AccountService } from '../src/modules/account/account.service.js';
import { toAnalytics } from '../src/modules/analytics/analytics.service.js';
import {
  HELD_MAX_AGE_MS,
  HELD_RETRY_MS,
  NotificationsService,
  PUSH_CAP_PER_HOUR,
} from '../src/modules/notifications/notifications.service.js';
import { RemindersHandlers } from '../src/modules/reminders/reminders.handlers.js';
import { RemindersService } from '../src/modules/reminders/reminders.service.js';
import { SquadSignalsService } from '../src/modules/reminders/squad-signals.service.js';
import { WeekendDigestService } from '../src/modules/reminders/weekend-digest.service.js';
import { DomainEventBus } from '../src/worker/domain-event-bus.js';
import { idem, PLACE, plot, rsvp, shiftEvent, verifiedMember } from './event-helpers.js';
import {
  befriend,
  bearer,
  cityAndHood,
  createHarness,
  fromIp,
  type Harness,
  interestIds,
  member,
  type Member,
} from './harness.js';

let h: Harness;
const push = new FakePushSender();
const H = 3_600_000;
const MIN = 60_000;

beforeAll(async () => {
  h = await createHarness({ push });
});
afterAll(async () => {
  await h.close();
});

const api = (m: Member) => ({
  get: (path: string) =>
    request(h.http)
      .get(path)
      .set(...bearer(m.token)),
  post: (path: string, body?: object) =>
    request(h.http)
      .post(path)
      .set(...bearer(m.token))
      .set(...idem())
      .send(body ?? {}),
  put: (path: string, body: object) =>
    request(h.http)
      .put(path)
      .set(...bearer(m.token))
      .send(body),
  patch: (path: string, body: object) =>
    request(h.http)
      .patch(path)
      .set(...bearer(m.token))
      .send(body),
});

let tokenSeq = 0;
async function withDevice(m: Member): Promise<string> {
  tokenSeq += 1;
  const token = `ExponentPushToken[n${String(tokenSeq)}-${m.id.slice(0, 8)}]`;
  await api(m).post('/v1/me/devices', { expoPushToken: token, platform: 'android' }).expect(204);
  return token;
}
const pushesTo = (token: string, since = 0) => push.sent.slice(since).filter((p) => p.to === token);
const quietOff = (m: Member) =>
  api(m)
    .put('/v1/me/settings/quiet-hours', { enabled: false, start: '22:00', end: '08:00' })
    .expect(200);
const inbox = async (m: Member): Promise<NotificationPage> =>
  (await api(m).get('/v1/notifications?limit=50').expect(200)).body as NotificationPage;

/** Replays outbox rows of these types for an aggregate through the reminder/notification handlers. */
async function drain(types: string[], aggregateId: string): Promise<void> {
  const { rows } = await h.pool.query<{
    id: string;
    aggregate_type: string;
    aggregate_id: string;
    event_type: string;
    payload: Record<string, unknown>;
    created_at: Date;
  }>(
    'SELECT * FROM outbox_events WHERE aggregate_id = $1 AND event_type = ANY($2) ORDER BY created_at',
    [aggregateId, types],
  );
  const bus = new DomainEventBus();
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

/** Current minute of the day in IST. */
function istMinute(at: Date): number {
  const ist = new Date(at.getTime() + 330 * MIN);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}
const clock = (m: number): string => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

// ---------- F-NOT-01 ----------

describe('notification engine (F-NOT-01)', () => {
  it('writes an inbox item and pushes it with a deep link; the inbox reads in your language', async () => {
    const a = await member(h);
    await quietOff(a);
    const token = await withDevice(a);
    const before = push.sent.length;
    const res = await h.app.get(NotificationsService).notify([a.id], 'event_host_added', {
      title: 'Sunday run',
      eventId: '01890a5d-ac96-774b-bcce-b302099a8057',
      when: { at: '2026-11-08T00:30:00.000Z' },
    });
    expect(res).toEqual({ inbox: 1, pushed: 1, deferred: 0 });
    const [sent] = pushesTo(token, before);
    expect(sent).toMatchObject({
      title: "You're co-hosting Sunday run",
      body: 'Sun, 8 Nov, 6:00 am',
      data: { url: 'touchgrass://events/01890a5d-ac96-774b-bcce-b302099a8057' },
      channelId: 'event_updates',
    });
    const page = await inbox(a);
    expect(page.unread).toBe(1);
    expect(page.items[0]).toMatchObject({
      id: sent?.data?.notificationId,
      kind: 'event_host_added',
      title: "You're co-hosting Sunday run",
      read: false,
    });

    await api(a)
      .put('/v1/me/settings/language', { language: 'te' })
      .expect((r) => {
        expect([200, 204]).toContain(r.status);
      });
    const te = await inbox(a);
    expect(te.items[0]?.title).toBe('నువ్వు Sunday runకి కో-హోస్ట్');

    expect(
      (
        await api(a)
          .post('/v1/notifications/read', { ids: [te.items[0]?.id] })
          .expect(200)
      ).body,
    ).toEqual({
      unread: 0,
    });
    await api(a).post('/v1/notifications/read', {}).expect(400);
    expect((await api(a).get('/v1/notifications/unread').expect(200)).body).toEqual({ unread: 0 });
  });

  it('honours per-category choices: no inbox item when in-app is off, no push when push is off', async () => {
    const a = await member(h);
    await quietOff(a);
    const token = await withDevice(a);
    await api(a)
      .put('/v1/me/settings/notifications', {
        items: [{ category: 'event_updates', push: false, inApp: false }],
      })
      .expect(200);
    const before = push.sent.length;
    const res = await h.app
      .get(NotificationsService)
      .notify([a.id], 'event_cancelled', { title: 'Board games', eventId: a.id });
    expect(res).toEqual({ inbox: 0, pushed: 0, deferred: 0 });
    expect(pushesTo(token, before)).toHaveLength(0);
    expect((await inbox(a)).items).toHaveLength(0);
  });

  it('quiet hours hold non-urgent pushes until they end; urgent ones go straight through', async () => {
    const a = await member(h);
    const token = await withDevice(a);
    const now = new Date();
    const m = istMinute(now);
    const quiet = (
      await api(a)
        .put('/v1/me/settings/quiet-hours', {
          enabled: true,
          start: clock(m - 30),
          end: clock(m + 30),
        })
        .expect(200)
    ).body as QuietHours;
    expect(quiet).toEqual({ enabled: true, start: clock(m - 30), end: clock(m + 30) });
    await api(a)
      .put('/v1/me/settings/quiet-hours', { enabled: true, start: '9pm', end: '07:00' })
      .expect(400);

    const n = h.app.get(NotificationsService);
    const before = push.sent.length;
    expect(
      await n.notify(
        [a.id],
        'event_invited',
        { name: 'Kiran', title: 'Biryani crawl', eventId: a.id },
        { now },
      ),
    ).toMatchObject({ pushed: 0, deferred: 1, inbox: 1 });
    expect(
      await n.notify(
        [a.id],
        'waitlist_offer',
        { title: 'Biryani crawl', eventId: a.id, until: { at: now.toISOString() } },
        { now },
      ),
    ).toMatchObject({ pushed: 1, deferred: 0 });
    expect(pushesTo(token, before).map((p) => p.title)).toEqual([
      'A spot opened up at Biryani crawl',
    ]);

    await n.flushPending(new Date(now.getTime() + 5 * MIN));
    expect(pushesTo(token, before)).toHaveLength(1);
    const { rows } = await h.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM pending_pushes WHERE user_id = $1',
      [a.id],
    );
    expect(rows[0]?.n).toBe(1);
    await n.flushPending(new Date(now.getTime() + 31 * MIN));
    expect(pushesTo(token, before).map((p) => p.title)).toEqual([
      'A spot opened up at Biryani crawl',
      'Kiran invited you to Biryani crawl',
    ]);
  });

  it('low-priority pushes are batched; several become one digest, repeats of one thing collapse', async () => {
    const a = await member(h);
    await quietOff(a);
    const token = await withDevice(a);
    const n = h.app.get(NotificationsService);
    const now = new Date();
    const before = push.sent.length;
    await n.notify([a.id], 'free_now', { name: 'Kiran' }, { now, collapseKey: 'free-k' });
    await n.notify([a.id], 'free_now', { name: 'Kiran' }, { now, collapseKey: 'free-k' });
    expect(pushesTo(token, before)).toHaveLength(0);
    await n.flushPending(new Date(now.getTime() + 11 * MIN));
    expect(pushesTo(token, before).map((p) => p.title)).toEqual(['Kiran is free now']);

    const mark = push.sent.length;
    await n.notify([a.id], 'free_now', { name: 'Kiran' }, { now });
    await n.notify([a.id], 'friend_requested', { name: 'Meera' }, { now });
    await n.flushPending(new Date(now.getTime() + 11 * MIN));
    const digest = pushesTo(token, mark);
    expect(digest).toHaveLength(1);
    expect(digest[0]).toMatchObject({
      title: '2 new updates',
      body: 'Kiran is free now and more',
      data: { url: 'touchgrass://notifications' },
    });
    expect((await inbox(a)).items).toHaveLength(4);
  });

  it('caps non-urgent pushes per person per hour; the rest become one digest, urgent ones still go', async () => {
    const [a, b] = [await member(h), await member(h)];
    await quietOff(a);
    await quietOff(b);
    const [tokenA, tokenB] = [await withDevice(a), await withDevice(b)];
    const n = h.app.get(NotificationsService);
    const now = new Date();
    const before = push.sent.length;
    const results = [];
    for (let i = 0; i < PUSH_CAP_PER_HOUR + 3; i += 1)
      results.push(
        await n.notify(
          [a.id],
          'event_invited',
          { name: `Host ${String(i)}`, title: 'Chai walk', eventId: a.id },
          { now },
        ),
      );
    expect(results.filter((r) => r.pushed === 1)).toHaveLength(PUSH_CAP_PER_HOUR);
    expect(results.slice(PUSH_CAP_PER_HOUR).every((r) => r.deferred === 1)).toBe(true);
    expect(pushesTo(tokenA, before)).toHaveLength(PUSH_CAP_PER_HOUR);
    // The cap is per person: someone else is unaffected.
    expect(
      await n.notify(
        [b.id],
        'event_invited',
        { name: 'Host', title: 'Chai walk', eventId: b.id },
        { now },
      ),
    ).toMatchObject({ pushed: 1, deferred: 0 });
    expect(pushesTo(tokenB, before)).toHaveLength(1);
    // Urgent kinds are never capped.
    expect(
      await n.notify(
        [a.id],
        'waitlist_offer',
        { title: 'Chai walk', eventId: a.id, until: { at: now.toISOString() } },
        { now },
      ),
    ).toMatchObject({ pushed: 1, deferred: 0 });
    const mark = push.sent.length;
    await n.flushPending(new Date(now.getTime() + 11 * MIN));
    const digest = pushesTo(tokenA, mark);
    expect(digest).toHaveLength(1);
    expect(digest[0]).toMatchObject({ title: '3 new updates' });
    // Every item still reaches the inbox.
    expect((await inbox(a)).items).toHaveLength(PUSH_CAP_PER_HOUR + 4);
  });

  it('held pushes survive a push-service outage and are retried, but not forever', async () => {
    const a = await member(h);
    await quietOff(a);
    const token = await withDevice(a);
    const n = h.app.get(NotificationsService);
    const now = new Date();
    await n.notify([a.id], 'free_now', { name: 'Kiran' }, { now });
    const held = async (): Promise<Date[]> =>
      (
        await h.pool.query<{ deliver_after: Date }>(
          'SELECT deliver_after FROM pending_pushes WHERE user_id = $1',
          [a.id],
        )
      ).rows.map((r) => r.deliver_after);
    const down = vi.spyOn(push, 'send').mockRejectedValue(new Error('expo down'));
    try {
      const t1 = new Date(now.getTime() + 11 * MIN);
      expect(await n.flushPending(t1)).toBe(0);
      expect((await held()).map((d) => d.getTime())).toEqual([t1.getTime() + HELD_RETRY_MS]);
      // Still failing a day later: the push is dropped (the inbox item stays).
      expect(await n.flushPending(new Date(now.getTime() + HELD_MAX_AGE_MS + MIN))).toBe(0);
      expect(await held()).toEqual([]);
    } finally {
      down.mockRestore();
    }
    expect((await inbox(a)).items).toHaveLength(1);

    await n.notify([a.id], 'free_now', { name: 'Meera' }, { now });
    vi.spyOn(push, 'send').mockRejectedValueOnce(new Error('blip'));
    const before = push.sent.length;
    await n.flushPending(new Date(now.getTime() + 11 * MIN));
    expect(pushesTo(token, before)).toHaveLength(0);
    await n.flushPending(new Date(now.getTime() + 11 * MIN + HELD_RETRY_MS));
    expect(pushesTo(token, before).map((p) => p.title)).toEqual(['Meera is free now']);
  });
});

// ---------- F-NOT-02 + F-EVT-16 ----------

describe('reminders and activity notifications (F-NOT-02, F-EVT-16)', () => {
  it('squad requests and acceptances notify the other person', async () => {
    const [a, b] = [await member(h), await member(h)];
    await befriend(h, a, b);
    await drain(['friendship.requested', 'friendship.accepted'], a.id);
    await drain(['friendship.requested', 'friendship.accepted'], b.id);
    expect((await inbox(b)).items.map((i) => i.kind)).toContain('friend_requested');
    const accepted = (await inbox(a)).items.find((i) => i.kind === 'friend_accepted');
    expect(accepted).toMatchObject({
      title: 'Test Person is in your squad now',
      url: `touchgrass://users/${b.id}`,
    });
  });

  it('plan edits and cancellations reach everyone with a seat, never the person who made them', async () => {
    const host = await verifiedMember(h);
    const b = await member(h);
    const event = await plot(h, host);
    await rsvp(h, b, event.id).expect(200);
    await api(host)
      .patch(`/v1/events/${event.id}`, {
        startsAt: new Date(Date.now() + 4 * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 4 * 86_400_000 + 2 * H).toISOString(),
      })
      .expect(200);
    await drain(['event.updated'], event.id);
    expect((await inbox(b)).items.map((i) => i.kind)).toContain('event_updated');
    await api(host).post(`/v1/events/${event.id}/cancel`, { reason: 'Rain' }).expect(200);
    await drain(['event.cancelled'], event.id);
    const cancelled = (await inbox(b)).items.find((i) => i.kind === 'event_cancelled');
    expect(cancelled).toMatchObject({
      title: 'Sunset frisbee is cancelled',
      url: `touchgrass://events/${event.id}`,
    });
    expect(
      (await inbox(host)).items.some(
        (i) => i.kind === 'event_cancelled' || i.kind === 'event_updated',
      ),
    ).toBe(false);
  });

  it('day and two-hour reminders go once each; mystery reveals and the after-plan ask follow', async () => {
    const host = await verifiedMember(h);
    const b = await member(h);
    const event = await plot(h, host, { mystery: true, mysteryRevealMinutesBefore: 120 });
    await rsvp(h, b, event.id).expect(200);
    const r = h.app.get(RemindersService);
    await shiftEvent(h, event.id, 5 * H);
    expect(await r.remindPlans()).toBeGreaterThanOrEqual(2);
    expect(await r.remindPlans()).toBe(0);
    const day = (await inbox(b)).items.find((i) => i.kind === 'reminder_day');
    expect(day?.title).toBe('Sunset frisbee is coming up');
    expect(day?.body).toMatch(/^Starts .+\. The group chat is now open\.$/);

    await shiftEvent(h, event.id, 90 * MIN);
    await r.remindPlans();
    // The spot was revealed 2 h before, so the two-hour reminder names it (D-211); once only.
    await r.remindPlans();
    const soon = (await inbox(b)).items.filter((i) => i.kind.startsWith('reminder_soon'));
    expect(soon).toHaveLength(1);
    expect(soon[0]?.kind).toBe('reminder_soon_place');
    expect(await r.announceReveals()).toBeGreaterThanOrEqual(2);
    expect(await r.announceReveals()).toBe(0);
    const revealed = (await inbox(b)).items.find((i) => i.kind === 'mystery_revealed');
    expect(JSON.stringify(revealed)).not.toContain('Secret Garden');

    await h.pool.query(
      "UPDATE rsvps SET status = 'checked_in', checked_in_at = now() WHERE event_id = $1 AND user_id = $2",
      [event.id, b.id],
    );
    expect(await r.askFeedback(event.id)).toBe(1);
    expect(await r.askFeedback(event.id)).toBe(0);
    expect((await inbox(b)).items.find((i) => i.kind === 'feedback_ask')).toMatchObject({
      url: `touchgrass://after/${event.id}`,
    });
    expect(await r.prune(new Date(Date.now() + 31 * 86_400_000))).toBeGreaterThanOrEqual(4);
  });

  it('the two-hour reminder names the place and opens directions, never before a mystery reveal (D-211)', async () => {
    const host = await verifiedMember(h);
    const going = await member(h);
    const maybe = await member(h);
    const open = await plot(h, host, { title: 'Open mic' });
    const mystery = await plot(h, host, {
      title: 'Mystery dinner',
      mystery: true,
      mysteryRevealMinutesBefore: 60,
    });
    for (const e of [open, mystery]) await rsvp(h, going, e.id).expect(200);
    await rsvp(h, maybe, open.id, { status: 'interested' }).expect(200);
    await shiftEvent(h, open.id, 90 * MIN);
    await shiftEvent(h, mystery.id, 90 * MIN);
    await h.app.get(RemindersService).remindPlans();

    const items = (await inbox(going)).items;
    const placed = items.find((i) => i.kind === 'reminder_soon_place');
    expect(placed).toMatchObject({
      title: 'Open mic starts soon',
      url: `touchgrass://events/${open.id}?directions=1`,
    });
    expect(placed?.body).toMatch(new RegExp(`^Starts at .+ at ${PLACE}\\. Tap for directions\\.$`));
    const hidden = items.find((i) => i.kind === 'reminder_soon');
    expect(hidden).toMatchObject({ url: `touchgrass://events/${mystery.id}` });
    expect(JSON.stringify(hidden)).not.toContain(PLACE);
    expect(JSON.stringify(hidden)).not.toContain('Secret Garden');
    const { rows } = await h.pool.query<{ params: Record<string, unknown> }>(
      "SELECT params FROM notifications WHERE user_id = $1 AND kind = 'reminder_soon'",
      [going.id],
    );
    expect(rows[0]?.params).not.toHaveProperty('place');
    // Only people holding a seat hear it.
    expect((await inbox(maybe)).items.some((i) => i.kind.startsWith('reminder_soon'))).toBe(false);
  });

  it('the inbox is cleared of items older than 90 days', async () => {
    const a = await member(h);
    await h.app
      .get(NotificationsService)
      .notify([a.id], 'feedback_ask', { title: 'Old plan', eventId: a.id });
    await h.pool.query(
      "UPDATE notifications SET created_at = now() - interval '91 days' WHERE user_id = $1",
      [a.id],
    );
    expect(await h.app.get(NotificationsService).purgeOld()).toBeGreaterThanOrEqual(1);
    expect((await inbox(a)).items).toHaveLength(0);
  });
});

// ---------- F-CAL-01 ----------

describe('calendar sync (F-CAL-01)', () => {
  it('a private feed lists your plans mystery-safely, follows cancellations and can be reset', async () => {
    const host = await verifiedMember(h);
    const b = await member(h);
    const open = await plot(h, host, { title: 'Open mic night' });
    const mystery = await plot(h, host, { title: 'Mystery dinner', mystery: true });
    const dropped = await plot(h, host, { title: 'Dropped picnic' });
    const maybe = await plot(h, host, { title: 'Maybe quiz night' });
    for (const e of [open, mystery, dropped]) await rsvp(h, b, e.id).expect(200);
    await rsvp(h, b, maybe.id, { status: 'interested' }).expect(200);
    await api(host).post(`/v1/events/${dropped.id}/cancel`, { reason: '' }).expect(200);

    const feed = (await api(b).get('/v1/me/calendar').expect(200)).body as CalendarFeed;
    expect(feed.webcalUrl.startsWith('webcal:')).toBe(true);
    const path = new URL(feed.url).pathname;
    const res = await request(h.http)
      .get(path)
      .set(...fromIp())
      .expect(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    const ics = res.text;
    expect(ics).toContain('SUMMARY:Open mic night');
    expect(ics).toContain('LOCATION:The Hidden Courtyard\\, 42 Secret Garden Lane\\, Gachibowli');
    expect(ics).toContain('SUMMARY:Mystery dinner');
    const mysteryBlock = ics.slice(ics.indexOf('SUMMARY:Mystery dinner'));
    expect(mysteryBlock.slice(0, mysteryBlock.indexOf('END:VEVENT'))).toContain(
      'Mystery spot near',
    );
    expect(ics.split('BEGIN:VEVENT').find((v) => v.includes('Dropped picnic'))).toContain(
      'STATUS:CANCELLED',
    );
    expect(ics).not.toContain('Secret Garden Lane, Gachibowli\\nMystery');
    // A "maybe" is pencilled in as tentative; plans they're going to are confirmed.
    const block = (title: string) => ics.split('BEGIN:VEVENT').find((v) => v.includes(title));
    expect(block('Maybe quiz night')).toContain('STATUS:TENTATIVE');
    expect(block('Open mic night')).toContain('STATUS:CONFIRMED');

    const reset = (await api(b).post('/v1/me/calendar/reset').expect(200)).body as CalendarFeed;
    expect(reset.url).not.toBe(feed.url);
    await request(h.http)
      .get(path)
      .set(...fromIp())
      .expect(404);
    await request(h.http)
      .get(new URL(reset.url).pathname)
      .set(...fromIp())
      .expect(200);
    const [uid, version] = new URL(reset.url).pathname.split('/').at(-1)?.split('.') ?? [];
    await request(h.http)
      .get(`/v1/calendar/${uid ?? ''}.${version ?? ''}.${'A'.repeat(43)}.ics`)
      .set(...fromIp())
      .expect(404);
    await request(h.http)
      .get('/v1/calendar/nope.ics')
      .set(...fromIp())
      .expect(400);

    const one = await api(b).get(`/v1/events/${open.id}/calendar.ics`).expect(200);
    expect(one.headers['content-type']).toContain('text/calendar');
    expect(one.text).toContain(`UID:${open.id}@touchgrass.co.in`);
    const stranger = await member(h);
    await api(stranger).get(`/v1/events/${mystery.id}/calendar.ics`).expect(200);
  });
});

// ---------- F-GRW-02, F-PLT-05 ----------

describe('share pages and analytics (F-GRW-02, F-PLT-05)', () => {
  it('shared profile and crew links show only what strangers may see', async () => {
    const a = await member(h);
    const pub = (
      await request(h.http)
        .get(`/v1/public/users/${a.id}`)
        .set(...fromIp())
        .expect(200)
    ).body as PublicProfileView;
    expect(pub).toMatchObject({ id: a.id, displayName: 'Test Person', verified: false });
    expect(pub.photo?.md).toBeTruthy();
    await api(a).put('/v1/me/settings/privacy', { profileVisibility: 'squad_only' }).expect(200);
    const hidden = (
      await request(h.http)
        .get(`/v1/public/users/${a.id}`)
        .set(...fromIp())
        .expect(200)
    ).body as PublicProfileView;
    expect(hidden.photo).toBeNull();
    await request(h.http)
      .get('/v1/public/users/01890a5d-ac96-774b-bcce-b302099a8057')
      .set(...fromIp())
      .expect(404);

    const [interestId] = await interestIds(h, 1);
    const crew = (
      await api(a)
        .post('/v1/crews', { name: 'Lakeside walkers', description: 'Slow walks', interestId })
        .expect(201)
    ).body as CrewDetail;
    expect(
      (
        await request(h.http)
          .get(`/v1/public/crews/${crew.id}`)
          .set(...fromIp())
          .expect(200)
      ).body as PublicCrewView,
    ).toMatchObject({
      name: 'Lakeside walkers',
      memberCount: 1,
      cover: null,
      // No upload: the share page shows the category's stock photo (D-232).
      coverPhoto: expect.stringMatching(/^[a-z-]+$/) as string,
    });
    const closed = (
      await api(a)
        .post('/v1/crews', {
          name: 'Private table',
          description: '',
          interestId,
          joinPolicy: 'invite_only',
        })
        .expect(201)
    ).body as CrewDetail;
    await request(h.http)
      .get(`/v1/public/crews/${closed.id}`)
      .set(...fromIp())
      .expect(404);
  });

  it('the app can report allow-listed events without personal data', async () => {
    const a = await member(h);
    expect(
      (
        await api(a)
          .post('/v1/analytics/events', {
            events: [{ name: 'share_tapped', properties: { target: 'event' } }],
          })
          .expect(202)
      ).body,
    ).toEqual({ accepted: 1 });
    await api(a)
      .post('/v1/analytics/events', { events: [{ name: 'checked_phone' }] })
      .expect(400);
    await api(a)
      .post('/v1/analytics/events', {
        events: [{ name: 'app_opened', properties: { phone_hint: 'x' } }],
      })
      .expect(400);
    await api(a)
      .post('/v1/analytics/events', {
        events: [{ name: 'app_opened', properties: { ref: '+91 98765 43210' } }],
      })
      .expect(400);
  });

  it('domain events map to analytics with only ids and small enums', () => {
    const base = {
      eventId: '01890a5d-ac96-774b-bcce-b302099a8057',
      aggregateType: 'event',
      aggregateId: '01890a5d-ac96-774b-bcce-b302099a8058',
      occurredAt: new Date().toISOString(),
    };
    expect(
      toAnalytics({
        ...base,
        type: 'event.created',
        payload: { creatorUserId: 'u1', visibility: 'public', cityId: 'c' },
      }),
    ).toEqual({ distinctId: 'u1', event: 'plan_created', properties: { visibility: 'public' } });
    expect(
      toAnalytics({ ...base, aggregateType: 'user', type: 'user.onboarded', payload: {} })
        ?.distinctId,
    ).toBe(base.aggregateId);
    expect(toAnalytics({ ...base, type: 'lore.changed', payload: {} })).toBeNull();
    expect(toAnalytics({ ...base, type: 'event.created', payload: {} })).toBeNull();
  });
});

describe('notification data in export and erase (DPDP)', () => {
  it('inbox and quiet hours are exported, then erased with the account', async () => {
    const a = await member(h);
    await api(a)
      .put('/v1/me/settings/quiet-hours', { enabled: true, start: '23:00', end: '07:00' })
      .expect(200);
    await h.app
      .get(NotificationsService)
      .notify([a.id], 'feedback_ask', { title: 'Export plan', eventId: a.id });
    await api(a).get('/v1/me/calendar').expect(200);
    const text = JSON.stringify((await api(a).get('/v1/me/export').expect(200)).body);
    expect(text).toContain('"quietHours"');
    expect(text).toContain('feedback_ask');

    await api(a).post('/v1/me/deletion', { confirm: 'DELETE' }).expect(202);
    await h.pool.query(
      "UPDATE users SET deletion_requested_at = now() - interval '30 days' WHERE id = $1",
      [a.id],
    );
    await h.app.get(AccountService).purgeDue();
    const { rows } = await h.pool.query<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM notifications WHERE user_id = $1) AS inbox,
              (SELECT count(*)::int FROM notification_settings WHERE user_id = $1) AS quiet,
              (SELECT count(*)::int FROM calendar_feeds WHERE user_id = $1) AS feeds`,
      [a.id],
    );
    expect(rows[0]).toEqual({ inbox: 0, quiet: 0, feeds: 0 });
  });
});

// ---------- Phase 13: social proof from the squad ----------

describe('squad notifications (Phase 13)', () => {
  const inbox = async (m: Member) =>
    (
      (await api(m).get('/v1/notifications').expect(200)).body as {
        items: { kind: string; title: string; body: string }[];
      }
    ).items;
  const squadOf = async (viewer: Member, n: number): Promise<Member[]> => {
    const friends: Member[] = [];
    for (let i = 0; i < n; i += 1) {
      const f = await member(h);
      await befriend(h, viewer, f);
      friends.push(f);
    }
    return friends;
  };

  it('"3 of your squad are pulling up": once per plan, only plans you can see, only people who share', async () => {
    const signals = h.app.get(SquadSignalsService);
    const host = await verifiedMember(h);
    const viewer = await member(h);
    const [a, b, c, shy] = await squadOf(viewer, 4);
    if (!a || !b || !c || !shy) throw new Error('squad');
    const plan = await plot(h, host, { title: 'Chai walk' });
    await shiftEvent(h, plan.id, 5 * H);
    for (const m of [a, b]) await rsvp(h, m, plan.id).expect(200);
    // Two is not enough.
    expect(await signals.afterPullUp(plan.id, b.id)).toBe(0);
    await rsvp(h, c, plan.id).expect(200);
    expect(await signals.afterPullUp(plan.id, c.id)).toBeGreaterThanOrEqual(1);
    const got = (await inbox(viewer)).filter((i) => i.kind === 'squad_pulling_up');
    expect(got).toHaveLength(1);
    expect(got[0]?.title).toBe('3 of your squad are pulling up');
    expect(got[0]?.body).toMatch(/^Chai walk · /);
    // Once per plan, however many more pull up.
    await rsvp(h, shy, plan.id).expect(200);
    expect(await signals.afterPullUp(plan.id, shy.id)).toBe(0);

    // People who hide their activity are not counted, and do not trigger it.
    await h.pool.query('UPDATE profiles SET share_activity = false WHERE user_id = $1', [a.id]);
    const viewer2 = await member(h);
    for (const m of [a, b, c]) await befriend(h, viewer2, m);
    const plan2 = await plot(h, host, { title: 'Board games' });
    await shiftEvent(h, plan2.id, 4 * H);
    for (const m of [a, b, c]) await rsvp(h, m, plan2.id).expect(200);
    expect(await signals.afterPullUp(plan2.id, a.id)).toBe(0);
    expect(await signals.afterPullUp(plan2.id, c.id)).toBe(0);
    expect((await inbox(viewer2)).some((i) => i.kind === 'squad_pulling_up')).toBe(false);
  });

  it('never names a plan the reader cannot see, and skips people already going', async () => {
    const signals = h.app.get(SquadSignalsService);
    const host = await verifiedMember(h);
    const viewer = await member(h);
    const squad = await squadOf(viewer, 3);
    const secret = await plot(h, host, { title: 'Invite-only dinner', visibility: 'invite_only' });
    await shiftEvent(h, secret.id, 3 * H);
    // Squad members get in by invite; the viewer is never invited.
    for (const m of squad) {
      await befriend(h, host, m);
      const invited = await api(host)
        .post(`/v1/events/${secret.id}/invites`, { userIds: [m.id] })
        .expect(200);
      expect(invited.body).toEqual({ invited: 1 });
      await rsvp(h, m, secret.id).expect(200);
    }
    const last = squad[2];
    if (!last) throw new Error('squad');
    expect(await signals.afterPullUp(secret.id, last.id)).toBe(0);
    expect((await inbox(viewer)).some((i) => i.kind === 'squad_pulling_up')).toBe(false);

    const open = await plot(h, host, { title: 'Open mic' });
    await shiftEvent(h, open.id, 3 * H);
    await rsvp(h, viewer, open.id).expect(200);
    for (const m of squad) await rsvp(h, m, open.id).expect(200);
    expect(await signals.afterPullUp(open.id, last.id)).toBe(0);
  });

  it('"Your squad is outside. Are you?": two checked in lately, once a day, not if you are out too', async () => {
    const signals = h.app.get(SquadSignalsService);
    const host = await verifiedMember(h);
    const viewer = await member(h);
    const outViewer = await member(h);
    const [a, b] = await squadOf(viewer, 2);
    if (!a || !b) throw new Error('squad');
    await befriend(h, outViewer, a);
    await befriend(h, outViewer, b);
    const plan = await plot(h, host, { title: 'Run club' });
    for (const m of [a, b, outViewer]) await rsvp(h, m, plan.id).expect(200);
    const checkIn = (m: Member) =>
      h.pool.query(
        "UPDATE rsvps SET status = 'checked_in', checked_in_at = now() WHERE event_id = $1 AND user_id = $2",
        [plan.id, m.id],
      );
    await checkIn(a);
    expect(await signals.afterCheckIn(a.id)).toBe(0);
    await checkIn(b);
    await checkIn(outViewer);
    expect(await signals.afterCheckIn(b.id)).toBe(1);
    const got = (await inbox(viewer)).filter((i) => i.kind === 'squad_outside');
    expect(got.map((i) => i.title)).toEqual(['Your squad is outside. Are you?']);
    expect(got[0]?.body).toBe('2 of your squad checked in to plans in the last few hours.');
    // Already out themselves: no nudge. Same day again: no repeat.
    expect((await inbox(outViewer)).some((i) => i.kind === 'squad_outside')).toBe(false);
    expect(await signals.afterCheckIn(b.id)).toBe(0);
  });
});

// ---------- D-211 ----------

/** The next Thursday 18:45 IST at least a day ahead, and that weekend's Saturday noon IST. */
function digestMoments(): { thursday: Date; saturday: Date } {
  const d = new Date(Date.now() + 86_400_000 + 330 * MIN);
  const ahead = (4 - d.getUTCDay() + 7) % 7;
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ahead);
  return {
    thursday: new Date(day + (18 * 60 + 45 - 330) * MIN),
    saturday: new Date(day + 2 * 86_400_000 + (12 * 60 - 330) * MIN),
  };
}

describe('weekend digest (D-211)', () => {
  it('Thursday evening: top picks once a week; opted-out members hear nothing; quiet hours hold the push', async () => {
    const digest = h.app.get(WeekendDigestService);
    const { cityId } = await cityAndHood(h);
    const { thursday, saturday } = digestMoments();
    const host = await verifiedMember(h);
    const interests = await interestIds(h, 3);
    const pick = await plot(h, host, {
      title: 'Weekend pottery jam',
      interestIds: interests.slice(1),
      startsAt: saturday.toISOString(),
      endsAt: new Date(saturday.getTime() + 2 * H).toISOString(),
    });

    const fan = await member(h);
    await quietOff(fan);
    const fanToken = await withDevice(fan);
    const joined = await member(h);
    await rsvp(h, joined, pick.id).expect(200);
    const off = await member(h);
    await api(off)
      .put('/v1/me/settings/notifications', {
        items: [{ category: 'weekend_digest', push: false, inApp: false }],
      })
      .expect(200);
    const night = await member(h);
    const nightToken = await withDevice(night);
    await api(night)
      .put('/v1/me/settings/quiet-hours', { enabled: true, start: '18:00', end: '23:00' })
      .expect(200);
    const before = push.sent.length;

    await digest.sendCity(cityId, 'Asia/Kolkata', thursday);

    const fanItems = (await inbox(fan)).items.filter((i) => i.kind === 'weekend_digest');
    expect(fanItems).toHaveLength(1);
    expect(fanItems[0]?.title).toMatch(/^This weekend: [123] picks? for you$/);
    expect(fanItems[0]?.body).toContain('Weekend pottery jam');
    expect(fanItems[0]?.url).toMatch(/^touchgrass:\/\/weekend\?ids=/);
    expect(fanItems[0]?.url).toContain(pick.id);
    expect(pushesTo(fanToken, before)).toHaveLength(1);
    // Already pulled up: that plan is never one of their picks.
    const joinedItem = (await inbox(joined)).items.find((i) => i.kind === 'weekend_digest');
    expect(joinedItem?.url ?? '').not.toContain(pick.id);
    expect((await inbox(off)).items.some((i) => i.kind === 'weekend_digest')).toBe(false);
    // Quiet hours: the inbox item is there, the push waits.
    expect((await inbox(night)).items.some((i) => i.kind === 'weekend_digest')).toBe(true);
    expect(pushesTo(nightToken, before)).toHaveLength(0);
    const held = await h.pool.query(
      "SELECT 1 FROM pending_pushes WHERE user_id = $1 AND kind = 'weekend_digest'",
      [night.id],
    );
    expect(held.rowCount).toBe(1);

    // Once per member per week, however often the job runs in the window.
    await digest.sendCity(cityId, 'Asia/Kolkata', new Date(thursday.getTime() + 15 * MIN));
    expect((await inbox(fan)).items.filter((i) => i.kind === 'weekend_digest')).toHaveLength(1);
    expect(pushesTo(fanToken, before)).toHaveLength(1);

    // The screen shows exactly the named picks, re-checked for the viewer.
    const ids = new URL(fanItems[0]?.url ?? '').searchParams.get('ids') ?? '';
    const screen = (await api(fan).get(`/v1/discover/weekend?ids=${ids}`).expect(200))
      .body as WeekendPicks;
    expect(screen.items.map((i) => i.id)).toEqual(ids.split(','));
    expect(screen.timezone).toBe('Asia/Kolkata');
  });

  it('members with no picks are skipped, and the job only runs where it is Thursday evening', async () => {
    const digest = h.app.get(WeekendDigestService);
    const { thursday } = digestMoments();
    const away = await member(h);
    const { rows } = await h.pool.query<{ id: string }>(
      "SELECT id FROM cities WHERE slug = 'visakhapatnam'",
    );
    const vizag = rows[0]?.id as string;
    await h.pool.query('UPDATE users SET city_id = $2 WHERE id = $1', [away.id, vizag]);
    await h.pool.query(
      'UPDATE profiles SET city_id = $2, neighbourhood_id = NULL WHERE user_id = $1',
      [away.id, vizag],
    );
    expect(await digest.sendCity(vizag, 'Asia/Kolkata', thursday)).toBe(0);
    expect((await inbox(away)).items.some((i) => i.kind === 'weekend_digest')).toBe(false);
    // Wednesday evening is not due anywhere.
    expect(await digest.sendDue(new Date(thursday.getTime() - 86_400_000))).toBe(0);
  });
});
