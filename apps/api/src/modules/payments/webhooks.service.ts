import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  PaymentsGateway,
  type PaymentWebhookEvent,
} from '../../adapters/payments/payments.port.js';
import { AppError } from '../../common/errors/app-error.js';
import { DB, type Database, type Tx } from '../../infra/database/database.module.js';
import { payments, paymentWebhookEvents } from '../../infra/database/schema/index.js';
import { QUEUE_REGISTRY, type QueueRegistry } from '../../infra/queue/queue.module.js';
import { QUEUES } from '../../infra/queue/queues.js';
import { reportError } from '../../infra/telemetry/telemetry.js';
import { RsvpService } from '../events/rsvp.service.js';
import {
  nextReceiptNumber,
  type PaymentRow,
  PaymentsService,
  TICKET_KINDS,
} from './payments.service.js';
import { ManualPayoutsService } from './manual-payouts.service.js';
import { PayoutDetailsService } from './payout-details.service.js';
import { PayoutsService } from './payouts.service.js';
import { RefundsService } from './refunds.service.js';
import { TransfersService } from './transfers.service.js';

export const MAX_ATTEMPTS = 10;
const STALE_MS = 2 * 60_000;

/**
 * Gateway webhooks (Razorpay or Cashfree, F-PAY-01..03, D-236). The HTTP handler only verifies the signature, records the delivery once
 * (by provider event id) and queues it; the worker applies it. Every handler is idempotent, so redeliveries,
 * retries and out-of-order events are harmless.
 */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(QUEUE_REGISTRY) private readonly queues: QueueRegistry,
    private readonly gateway: PaymentsGateway,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly payouts: PayoutsService,
    private readonly rsvp: RsvpService,
    private readonly transfers: TransfersService,
    private readonly manual: ManualPayoutsService,
    private readonly details: PayoutDetailsService,
  ) {}

  /** Returns false for a duplicate delivery (already recorded). Throws on a bad signature. */
  async ingest(
    rawBody: string,
    signature: string,
    providerEventId: string | null,
    timestamp?: string,
  ): Promise<boolean> {
    if (!signature || !this.gateway.verifyWebhookSignature(rawBody, signature, timestamp))
      throw new AppError('WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
    let parsed: PaymentWebhookEvent;
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
      parsed = this.gateway.parseWebhook(rawBody);
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Malformed webhook body');
    }
    const id = providerEventId ?? `sha256:${createHash('sha256').update(rawBody).digest('hex')}`;
    const inserted = await this.db
      .insert(paymentWebhookEvents)
      .values({ providerEventId: id, type: parsed.rawType, body, status: 'received' })
      .onConflictDoNothing()
      .returning({ id: paymentWebhookEvents.providerEventId });
    if (inserted.length === 0) return false;
    await this.enqueue(id);
    return true;
  }

  private async enqueue(id: string): Promise<void> {
    await this.queues
      .get(QUEUES.webhooks)
      .add('payment-webhook', { id }, { jobId: `wh-${id.replace(/:/g, '_')}` });
  }

  /** Worker: apply one recorded delivery. Throws on failure so the queue retries it. */
  async process(id: string, now: Date = new Date()): Promise<void> {
    const [row] = await this.db
      .select()
      .from(paymentWebhookEvents)
      .where(eq(paymentWebhookEvents.providerEventId, id));
    if (!row || row.status === 'processed' || row.status === 'ignored') return;
    try {
      const handled = await this.apply(this.gateway.parseWebhook(JSON.stringify(row.body)), now);
      await this.db
        .update(paymentWebhookEvents)
        .set({ status: handled ? 'processed' : 'ignored', processedAt: now, lastError: null })
        .where(eq(paymentWebhookEvents.providerEventId, id));
    } catch (err) {
      const [after] = await this.db
        .update(paymentWebhookEvents)
        .set({
          status: 'failed',
          attempts: sql`${paymentWebhookEvents.attempts} + 1`,
          lastError: String(err).slice(0, 500),
        })
        .where(eq(paymentWebhookEvents.providerEventId, id))
        .returning({ attempts: paymentWebhookEvents.attempts, type: paymentWebhookEvents.type });
      if (after && after.attempts === MAX_ATTEMPTS) {
        // The sweep stops here: money may have moved without our records following. A person must look.
        this.logger.error(`Webhook ${id} (${after.type}) gave up after ${MAX_ATTEMPTS} attempts`);
        reportError(err, {
          source: 'payments.webhook',
          extra: { providerEventId: id, type: after.type, attempts: after.attempts },
          fingerprint: ['payment-webhook-dead-letter', after.type],
        });
      }
      throw err;
    }
  }

  private async apply(e: PaymentWebhookEvent, now: Date): Promise<boolean> {
    switch (e.type) {
      case 'payment.captured':
      case 'order.paid':
        return e.providerOrderId ? this.captured(e, now) : false;
      case 'payment.failed':
        return e.providerOrderId ? this.failed(e.providerOrderId) : false;
      case 'refund.processed':
      case 'refund.failed': {
        if (!e.providerRefundId) return false;
        const settled = await this.refunds.settle(
          e.providerRefundId,
          e.type === 'refund.processed' ? 'processed' : 'failed',
          now,
        );
        // A refund after a manual payout was sent is owed back by the host (D-236).
        if (settled && e.type === 'refund.processed')
          await this.manual.onRefundSettled(e.providerRefundId);
        return settled;
      }
      case 'vendor.status':
        return e.vendorId && e.vendorStatus
          ? this.details.onVendorStatus(e.vendorId, e.vendorStatus)
          : false;
      case 'vendor.settlement.processed':
      case 'vendor.settlement.failed':
        return e.vendorId
          ? this.manual.onVendorSettlement(
              {
                vendorId: e.vendorId,
                outcome: e.type === 'vendor.settlement.processed' ? 'processed' : 'failed',
                settlementId: e.settlementId,
                utr: e.utr,
                settledTill: e.settledTill,
              },
              now,
            )
          : false;
      case 'transfer.processed':
      case 'transfer.failed':
        return e.providerTransferId
          ? this.payouts.onTransfer(
              e.providerTransferId,
              e.type === 'transfer.processed' ? 'processed' : 'failed',
            )
          : false;
      case 'account.activated':
      case 'account.needs_clarification':
      case 'account.rejected':
        return e.providerAccountId
          ? this.payouts.onAccountStatus(
              e.providerAccountId,
              e.type === 'account.activated'
                ? 'activated'
                : e.type === 'account.rejected'
                  ? 'rejected'
                  : 'needs_clarification',
              now,
            )
          : false;
      case 'payment.authorized':
      case 'unknown':
        return false;
    }
  }

  /** Records the verified payment on its row (once) and queues the receipt. Null if already settled. */
  private async markCaptured(
    tx: Tx,
    p: PaymentRow,
    e: PaymentWebhookEvent,
    now: Date,
  ): Promise<PaymentRow | null> {
    const [locked] = await tx.select().from(payments).where(eq(payments.id, p.id)).for('update');
    if (!locked || !['created', 'failed', 'expired'].includes(locked.status)) return null;
    const [captured] = await tx
      .update(payments)
      .set({
        status: 'captured',
        providerPaymentId: e.providerPaymentId ?? null,
        method: e.method ?? null,
        capturedAt: now,
        receiptNumber: await nextReceiptNumber(tx, now),
      })
      .where(eq(payments.id, p.id))
      .returning();
    if (!captured) return null;
    await this.payments.announceCaptured(tx, captured);
    return captured;
  }

  /**
   * Money arrived. The held seat becomes a ticket; a lapsed hold still gets a seat if one is free; otherwise
   * (or for a second payment for the same seat) the money goes straight back. A +1 seat gets its claim link, and
   * a resale moves the seller's seat to the buyer (D-229).
   */
  private async captured(e: PaymentWebhookEvent, now: Date): Promise<boolean> {
    const orderId = e.providerOrderId;
    if (!orderId) return false;
    const [p] = await this.db.select().from(payments).where(eq(payments.providerOrderId, orderId));
    if (!p) return false;
    if (p.status !== 'created' && p.status !== 'failed' && p.status !== 'expired') return true;
    if (e.amountPaise !== undefined && e.amountPaise !== p.amountPaise)
      throw new Error(
        `Amount mismatch on ${p.id}: expected ${String(p.amountPaise)}, got ${String(e.amountPaise)}`,
      );
    const capture = (tx: Tx) => this.markCaptured(tx, p, e, now);
    if (!p.userId) {
      // The buyer erased their account mid-checkout: record the money and return it.
      await this.db.transaction(async (tx) => {
        const captured = await capture(tx);
        if (captured)
          await this.refunds.request(tx, captured, captured.amountPaise, 'HOLD_EXPIRED');
      });
      return true;
    }
    const buyerId = p.userId;
    if (p.kind === 'resale') {
      await this.transfers.completeResale(p, capture, now);
      return true;
    }
    if (p.kind === 'plus_one') {
      const claimHash = p.claimTokenHash;
      const onSettled = async (tx: Tx, seated: boolean) => {
        const captured = await capture(tx);
        if (captured && !seated)
          await this.refunds.request(tx, captured, captured.amountPaise, 'HOLD_EXPIRED');
      };
      if (claimHash)
        await this.rsvp.confirmGuestSeat(p.eventId, buyerId, claimHash, onSettled, now);
      else await this.db.transaction((tx) => onSettled(tx, false));
      return true;
    }
    const sameKind: readonly string[] = p.kind === 'deposit' ? ['deposit'] : TICKET_KINDS;
    const finish = async (tx: Tx, seated: boolean, alreadySeated = false) => {
      const captured = await capture(tx);
      if (!captured) return;
      const others = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(
          and(
            eq(payments.eventId, p.eventId),
            eq(payments.holderUserId, buyerId),
            inArray(payments.kind, [...sameKind] as PaymentRow['kind'][]),
            inArray(payments.status, ['captured', 'partially_refunded']),
            isNull(payments.ticketReleasedAt),
            sql`${payments.id} <> ${p.id}`,
          ),
        );
      // Only a second payment for a seat the person already held is a duplicate. Paying again after
      // cancelling is a new ticket, even if the old payment's release hasn't been recorded yet.
      if (alreadySeated && others.length > 0)
        await this.refunds.request(tx, captured, captured.amountPaise, 'DUPLICATE');
      else if (!seated)
        await this.refunds.request(tx, captured, captured.amountPaise, 'HOLD_EXPIRED');
    };
    await this.rsvp.confirmPaid(p.eventId, buyerId, finish, now);
    return true;
  }

  /** The bank said no. The hold stays until it lapses, so the person can try again on the same order. */
  private async failed(orderId: string): Promise<boolean> {
    const res = await this.db
      .update(payments)
      .set({ status: 'failed' })
      .where(and(eq(payments.providerOrderId, orderId), eq(payments.status, 'created')))
      .returning({ id: payments.id });
    return res.length > 0;
  }

  /** Every few minutes: re-queue deliveries that were recorded but never applied (queue hiccup, crash). */
  async sweep(now: Date = new Date()): Promise<number> {
    const stale = await this.db
      .select({ id: paymentWebhookEvents.providerEventId })
      .from(paymentWebhookEvents)
      .where(
        and(
          inArray(paymentWebhookEvents.status, ['received', 'failed']),
          lt(paymentWebhookEvents.attempts, MAX_ATTEMPTS),
          lt(paymentWebhookEvents.updatedAt, new Date(now.getTime() - STALE_MS)),
        ),
      )
      .limit(200);
    for (const { id } of stale) {
      try {
        await this.process(id, now);
      } catch (err) {
        this.logger.warn(`Webhook ${id} still failing: ${String(err)}`);
      }
    }
    return stale.length;
  }
}
