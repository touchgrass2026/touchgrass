import { createHmac } from 'node:crypto';
import { type FetchFn, requestJson, UpstreamError } from '../http/http-client.js';
import {
  constantTimeEqualText,
  type CreateOrderInput,
  type CreatePaymentLinkInput,
  type DirectTransferInput,
  type LinkedAccountInput,
  type PaymentWebhookEvent,
  type PaymentWebhookType,
  PaymentsGateway,
  type ProviderOrder,
  type ProviderPaymentLink,
  type ProviderRefund,
  type RefundInput,
  type SplitInput,
  type TransferInput,
  type VendorInput,
  type VendorStatus,
  type WebhookHeaders,
} from './payments.port.js';

export interface CashfreeConfig {
  appId: string;
  secretKey: string;
  env: 'sandbox' | 'production';
  /** Tests point this at a recorded fixture server; defaults to Cashfree's PG base for `env`. */
  baseUrl?: string;
}

/**
 * The PG API version every request names (`x-api-version`). 2026-01-01 is the version of Cashfree's current API
 * reference and of their Node SDK (cashfree-pg 6.0.6, `XApiVersion`).
 */
export const CASHFREE_API_VERSION = '2026-01-01';

export const CASHFREE_BASE_URLS = {
  sandbox: 'https://sandbox.cashfree.com/pg',
  production: 'https://api.cashfree.com/pg',
} as const;

/**
 * Cashfree signs each webhook with `x-webhook-signature` = base64(HMAC-SHA256(client secret, timestamp + raw
 * body)), the timestamp in `x-webhook-timestamp` (cashfree-pg `PGVerifyWebhookSignature`). Deliveries carry no
 * event id we rely on: a redelivery has the same body, so the pipeline dedupes on the body hash.
 */
export const CASHFREE_WEBHOOK_HEADERS: WebhookHeaders = {
  signature: 'x-webhook-signature',
  timestamp: 'x-webhook-timestamp',
  eventId: null,
};

/** Cashfree sends and takes rupees with up to two decimals; we keep paise everywhere else. */
export function paiseToCashfreeAmount(paise: number): number {
  return Math.round(paise) / 100;
}
export function cashfreeAmountToPaise(
  amount: number | string | null | undefined,
): number | undefined {
  if (amount === undefined || amount === null || amount === '') return undefined;
  const n = typeof amount === 'string' ? Number(amount) : amount;
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
}

/** Cashfree's `payment_group` → the method names receipts already use (upi, card, netbanking, wallet). */
export function cashfreeMethod(group: string | undefined): string | undefined {
  if (!group) return undefined;
  if (group.includes('card')) return 'card';
  if (group === 'net_banking') return 'netbanking';
  return group;
}

/** Cashfree wants a 10-digit Indian number (or `+` and the country code for any other). */
export function cashfreePhone(e164: string | null | undefined): string | undefined {
  if (!e164) return undefined;
  return e164.startsWith('+91') ? e164.slice(3) : e164;
}

interface CfOrder {
  cf_order_id?: string | number;
  order_id: string;
  order_amount: number;
  order_status?: string;
  payment_session_id?: string;
}
interface CfRefund {
  cf_refund_id?: string | number;
  refund_id: string;
  refund_status?: string;
}
interface CfLink {
  cf_link_id?: string | number;
  link_id?: string;
  link_url: string;
}
interface CfVendor {
  vendor_id?: string;
  status?: string;
}
interface CfWebhookBody {
  type?: string;
  event_time?: string;
  data?: {
    merchant_vendor_id?: string;
    updated_status?: string;
    settlement?: {
      settlement_id?: string | number;
      vendor_id?: string;
      utr?: string;
      status?: string;
      amount_settled?: number | string;
      vendor_transaction_amount?: number | string;
      payment_till?: string;
      settled_on?: string;
    };
    order?: { order_id?: string; order_amount?: number | string };
    payment?: {
      cf_payment_id?: string | number;
      payment_status?: string;
      payment_amount?: number | string;
      payment_group?: string;
    };
    refund?: {
      cf_refund_id?: string | number;
      cf_payment_id?: string | number;
      refund_id?: string;
      order_id?: string;
      refund_amount?: number | string;
      refund_status?: string;
    };
  };
}

/**
 * Cashfree vendor statuses → ours. ACTIVE is the only one that takes splits; ACTION_REQUIRED (bank verification
 * failed), BLOCKED and DELETED need the host to fix their details; anything else (IN_BENE_CREATION, …) is pending.
 */
export function cashfreeVendorStatus(status: string | undefined): VendorStatus {
  // IN_BANK_VALIDATION, IN_KYC_REVIEW (and IN_BENE_CREATION in older docs) are still pending.
  if (status === 'ACTIVE') return 'active';
  if (status === 'ACTION_REQUIRED' || status === 'BLOCKED' || status === 'DELETED')
    return 'rejected';
  return 'pending';
}

