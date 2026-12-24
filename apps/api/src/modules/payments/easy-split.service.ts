import { Inject, Injectable, Logger } from '@nestjs/common';
import { feeBreakdown } from '@touchgrass/shared';
import { and, asc, eq, gt, inArray, isNotNull, lte, ne, notExists, sql } from 'drizzle-orm';
import { PaymentsGateway } from '../../adapters/payments/payments.port.js';
import { DB, type Database } from '../../infra/database/database.module.js';
import {
  hostPayoutDetails,
  payments,
  paymentSplits,
  payouts as payoutRows,
  refunds,
} from '../../infra/database/schema/index.js';
import { EventStore } from '../events/event-store.service.js';
import { AppSettingsService } from '../platform/app-settings.service.js';
import { paidPlanBlock, splitRetryAt, SPLIT_WAIT_MS } from './payment.policy.js';
import { PayoutDetailsService } from './payout-details.service.js';
import { PayoutsService } from './payouts.service.js';
import { TICKET_KINDS } from './payments.service.js';

type SplitRow = typeof paymentSplits.$inferSelect;

/**
 * Easy Split, fully automatic (D-236). When a paid seat's payment is verified, its host share (ticket price minus
 * the platform fee and GST on it, D-069) is split to the host's Cashfree vendor account at least two minutes
 * later (Cashfree's rule), retried with backoff until the order split delay runs out; Cashfree's Defer Settlement
 * then holds it until the plan's payout releases it. A payment that could not be split in time is paid by hand.
 */
@Injectable()
export class EasySplitService {
  private readonly logger = new Logger(EasySplitService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly gateway: PaymentsGateway,
    private readonly payouts: PayoutsService,
    private readonly details: PayoutDetailsService,
    private readonly store: EventStore,
    private readonly settings: AppSettingsService,
  ) {}

  /** `payment.captured` (worker): queue the seat's split when Easy Split is on and the host's vendor is active. */
  async schedule(paymentId: string, now: Date = new Date()): Promise<boolean> {
    const [p] = await this.db.select().from(payments).where(eq(payments.id, paymentId));
    if (
      !p?.providerOrderId ||
      !p.capturedAt ||
      p.method === 'credit' ||
      !(TICKET_KINDS as readonly string[]).includes(p.kind)
    )
      return false;
    if ((await this.payouts.newPayoutMethod()) !== 'easy_split') return false;
    const hosts = await this.store.hosts(p.eventId);
    const core = await this.store.core(p.eventId);
    const hostId = hosts.find((h) => h.role === 'host')?.userId ?? core?.creatorUserId;
    if (!hostId) return false;
    const vendor = await this.details.vendorOf(hostId);
    if (vendor.status !== 'active' || !vendor.vendorId) return false;
    const share = feeBreakdown(p.amountPaise, p.feeBps).hostNetPaise;
    if (share <= 0) return false;
    const delayHours = await this.settings.get('cashfree_split_delay_hours');
    const inserted = await this.db
      .insert(paymentSplits)
      .values({
        paymentId: p.id,
        eventId: p.eventId,
        hostUserId: hostId,
        vendorId: vendor.vendorId,
        providerOrderId: p.providerOrderId,
        amountPaise: share,
        status: 'pending',
        nextAttemptAt: new Date(Math.max(now.getTime(), p.capturedAt.getTime() + SPLIT_WAIT_MS)),
        deadlineAt: new Date(p.capturedAt.getTime() + delayHours * 3_600_000),
      })
      .onConflictDoNothing()
      .returning({ id: paymentSplits.paymentId });
    return inserted.length > 0;
  }

