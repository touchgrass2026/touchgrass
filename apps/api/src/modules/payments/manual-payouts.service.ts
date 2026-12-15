import { Inject, Injectable, Logger } from '@nestjs/common';
import { formatPaise, type MarkPayoutPaidBody } from '@touchgrass/shared';
import { and, asc, eq, inArray, lte, ne, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { PaymentsGateway } from '../../adapters/payments/payments.port.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { DB, type Database } from '../../infra/database/database.module.js';
import {
  payments,
  paymentSplits,
  payoutCarryOvers,
  payouts,
  payoutTransfers,
  refunds,
} from '../../infra/database/schema/index.js';
import { EventStore } from '../events/event-store.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  adminHoldAllowed,
  clawbackFor,
  istDayStart,
  markPaidBlock,
  easySplitPortions,
  vendorDebitFor,
} from './payment.policy.js';
import { PayoutDetailsService } from './payout-details.service.js';
import { PayoutsService } from './payouts.service.js';

/**
 * The life of a manual or Easy Split payout after it is frozen (D-236): becoming due, Easy Split splits and
 * settlements (falling back to a manual transfer when they cannot happen), an admin recording a transfer or
 * holding one, and refunds after a payout was sent carried into the host's next payout.
 */
@Injectable()
export class ManualPayoutsService {
  private readonly logger = new Logger(ManualPayoutsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly gateway: PaymentsGateway,
    private readonly payouts: PayoutsService,
    private readonly details: PayoutDetailsService,
    private readonly store: EventStore,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Every 15 minutes: scheduled payouts whose due time came. Manual ones become `due` (the admin's to-pay list);
   * Easy Split ones are released to Cashfree for settlement.
   */
  async advanceDue(now: Date = new Date()): Promise<number> {
    const ready = await this.db
      .select()
      .from(payouts)
      .where(
        and(
          inArray(payouts.method, ['manual', 'easy_split']),
          eq(payouts.status, 'scheduled'),
          lte(payouts.dueAt, now),
        ),
      )
      .orderBy(asc(payouts.dueAt))
      .limit(200);
    for (const p of ready) {
      if (p.method === 'manual')
        await this.db
          .update(payouts)
          .set({ status: 'due' })
          .where(and(eq(payouts.id, p.id), eq(payouts.status, 'scheduled')));
      else await this.releaseEasySplit(p.id, now);
    }
    return ready.length;
  }

  /**
   * Easy Split release (D-236), once the payout is due and nothing holds it: every split seat the host earned is
   * made eligible for settlement now (Cashfree pays the vendor on its cycle); a no-show seat's share (and money
   * owed back for earlier refunds) is taken back from the vendor's balance. Seats that were never split are the
   * manual part, which an admin sends by hand.
   */
  async releaseEasySplit(payoutId: string, now: Date = new Date()): Promise<void> {
    const [p] = await this.db
      .update(payouts)
      .set({ status: 'processing' })
      .where(
        and(
          eq(payouts.id, payoutId),
          eq(payouts.method, 'easy_split'),
          eq(payouts.status, 'scheduled'),
        ),
      )
      .returning();
    if (!p) return;
    const [allocations, splits] = await Promise.all([
      this.db
        .select({ paymentId: payoutTransfers.paymentId, amountPaise: payoutTransfers.amountPaise })
        .from(payoutTransfers)
        .where(eq(payoutTransfers.payoutId, p.id)),
      this.db
        .select({
          s: paymentSplits,
          amount: payments.amountPaise,
          refunded: payments.refundedPaise,
        })
        .from(paymentSplits)
        .innerJoin(payments, eq(payments.id, paymentSplits.paymentId))
        .where(and(eq(paymentSplits.eventId, p.eventId), eq(paymentSplits.status, 'split'))),
    ]);
    const earned = new Map(allocations.map((a) => [a.paymentId, a.amountPaise]));
    const portions = easySplitPortions({
      allocations,
      splitPaymentIds: new Set(splits.map((x) => x.s.paymentId)),
      carryOverPaise: p.carryOverPaise,
    });
    let failed = false;
    for (const { s, amount, refunded } of splits) {
      const mine = earned.get(s.paymentId) ?? 0;
      const debit = vendorDebitFor({
        splitPaise: s.amountPaise,
        paymentPaise: amount,
        refundedPaise: refunded,
        earnedPaise: mine,
      });
      try {
        if (mine > 0)
          await this.gateway.releaseSplit({
            providerOrderId: s.providerOrderId,
            vendorId: s.vendorId,
            at: now,
          });
        if (debit > 0)
          await this.gateway.debitVendor({
            vendorId: s.vendorId,
            amountPaise: debit,
            remark: `${p.id}-${s.paymentId}`,
          });
        await this.db
          .update(paymentSplits)
          .set({
            status: mine > 0 ? 'released' : 'debited',
            releasedAt: now,
            debitedPaise: debit,
          })
          .where(eq(paymentSplits.paymentId, s.paymentId));
      } catch (err) {
        failed = true;
        this.logger.warn(
          `Release of ${s.providerOrderId} for payout ${p.id} failed: ${String(err)}`,
        );
      }
    }
    const vendorId = splits[0]?.s.vendorId;
    if (portions.vendorCarryPaise > 0 && vendorId)
      try {
        await this.gateway.debitVendor({
          vendorId,
          amountPaise: portions.vendorCarryPaise,
          remark: `${p.id}-carry`,
        });
      } catch (err) {
        failed = true;
        this.logger.warn(`Carry-over debit for payout ${p.id} failed: ${String(err)}`);
      }
    await this.db
      .update(payouts)
      .set({
        status: portions.manualPaise > 0 ? 'due' : portions.autoPaise > 0 ? 'settling' : 'paid',
        paidAt: portions.manualPaise === 0 && portions.autoPaise === 0 ? now : null,
        releasedAt: now,
        manualPaise: portions.manualPaise,
        fallbackReason: failed ? 'RELEASE_FAILED' : p.fallbackReason,
      })
      .where(eq(payouts.id, p.id));
  }

  /** `VENDOR_SETTLEMENT_SUCCESS` / `_FAILED`: Cashfree paid (or could not pay) the host's settled splits. */
  async onVendorSettlement(
    e: {
      vendorId: string;
      outcome: 'processed' | 'failed';
      settlementId?: string;
      utr?: string;
      settledTill?: string;
    },
    now: Date = new Date(),
  ): Promise<boolean> {
    const hostId = await this.details.userForVendor(e.vendorId);
    if (!hostId) return false;
    const till = e.settledTill ? new Date(e.settledTill) : now;
    const settling = await this.db
      .select()
      .from(payouts)
      .where(and(eq(payouts.hostUserId, hostId), eq(payouts.status, 'settling')));
    let touched = 0;
    for (const p of settling) {
      // A settlement pays what was eligible before it; a payout released after it waits for the next one.
      if (!p.releasedAt || p.releasedAt.getTime() > till.getTime()) continue;
      if (e.outcome === 'failed') {
        await this.db
          .update(payouts)
          .set({ fallbackReason: 'SETTLEMENT_FAILED', settlementId: e.settlementId ?? null })
          .where(eq(payouts.id, p.id));
        touched += 1;
        continue;
      }
      const paid = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .update(payouts)
          .set({
            status: 'paid',
            paidAt: now,
            paidReference: e.utr?.slice(0, 40) ?? null,
            settlementId: e.settlementId ?? null,
            fallbackReason: null,
          })
          .where(and(eq(payouts.id, p.id), eq(payouts.status, 'settling')))
          .returning();
        if (row)
          await tx
            .update(payoutTransfers)
            .set({ status: 'processed' })
            .where(
              and(eq(payoutTransfers.payoutId, p.id), eq(payoutTransfers.status, 'processing')),
            );
        return row;
      });
      if (paid) {
        touched += 1;
        await this.notifySent(
          paid.hostUserId,
          paid.id,
          paid.eventId,
          paid.netPaise,
          paid.paidReference,
        );
      }
    }
    return touched > 0;
  }