export type CashfreeOrderStatus = 'active' | 'paid' | 'expired' | 'terminated';

function refundOutcome(status: string | undefined): ProviderRefund['status'] {
  if (status === 'SUCCESS') return 'processed';
  if (status === 'CANCELLED' || status === 'REJECTED') return 'failed';
  return 'pending';
}

/**
 * Cashfree webhook body → normalised event (so the worker applies it unchanged):
 * PAYMENT_SUCCESS_WEBHOOK → payment.captured; PAYMENT_FAILED_WEBHOOK and PAYMENT_USER_DROPPED_WEBHOOK →
 * payment.failed (an attempt failed; the hold stays and the buyer can try again on the same order);
 * REFUND_STATUS_WEBHOOK → refund.processed / refund.failed by `refund_status` (PENDING and ONHOLD wait for the
 * next delivery). Everything else (auto refunds of Cashfree's own, settlements, disputes) is recorded and ignored.
 * The amount is the order's (what we asked for), not `payment_amount`, which would include any surcharge.
 */
export function parseCashfreeWebhook(rawBody: string): PaymentWebhookEvent {
  const body = JSON.parse(rawBody) as CfWebhookBody;
  const rawType = body.type ?? 'unknown';
  const order = body.data?.order;
  const payment = body.data?.payment;
  const refund = body.data?.refund;
  let type: PaymentWebhookType = 'unknown';
  if (rawType === 'PAYMENT_SUCCESS_WEBHOOK') type = 'payment.captured';
  else if (rawType === 'PAYMENT_FAILED_WEBHOOK' || rawType === 'PAYMENT_USER_DROPPED_WEBHOOK')
    type = 'payment.failed';
  else if (rawType === 'VENDOR_STATUS_UPDATE') type = 'vendor.status';
  else if (rawType === 'VENDOR_SETTLEMENT_SUCCESS') type = 'vendor.settlement.processed';
  else if (rawType === 'VENDOR_SETTLEMENT_FAILED' || rawType === 'VENDOR_SETTLEMENT_REVERSED')
    type = 'vendor.settlement.failed';
  else if (rawType === 'REFUND_STATUS_WEBHOOK') {
    const outcome = refundOutcome(refund?.refund_status);
    type =
      outcome === 'processed'
        ? 'refund.processed'
        : outcome === 'failed'
          ? 'refund.failed'
          : 'unknown';
  }
  const paymentId = payment?.cf_payment_id ?? refund?.cf_payment_id;
  const settlement = body.data?.settlement;
  if (type === 'vendor.status')
    return {
      type,
      rawType,
      vendorId: body.data?.merchant_vendor_id,
      vendorStatus: cashfreeVendorStatus(body.data?.updated_status),
    };
  if (type === 'vendor.settlement.processed' || type === 'vendor.settlement.failed')
    return {
      type,
      rawType,
      vendorId: settlement?.vendor_id,
      settlementId:
        settlement?.settlement_id === undefined ? undefined : String(settlement.settlement_id),
      utr: settlement?.utr ?? undefined,
      settledTill: settlement?.payment_till ?? settlement?.settled_on,
      amountPaise: cashfreeAmountToPaise(
        settlement?.vendor_transaction_amount ?? settlement?.amount_settled,
      ),
    };
  return {
    type,
    rawType,
    providerOrderId: order?.order_id ?? refund?.order_id,
    providerPaymentId: paymentId === undefined ? undefined : String(paymentId),
    providerRefundId: refund?.refund_id,
    amountPaise: refund
      ? cashfreeAmountToPaise(refund.refund_amount)
      : cashfreeAmountToPaise(order?.order_amount),
    method: cashfreeMethod(payment?.payment_group),
  };
}

/**
 * Cashfree Payment Gateway (D-236): PG Orders (checkout through the JS SDK with the order's payment session),
 * refunds by order, payment links, signed webhooks, and Easy Split (vendor accounts for hosts, split after
 * payment, vendor settlement webhooks) once Cashfree enables it on the account. Route-style transfers do not
 * exist here: without Easy Split hosts are paid manually, so the transfer methods refuse.
 */
export class CashfreePaymentsGateway extends PaymentsGateway {
  private readonly baseUrl: string;
  readonly webhookHeaders = CASHFREE_WEBHOOK_HEADERS;

  constructor(
    private readonly config: CashfreeConfig,
    private readonly fetchFn: FetchFn = fetch,
  ) {
    super();
    this.baseUrl = config.baseUrl ?? CASHFREE_BASE_URLS[config.env];
  }

  /** The web checkout needs no key: the SDK opens with the payment session id. The mode is public. */
  get publicKeyId(): string {
    return '';
  }

