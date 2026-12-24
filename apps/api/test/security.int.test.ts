import type { INestApplication } from '@nestjs/common';
import {
  hashPhoneE164,
  type ConversationSummary,
  type Message,
  type PollView,
} from '@touchgrass/shared';
import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signAccessToken } from '../src/common/auth/jwt.js';
import { AccountService } from '../src/modules/account/account.service.js';
import { ActivityHandlers } from '../src/modules/social/activity/activity.handlers.js';
import { contactHashSecretOf, keyContactHash } from '../src/modules/social/graph/contact-hash.js';
import { SocialGraphService } from '../src/modules/social/graph/social-graph.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { DomainEventBus } from '../src/worker/domain-event-bus.js';
import { createRealtimeApp } from '../src/realtime/bootstrap-realtime.js';
import { SEED_ADMIN_PHONE } from '../src/seed/seed.js';
import { idem, plot, rsvp, shiftEvent, verifiedMember } from './event-helpers.js';
import {
  bearer,
  cityAndHood,
  createHarness,
  freshPhone,
  fromIp,
  type Harness,
  member,
  type Member,
  onboard,
  signIn,
} from './harness.js';
import { integrationEnv } from './helpers.js';

/**
 * Security regression suite (OWASP API Top 10): authentication on every route, object-level authorisation (BOLA)
 * on chats, polls and plans, admin city scoping, rate limits on abuse-prone writes, and realtime socket auth.
 */
let h: Harness;
let rt: INestApplication;
let rtPort: number;
const sockets: Socket[] = [];
const H = 3_600_000;
let seq = 0;
const cid = (): string => `s${String(Date.now())}${String((seq += 1))}x`;

beforeAll(async () => {
  h = await createHarness();
  rt = await createRealtimeApp(integrationEnv(), { logger: false });
  await rt.listen(0, '127.0.0.1');
  rtPort = ((rt.getHttpServer() as HttpServer).address() as AddressInfo).port;
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await rt.close();
  await h.close();
});

function connect(token: string, ns = '/chat'): Socket {
  const s = io(`http://127.0.0.1:${String(rtPort)}${ns}`, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(s);
  return s;
}
function connected(s: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    s.once('connect', () => {
      resolve();
    });
    s.once('connect_error', reject);
  });
}
function connectError(s: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    s.once('connect', () => {
      reject(new Error('connected'));
    });
    s.once('connect_error', (err: Error) => {
      resolve(err.message);
    });
  });
}

/** A member holding a staff role (re-signed in so the token carries it). */
async function staff(
  role: 'city_curator' | 'admin',
  cityId: string | null = null,
): Promise<Member> {
  const m = await member(h);
  await h.app.get(UsersService).grantRole(m.id, role, cityId);
  const s = await signIn(h, m.phone, { inviteCode: null });
  return { ...m, token: s.accessToken };
}

/** Public routes, deliberately: a new @Public() route must be added here (and reviewed) or this suite fails. */
const PUBLIC = new Set([
  'post /v1/door/sessions',
  'get /v1/door/list',
  'post /v1/door/check-in',
  'get /v1/cities',
  'get /v1/cities/{cityId}/neighbourhoods',
  'get /v1/app/config',
  'get /v1/interests',
  'get /v1/vibe-tags',
  'post /v1/auth/otp/request',
  'post /v1/auth/otp/verify',
  'post /v1/auth/phone-proof',
  'post /v1/auth/invites/check',
  'post /v1/auth/refresh',
  'get /v1/public/users/{id}',
  'get /v1/live/{token}',
  'post /v1/public/waitlist',
  'get /v1/plus-ones/{token}',
  'get /v1/public/events/{slug}',
  'get /v1/public/crews/{id}',
  'get /v1/perk-passes/{token}',
  'post /v1/perk-passes/redeem',
  'get /v1/health/live',
  'get /v1/health',
  'get /v1/checkout/{token}',
  'post /v1/checkout/{token}/simulate',
  'post /v1/webhooks/razorpay',
  'post /v1/webhooks/payments',
  'get /v1/calendar/{file}',
]);