  /** An admin sent the money and records the bank reference (UTR); audited in the same transaction. */
  async markPaid(
    adminId: string,
    payoutId: string,
    body: MarkPayoutPaidBody,
    now: Date = new Date(),
  ): Promise<void> {
    const p = await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for('update');
      if (!row) throw AppError.notFound('Payout');
      const block = markPaidBlock({
        method: row.method,
        status: row.status,
        manualPaise: row.manualPaise,
      });
      if (block)
        throw new AppError('CONFLICT', 'This payout cannot be marked as paid', { reason: block });
      await tx
        .update(payouts)
        .set({
          status: 'paid',
          paidAt: now,
          paidOn: body.paidOn,
          paidReference: body.reference,
          paidNote: body.note || null,
          markedPaidByUserId: adminId,
          fallbackReason: null,
        })
        .where(eq(payouts.id, row.id));
      await this.audit.record(
        {
          adminUserId: adminId,
          action: 'payout.mark_paid',
          targetType: 'payout',
          targetId: row.id,
          details: {
            eventId: row.eventId,
            netPaise: row.netPaise,
            reference: body.reference,
            paidOn: body.paidOn,
            note: body.note,
          },
        },
        tx,
      );
      return row;
    });
    await this.notifySent(p.hostUserId, p.id, p.eventId, p.netPaise, body.reference);
  }

  /** An admin holds a payout before it goes out (with a reason, audited). */
  async hold(adminId: string, payoutId: string, note: string): Promise<void> {
    const p = await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for('update');
      if (!row) throw AppError.notFound('Payout');
      if (!adminHoldAllowed({ method: row.method, status: row.status }))
        throw new AppError('CONFLICT', 'This payout cannot be held', { reason: 'NOT_HOLDABLE' });
      await tx
        .update(payouts)
        .set({ status: 'on_hold', holdReason: 'ADMIN_HOLD', holdNote: note })
        .where(eq(payouts.id, row.id));
      await this.audit.record(
        {
          adminUserId: adminId,
          action: 'payout.hold',
          targetType: 'payout',
          targetId: row.id,
          details: { eventId: row.eventId, netPaise: row.netPaise, note },
        },
        tx,
      );
      return row;
    });
    const core = await this.store.core(p.eventId);
    await this.notifications.notify([p.hostUserId], 'payout_held', {
      title: core?.title ?? '',
      payoutId: p.id,
    });
  }

  private async notifySent(
    hostId: string,
    payoutId: string,
    eventId: string,
    netPaise: number,
    reference: string | null,
  ): Promise<void> {
    if (netPaise <= 0) return;
    const core = await this.store.core(eventId);
    await this.notifications.notify(
      [hostId],
      'payout_sent',
      {
        amount: formatPaise(netPaise, 'en'),
        title: core?.title ?? '',
        reference: reference ?? '',
      },
      { collapseKey: `payout-${payoutId}` },
    );
  }

  /**
   * A refund settled. If the plan's manual or Easy Split payout was already sent, whatever the host was paid
   * above their new entitlement is owed back and taken off their next payouts (once per refund). An unsent
   * payout is simply recomputed.
   */
  async onRefundSettled(providerRefundId: string): Promise<void> {
    const [r] = await this.db
      .select({ id: refunds.id, eventId: payments.eventId, paymentId: payments.id })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .where(and(eq(refunds.providerRefundId, providerRefundId), eq(refunds.status, 'processed')));
    if (!r) return;
    const [p] = await this.db
      .select()
      .from(payouts)
      .where(and(eq(payouts.eventId, r.eventId), ne(payouts.method, 'route')));
    if (!p) return;
    if (['scheduled', 'due', 'on_hold'].includes(p.status)) {
      await this.payouts.rebuild(r.eventId);
      return;
    }
    if (p.status !== 'paid' && p.status !== 'settling') return;
    // A split payment's refund is recovered by Cashfree from the vendor's share itself (proportional by default).
    const [split] = await this.db
      .select({ id: paymentSplits.paymentId })
      .from(paymentSplits)
      .where(
        and(
          eq(paymentSplits.paymentId, r.paymentId),
          inArray(paymentSplits.status, ['split', 'released']),
        ),
      );
    if (split) return;
    const ledger = await this.payouts.escrowFor(r.eventId);
    const [owed] = await this.db
      .select({ n: sql<number>`coalesce(sum(${payoutCarryOvers.amountPaise}), 0)::int` })
      .from(payoutCarryOvers)
      .where(eq(payoutCarryOvers.sourcePayoutId, p.id));
    const amount = clawbackFor({
      paidSharePaise: p.netPaise + p.carryOverPaise,
      adjusted: p.adjustedByUserId !== null,
      ledgerNet: ledger.net,
      ledgerMaxNet: ledger.maxNet,
      alreadyOwedPaise: owed?.n ?? 0,
    });
    if (amount <= 0) return;
    await this.db
      .insert(payoutCarryOvers)
      .values({
        id: uuidv7(),
        hostUserId: p.hostUserId,
        sourcePayoutId: p.id,
        refundId: r.id,
        amountPaise: amount,
      })
      .onConflictDoNothing();
  }

  /** The console's badge: manual payouts due today or overdue, details changes to confirm, Easy Split fallbacks. */
  async badge(now: Date = new Date()): Promise<{
    dueCount: number;
    overdueCount: number;
    detailsChanged: number;
    fallbacks: number;
    failingSplits: number;
    vendorsNeedingAction: number;
  }> {
    const dayStart = istDayStart(now);
    const [row] = await this.db
      .select({
        due: sql<number>`count(*) FILTER (WHERE ${payouts.status} = 'due' AND ${payouts.dueAt} >= ${dayStart})::int`,
        overdue: sql<number>`count(*) FILTER (WHERE ${payouts.status} = 'due' AND ${payouts.dueAt} < ${dayStart})::int`,
        changed: sql<number>`count(*) FILTER (WHERE ${payouts.status} = 'on_hold' AND ${payouts.holdReason} = 'DETAILS_CHANGED')::int`,
        fallbacks: sql<number>`count(*) FILTER (WHERE ${payouts.fallbackReason} IS NOT NULL AND ${payouts.status} <> 'paid')::int`,
      })
      .from(payouts)
      .where(ne(payouts.method, 'route'));
    const [splits] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(paymentSplits)
      .where(
        and(
          eq(paymentSplits.status, 'failed'),
          lte(paymentSplits.deadlineAt, new Date(now.getTime() + 6 * 3_600_000)),
        ),
      );
    return {
      dueCount: row?.due ?? 0,
      overdueCount: row?.overdue ?? 0,
      detailsChanged: row?.changed ?? 0,
      fallbacks: row?.fallbacks ?? 0,
      failingSplits: splits?.n ?? 0,
      vendorsNeedingAction: await this.details.vendorsNeedingAction(),
    };
  }
}
