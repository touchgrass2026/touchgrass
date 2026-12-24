import type {
  CheckoutPage,
  CheckoutResult,
  EventDetail,
  FinanceEventDetail,
  FinanceHostDetail,
  FinancePayoutList,
  FinanceSummary,
  HostEarnings,
  PayoutDetailsView,
  RevealedPayoutDetails,
} from '@touchgrass/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CashfreePaymentsGateway } from '../src/adapters/payments/cashfree.payments.js';
import {
  cashfreeFixture,
  cashfreeHttp,
  signedCashfreeWebhook,
} from '../src/test-support/cashfree-http.js';
import { EventStore } from '../src/modules/events/event-store.service.js';
import { EasySplitService } from '../src/modules/payments/easy-split.service.js';
import { ManualPayoutsService } from '../src/modules/payments/manual-payouts.service.js';
import { PaymentsHandlers } from '../src/modules/payments/payments.handlers.js';
import { PayoutsService } from '../src/modules/payments/payouts.service.js';
import { WebhooksService } from '../src/modules/payments/webhooks.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { DomainEventBus } from '../src/worker/domain-event-bus.js';
import { idem, planBody, plot, verifiedMember } from './event-helpers.js';
import {
  bearer,
  createHarness,
  fromIp,
  type Harness,
  member,
  type Member,
  onboard,
  signIn,
} from './harness.js';

/**
 * Cashfree (D-236) end to end against its recorded HTTP fixtures: checkout, signed webhooks, refunds, manual
 * payouts (finance console, CSV, mark paid, holds, carry-over) and Easy Split (vendor, split, release, settlement).
 */
const SECRET = 'cf_test_secret_key';
const PRICE = 49_900; // the fixtures' order_amount (₹499)
const HOUR = 3_600_000;
let h: Harness;
const http = cashfreeHttp();
const gateway = new CashfreePaymentsGateway(
  { appId: 'TEST_APP', secretKey: SECRET, env: 'sandbox' },
  http.fetch,
);
let admin: Member;
let support: Member;

async function staff(role: 'admin' | 'support'): Promise<Member> {
  const s = await signIn(h);
  await onboard(h, s.accessToken);
  await h.app.get(UsersService).grantRole(s.user.id, role, null);
  const refreshed = await request(h.http)
    .post('/v1/auth/refresh')
    .set(...fromIp())
    .send({ refreshToken: s.refreshToken })
    .expect(200);
  return { id: s.user.id, token: refreshed.body.accessToken as string, phone: s.phone };
}

beforeAll(async () => {
  h = await createHarness(
    { payments: gateway },
    {
      PAYMENTS_PROVIDER: 'cashfree',
      CASHFREE_APP_ID: 'TEST_APP',
      CASHFREE_SECRET_KEY: SECRET,
      CASHFREE_ENV: 'sandbox',
    },
  );
  admin = await staff('admin');
  support = await staff('support');
});
afterAll(async () => {
  await h.close();
});

const dispatched = new Set<string>();
async function drain(): Promise<void> {
  const bus = new DomainEventBus();
  h.app.get(PaymentsHandlers).registerOn(bus);
  for (;;) {
    const { rows } = await h.pool.query<{
      id: string;
      aggregate_type: string;
      aggregate_id: string;
      event_type: string;
      payload: Record<string, unknown>;
      created_at: Date;
    }>(
      `SELECT * FROM outbox_events WHERE event_type IN
        ('rsvp.cancelled','event.cancelled','payment.captured','payment.refund_requested') ORDER BY created_at`,
    );
    const fresh = rows.filter((r) => !dispatched.has(r.id));
    if (fresh.length === 0) return;
    for (const r of fresh) {
      dispatched.add(r.id);
      await bus.dispatch({
        eventId: r.id,
        aggregateType: r.aggregate_type,
        aggregateId: r.aggregate_id,
        type: r.event_type,
        payload: r.payload,
        occurredAt: r.created_at.toISOString(),
      });
    }
  }
}

