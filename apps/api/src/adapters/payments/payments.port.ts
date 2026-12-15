import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CreateOrderInput {
  amountPaise: number;
  /** Our payment id; Razorpay's `receipt` (max 40 chars), Cashfree's `order_id`. */
  receipt: string;
  notes?: Record<string, string>;
  /** The buyer (Cashfree requires a customer id and phone on every order). */
  customer?: { id: string; phoneE164: string | null };
  /** Where the gateway sends the buyer back after paying (Cashfree `order_meta.return_url`). */
  returnUrl?: string;
}
export interface ProviderOrder {
  providerOrderId: string;
  amountPaise: number;
  currency: 'INR';
  /** Cashfree's `payment_session_id`: the web checkout opens the SDK with it. */
  sessionId?: string;
}
export interface CreatePaymentLinkInput {
  amountPaise: number;
  referenceId: string;
  description: string;
  customerPhoneE164?: string;
  callbackUrl: string;
  expireBy?: Date;
}
export interface ProviderPaymentLink {
  providerLinkId: string;
  shortUrl: string;
}
export interface RefundInput {
  providerPaymentId: string;
  /** Cashfree refunds by order (`/orders/{order_id}/refunds`). */
  providerOrderId?: string | null;
  /** Our refund id: Cashfree's `refund_id`, so redelivered requests cannot refund twice. */
  refundId?: string;
  amountPaise: number;
  notes?: Record<string, string>;
}
export interface ProviderRefund {
  providerRefundId: string;
  status: 'pending' | 'processed' | 'failed';
}
export interface LinkedAccountInput {
  referenceId: string;
  email: string;
  phoneE164: string;
  legalBusinessName: string;
  contactName: string;
}
/** A transfer from the platform's own balance (not tied to a captured payment), e.g. for credit-paid seats. */
export interface DirectTransferInput {
  providerAccountId: string;
  amountPaise: number;
  notes?: Record<string, string>;
}
export interface TransferInput {
  providerPaymentId: string;
  providerAccountId: string;
  amountPaise: number;
  notes?: Record<string, string>;
}

/** A host's payout account at a split-capable gateway (Cashfree Easy Split vendor, D-236). */
export interface VendorInput {
  /** Our reference for the vendor (Cashfree `vendor_id`). */
  vendorId: string;
  name: string;
  email: string;
  phoneE164: string;
  pan: string;
  bank?: { accountNumber: string; ifsc: string; holderName: string };
  upi?: { vpa: string; holderName: string };
  /** Settlement cycle id (Cashfree `schedule_option`: 2 = T+2). */
  scheduleOption?: number;
}
export type VendorStatus = 'pending' | 'active' | 'rejected';
export interface SplitInput {
  providerOrderId: string;
  vendorId: string;
  amountPaise: number;
  tags?: Record<string, string>;
  /** Retries of the same split reuse it (our payment id). */
  idempotencyKey?: string;
}

export type PaymentWebhookType =
  | 'payment.authorized'
  | 'payment.captured'
  | 'payment.failed'
  | 'order.paid'
  | 'refund.processed'
  | 'refund.failed'
  | 'transfer.processed'
  | 'transfer.failed'
  | 'account.activated'
  | 'account.needs_clarification'
  | 'account.rejected'
  | 'vendor.status'
  | 'vendor.settlement.processed'
  | 'vendor.settlement.failed'
  | 'unknown';

export interface PaymentWebhookEvent {
  type: PaymentWebhookType;
  rawType: string;
  providerPaymentId?: string;
  providerOrderId?: string;
  providerRefundId?: string;
  providerTransferId?: string;
  providerAccountId?: string;
  amountPaise?: number;
  /** Payment method (upi, card, netbanking, wallet) on payment events. */
  method?: string;
  /** Easy Split vendor events (D-236). */
  vendorId?: string;
  vendorStatus?: VendorStatus;
  settlementId?: string;
  /** Bank reference of a vendor settlement. */
  utr?: string;
  /** The settlement covers payments up to this moment. */
  settledTill?: string;
}

/** Where a gateway puts the webhook signature and its delivery id (each gateway names them its own way). */
export interface WebhookHeaders {
  signature: string;
  eventId: string | null;
  /** Gateways that sign `timestamp + body` (Cashfree) name the timestamp header. */
  timestamp?: string;
}

