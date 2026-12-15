import { feeBreakdown, type GeoPoint } from '@touchgrass/shared';
import { eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { pepperedHash, randomToken } from '../common/auth/hashing.js';
import { Sealer } from '../common/crypto/sealed.js';
import type { Tx } from '../infra/database/database.module.js';
import {
  eventHosts,
  events,
  hostPayoutDetails,
  payments,
  paymentSplits,
  payouts,
  payoutTransfers,
  refunds,
  rsvps,
} from '../infra/database/schema/index.js';
import { istDayStart, vendorIdFor } from '../modules/payments/payment.policy.js';
import { seedInterestId } from './taxonomy.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const FEE_BPS = 1000;
const PRICE = 49_900;

export interface FinanceSeedVenue {
  id: string;
  address: string;
  name: string;
  hoodId: string | null;
  lat: number;
  lng: number;
}

export interface FinanceSeedContext {
  cityId: string;
  interestIds: string[];
  /** Approved hosts: [bank + active Cashfree vendor, UPI, no payout details]. */
  hosts: string[];
  buyers: string[];
  venue: FinanceSeedVenue;
  payoutDetailsKey: string;
}

/** The finance console and host dashboard's seeded plans, one per payout state (D-236). */
export const FINANCE_PLANS = [
  { slug: 'seedfin000', title: 'Sunset photography walk', host: 1, state: 'scheduled' },
  { slug: 'seedfin001', title: 'Terrace pottery night', host: 1, state: 'due' },
  { slug: 'seedfin002', title: 'Old city food crawl', host: 0, state: 'overdue' },
  { slug: 'seedfin003', title: 'Acoustic jam session', host: 0, state: 'paid' },
  { slug: 'seedfin004', title: 'Rooftop salsa night', host: 1, state: 'details_changed' },
  { slug: 'seedfin005', title: 'Weekend trek briefing', host: 2, state: 'missing_details' },
  { slug: 'seedfin006', title: 'Craft beer tasting', host: 0, state: 'settling' },
] as const;
export const SEED_PAID_UTR = 'UTIB0001234567';

/**
 * Seeds paid plans whose payouts sit in every state (scheduled, due today, overdue, paid with a UTR, held for a
 * details change, held for missing details, settling through Cashfree Easy Split), a cancellation with its
 * refund, and payout details for two hosts (bank with an active Cashfree vendor; UPI). Idempotent by slug.
 */
export async function seedFinance(
  tx: Tx,
  ctx: FinanceSeedContext,
  now: Date = new Date(),
): Promise<number> {
  const [bankHost, upiHost] = ctx.hosts;
  if (!bankHost || !upiHost || ctx.hosts.length < 3 || ctx.buyers.length < 3) return 0;
  const sealer = new Sealer(ctx.payoutDetailsKey);
  const details = [
    {
      userId: bankHost,
      kind: 'bank' as const,
      holderName: 'Seed Host One',
      secret: { accountNumber: '50100123456789', pan: 'ABCDE1234F' },
      last4: '6789',
      ifsc: 'HDFC0001234',
      email: 'host1@example.com',
      vendorId: vendorIdFor(bankHost),
      vendorStatus: 'active' as const,
    },
    {
      userId: upiHost,
      kind: 'upi' as const,
      holderName: 'Seed Host Two',
      secret: { upiId: 'seedhost2@okhdfcbank' },
      last4: 'bank',
      ifsc: null,
      email: null,
      vendorId: null,
      vendorStatus: null,
    },
  ];
  for (const d of details)
    await tx
      .insert(hostPayoutDetails)
      .values({
        userId: d.userId,
        kind: d.kind,
        holderName: d.holderName,
        sealed: sealer.seal(JSON.stringify(d.secret), `payout-details:${d.userId}`),
        last4: d.last4,
        ifsc: d.ifsc,
        email: d.email,
        vendorId: d.vendorId,
        vendorStatus: d.vendorStatus,
      })
      .onConflictDoNothing();

  let created = 0;
  for (const [n, plan] of FINANCE_PLANS.entries()) {
    const [exists] = await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, plan.slug))
      .limit(1);
    if (exists) continue;
    const hostId = ctx.hosts[plan.host] as string;
    const endedAgo =
      plan.state === 'scheduled' ? 6 * HOUR : plan.state === 'overdue' ? 5 * DAY : 3 * DAY;
    const endsAt = new Date(now.getTime() - endedAgo - n * HOUR);
    const startsAt = new Date(endsAt.getTime() - 3 * HOUR);
    const point: GeoPoint = { lat: ctx.venue.lat, lng: ctx.venue.lng };
    const eventId = uuidv7();
    await tx.insert(events).values({
      id: eventId,
      slug: plan.slug,
      type: 'plan',
      status: 'completed',
      title: plan.title,
      description: 'Ticket covers the host’s costs and a drink.',
      categoryInterestId: seedInterestId(ctx.interestIds, 'cafes'),
      cityId: ctx.cityId,
      neighbourhoodId: ctx.venue.hoodId,
      venueId: ctx.venue.id,
      location: point,
      address: ctx.venue.address,
      placeName: ctx.venue.name,
      approxCenter: point,
      startsAt,
      endsAt,
      capacity: 12,
      minGroupSize: 3,
      pricePaise: PRICE,
      refundPolicy: { kind: 'full', cutoffHours: 24, partialPct: null },
      visibility: 'public',
      indoor: true,
      accessibility: { stepFree: true, accessibleRestroom: true, quietSpace: false },
      creatorUserId: hostId,
      completedAt: endsAt,
      publishedAt: new Date(startsAt.getTime() - 20 * DAY),
    });
    await tx.insert(eventHosts).values({ eventId, userId: hostId, role: 'host' });
    await tx.insert(rsvps).values({
      eventId,
      userId: hostId,
      status: 'checked_in',
      checkedInAt: startsAt,
      checkInMethod: 'qr',
    });
    const share = feeBreakdown(PRICE, FEE_BPS);
    // Three buyers; on the "due" plan the third cancelled in time and was refunded in full.
    const kept: string[] = [];
    for (let j = 0; j < 3; j += 1) {
      const userId = ctx.buyers[(n * 3 + j) % ctx.buyers.length] as string;
      const capturedAt = new Date(startsAt.getTime() - (4 + j) * DAY);
      const cancelled = plan.state === 'due' && j === 2;
      const seq = await tx.execute<{ n: number }>(
        sql`SELECT nextval('receipt_number_seq')::int AS n`,
      );
      const id = uuidv7();
      await tx.insert(payments).values({
        id,
        eventId,
        userId,
        holderUserId: userId,
        kind: 'seat',
        status: cancelled ? 'refunded' : 'captured',
        amountPaise: PRICE,
        refundedPaise: cancelled ? PRICE : 0,
        feeBps: FEE_BPS,
        providerOrderId: `order_seed${plan.slug}${String(j)}`,
        providerPaymentId: `pay_seed${plan.slug}${String(j)}`,
        method: 'upi',
        checkoutTokenHash: pepperedHash('seed', randomToken()),
        holdExpiresAt: new Date(capturedAt.getTime() + 10 * 60_000),
        capturedAt,
        receiptNumber: `TG-${String(capturedAt.getUTCFullYear())}-${String(seq.rows[0]?.n ?? 0).padStart(6, '0')}`,
        createdAt: capturedAt,
      });
      if (cancelled) {
        await tx.insert(refunds).values({
          id: uuidv7(),
          paymentId: id,
          amountPaise: PRICE,
          reason: 'BEFORE_CUTOFF',
          status: 'processed',
          providerRefundId: `rfnd_seed${plan.slug}`,
          processedAt: new Date(capturedAt.getTime() + DAY),
        });
        continue;
      }
      await tx
        .insert(rsvps)
        .values({
          eventId,
          userId,
          status: 'checked_in',
          checkedInAt: new Date(startsAt.getTime() + j * 300_000),
          checkInMethod: 'qr',
        })
        .onConflictDoNothing();
      kept.push(id);
      if (plan.state === 'settling')
        await tx.insert(paymentSplits).values({
          paymentId: id,
          eventId,
          hostUserId: hostId,
          vendorId: vendorIdFor(hostId),
          providerOrderId: `order_seed${plan.slug}${String(j)}`,
          amountPaise: share.hostNetPaise,
          status: 'released',
          nextAttemptAt: new Date(capturedAt.getTime() + 3 * 60_000),
          deadlineAt: new Date(capturedAt.getTime() + DAY),
          splitAt: new Date(capturedAt.getTime() + 3 * 60_000),
          releasedAt: new Date(endsAt.getTime() + 2 * DAY),
        });
    }
    const dueAt =
      plan.state === 'due'
        ? new Date(Math.max(istDayStart(now).getTime(), now.getTime() - HOUR))
        : new Date(endsAt.getTime() + 2 * DAY);
    const status =
      plan.state === 'scheduled'
        ? 'scheduled'
        : plan.state === 'due' || plan.state === 'overdue'
          ? 'due'
          : plan.state === 'paid'
            ? 'paid'
            : plan.state === 'settling'
              ? 'settling'
              : 'on_hold';
    const net = share.hostNetPaise * kept.length;
    const payoutId = uuidv7();
    await tx.insert(payouts).values({
      id: payoutId,
      eventId,
      hostUserId: hostId,
      method: plan.state === 'settling' ? 'easy_split' : 'manual',
      status,
      holdReason:
        plan.state === 'details_changed'
          ? 'DETAILS_CHANGED'
          : plan.state === 'missing_details'
            ? 'MISSING_PAYOUT_DETAILS'
            : null,
      dueAt,
      grossPaise: PRICE * 3,
      refundsPaise: PRICE * 3 - PRICE * kept.length,
      platformFeePaise: share.platformFeePaise * kept.length,
      gstPaise: share.gstPaise * kept.length,
      netPaise: net,
      paidSeats: kept.length,
      checkedInSeats: kept.length,
      withheldPaise: 0,
      maxNetPaise: net,
      paidAt: plan.state === 'paid' ? new Date(dueAt.getTime() - 6 * HOUR) : null,
      paidOn:
        plan.state === 'paid'
          ? new Date(dueAt.getTime() - 6 * HOUR).toISOString().slice(0, 10)
          : null,
      paidReference: plan.state === 'paid' ? SEED_PAID_UTR : null,
      releasedAt: plan.state === 'settling' ? new Date(endsAt.getTime() + 2 * DAY) : null,
      scheduledNotifiedAt: new Date(endsAt.getTime() + DAY),
    });
    await tx.insert(payoutTransfers).values(
      kept.map((paymentId) => ({
        id: uuidv7(),
        payoutId,
        paymentId,
        amountPaise: share.hostNetPaise,
        status: plan.state === 'paid' ? ('processed' as const) : ('pending' as const),
      })),
    );
    created += 1;
  }
  return created;
}