describe('authentication on every route (API2)', () => {
  it('refuses every non-public route without a token, and with forged or tampered tokens', async () => {
    const doc = (await request(h.http).get('/docs/openapi.json').expect(200)).body as {
      paths: Record<string, Record<string, unknown>>;
    };
    const routes = Object.entries(doc.paths).flatMap(([path, ops]) =>
      Object.keys(ops)
        .filter((m) => ['get', 'post', 'put', 'patch', 'delete'].includes(m))
        .map((m) => ({ method: m as 'get' | 'post' | 'put' | 'patch' | 'delete', path })),
    );
    expect(routes.length).toBeGreaterThan(250);
    const open: string[] = [];
    for (const r of routes) {
      const key = `${r.method} ${r.path}`;
      const url = r.path.replace(/\{[^}]+\}/g, randomUUID());
      const res = await request(h.http)
        [r.method](url)
        .set(...fromIp());
      if (PUBLIC.has(key)) continue;
      if (res.status !== 401) open.push(`${key} -> ${String(res.status)}`);
    }
    expect(open).toEqual([]);
    // Every route on the allow-list still exists (a stale entry would hide a rename).
    const known = new Set(routes.map((r) => `${r.method} ${r.path}`));
    expect([...PUBLIC].filter((k) => !known.has(k))).toEqual([]);

    const m = await member(h);
    const [header, payload] = m.token.split('.') as [string, string, string];
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<
      string,
      unknown
    >;
    const forge = (hdr: object, body: object, sig: string) =>
      [
        Buffer.from(JSON.stringify(hdr)).toString('base64url'),
        Buffer.from(JSON.stringify(body)).toString('base64url'),
        sig,
      ].join('.');
    const elevated = { ...claims, roles: ['super_admin'] };
    for (const bad of [
      forge({ alg: 'none', typ: 'JWT' }, elevated, ''),
      `${header}.${Buffer.from(JSON.stringify(elevated)).toString('base64url')}.${m.token.split('.')[2] ?? ''}`,
      signAccessToken(
        { sub: m.id, sid: randomUUID(), roles: ['super_admin'] },
        'x'.repeat(48),
        900,
      ),
      `${m.token}x`,
      'not-a-jwt',
    ])
      await request(h.http)
        .get('/v1/admin/team')
        .set(...bearer(bad))
        .expect(401);
  });

  it('revokes the access token at logout', async () => {
    const m = await member(h);
    await request(h.http)
      .get('/v1/me')
      .set(...bearer(m.token))
      .expect(200);
    await request(h.http)
      .post('/v1/auth/logout')
      .set(...bearer(m.token))
      .expect(204);
    expect(
      (
        await request(h.http)
          .get('/v1/me')
          .set(...bearer(m.token))
          .expect(401)
      ).body.error.code,
    ).toBe('SESSION_REVOKED');
  });
});

