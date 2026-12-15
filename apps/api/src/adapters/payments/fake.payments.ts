import { randomBytes } from 'node:crypto';
import {
  constantTimeEqualHex,
  type CreateOrderInput,
  type CreatePaymentLinkInput,
  hmacSha256Hex,
  type LinkedAccountInput,
  parseRazorpayWebhook,
  type PaymentWebhookEvent,
  PaymentsGateway,
  RAZORPAY_WEBHOOK_HEADERS,
  type ProviderOrder,
  type ProviderPaymentLink,
  type ProviderRefund,
  type RefundInput,
  type DirectTransferInput,
  type SplitInput,
  type TransferInput,
  type VendorInput,
  type VendorStatus,
} from './payments.port.js';

export const FAKE_WEBHOOK_SECRET = 'fake-razorpay-webhook-secret';

export interface SimulatedWebhook {
  eventId: string;
  rawBody: string;
  signature: string;
}

const id = (prefix: string): string => `${prefix}_fake${randomBytes(7).toString('hex')}`;

/**
 * In-memory gateway that mirrors Razorpay's shapes. `simulate*` methods produce correctly signed
 * webhook deliveries so the real webhook pipeline (signature check → queue → state machine) is exercised.
 */
export class FakePaymentsGateway extends PaymentsGateway {
  readonly publicKeyId = 'rzp_test_fake';
  readonly webhookHeaders = RAZORPAY_WEBHOOK_HEADERS;
  readonly orders = new Map<string, { amountPaise: number; receipt: string; paymentId?: string }>();
  readonly refunds = new Map<string, RefundInput>();
  readonly transfers = new Map<string, TransferInput | DirectTransferInput>();
  readonly accounts = new Map<string, LinkedAccountInput>();
  readonly links = new Map<string, CreatePaymentLinkInput>();
  /** Easy Split, played like Cashfree (D-236): vendors, splits by order, settlements. */
  override readonly supportsSplits = true;
  readonly vendors = new Map<string, VendorInput>();
  readonly splits = new Map<string, SplitInput>();
  /** Orders whose split the fake refuses, as Cashfree would for an invalid vendor. */
  readonly failSplits = new Set<string>();

  override upsertVendor(input: VendorInput, _existing: boolean): Promise<{ status: VendorStatus }> {
    this.vendors.set(input.vendorId, input);
    this.settleLater(() => this.simulateVendorStatus(input.vendorId, 'active'));
    return Promise.resolve({ status: 'pending' });
  }

  readonly releases = new Map<string, Date>();
  readonly debits: { vendorId: string; amountPaise: number; remark: string }[] = [];

  override releaseSplit(input: {
    providerOrderId: string;
    vendorId: string;
    at: Date;
  }): Promise<void> {
    this.releases.set(input.providerOrderId, input.at);
    return Promise.resolve();
  }

  override debitVendor(input: {
    vendorId: string;
    amountPaise: number;
    remark: string;
  }): Promise<void> {
    this.debits.push(input);
    return Promise.resolve();
  }

  override splitPayment(input: SplitInput): Promise<void> {
    if (this.failSplits.has(input.providerOrderId))
      return Promise.reject(new Error(`Fake split refused for ${input.providerOrderId}`));
    this.splits.set(input.providerOrderId, input);
    return Promise.resolve();
  }

  createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const orderId = id('order');
    this.orders.set(orderId, { amountPaise: input.amountPaise, receipt: input.receipt });
    return Promise.resolve({
      providerOrderId: orderId,
      amountPaise: input.amountPaise,
      currency: 'INR',
      sessionId: `session_${orderId}`,
    });
  }

  createPaymentLink(input: CreatePaymentLinkInput): Promise<ProviderPaymentLink> {
    const linkId = id('plink');
    this.links.set(linkId, input);
    return Promise.resolve({ providerLinkId: linkId, shortUrl: `https://rzp.io/fake/${linkId}` });
  }

  refund(input: RefundInput): Promise<ProviderRefund> {
    const refundId = id('rfnd');
    this.refunds.set(refundId, input);
    this.settleLater(() => this.simulateRefund('processed', refundId));
    return Promise.resolve({ providerRefundId: refundId, status: 'pending' });
  }

  createLinkedAccount(input: LinkedAccountInput): Promise<{ providerAccountId: string }> {
    const accountId = id('acc');
    this.accounts.set(accountId, input);
    this.settleLater(() => this.simulateAccount('activated', accountId));
    return Promise.resolve({ providerAccountId: accountId });
  }

  transfer(input: TransferInput): Promise<{ providerTransferId: string }> {
    const transferId = id('trf');
    this.transfers.set(transferId, input);
    this.settleLater(() => this.simulateTransfer('processed', transferId));
    return Promise.resolve({ providerTransferId: transferId });
  }

  directTransfer(input: DirectTransferInput): Promise<{ providerTransferId: string }> {
    const transferId = id('trf');
    this.transfers.set(transferId, input);
    this.settleLater(() => this.simulateTransfer('processed', transferId));
    return Promise.resolve({ providerTransferId: transferId });
  }

  verifyWebhookSignature(rawBody: string, signature: string, _timestamp?: string): boolean {
    return constantTimeEqualHex(hmacSha256Hex(FAKE_WEBHOOK_SECRET, rawBody), signature);
  }

  parseWebhook(rawBody: string): PaymentWebhookEvent {
    const body = JSON.parse(rawBody) as {
      event?: string;
      payload?: { vendor?: { entity?: Record<string, string | number | undefined> } };
    };
    const vendor = body.payload?.vendor?.entity;
    if (body.event?.startsWith('vendor.') && vendor)
      return {
        type: body.event as PaymentWebhookEvent['type'],
        rawType: body.event,
        vendorId: vendor.id as string,
        vendorStatus: vendor.status as VendorStatus | undefined,
        settlementId: vendor.settlement_id as string | undefined,
        utr: vendor.utr as string | undefined,
        settledTill: vendor.settled_till as string | undefined,
        amountPaise: vendor.amount as number | undefined,
      };
    return parseRazorpayWebhook(rawBody);
  }

  simulateVendorStatus(vendorId: string, status: VendorStatus): SimulatedWebhook {
    return this.sign('vendor.status', { vendor: { entity: { id: vendorId, status } } });
  }

  /** Cashfree settled the vendor's splits up to `settledTill` into their bank. */
  simulateVendorSettlement(
    vendorId: string,
    outcome: 'processed' | 'failed',
    utr: string,
    settledTill: Date = new Date(),
  ): SimulatedWebhook {
    const amount = [...this.splits.values()]
      .filter((s) => s.vendorId === vendorId)
      .reduce((n, s) => n + s.amountPaise, 0);
    return this.sign(`vendor.settlement.${outcome}`, {
      vendor: {
        entity: {
          id: vendorId,
          settlement_id: id('stl'),
          utr,
          settled_till: settledTill.toISOString(),
          amount,
        },
      },
    });
  }

  /**
   * Local development: when set, refunds, transfers and linked accounts settle on their own (the hook receives a
   * signed webhook to feed through the normal pipeline). Payments never settle by themselves: someone has to
   * press "pay" on the checkout page.
   */
  onSettle: ((webhook: SimulatedWebhook) => void) | null = null;

  private settleLater(webhook: () => SimulatedWebhook): void {
    const hook = this.onSettle;
    if (hook)
      setTimeout(() => {
        hook(webhook());
      }, 50);
  }

  simulatePaymentCaptured(
    providerOrderId: string,
    amountPaise?: number,
    method: string = 'upi',
  ): SimulatedWebhook {
    const order = this.orders.get(providerOrderId);
    const amount = amountPaise ?? order?.amountPaise;
    if (amount === undefined) throw new Error(`Unknown fake order ${providerOrderId}`);
    const paymentId = order ? (order.paymentId ??= id('pay')) : id('pay');
    return this.sign('payment.captured', {
      payment: {
        entity: {
          id: paymentId,
          order_id: providerOrderId,
          amount,
          method,
          status: 'captured',
        },
      },
    });
  }

  simulatePaymentFailed(providerOrderId: string, amountPaise?: number): SimulatedWebhook {
    const amount = amountPaise ?? this.orders.get(providerOrderId)?.amountPaise;
    if (amount === undefined) throw new Error(`Unknown fake order ${providerOrderId}`);
    return this.sign('payment.failed', {
      payment: {
        entity: { id: id('pay'), order_id: providerOrderId, amount, status: 'failed' },
      },
    });
  }

  simulateRefund(
    outcome: 'processed' | 'failed',
    providerRefundId: string,
    providerPaymentId?: string,
    amountPaise?: number,
  ): SimulatedWebhook {
    const known = this.refunds.get(providerRefundId);
    const paymentId = providerPaymentId ?? known?.providerPaymentId;
    const amount = amountPaise ?? known?.amountPaise;
    if (!paymentId || amount === undefined)
      throw new Error(`Unknown fake refund ${providerRefundId}`);
    return this.sign(`refund.${outcome}`, {
      refund: { entity: { id: providerRefundId, payment_id: paymentId, amount, status: outcome } },
    });
  }

  simulateRefundProcessed(providerRefundId: string): SimulatedWebhook {
    return this.simulateRefund('processed', providerRefundId);
  }

  simulateTransfer(
    outcome: 'processed' | 'failed',
    providerTransferId: string,
    amountPaise?: number,
  ): SimulatedWebhook {
    const amount = amountPaise ?? this.transfers.get(providerTransferId)?.amountPaise;
    if (amount === undefined) throw new Error(`Unknown fake transfer ${providerTransferId}`);
    return this.sign(`transfer.${outcome}`, {
      transfer: { entity: { id: providerTransferId, amount, status: outcome } },
    });
  }

  simulateAccount(
    outcome: 'activated' | 'needs_clarification' | 'rejected',
    providerAccountId: string,
  ): SimulatedWebhook {
    return this.sign(`account.${outcome}`, {
      account: { entity: { id: providerAccountId, status: outcome } },
    });
  }

  private sign(event: string, payload: Record<string, unknown>): SimulatedWebhook {
    const rawBody = JSON.stringify({
      entity: 'event',
      event,
      payload,
      created_at: Math.floor(Date.now() / 1000),
    });
    return { eventId: id('evt'), rawBody, signature: hmacSha256Hex(FAKE_WEBHOOK_SECRET, rawBody) };
  }
}