  get mode(): 'sandbox' | 'production' {
    return this.config.env;
  }

  override readonly supportsSplits = true;

  private call<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    return requestJson<T>(this.fetchFn, 'cashfree', `${this.baseUrl}${path}`, {
      method,
      headers: {
        'x-client-id': this.config.appId,
        'x-client-secret': this.config.secretKey,
        'x-api-version': CASHFREE_API_VERSION,
        ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
      },
      body,
    });
  }

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const phone = cashfreePhone(input.customer?.phoneE164);
    if (!input.customer || !phone)
      throw new Error('Cashfree orders need the buyer and their phone');
    const notes = Object.entries(input.notes ?? {})
      .filter(([k, v]) => k.length > 0 && v.length > 0)
      .slice(0, 10);
    const res = await this.call<CfOrder>(
      'POST',
      '/orders',
      {
        order_id: input.receipt,
        order_amount: paiseToCashfreeAmount(input.amountPaise),
        order_currency: 'INR',
        customer_details: {
          customer_id: input.customer.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 50),
          customer_phone: phone,
        },
        order_meta: input.returnUrl ? { return_url: input.returnUrl } : undefined,
        order_tags: notes.length > 0 ? Object.fromEntries(notes) : undefined,
      },
      input.receipt,
    );
    if (!res.payment_session_id) throw new Error('Cashfree returned no payment session');
    return {
      providerOrderId: res.order_id,
      amountPaise: cashfreeAmountToPaise(res.order_amount) ?? input.amountPaise,
      currency: 'INR',
      sessionId: res.payment_session_id,
    };
  }

  /** `GET /orders/{order_id}`: where an order stands (reconciling a checkout whose webhook never came). */
  async fetchOrderStatus(providerOrderId: string): Promise<CashfreeOrderStatus> {
    const res = await this.call<CfOrder>('GET', `/orders/${encodeURIComponent(providerOrderId)}`);
    switch (res.order_status) {
      case 'PAID':
        return 'paid';
      case 'EXPIRED':
        return 'expired';
      case 'TERMINATED':
      case 'TERMINATION_REQUESTED':
        return 'terminated';
      default:
        return 'active';
    }
  }

  /** `GET /orders/{order_id}/refunds/{refund_id}`. */
  async fetchRefundStatus(
    providerOrderId: string,
    refundId: string,
  ): Promise<ProviderRefund['status']> {
    const res = await this.call<CfRefund>(
      'GET',
      `/orders/${encodeURIComponent(providerOrderId)}/refunds/${encodeURIComponent(refundId)}`,
    );
    return refundOutcome(res.refund_status);
  }

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<ProviderPaymentLink> {
    const phone = cashfreePhone(input.customerPhoneE164);
    if (!phone) throw new Error('Cashfree payment links need a phone number');
    const res = await this.call<CfLink>(
      'POST',
      '/links',
      {
        link_id: input.referenceId.slice(0, 45),
        link_amount: paiseToCashfreeAmount(input.amountPaise),
        link_currency: 'INR',
        link_purpose: input.description.slice(0, 500),
        customer_details: { customer_phone: phone },
        link_expiry_time: input.expireBy?.toISOString(),
        link_notify: { send_sms: true, send_email: false },
        link_meta: { return_url: input.callbackUrl },
      },
      input.referenceId,
    );
    return { providerLinkId: res.link_id ?? String(res.cf_link_id ?? ''), shortUrl: res.link_url };
  }

  async refund(input: RefundInput): Promise<ProviderRefund> {
    if (!input.providerOrderId || !input.refundId)
      throw new Error('Cashfree refunds need the order id and our refund id');
    const res = await this.call<CfRefund>(
      'POST',
      `/orders/${encodeURIComponent(input.providerOrderId)}/refunds`,
      {
        refund_amount: paiseToCashfreeAmount(input.amountPaise),
        refund_id: input.refundId,
        refund_note: `TouchGrass refund ${input.notes?.reason ?? ''}`.trim().slice(0, 100),
        refund_speed: 'STANDARD',
      },
      input.refundId,
    );
    return { providerRefundId: res.refund_id, status: refundOutcome(res.refund_status) };
  }

  /**
   * Easy Split vendor (`POST /easy-split/vendors`, `PATCH /easy-split/vendors/{vendor_id}` to change details):
   * the host's bank account or UPI ID, Cashfree verifies it (`verify_account`) and runs KYC on the PAN. The
   * status comes back now and through `VENDOR_STATUS_UPDATE` webhooks.
   */
  override async upsertVendor(
    input: VendorInput,
    existing: boolean,
  ): Promise<{ status: VendorStatus }> {
    const body = {
      vendor_id: existing ? undefined : input.vendorId,
      status: 'ACTIVE',
      name: input.name,
      email: input.email,
      phone: cashfreePhone(input.phoneE164),
      verify_account: true,
      dashboard_access: false,
      bank: input.bank
        ? {
            account_number: input.bank.accountNumber,
            account_holder: input.bank.holderName,
            ifsc: input.bank.ifsc,
          }
        : undefined,
      upi: input.upi ? { vpa: input.upi.vpa, account_holder: input.upi.holderName } : undefined,
      schedule_option: input.scheduleOption,
      kyc_details: { account_type: 'INDIVIDUAL', pan: input.pan },
    };
    const res = existing
      ? await this.call<CfVendor>(
          'PATCH',
          `/easy-split/vendors/${encodeURIComponent(input.vendorId)}`,
          body,
        )
      : await this.call<CfVendor>('POST', '/easy-split/vendors', body, `vendor-${input.vendorId}`);
    return { status: cashfreeVendorStatus(res.status) };
  }

  /**
   * Split after payment (`POST /easy-split/orders/{order_id}/split`): the host's share of one paid order goes to
   * their vendor account and the rest stays with the platform; `disable_split` closes the order to further
   * splits. A 409 means Cashfree already took this exact split (a retry), which is success.
   */
  override async splitPayment(input: SplitInput): Promise<void> {
    try {
      await this.call(
        'POST',
        `/easy-split/orders/${encodeURIComponent(input.providerOrderId)}/split`,
        {
          split: [
            {
              vendor_id: input.vendorId,
              amount: paiseToCashfreeAmount(input.amountPaise),
              tags: input.tags,
            },
          ],
          disable_split: true,
        },
        input.idempotencyKey ?? `split-${input.providerOrderId}`,
      );
    } catch (err) {
      if (err instanceof UpstreamError && err.upstreamStatus === 409) return;
      throw err;
    }
  }

  /**
   * "Set Vendor Settlement Eligibility Date for Orders" (`PUT /api/v2/easy-split/orders/{order_id}/settlement-
   * eligibility/vendors/{vendor_id}`, outside `/pg`): with Defer Settlement on, the vendor's share of this order
   * becomes eligible at `at` instead of at the end of the deferred window. The body field name is taken from
   * Cashfree's product docs (`settlementEligibilityDateUpdate`); its date format was not in the docs we could read.
   */
  override async releaseSplit(input: {
    providerOrderId: string;
    vendorId: string;
    at: Date;
  }): Promise<void> {
    const root = this.baseUrl.replace(/\/pg$/, '');
    await requestJson(
      this.fetchFn,
      'cashfree',
      `${root}/api/v2/easy-split/orders/${encodeURIComponent(input.providerOrderId)}/settlement-eligibility/vendors/${encodeURIComponent(input.vendorId)}`,
      {
        method: 'PUT',
        headers: {
          'x-client-id': this.config.appId,
          'x-client-secret': this.config.secretKey,
          'x-api-version': CASHFREE_API_VERSION,
        },
        body: { settlementEligibilityDateUpdate: input.at.toISOString() },
      },
    );
  }

  /**
   * Adjust vendor balance (`POST /easy-split/vendors/{vendor_id}/adjustment`, cashfree-pg
   * `AdjustVendorBalanceRequest`): `transfer_from: VENDOR` moves the amount from the vendor's unsettled balance to
   * the platform (a no-show seat's share, or refunds owed back).
   */
  override async debitVendor(input: {
    vendorId: string;
    amountPaise: number;
    remark: string;
  }): Promise<void> {
    await this.call(
      'POST',
      `/easy-split/vendors/${encodeURIComponent(input.vendorId)}/adjustment`,
      {
        transfer_from: 'VENDOR',
        transfer_type: 'ON_DEMAND',
        transfer_amount: paiseToCashfreeAmount(input.amountPaise),
        remark: input.remark.slice(0, 100),
      },
      `adjust-${input.remark}`.slice(0, 64),
    );
  }

  createLinkedAccount(_input: LinkedAccountInput): Promise<{ providerAccountId: string }> {
    return Promise.reject(new Error(this.manual()));
  }
  transfer(_input: TransferInput): Promise<{ providerTransferId: string }> {
    return Promise.reject(new Error(this.manual()));
  }
  directTransfer(_input: DirectTransferInput): Promise<{ providerTransferId: string }> {
    return Promise.reject(new Error(this.manual()));
  }

  verifyWebhookSignature(rawBody: string, signature: string, timestamp?: string): boolean {
    if (!signature || !timestamp) return false;
    const expected = createHmac('sha256', this.config.secretKey)
      .update(timestamp + rawBody)
      .digest('base64');
    return constantTimeEqualText(expected, signature);
  }

  parseWebhook(rawBody: string): PaymentWebhookEvent {
    return parseCashfreeWebhook(rawBody);
  }

  private manual(): string {
    return 'Cashfree has no Route transfers: payouts are manual or Easy Split splits';
  }
}