describe('object-level authorisation on chats and polls (API1)', () => {
  it('keeps an outsider out of a direct chat on every route', async () => {
    const [a, b, outsider] = [await member(h), await member(h), await member(h)];
    const conv = (
      await request(h.http)
        .post('/v1/chats/direct')
        .set(...bearer(a.token))
        .send({ userId: b.id })
        .expect(201)
    ).body as ConversationSummary;
    const msg = (
      await request(h.http)
        .post(`/v1/chats/${conv.id}/messages`)
        .set(...bearer(a.token))
        .send({ clientId: cid(), kind: 'text', body: 'private' })
        .expect(201)
    ).body as Message;
    const as = (m: Member) => bearer(m.token);
    const base = `/v1/chats/${conv.id}`;
    const attempts = [
      request(h.http)
        .get(base)
        .set(...as(outsider)),
      request(h.http)
        .get(`${base}/messages`)
        .set(...as(outsider)),
      request(h.http)
        .get(`${base}/messages/${msg.id}`)
        .set(...as(outsider)),
      request(h.http)
        .post(`${base}/messages`)
        .set(...as(outsider))
        .send({ clientId: cid(), kind: 'text', body: 'let me in' }),
      request(h.http)
        .post(`${base}/messages/${msg.id}/reactions`)
        .set(...as(outsider))
        .send({ emoji: '👍' }),
      request(h.http)
        .delete(`${base}/messages/${msg.id}/reactions`)
        .query({ emoji: '👍' })
        .set(...as(outsider)),
      request(h.http)
        .delete(`${base}/messages/${msg.id}`)
        .query({ scope: 'everyone' })
        .set(...as(outsider)),
      request(h.http)
        .post(`${base}/read`)
        .set(...as(outsider))
        .send({ messageId: msg.id }),
      request(h.http)
        .put(`${base}/mute`)
        .set(...as(outsider))
        .send({ duration: 'day' }),
      request(h.http)
        .post(`${base}/request`)
        .set(...as(outsider))
        .send({ accept: true }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);
    // The recipient can't delete the sender's message for everyone either.
    await request(h.http)
      .delete(`${base}/messages/${msg.id}`)
      .query({ scope: 'everyone' })
      .set(...as(b))
      .expect(403);
    // Nothing the outsider did reached the conversation.
    const { rows } = await h.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM conversation_members WHERE conversation_id = $1 AND user_id = $2',
      [conv.id, outsider.id],
    );
    expect(rows[0]?.n).toBe(0);
  });

  it("does not let anyone react to someone else's held message or a blocked person's message", async () => {
    const [a, b, c] = [await member(h), await member(h), await member(h)];
    const host = await verifiedMember(h);
    const e = await plot(h, host);
    for (const m of [a, b, c]) await rsvp(h, m, e.id).expect(200);
    await shiftEvent(h, e.id, 3 * H);
    const conv = (
      await request(h.http)
        .get(`/v1/events/${e.id}/chat`)
        .set(...bearer(a.token))
        .expect(200)
    ).body as ConversationSummary;
    const say = async (m: Member, body: string) =>
      (
        await request(h.http)
          .post(`/v1/chats/${conv.id}/messages`)
          .set(...bearer(m.token))
          .send({ clientId: cid(), kind: 'text', body })
          .expect(201)
      ).body as Message;
    const held = await say(a, 'Waiting for review');
    await h.pool.query('UPDATE messages SET held_at = now() WHERE id = $1', [held.id]);
    const react = (m: Member, id: string) =>
      request(h.http)
        .post(`/v1/chats/${conv.id}/messages/${id}/reactions`)
        .set(...bearer(m.token))
        .send({ emoji: '👍' });
    // The response would echo the held text: it must not exist for anyone but its author.
    expect((await react(b, held.id).expect(404)).body).not.toHaveProperty('body');
    await react(a, held.id).expect(200);

    const fromC = await say(c, 'Hello all');
    await request(h.http)
      .post('/v1/social/blocks')
      .set(...bearer(b.token))
      .send({ userId: c.id })
      .expect(204);
    await react(b, fromC.id).expect(404);
    await react(a, fromC.id).expect(200);
  });

  it('keeps polls to their chat: outsiders cannot vote or close, members cannot close', async () => {
    const host = await verifiedMember(h);
    const [a, outsider] = [await member(h), await member(h)];
    const e = await plot(h, host);
    await rsvp(h, a, e.id).expect(200);
    await shiftEvent(h, e.id, 3 * H);
    const conv = (
      await request(h.http)
        .get(`/v1/events/${e.id}/chat`)
        .set(...bearer(host.token))
        .expect(200)
    ).body as ConversationSummary;
    await request(h.http)
      .post(`/v1/chats/${conv.id}/polls`)
      .set(...bearer(outsider.token))
      .send({ question: 'Pizza or biryani?', options: ['Pizza', 'Biryani'] })
      .expect(404);
    const poll = (
      (
        await request(h.http)
          .post(`/v1/chats/${conv.id}/polls`)
          .set(...bearer(host.token))
          .send({ question: 'Pizza or biryani?', options: ['Pizza', 'Biryani'] })
          .expect(201)
      ).body as Message
    ).poll as PollView;
    const option = poll.options[0]?.id;
    await request(h.http)
      .post(`/v1/polls/${poll.id}/votes`)
      .set(...bearer(outsider.token))
      .send({ optionIds: [option] })
      .expect(404);
    await request(h.http)
      .post(`/v1/polls/${poll.id}/close`)
      .set(...bearer(outsider.token))
      .expect(404);
    await request(h.http)
      .post(`/v1/polls/${poll.id}/close`)
      .set(...bearer(a.token))
      .expect(403);
    await request(h.http)
      .post(`/v1/polls/${randomUUID()}/votes`)
      .set(...bearer(a.token))
      .send({ optionIds: [option] })
      .expect(404);
  });
});