/** A Cashfree delivery over HTTP (signature + timestamp headers), then the worker step. */
async function deliver(rawBody: string, tamper = false): Promise<request.Response> {
  const w = signedCashfreeWebhook(SECRET, rawBody);
  const res = await request(h.http)
    .post('/v1/webhooks/payments')
    .set('content-type', 'application/json')
    .set('x-webhook-signature', tamper ? `${w.signature.slice(0, -4)}AAAA` : w.signature)
    .set('x-webhook-timestamp', w.timestamp)
    .send(rawBody);
  if (res.status === 200) {
    const { rows } = await h.pool.query<{ provider_event_id: string }>(
      `SELECT provider_event_id FROM payment_webhook_events WHERE status = 'received'`,
    );
    for (const r of rows) await h.app.get(WebhooksService).process(r.provider_event_id);
  }
  return res;
}

async function approvedHost(): Promise<Member> {
  const m = await verifiedMember(h);
  const app = await request(h.http)
    .post('/v1/host/applications')
    .set(...bearer(m.token))
    .set(...idem())
    .send({
      about: 'I run a weekend cycling group in Gachibowli.',
      experience: 'Hosted thirty rides for groups of ten to forty.',
      eventIdeas: 'Sunrise rides ending at a partner cafe.',
    })
    .expect(201);
  await request(h.http)
    .post(`/v1/admin/host-applications/${app.body.id as string}/review`)
    .set(...bearer(admin.token))
    .send({ decision: 'approved' })
    .expect(201);
  return m;
}

let paymentSeq = 0;
async function buy(m: Member, eventId: string): Promise<string> {
  const res = (
    await request(h.http)
      .post(`/v1/events/${eventId}/checkout`)
      .set(...bearer(m.token))
      .set(...idem())
      .send({})
      .expect(201)
  ).body as CheckoutResult;
  if (res.kind !== 'checkout') throw new Error('no checkout');
  paymentSeq += 1;
  const r = await deliver(
    cashfreeFixture('payment-success.webhook', {
      order_id: res.session.paymentId,
      cf_payment_id: String(6_000_000_000_000 + paymentSeq),
    }),
  );
  expect(r.status).toBe(200);
  return res.session.paymentId;
}

/** The plan happened: these buyers checked in; it ended `endedAgo` ago. */
async function finish(eventId: string, checkedIn: string[], endedAgoMs: number): Promise<void> {
  await h.pool.query(
    `UPDATE rsvps SET status = 'checked_in', checked_in_at = now(), check_in_method = 'qr'
     WHERE event_id = $1 AND user_id = ANY($2)`,
    [eventId, checkedIn],
  );
  await h.pool.query(
    `UPDATE events SET status = 'completed', starts_at = $2, ends_at = $3 WHERE id = $1`,
    [eventId, new Date(Date.now() - endedAgoMs - 3 * HOUR), new Date(Date.now() - endedAgoMs)],
  );
  await h.app.get(EventStore).invalidate(eventId);
}

const payoutOf = async (eventId: string) =>
  (
    await h.pool.query<{
      id: string;
      status: string;
      method: string;
      net_paise: number;
      hold_reason: string | null;
      carry_over_paise: number;
      manual_paise: number;
      paid_reference: string | null;
    }>('SELECT * FROM payouts WHERE event_id = $1', [eventId])
  ).rows[0];

const putDetails = (m: Member, body: Record<string, unknown>) =>
  request(h.http)
    .put('/v1/host/payout-details')
    .set(...bearer(m.token))
    .set(...idem())
    .send(body);