/** Razorpay's webhook headers; the fake gateway signs the same way. */
export const RAZORPAY_WEBHOOK_HEADERS: WebhookHeaders = {
  signature: 'x-razorpay-signature',
  eventId: 'x-razorpay-event-id',
};

/**
 * Payments gateway port (F-PAY-01..03). Confirmation of payment comes ONLY from verified webhooks. The port is
 * gateway-neutral (D-229): orders, refunds, split payouts to a host's linked account and signed webhooks map onto
 * Razorpay (Orders, Refunds, Route) or Cashfree (Orders, Refunds; payouts are manual, D-236) alike; only an
 * adapter knows the gateway's wire format.
 */
export abstract class PaymentsGateway {
  abstract readonly publicKeyId: string;
  abstract readonly webhookHeaders: WebhookHeaders;
  abstract createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  abstract createPaymentLink(input: CreatePaymentLinkInput): Promise<ProviderPaymentLink>;
  abstract refund(input: RefundInput): Promise<ProviderRefund>;
  abstract createLinkedAccount(input: LinkedAccountInput): Promise<{ providerAccountId: string }>;
  abstract transfer(input: TransferInput): Promise<{ providerTransferId: string }>;
  abstract directTransfer(input: DirectTransferInput): Promise<{ providerTransferId: string }>;
  /** `timestamp` is the gateway's timestamp header, for gateways that sign it with the body (Cashfree). */
  abstract verifyWebhookSignature(rawBody: string, signature: string, timestamp?: string): boolean;
  abstract parseWebhook(rawBody: string): PaymentWebhookEvent;

  /** Whether host shares can be split to vendor accounts after payment (Cashfree Easy Split, D-236). */
  readonly supportsSplits: boolean = false;
  /** Creates or updates the host's vendor account. Gateways without splits refuse. */
  upsertVendor(_input: VendorInput, _existing: boolean): Promise<{ status: VendorStatus }> {
    return Promise.reject(new Error('This gateway has no vendor accounts'));
  }
  /** Sends `amountPaise` of a paid order to the vendor (split after payment). */
  splitPayment(_input: SplitInput): Promise<void> {
    return Promise.reject(new Error('This gateway cannot split payments'));
  }
  /** Makes a split order's vendor share eligible for settlement at `at` (inside the deferred window). */
  releaseSplit(_input: { providerOrderId: string; vendorId: string; at: Date }): Promise<void> {
    return Promise.reject(new Error('This gateway cannot split payments'));
  }
  /** Takes money back from a vendor's unsettled balance to the platform (a no-show seat's share). */
  debitVendor(_input: { vendorId: string; amountPaise: number; remark: string }): Promise<void> {
    return Promise.reject(new Error('This gateway cannot split payments'));
  }
}

export function hmacSha256Hex(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** Constant-time comparison of two strings of the same encoding (base64 signatures). */
export function constantTimeEqualText(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

interface RazorpayEntity {
  id?: string;
  order_id?: string;
  payment_id?: string;
  amount?: number;
  source?: string;
  method?: string;
}
interface RazorpayWebhookBody {
  event?: string;
  payload?: Record<string, { entity?: RazorpayEntity } | undefined>;
}

const KNOWN: ReadonlySet<string> = new Set([
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
  'refund.processed',
  'refund.failed',
  'transfer.processed',
  'transfer.failed',
  'account.activated',
  'account.needs_clarification',
  'account.rejected',
]);

/** Razorpay webhook body → normalised event. Shared by the real gateway and the fake (which emits the same shape). */
export function parseRazorpayWebhook(rawBody: string): PaymentWebhookEvent {
  const body = JSON.parse(rawBody) as RazorpayWebhookBody;
  const rawType = body.event ?? 'unknown';
  const payment = body.payload?.payment?.entity;
  const order = body.payload?.order?.entity;
  const refund = body.payload?.refund?.entity;
  const transfer = body.payload?.transfer?.entity;
  const account = body.payload?.account?.entity;
  return {
    type: KNOWN.has(rawType) ? (rawType as PaymentWebhookType) : 'unknown',
    rawType,
    providerPaymentId: payment?.id ?? refund?.payment_id,
    providerOrderId: payment?.order_id ?? order?.id,
    providerRefundId: refund?.id,
    providerTransferId: transfer?.id,
    providerAccountId: account?.id,
    amountPaise: refund?.amount ?? payment?.amount ?? order?.amount ?? transfer?.amount,
    method: payment?.method,
  };
}