describe('object-level authorisation on plans (API1, API5)', () => {
  it('keeps host-only actions to hosts, and the right host role', async () => {
    const host = await verifiedMember(h);
    const [guest, coHost, outsider] = [await member(h), await member(h), await member(h)];
    const e = await plot(h, host);
    await rsvp(h, guest, e.id).expect(200);
    await rsvp(h, coHost, e.id).expect(200);
    await request(h.http)
      .post(`/v1/events/${e.id}/hosts`)
      .set(...bearer(host.token))
      .send({ userId: coHost.id, role: 'co_host' })
      .expect(200);
    for (const m of [guest, outsider]) {
      const as = bearer(m.token);
      const results = await Promise.all([
        request(h.http)
          .patch(`/v1/events/${e.id}`)
          .set(...as)
          .send({ title: 'Hijacked' }),
        request(h.http)
          .post(`/v1/events/${e.id}/cancel`)
          .set(...as)
          .set(...idem())
          .send({ reason: 'Not mine to cancel' }),
        request(h.http)
          .post(`/v1/events/${e.id}/publish`)
          .set(...as),
        request(h.http)
          .post(`/v1/events/${e.id}/hosts`)
          .set(...as)
          .send({ userId: m.id, role: 'co_host' }),
        request(h.http)
          .delete(`/v1/events/${e.id}/hosts/${coHost.id}`)
          .set(...as),
        request(h.http)
          .get(`/v1/events/${e.id}/join-requests`)
          .set(...as),
        request(h.http)
          .post(`/v1/events/${e.id}/join-requests/${guest.id}/approve`)
          .set(...as),
        request(h.http)
          .post(`/v1/events/${e.id}/check-in`)
          .set(...as)
          .send({ code: '123456' }),
        request(h.http)
          .get(`/v1/host/analytics/events/${e.id}`)
          .set(...as),
      ]);
      expect(results.map((r) => r.status)).toEqual(results.map(() => 403));
      // People going may invite their own squad; the list only ever holds the caller's squad.
      const invitees = await request(h.http)
        .get(`/v1/events/${e.id}/invitees`)
        .set(...as);
      if (m === guest) expect(invitees.body).toEqual({ items: [] });
      else expect(invitees.status).toBe(403);
    }
    // A co-host edits but does not cancel or hand out host roles.
    await request(h.http)
      .patch(`/v1/events/${e.id}`)
      .set(...bearer(coHost.token))
      .send({ description: 'Bring water and sunscreen.' })
      .expect(200);
    await request(h.http)
      .post(`/v1/events/${e.id}/cancel`)
      .set(...bearer(coHost.token))
      .set(...idem())
      .send({ reason: 'Trying my luck' })
      .expect(403);
    await request(h.http)
      .post(`/v1/events/${e.id}/hosts`)
      .set(...bearer(coHost.token))
      .send({ userId: guest.id, role: 'co_host' })
      .expect(403);
    const { rows } = await h.pool.query<{ title: string; status: string }>(
      'SELECT title, status FROM events WHERE id = $1',
      [e.id],
    );
    expect(rows[0]).toEqual({ title: 'Sunset frisbee', status: 'published' });
  });

  it('ignores fields a member may not set (mass assignment)', async () => {
    const m = await member(h);
    await request(h.http)
      .patch('/v1/me/profile')
      .set(...bearer(m.token))
      .send({
        bio: 'Hello',
        roles: ['admin'],
        verifiedAt: new Date().toISOString(),
        status: 'active',
      })
      .expect(200);
    const { rows } = await h.pool.query<{ verified_at: Date | null; n: number }>(
      'SELECT verified_at, (SELECT count(*)::int FROM user_roles WHERE user_id = $1) AS n FROM users WHERE id = $1',
      [m.id],
    );
    expect(rows[0]).toEqual({ verified_at: null, n: 0 });
  });
});