describe('Cashfree checkout and webhooks (D-236)', () => {
  it('opens checkout with a payment session, confirms only on a signed webhook, refunds by order', async () => {
    const host = await approvedHost();
    const plan = await plot(h, host, { pricePaise: PRICE });
    const buyer = await member(h);
    const res = (
      await request(h.http)
        .post(`/v1/events/${plan.id}/checkout`)
        .set(...bearer(buyer.token))
        .set(...idem())
        .send({})
        .expect(201)
    ).body as CheckoutResult;
    if (res.kind !== 'checkout') throw new Error('no checkout');
    const order = http.calls.find(
      (c) => c.path === '/orders' && c.body?.order_id === res.session.paymentId,
    );
    expect(order?.body).toMatchObject({ order_amount: 499, order_currency: 'INR' });
    expect(order?.headers['x-api-version']).toBe('2026-01-01');
    const token = res.session.checkoutUrl.split('/pay/')[1] ?? '';
    const page = (await request(h.http).get(`/v1/checkout/${token}`).expect(200))
      .body as CheckoutPage;
    expect(page).toMatchObject({
      provider: 'cashfree',
      gatewayMode: 'sandbox',
      simulate: false,
      paymentSessionId: expect.stringMatching(/^session_/) as string,
    });

    // A forged or unsigned delivery is refused; a failed attempt keeps the hold.
    const success = cashfreeFixture('payment-success.webhook', { order_id: res.session.paymentId });
    expect((await deliver(success, true)).status).toBe(401);
    await deliver(cashfreeFixture('payment-failed.webhook', { order_id: res.session.paymentId }));
    expect(
      (await h.pool.query('SELECT status FROM payments WHERE id = $1', [res.session.paymentId]))
        .rows[0],
    ).toEqual({ status: 'failed' });
    await deliver(success);
    // A redelivery is recorded once.
    await deliver(success);
    const { rows } = await h.pool.query<{
      status: string;
      provider_payment_id: string;
      method: string;
    }>('SELECT status, provider_payment_id, method FROM payments WHERE id = $1', [
      res.session.paymentId,
    ]);
    expect(rows[0]).toEqual({
      status: 'captured',
      provider_payment_id: '5114915405847',
      method: 'upi',
    });

    // The host calls it off: the refund goes to Cashfree by order, and its webhook settles it.
    await request(h.http)
      .post(`/v1/events/${plan.id}/cancel`)
      .set(...bearer(host.token))
      .set(...idem())
      .send({ reason: 'Venue flooded' });
    await drain();
    const refund = http.calls.find((c) => c.path === `/orders/${res.session.paymentId}/refunds`);
    expect(refund?.body).toMatchObject({ refund_amount: 499, refund_speed: 'STANDARD' });
    const refundId = String(refund?.body?.refund_id);
    await deliver(
      cashfreeFixture('refund-status.webhook', {
        order_id: res.session.paymentId,
        refund_id: refundId,
        refund_status: 'SUCCESS',
      }),
    );
    const done = await h.pool.query('SELECT status FROM refunds WHERE id = $1', [refundId]);
    expect(done.rows[0]).toEqual({ status: 'processed' });
  });
});