  /**
   * Every minute, before `runDue`: seats sold while the host had no active vendor account (D-238: anyone may sell
   * before adding payout details) are queued once the account turns active, as long as Cashfree's split window is
   * still open. `schedule` skips seats whose host still has no active vendor, so they stay on the manual list.
   */
  async catchUp(now: Date = new Date()): Promise<number> {
    if ((await this.payouts.newPayoutMethod()) !== 'easy_split') return 0;
    const delayHours = await this.settings.get('cashfree_split_delay_hours');
    const since = new Date(now.getTime() - delayHours * 3_600_000);
    // Seats sold while a vendor was already active were queued at capture, so only vendors that turned active
    // inside the split window can have seats waiting: with none (the usual minute), this is one indexed query.
    const [recent] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(hostPayoutDetails)
      .where(
        and(eq(hostPayoutDetails.vendorStatus, 'active'), gt(hostPayoutDetails.updatedAt, since)),
      );
    if (!recent?.n) return 0;
    const rows = await this.db
      .select({ id: payments.id, eventId: payments.eventId })
      .from(payments)
      .where(
        and(
          isNotNull(payments.providerOrderId),
          gt(payments.capturedAt, since),
          ne(payments.method, 'credit'),
          inArray(payments.kind, [...TICKET_KINDS]),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(paymentSplits)
              .where(eq(paymentSplits.paymentId, payments.id)),
          ),
        ),
      )
      .orderBy(asc(payments.capturedAt))
      .limit(2000);
    // Only seats whose host now has an active vendor, so seats of hosts without one never crowd them out.
    const hostOf = new Map<string, string | undefined>();
    for (const eventId of new Set(rows.map((r) => r.eventId))) {
      const hosts = await this.store.hosts(eventId);
      hostOf.set(
        eventId,
        hosts.find((h) => h.role === 'host')?.userId ??
          (await this.store.core(eventId))?.creatorUserId,
      );
    }
    const active = new Set<string>();
    for (const hostId of new Set([...hostOf.values()].filter((h): h is string => !!h)))
      if ((await this.details.vendorOf(hostId)).status === 'active') active.add(hostId);
    let queued = 0;
    for (const r of rows) {
      const hostId = hostOf.get(r.eventId);
      if (!hostId || !active.has(hostId)) continue;
      if (await this.schedule(r.id, now)) queued += 1;
      if (queued >= 200) break;
    }
    return queued;
  }

  /** Every minute: splits whose time came. Past the deadline they expire (the payout pays that seat by hand). */
  async runDue(now: Date = new Date()): Promise<number> {
    const due = await this.db
      .select()
      .from(paymentSplits)
      .where(
        and(
          inArray(paymentSplits.status, ['pending', 'failed']),
          lte(paymentSplits.nextAttemptAt, now),
        ),
      )
      .orderBy(asc(paymentSplits.nextAttemptAt))
      .limit(100);
    for (const s of due) await this.attempt(s, now);
    return due.length;
  }

  private async attempt(s: SplitRow, now: Date): Promise<void> {
    if (now.getTime() >= s.deadlineAt.getTime()) {
      await this.db
        .update(paymentSplits)
        .set({ status: 'expired' })
        .where(eq(paymentSplits.paymentId, s.paymentId));
      return;
    }
    // Once the plan's payout is frozen it already counted this seat as a manual transfer: splitting it now would
    // pay the host twice (launch audit, D-239). This only happens if split delay outlasts the payout delay.
    const [frozen] = await this.db
      .select({ id: payoutRows.id })
      .from(payoutRows)
      .where(eq(payoutRows.eventId, s.eventId))
      .limit(1);
    if (frozen) {
      await this.db
        .update(paymentSplits)
        .set({ status: 'expired', lastError: 'Payout already frozen' })
        .where(eq(paymentSplits.paymentId, s.paymentId));
      return;
    }
    // A refund before the split (a cancel inside the window) leaves less to split; a full one, nothing. Refunds
    // still being sent count too (D-239): the money is already promised back to the buyer.
    const [p] = await this.db.select().from(payments).where(eq(payments.id, s.paymentId));
    const [promised] = await this.db
      .select({ n: sql<number>`coalesce(sum(${refunds.amountPaise}), 0)::int` })
      .from(refunds)
      .where(and(eq(refunds.paymentId, s.paymentId), ne(refunds.status, 'failed')));
    const refunded = Math.max(p?.refundedPaise ?? 0, promised?.n ?? 0);
    const kept = p ? Math.max(0, p.amountPaise - refunded) : 0;
    const amount = p ? feeBreakdown(kept, p.feeBps).hostNetPaise : 0;
    if (amount <= 0) {
      await this.db
        .update(paymentSplits)
        .set({ status: 'expired', lastError: 'Refunded before the split' })
        .where(eq(paymentSplits.paymentId, s.paymentId));
      return;
    }
    try {
      await this.gateway.splitPayment({
        providerOrderId: s.providerOrderId,
        vendorId: s.vendorId,
        amountPaise: amount,
        tags: { paymentId: s.paymentId, eventId: s.eventId },
        idempotencyKey: `split-${s.paymentId}`,
      });
      await this.db
        .update(paymentSplits)
        .set({ status: 'split', splitAt: now, amountPaise: amount, lastError: null })
        .where(eq(paymentSplits.paymentId, s.paymentId));
    } catch (err) {
      this.logger.warn(`Split for payment ${s.paymentId} failed: ${String(err)}`);
      await this.db
        .update(paymentSplits)
        .set({
          status: 'failed',
          attempts: s.attempts + 1,
          nextAttemptAt: splitRetryAt(now, s.attempts + 1),
          lastError: String(err).slice(0, 500),
        })
        .where(eq(paymentSplits.paymentId, s.paymentId));
    }
  }

  async forEvent(eventId: string): Promise<SplitRow[]> {
    return this.db.select().from(paymentSplits).where(eq(paymentSplits.eventId, eventId));
  }

  async forEvents(eventIds: string[]): Promise<SplitRow[]> {
    if (eventIds.length === 0) return [];
    return this.db.select().from(paymentSplits).where(inArray(paymentSplits.eventId, eventIds));
  }

  /** Splits still failing with under six hours to their deadline (the console's alert). */
  async failingNearDeadline(now: Date = new Date()): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(paymentSplits)
      .where(
        and(
          eq(paymentSplits.status, 'failed'),
          lte(paymentSplits.deadlineAt, new Date(now.getTime() + 6 * 3_600_000)),
        ),
      );
    return row?.n ?? 0;
  }

  /**
   * The paid-plan gate (EventHooks): a plan can be sold at most `max_paid_sale_days` ahead (Cashfree defers vendor
   * settlement for a fixed number of days). Payout details can come later (D-238).
   */
  async paidPlanBlock(
    _userId: string,
    startsAt: Date,
    now: Date = new Date(),
  ): Promise<string | null> {
    const maxDays = await this.settings.get('max_paid_sale_days');
    return paidPlanBlock({ startsAt, now, maxDays });
  }
}