describe('admin city scoping (D-118)', () => {
  it("shows curators feedback only for their cities' plans", async () => {
    const hyderabad = (await cityAndHood(h)).cityId;
    const { rows } = await h.pool.query<{ id: string }>(
      "SELECT id FROM cities WHERE slug = 'bengaluru'",
    );
    const bengaluru = rows[0]?.id ?? '';
    const host = await verifiedMember(h);
    const rater = await member(h);
    const e = await plot(h, host);
    await h.pool.query(
      'INSERT INTO event_feedback (event_id, user_id, rating) VALUES ($1, $2, 2)',
      [e.id, rater.id],
    );
    const list = async (m: Member): Promise<string[]> =>
      (
        (
          await request(h.http)
            .get('/v1/admin/feedback')
            .query({ limit: 100 })
            .set(...bearer(m.token))
            .expect(200)
        ).body as { items: { eventId: string }[] }
      ).items.map((i) => i.eventId);
    const hyd = await staff('city_curator', hyderabad);
    const blr = await staff('city_curator', bengaluru);
    const admin = (await signIn(h, SEED_ADMIN_PHONE, { inviteCode: null })).accessToken;
    expect(await list(hyd)).toContain(e.id);
    expect(await list(blr)).not.toContain(e.id);
    expect(await list({ ...hyd, token: admin })).toContain(e.id);
  });

  it('keeps a curator out of another city’s plans, venues and neighbourhoods', async () => {
    const { rows } = await h.pool.query<{ id: string }>(
      "SELECT id FROM cities WHERE slug = 'bengaluru'",
    );
    const blr = await staff('city_curator', rows[0]?.id ?? '');
    const host = await verifiedMember(h);
    const e = await plot(h, host);
    const as = bearer(blr.token);
    await request(h.http)
      .get(`/v1/admin/events/${e.id}`)
      .set(...as)
      .expect(403);
    await request(h.http)
      .patch(`/v1/admin/events/${e.id}`)
      .set(...as)
      .send({ title: 'Renamed by another city' })
      .expect(403);
    await request(h.http)
      .post(`/v1/admin/events/${e.id}/cancel`)
      .set(...as)
      .set(...idem())
      .send({ reason: 'Not my city' })
      .expect(403);
    const hyderabad = await cityAndHood(h);
    await request(h.http)
      .put(`/v1/admin/cities/${hyderabad.cityId}/neighbourhoods/${hyderabad.neighbourhoodId}`)
      .set(...as)
      .send({
        slug: 'not-my-hood',
        name: 'Not my hood',
        centroid: { lat: 17.44, lng: 78.35 },
        radiusKm: 1,
      })
      .expect(403);
    // Customer 360 is for admins and support only.
    await request(h.http)
      .get(`/v1/admin/customers/${host.id}`)
      .set(...as)
      .expect(403);
  });
});