describe('manual payouts (D-236)', () => {
  let host: Member;
  let plan: EventDetail;
  let paid: string[];

  it('a host saves payout details: validated, sealed, masked', async () => {
    host = await approvedHost();
    await putDetails(host, {
      kind: 'bank',
      holderName: 'Ravi Kumar',
      accountNumber: '12',
      ifsc: 'HDFC0001234',
    }).expect(400);
    await putDetails(host, {
      kind: 'bank',
      holderName: 'Ravi Kumar',
      accountNumber: '50100123456789',
      ifsc: 'HDFC1001234',
    }).expect(400);
    const saved = (
      await putDetails(host, {
        kind: 'bank',
        holderName: 'Ravi Kumar',
        accountNumber: '5010 0123 4567 89',
        ifsc: 'hdfc0001234',
      }).expect(200)
    ).body as PayoutDetailsView;
    expect(saved).toMatchObject({ kind: 'bank', masked: '••••6789', ifsc: 'HDFC0001234' });
    const { rows } = await h.pool.query<{ sealed: string }>(
      'SELECT sealed FROM host_payout_details WHERE user_id = $1',
      [host.id],
    );
    expect(rows[0]?.sealed).not.toContain('50100123456789');
    const read = await request(h.http)
      .get('/v1/host/payout-details')
      .set(...bearer(host.token))
      .expect(200);
    expect(read.body.details.masked).toBe('••••6789');
  });

  it('a finished plan becomes a scheduled payout, then due; finance lists it masked', async () => {
    plan = await plot(h, host, { pricePaise: PRICE });
    const [a, b] = [await member(h), await member(h)];
    paid = [await buy(a, plan.id), await buy(b, plan.id)];
    await finish(plan.id, [a.id, b.id], 25 * HOUR);
    expect(await h.app.get(PayoutsService).createDue()).toBeGreaterThanOrEqual(1);
    // ₹499 × 2, fee 10% = 9 980, GST 1 796 → host 88 024, due 48 h after the end.
    expect(await payoutOf(plan.id)).toMatchObject({
      method: 'manual',
      status: 'scheduled',
      net_paise: 88_024,
    });
    const notes = await h.pool.query<{ kind: string }>(
      `SELECT kind FROM notifications WHERE user_id = $1 AND kind = 'payout_scheduled'`,
      [host.id],
    );
    expect(notes.rows.length).toBe(1);
    await h.app.get(ManualPayoutsService).advanceDue(new Date(Date.now() + 24 * HOUR));
    expect((await payoutOf(plan.id))?.status).toBe('due');

    const list = (
      await request(h.http)
        .get('/v1/admin/finance/payouts')
        .set(...bearer(support.token))
        .expect(200)
    ).body as FinancePayoutList;
    const row = list.items.find((r) => r.eventId === plan.id);
    expect(row).toMatchObject({
      status: 'due',
      ticketsSold: 2,
      netPaise: 88_024,
      feeAndGstPaise: 11_776,
      details: { masked: '••••6789' },
    });
    const earnings = (
      await request(h.http)
        .get('/v1/host/earnings')
        .set(...bearer(host.token))
        .expect(200)
    ).body as HostEarnings;
    expect(earnings.payoutMethod).toBe('manual');
    expect(earnings.plans.find((p) => p.eventId === plan.id)).toMatchObject({
      ticketsSold: 2,
      netPaise: 88_024,
      payout: { status: 'due' },
    });
  });

  it('only payout reviewers reveal details or export the bank sheet, and both are audited', async () => {
    await request(h.http)
      .post(`/v1/admin/finance/hosts/${host.id}/reveal`)
      .set(...bearer(support.token))
      .expect(403);
    await request(h.http)
      .get('/v1/admin/finance/export/due')
      .set(...bearer(support.token))
      .expect(403);
    const someone = await member(h);
    await request(h.http)
      .get('/v1/admin/finance/payouts')
      .set(...bearer(someone.token))
      .expect(403);
    const full = (
      await request(h.http)
        .post(`/v1/admin/finance/hosts/${host.id}/reveal`)
        .set(...bearer(admin.token))
        .expect(200)
    ).body as RevealedPayoutDetails;
    expect(full).toEqual({
      kind: 'bank',
      holderName: 'Ravi Kumar',
      accountNumber: '50100123456789',
      ifsc: 'HDFC0001234',
      upiId: null,
    });
    const csv = await request(h.http)
      .get('/v1/admin/finance/export/due')
      .set(...bearer(admin.token))
      .expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    const p = await payoutOf(plan.id);
    expect(csv.text).toContain(`Ravi Kumar,NEFT,50100123456789,HDFC0001234,,880.24,${p?.id ?? ''}`);
    const audit = await h.pool.query<{ action: string }>(
      `SELECT action FROM admin_actions WHERE admin_user_id = $1 AND action IN ('payout_details.reveal','payouts.export_due')`,
      [admin.id],
    );
    expect(audit.rows.map((r) => r.action).sort()).toEqual([
      'payout_details.reveal',
      'payouts.export_due',
    ]);
  });

  it('marking paid records the UTR in the audit log and tells the host', async () => {
    const p = await payoutOf(plan.id);
    await request(h.http)
      .post(`/v1/admin/finance/payouts/${p?.id ?? ''}/mark-paid`)
      .set(...bearer(support.token))
      .set(...idem())
      .send({ reference: 'UTR998877665', paidOn: '2026-12-15' })
      .expect(403);
    await request(h.http)
      .post(`/v1/admin/finance/payouts/${p?.id ?? ''}/mark-paid`)
      .set(...bearer(admin.token))
      .set(...idem())
      .send({ reference: 'UTR998877665', paidOn: '2026-12-15', note: 'NEFT batch 12' })
      .expect(204);
    expect(await payoutOf(plan.id)).toMatchObject({
      status: 'paid',
      paid_reference: 'UTR998877665',
    });
    const audit = await h.pool.query<{ details: { reference: string } }>(
      `SELECT details FROM admin_actions WHERE action = 'payout.mark_paid' AND target_id = $1`,
      [p?.id],
    );
    expect(audit.rows[0]?.details.reference).toBe('UTR998877665');
    const sent = await h.pool.query(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND kind = 'payout_sent'`,
      [host.id],
    );
    expect(sent.rows.length).toBe(1);
    // Paying twice is refused.
    await request(h.http)
      .post(`/v1/admin/finance/payouts/${p?.id ?? ''}/mark-paid`)
      .set(...bearer(admin.token))
      .set(...idem())
      .send({ reference: 'UTR998877666', paidOn: '2026-12-15' })
      .expect(409);
    const detail = (
      await request(h.http)
        .get(`/v1/admin/finance/events/${plan.id}`)
        .set(...bearer(support.token))
        .expect(200)
    ).body as FinanceEventDetail;
    expect(detail.payments).toHaveLength(2);
    expect(detail.steps.at(-1)).toEqual({ key: 'net', amountPaise: 88_024 });
    expect(detail.steps.reduce((n, s) => (s.key === 'net' ? n : n + s.amountPaise), 0)).toBe(
      88_024,
    );
    expect(detail.audit.map((a) => a.action)).toContain('payout.mark_paid');
  });

  it('a refund after the payout is owed back and comes off the next payout', async () => {
    // An admin refund of a checked-in seat after the money went out (e.g. a goodwill gesture).
    const refundId = '0193f1c2-0000-7000-8000-00000000f001';
    await h.pool.query(
      `INSERT INTO refunds (id, payment_id, amount_paise, reason, status, provider_refund_id, processed_at)
       VALUES ($1, $2, $3, 'ADMIN', 'processed', 'cf-late-refund', now())`,
      [refundId, paid[0], PRICE],
    );
    await h.pool.query(
      `UPDATE payments SET refunded_paise = $2, status = 'refunded' WHERE id = $1`,
      [paid[0], PRICE],
    );
    await h.app.get(ManualPayoutsService).onRefundSettled('cf-late-refund');
    await h.app.get(ManualPayoutsService).onRefundSettled('cf-late-refund');
    expect(await h.app.get(PayoutsService).owedBack(host.id)).toBe(44_012);

    const next = await plot(h, host, { pricePaise: PRICE });
    const c = await member(h);
    await buy(c, next.id);
    await finish(next.id, [c.id], 25 * HOUR);
    await h.app.get(PayoutsService).createDue();
    expect(await payoutOf(next.id)).toMatchObject({
      net_paise: 0,
      carry_over_paise: 44_012,
      status: 'paid',
    });
    expect(await h.app.get(PayoutsService).owedBack(host.id)).toBe(0);
    const hostView = (
      await request(h.http)
        .get(`/v1/admin/finance/hosts/${host.id}`)
        .set(...bearer(support.token))
        .expect(200)
    ).body as FinanceHostDetail;
    expect(hostView.totals.owedBackPaise).toBe(0);
    expect(hostView.payouts.length).toBeGreaterThanOrEqual(2);
  });

  it('changing payout details while a payout waits holds it for an admin; release puts it back', async () => {
    const other = await approvedHost();
    const p2 = await plot(h, other, { pricePaise: PRICE });
    const d = await member(h);
    await buy(d, p2.id);
    await finish(p2.id, [d.id], 60 * HOUR);
    await h.app.get(PayoutsService).createDue();
    expect(await payoutOf(p2.id)).toMatchObject({
      status: 'on_hold',
      hold_reason: 'MISSING_PAYOUT_DETAILS',
    });
    await putDetails(other, { kind: 'upi', holderName: 'Asha Rao', upiId: 'asha@ybl' }).expect(200);
    expect(await payoutOf(p2.id)).toMatchObject({ status: 'due', hold_reason: null });
    await putDetails(other, {
      kind: 'upi',
      holderName: 'Asha Rao',
      upiId: 'someone.else@ybl',
    }).expect(200);
    expect(await payoutOf(p2.id)).toMatchObject({
      status: 'on_hold',
      hold_reason: 'DETAILS_CHANGED',
    });
    const badge = await request(h.http)
      .get('/v1/admin/finance/badge')
      .set(...bearer(support.token))
      .expect(200);
    expect(badge.body.detailsChanged).toBeGreaterThanOrEqual(1);
    const id = (await payoutOf(p2.id))?.id ?? '';
    await request(h.http)
      .post(`/v1/admin/payouts/${id}/release`)
      .set(...bearer(admin.token))
      .send({ note: 'Called the host, change confirmed' })
      .expect(204);
    expect((await payoutOf(p2.id))?.status).toBe('due');
    await request(h.http)
      .post(`/v1/admin/finance/payouts/${id}/hold`)
      .set(...bearer(admin.token))
      .send({ note: 'Bank bounced the last transfer' })
      .expect(204);
    expect(await payoutOf(p2.id)).toMatchObject({ status: 'on_hold', hold_reason: 'ADMIN_HOLD' });
  });

  it('summarises the period and exports the ledger', async () => {
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * 24 * HOUR).toISOString().slice(0, 10);
    const s = (
      await request(h.http)
        .get(`/v1/admin/finance/summary?from=${from}&to=${today}`)
        .set(...bearer(support.token))
        .expect(200)
    ).body as FinanceSummary;
    expect(s.receivedPaise).toBeGreaterThanOrEqual(PRICE * 4);
    expect(s.ticketsSold).toBeGreaterThanOrEqual(4);
    expect(s.paidToHostsPaise).toBeGreaterThanOrEqual(88_024);
    expect(s.cancellations).toBeGreaterThanOrEqual(1);
    await request(h.http)
      .get(`/v1/admin/finance/summary?from=${today}&to=${from}`)
      .set(...bearer(support.token))
      .expect(400);
    const ledger = await request(h.http)
      .get(`/v1/admin/finance/export/ledger?from=${from}&to=${today}`)
      .set(...bearer(support.token))
      .expect(200);
    expect(ledger.text.split('\r\n')[0]).toBe(
      'Date (IST),Type,Plan,Reference,Amount (INR),Platform fee,GST on fee,Host share,Method / reason',
    );
    expect(ledger.text).toContain(',payout,');
    expect(ledger.text).toContain('UTR998877665');
  });
});

describe('Easy Split, fully automatic (D-236)', () => {
  it('only with a gateway that splits; hosts sell before adding payout details, and those seats split once the vendor is active (D-238)', async () => {
    await request(h.http)
      .put('/v1/admin/settings/payout_method')
      .set(...bearer(admin.token))
      .send({ value: 3 })
      .expect(400);
    await request(h.http)
      .put('/v1/admin/settings/payout_method')
      .set(...bearer(admin.token))
      .send({ value: 1 })
      .expect(200);
    const host = await approvedHost();
    // No payout details yet: the plan still goes on sale.
    const plan = await plot(h, host, { pricePaise: PRICE });
    const buyer = await member(h);
    await buy(buyer, plan.id);
    await drain();
    const splits = h.app.get(EasySplitService);
    expect(await splits.catchUp(new Date(Date.now() + 3 * 60_000))).toBe(0);
    await splits.runDue(new Date(Date.now() + 3 * 60_000));
    expect(http.calls.filter((c) => c.path.startsWith('/easy-split/orders/'))).toHaveLength(0);

    // The host adds details later; once Cashfree activates the vendor, the earlier seat is split.
    await putDetails(host, {
      kind: 'upi',
      holderName: 'Asha Rao',
      upiId: 'asha@okaxis',
      pan: 'abcpe1234k',
      email: 'asha@example.com',
    }).expect(200);
    const vendorId = String(
      http.calls.filter((c) => c.path === '/easy-split/vendors').at(-1)?.body?.vendor_id,
    );
    await deliver(
      cashfreeFixture('vendor-status.webhook', { vendor_id: vendorId, status: 'ACTIVE' }),
    );
    expect(await splits.catchUp(new Date(Date.now() + 4 * 60_000))).toBe(1);
    expect(await splits.catchUp(new Date(Date.now() + 4 * 60_000))).toBe(0);
    await splits.runDue(new Date(Date.now() + 4 * 60_000));
    const split = http.calls.filter((c) => c.path.startsWith('/easy-split/orders/'));
    expect(split).toHaveLength(1);
    expect(split[0]?.body).toMatchObject({ split: [{ vendor_id: vendorId }] });
    http.calls.length = 0;
  });

  it('splits each seat after payment, releases at the payout, takes back no-shows, settles with the UTR', async () => {
    const host = await approvedHost();
    // Easy Split needs PAN and email for Cashfree's vendor KYC.
    await putDetails(host, { kind: 'upi', holderName: 'Kiran Das', upiId: 'kiran@okaxis' }).expect(
      400,
    );
    const saved = (
      await putDetails(host, {
        kind: 'upi',
        holderName: 'Kiran Das',
        upiId: 'kiran@okaxis',
        pan: 'abcde1234f',
        email: 'kiran@example.com',
      }).expect(200)
    ).body as PayoutDetailsView;
    expect(saved.vendorStatus).toBe('pending');
    const vendor = http.calls.find((c) => c.path === '/easy-split/vendors');
    expect(vendor?.body).toMatchObject({
      upi: { vpa: 'kiran@okaxis', account_holder: 'Kiran Das' },
      kyc_details: { pan: 'ABCDE1234F' },
      schedule_option: 2,
      verify_account: true,
    });
    const vendorId = String(vendor?.body?.vendor_id);
    await deliver(
      cashfreeFixture('vendor-status.webhook', { vendor_id: vendorId, status: 'ACTIVE' }),
    );
    const far = await request(h.http)
      .post('/v1/events')
      .set(...bearer(host.token))
      .set(...idem())
      .send(
        await planBody(h, {
          pricePaise: PRICE,
          startsAt: new Date(Date.now() + 60 * 24 * HOUR).toISOString(),
          endsAt: new Date(Date.now() + 60 * 24 * HOUR + 3 * HOUR).toISOString(),
        }),
      );
    expect(far.status).toBe(403);
    expect(far.body.error.details.reason).toBe('PAID_TOO_FAR_AHEAD');
    const plan = await plot(h, host, { pricePaise: PRICE });
    const [a, b] = [await member(h), await member(h)];
    await buy(a, plan.id);
    await buy(b, plan.id);
    await drain();
    const splits = h.app.get(EasySplitService);
    // Not before Cashfree's two minutes.
    await splits.runDue(new Date());
    expect(http.calls.filter((c) => c.path.endsWith('/split'))).toHaveLength(0);
    await splits.runDue(new Date(Date.now() + 3 * 60_000));
    const splitCalls = http.calls.filter((c) => c.path.startsWith('/easy-split/orders/'));
    expect(splitCalls).toHaveLength(2);
    expect(splitCalls[0]?.body).toMatchObject({
      split: [{ vendor_id: vendorId, amount: 440.12 }],
      disable_split: true,
    });

    // Only a came; the payout is released 48 h after the end.
    await finish(plan.id, [a.id], 25 * HOUR);
    await h.app.get(PayoutsService).createDue();
    expect(await payoutOf(plan.id)).toMatchObject({
      method: 'easy_split',
      status: 'scheduled',
      manual_paise: 0,
    });
    await h.app.get(ManualPayoutsService).advanceDue(new Date(Date.now() + 24 * HOUR));
    expect((await payoutOf(plan.id))?.status).toBe('settling');
    expect(http.calls.filter((c) => c.path.includes('/settlement-eligibility/'))).toHaveLength(1);
    const debit = http.calls.find((c) => c.path === `/easy-split/vendors/${vendorId}/adjustment`);
    expect(debit?.body).toMatchObject({
      transfer_from: 'VENDOR',
      transfer_type: 'ON_DEMAND',
      transfer_amount: 440.12,
    });

    await deliver(
      cashfreeFixture('vendor-settlement.webhook', {
        vendor_id: vendorId,
        utr: 'CFUTR123456',
        payment_till: new Date(Date.now() + 25 * HOUR).toISOString(),
        type: 'VENDOR_SETTLEMENT_SUCCESS',
      }),
    );
    expect(await payoutOf(plan.id)).toMatchObject({
      status: 'paid',
      paid_reference: 'CFUTR123456',
    });
    const list = (
      await request(h.http)
        .get(`/v1/admin/finance/hosts/${host.id}`)
        .set(...bearer(admin.token))
        .expect(200)
    ).body as FinanceHostDetail;
    const row = list.payouts.find((p) => p.eventId === plan.id);
    expect(row?.method).toBe('easy_split');
    expect(row?.splits.map((s) => s.status).sort()).toEqual(['debited', 'released']);
    await request(h.http)
      .put('/v1/admin/settings/payout_method')
      .set(...bearer(admin.token))
      .send({ value: 0 })
      .expect(200);
  });
});