describe('rate limits on abuse-prone writes (API4)', () => {
  const limitOf = (res: request.Response): number => Number(res.headers['ratelimit-limit']);

  it('throttles plan edits, RSVPs, reports and billed place lookups per user', async () => {
    const host = await verifiedMember(h);
    const guest = await member(h);
    const e = await plot(h, host);
    expect(
      limitOf(
        await request(h.http)
          .patch(`/v1/events/${e.id}`)
          .set(...bearer(host.token))
          .send({ description: 'Bring water.' })
          .expect(200),
      ),
    ).toBe(60);
    expect(limitOf(await rsvp(h, guest, e.id).expect(200))).toBe(60);
    expect(
      limitOf(
        await request(h.http)
          .post('/v1/reports')
          .set(...bearer(guest.token))
          .set(...idem())
          .send({ targetType: 'user', targetId: host.id, category: 'spam' }),
      ),
    ).toBe(20);
    const place = await request(h.http)
      .post('/v1/venues/from-place')
      .set(...bearer(guest.token))
      .send({ placeId: 'unknown-place', sessionToken: 's' });
    expect(limitOf(place)).toBe(30);
  });

  it('answers 429 with Retry-After once a limit is spent', async () => {
    const host = await verifiedMember(h);
    const e = await plot(h, host);
    for (let i = 0; i < 60; i += 1)
      await request(h.http)
        .patch(`/v1/events/${e.id}`)
        .set(...bearer(host.token))
        .send({ description: `Edit ${String(i)}` });
    const res = await request(h.http)
      .patch(`/v1/events/${e.id}`)
      .set(...bearer(host.token))
      .send({ description: 'One too many' })
      .expect(429);
    expect(res.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { rule: 'event-edit' } });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('realtime sockets (auth, room joins, revocation)', () => {
  it('refuses a socket whose session was revoked, and drops live sockets at logout', async () => {
    const m = await member(h);
    const live = connect(m.token);
    await connected(live);
    const events = connect(m.token, '/events');
    await connected(events);
    const dropped = new Promise<string>((resolve) => live.once('disconnect', resolve));
    const droppedEvents = new Promise<string>((resolve) => events.once('disconnect', resolve));
    await request(h.http)
      .post('/v1/auth/logout')
      .set(...bearer(m.token))
      .expect(204);
    expect(await dropped).toBe('io server disconnect');
    expect(await droppedEvents).toBe('io server disconnect');
    // The access token has not expired yet, but its session is gone.
    expect(await connectError(connect(m.token))).toBe('UNAUTHENTICATED');
    expect(await connectError(connect(m.token, '/events'))).toBe('UNAUTHENTICATED');
  });

  it("refuses room joins for chats and plans the socket's user is not part of", async () => {
    const [a, b, outsider] = [await member(h), await member(h), await member(h)];
    const conv = (
      await request(h.http)
        .post('/v1/chats/direct')
        .set(...bearer(a.token))
        .send({ userId: b.id })
        .expect(201)
    ).body as ConversationSummary;
    const host = await verifiedMember(h);
    const e = await plot(h, host, { visibility: 'invite_only' });
    const chat = connect(outsider.token);
    await connected(chat);
    expect(await chat.emitWithAck('chat:join', { conversationId: conv.id })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    expect(await chat.emitWithAck('chat:join', { conversationId: 'nope' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    const ev = connect(outsider.token, '/events');
    await connected(ev);
    expect(await ev.emitWithAck('event:join', { eventId: e.id })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    const own = connect(a.token);
    await connected(own);
    expect(await own.emitWithAck('chat:join', { conversationId: conv.id })).toEqual({
      ok: true,
      data: { joined: true },
    });
  });

  it('throttles join floods per socket', async () => {
    const m = await member(h);
    const s = connect(m.token);
    await connected(s);
    const acks = (await Promise.all(
      Array.from({ length: 40 }, () =>
        s.emitWithAck('chat:join', { conversationId: randomUUID() }),
      ),
    )) as { ok: boolean; error?: { code: string } }[];
    expect(acks.filter((a) => a.error?.code === 'RATE_LIMITED').length).toBe(10);
  });
});

describe('uploaded contacts at rest (C2: Apple 5.1.2(iv), DPDP)', () => {
  const stored = async (userId: string): Promise<string[]> =>
    (
      await h.pool.query<{ phone_hash: string }>(
        'SELECT phone_hash FROM contact_hashes WHERE user_id = $1 ORDER BY phone_hash',
        [userId],
      )
    ).rows.map((r) => r.phone_hash);
  const upload = (m: Member, phones: string[]) =>
    request(h.http)
      .post('/v1/social/contacts/match')
      .set(...bearer(m.token))
      .send({ hashes: phones.map(hashPhoneE164) });

  /** Runs the worker's social handlers over one user's onboarding event. */
  async function onboarded(userId: string): Promise<void> {
    const bus = new DomainEventBus();
    h.app.get(ActivityHandlers).registerOn(bus);
    const { rows } = await h.pool.query<{
      id: string;
      aggregate_type: string;
      aggregate_id: string;
      event_type: string;
      payload: Record<string, unknown>;
      created_at: Date;
    }>("SELECT * FROM outbox_events WHERE event_type = 'user.onboarded' AND aggregate_id = $1", [
      userId,
    ]);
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

  it('stores only keyed hashes, never the brute-forceable client hash', async () => {
    const me = await member(h);
    const stranger = freshPhone();
    await upload(me, [stranger]).expect(200);
    const secret = contactHashSecretOf(integrationEnv());
    expect(await stored(me.id)).toEqual([keyContactHash(secret, hashPhoneE164(stranger))]);
    expect(await stored(me.id)).not.toContain(hashPhoneE164(stranger));
  });

  it('links contacts to people who join later, in both directions', async () => {
    const uploader = await member(h);
    const phone = freshPhone();
    await upload(uploader, [phone]).expect(200);
    const s = await signIn(h, phone);
    await onboard(h, s.accessToken);
    await onboarded(s.user.id);
    const ids = async (token: string): Promise<Map<string, string[]>> =>
      new Map(
        (
          (
            await request(h.http)
              .get('/v1/social/suggestions')
              .set(...bearer(token))
              .expect(200)
          ).body as { items: { person: { id: string }; reasons: string[] }[] }
        ).items.map((i) => [i.person.id, i.reasons]),
      );
    expect((await ids(uploader.token)).get(s.user.id)).toContain('contact');
    expect((await ids(s.accessToken)).get(uploader.id)).toContain('contact');
  });

  it('expires uploads after 180 days', async () => {
    const [me, friend] = [await member(h), await member(h)];
    await upload(friend, [me.phone]).expect(200);
    await h.pool.query(
      "UPDATE contact_hashes SET created_at = now() - interval '181 days' WHERE user_id = $1",
      [friend.id],
    );
    const suggestions = (
      await request(h.http)
        .get('/v1/social/suggestions')
        .set(...bearer(me.token))
        .expect(200)
    ).body as { items: { person: { id: string } }[] };
    expect(suggestions.items.map((i) => i.person.id)).not.toContain(friend.id);
    expect(await h.app.get(SocialGraphService).purgeExpiredContacts()).toBeGreaterThanOrEqual(1);
    expect(await stored(friend.id)).toEqual([]);
  });

  it('lets a member wipe their uploaded contacts, and erases them with the account', async () => {
    const me = await member(h);
    await upload(me, [freshPhone(), freshPhone()]).expect(200);
    expect(await stored(me.id)).toHaveLength(2);
    await request(h.http)
      .delete('/v1/me/contacts')
      .set(...bearer(me.token))
      .expect(204);
    expect(await stored(me.id)).toEqual([]);
    expect(
      Number(
        (
          await request(h.http)
            .delete('/v1/me/contacts')
            .set(...bearer(me.token))
            .expect(204)
        ).headers['ratelimit-limit'],
      ),
    ).toBe(20);

    const leaving = await member(h);
    const other = await member(h);
    await upload(leaving, [freshPhone()]).expect(200);
    await upload(other, [leaving.phone]).expect(200);
    await request(h.http)
      .post('/v1/me/deletion')
      .set(...bearer(leaving.token))
      .send({ confirm: 'DELETE' })
      .expect(202);
    await h.pool.query(
      "UPDATE users SET deletion_requested_at = now() - interval '30 days' WHERE id = $1",
      [leaving.id],
    );
    await h.app.get(AccountService).purgeDue();
    expect(await stored(leaving.id)).toEqual([]);
    const { rows } = await h.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM contact_hashes WHERE matched_user_id = $1',
      [leaving.id],
    );
    expect(rows[0]?.n).toBe(0);
  });
});
