import { describe, expect, it } from 'vitest';
import {
  cashfreeFixture,
  cashfreeHttp,
  signedCashfreeWebhook,
} from '../../test-support/cashfree-http.js';
import {
  CASHFREE_API_VERSION,
  CashfreePaymentsGateway,
  cashfreeAmountToPaise,
  cashfreeMethod,
  cashfreePhone,
  cashfreeVendorStatus,
  paiseToCashfreeAmount,
  parseCashfreeWebhook,
} from './cashfree.payments.js';

const SECRET = 'cfsk_test_secret';
const gateway = (http = cashfreeHttp()) =>
  ({
    http,
    gw: new CashfreePaymentsGateway(
      { appId: 'TEST_APP', secretKey: SECRET, env: 'sandbox' },
      http.fetch,
    ),
  }) as const;

describe('Cashfree amounts and fields (D-236)', () => {
  it('converts paise to rupees with two decimals and back', () => {
    expect(paiseToCashfreeAmount(49_900)).toBe(499);
    expect(paiseToCashfreeAmount(49_950)).toBe(499.5);
    expect(paiseToCashfreeAmount(1)).toBe(0.01);
    expect(cashfreeAmountToPaise(499.5)).toBe(49_950);
    expect(cashfreeAmountToPaise('10.10')).toBe(1_010);
    expect(cashfreeAmountToPaise(0.29)).toBe(29);
    expect(cashfreeAmountToPaise(undefined)).toBeUndefined();
    expect(cashfreeAmountToPaise('')).toBeUndefined();
    expect(cashfreeAmountToPaise('abc')).toBeUndefined();
  });
  it('maps payment groups and phones', () => {
    expect(cashfreeMethod('upi')).toBe('upi');
    expect(cashfreeMethod('credit_card')).toBe('card');
    expect(cashfreeMethod('debit_card')).toBe('card');
    expect(cashfreeMethod('net_banking')).toBe('netbanking');
    expect(cashfreeMethod('wallet')).toBe('wallet');
    expect(cashfreeMethod(undefined)).toBeUndefined();
    expect(cashfreePhone('+919000010010')).toBe('9000010010');
    expect(cashfreePhone('+14155550100')).toBe('+14155550100');
    expect(cashfreePhone(null)).toBeUndefined();
  });
});

describe('CashfreePaymentsGateway', () => {
  it('creates an order in rupees with the API version, credentials and an idempotency key', async () => {
    const { gw, http } = gateway();
    const order = await gw.createOrder({
      amountPaise: 49_950,
      receipt: '0193f1c2-a7b8-7d4a-9c3e-5f6a7b8c9d0e',
      notes: { eventId: 'e1', kind: 'seat', empty: '' },
      customer: { id: '0193f1c2-a7b8-7d4a-9c3e-5f6a7b8c9d0f', phoneE164: '+919000010010' },
      returnUrl: 'https://touchgrass.co.in/pay/tok',
    });
    expect(order).toEqual({
      providerOrderId: '0193f1c2-a7b8-7d4a-9c3e-5f6a7b8c9d0e',
      amountPaise: 49_950,
      currency: 'INR',
      sessionId: expect.stringMatching(/^session_/) as string,
    });
    const [call] = http.calls;
    expect(call?.method).toBe('POST');
    expect(call?.path).toBe('/orders');
    expect(call?.headers).toMatchObject({
      'x-client-id': 'TEST_APP',
      'x-client-secret': SECRET,
      'x-api-version': CASHFREE_API_VERSION,
      'x-idempotency-key': '0193f1c2-a7b8-7d4a-9c3e-5f6a7b8c9d0e',
    });
    expect(call?.body).toMatchObject({
      order_id: '0193f1c2-a7b8-7d4a-9c3e-5f6a7b8c9d0e',
      order_amount: 499.5,
      order_currency: 'INR',
      customer_details: {
        customer_id: '0193f1c2a7b87d4a9c3e5f6a7b8c9d0f',
        customer_phone: '9000010010',
      },
      order_meta: { return_url: 'https://touchgrass.co.in/pay/tok' },
      order_tags: { eventId: 'e1', kind: 'seat' },
    });
  });

  it('refuses an order without a buyer phone, and a reply without a session', async () => {
    const { gw } = gateway();
    await expect(gw.createOrder({ amountPaise: 100, receipt: 'r-1' })).rejects.toThrow(/phone/);
    const noSession = new CashfreePaymentsGateway(
      { appId: 'a', secretKey: 's', env: 'production' },
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ order_id: 'r-1', order_amount: 1 }), { status: 200 }),
        ),
    );
    await expect(
      noSession.createOrder({
        amountPaise: 100,
        receipt: 'r-1',
        customer: { id: 'u', phoneE164: '+919000010010' },
      }),
    ).rejects.toThrow(/session/);
    expect(noSession.mode).toBe('production');
    expect(noSession.publicKeyId).toBe('');
  });

  it('reads an order and a refund status', async () => {
    const { gw, http } = gateway();
    await gw.createOrder({
      amountPaise: 100,
      receipt: 'ord-1',
      customer: { id: 'u', phoneE164: '+919000010010' },
    });
    expect(await gw.fetchOrderStatus('ord-1')).toBe('active');
    http.orders.set('ord-1', { amount: 1, status: 'PAID' });
    expect(await gw.fetchOrderStatus('ord-1')).toBe('paid');
    http.orders.set('ord-1', { amount: 1, status: 'EXPIRED' });
    expect(await gw.fetchOrderStatus('ord-1')).toBe('expired');
    http.orders.set('ord-1', { amount: 1, status: 'TERMINATED' });
    expect(await gw.fetchOrderStatus('ord-1')).toBe('terminated');
    await expect(gw.fetchOrderStatus('missing')).rejects.toThrow(/404/);
    expect(await gw.fetchRefundStatus('ord-1', 'ref-1')).toBe('processed');
    expect(http.calls.at(-1)?.path).toBe('/orders/ord-1/refunds/ref-1');
  });

  it('refunds by order with our refund id (idempotent) and reports it pending', async () => {
    const { gw, http } = gateway();
    const res = await gw.refund({
      providerPaymentId: '5114915405847',
      providerOrderId: 'ord-1',
      refundId: 'rf-1',
      amountPaise: 25_000,
      notes: { reason: 'HOST_CANCELLED' },
    });
    expect(res).toEqual({ providerRefundId: 'rf-1', status: 'pending' });
    expect(http.calls[0]).toMatchObject({
      method: 'POST',
      path: '/orders/ord-1/refunds',
      body: {
        refund_amount: 250,
        refund_id: 'rf-1',
        refund_note: 'TouchGrass refund HOST_CANCELLED',
        refund_speed: 'STANDARD',
      },
    });
    expect(http.calls[0]?.headers['x-idempotency-key']).toBe('rf-1');
    await expect(gw.refund({ providerPaymentId: 'p', amountPaise: 1 })).rejects.toThrow(/order id/);
  });

  it('creates payment links', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const gw = new CashfreePaymentsGateway(
      { appId: 'a', secretKey: 's', env: 'sandbox', baseUrl: 'https://cf.test/pg' },
      ((url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(init.body as string) });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              cf_link_id: 1,
              link_id: 'lnk',
              link_url: 'https://payments.cashfree.com/links/x',
            }),
            { status: 200 },
          ),
        );
      }) as unknown as typeof fetch,
    );
    const link = await gw.createPaymentLink({
      amountPaise: 10_000,
      referenceId: 'lnk',
      description: 'Ticket',
      customerPhoneE164: '+919000010010',
      callbackUrl: 'https://touchgrass.co.in/back',
      expireBy: new Date('2027-01-01T00:00:00Z'),
    });
    expect(link).toEqual({
      providerLinkId: 'lnk',
      shortUrl: 'https://payments.cashfree.com/links/x',
    });
    expect(calls[0]).toMatchObject({
      url: 'https://cf.test/pg/links',
      body: {
        link_amount: 100,
        link_currency: 'INR',
        customer_details: { customer_phone: '9000010010' },
        link_expiry_time: '2027-01-01T00:00:00.000Z',
        link_meta: { return_url: 'https://touchgrass.co.in/back' },
      },
    });
    await expect(
      gw.createPaymentLink({
        amountPaise: 1,
        referenceId: 'x',
        description: 'd',
        callbackUrl: 'u',
      }),
    ).rejects.toThrow(/phone/);
  });

  it('has no gateway transfers: payouts are manual', async () => {
    const { gw } = gateway();
    await expect(
      gw.createLinkedAccount({
        referenceId: 'r',
        email: 'e@x.in',
        phoneE164: '+919000010010',
        legalBusinessName: 'n',
        contactName: 'c',
      }),
    ).rejects.toThrow(/manual/);
    await expect(
      gw.transfer({ providerPaymentId: 'p', providerAccountId: 'a', amountPaise: 1 }),
    ).rejects.toThrow(/manual/);
    await expect(gw.directTransfer({ providerAccountId: 'a', amountPaise: 1 })).rejects.toThrow(
      /manual/,
    );
  });

  it('verifies the webhook signature over timestamp + raw body (base64 HMAC-SHA256)', () => {
    const { gw } = gateway();
    const body = cashfreeFixture('payment-success.webhook', { order_id: 'ord-1' });
    const w = signedCashfreeWebhook(SECRET, body, '1765782425000');
    expect(gw.verifyWebhookSignature(w.rawBody, w.signature, w.timestamp)).toBe(true);
    expect(gw.verifyWebhookSignature(w.rawBody, w.signature, '1765782425001')).toBe(false);
    expect(gw.verifyWebhookSignature(`${w.rawBody} `, w.signature, w.timestamp)).toBe(false);
    expect(gw.verifyWebhookSignature(w.rawBody, w.signature)).toBe(false);
    expect(gw.verifyWebhookSignature(w.rawBody, '', w.timestamp)).toBe(false);
    const other = signedCashfreeWebhook('another-secret', body, w.timestamp);
    expect(gw.verifyWebhookSignature(body, other.signature, w.timestamp)).toBe(false);
  });
});

describe('Cashfree Easy Split (D-236)', () => {
  const vendor = {
    vendorId: 'tg0193f1c2a7b87d4a',
    name: 'Ravi Kumar',
    email: 'ravi@example.com',
    phoneE164: '+919000010003',
    pan: 'ABCDE1234F',
    bank: { accountNumber: '50100123456789', ifsc: 'HDFC0001234', holderName: 'Ravi Kumar' },
  };
  it('maps vendor statuses', () => {
    expect(cashfreeVendorStatus('ACTIVE')).toBe('active');
    expect(cashfreeVendorStatus('IN_BENE_CREATION')).toBe('pending');
    expect(cashfreeVendorStatus(undefined)).toBe('pending');
    expect(cashfreeVendorStatus('ACTION_REQUIRED')).toBe('rejected');
    expect(cashfreeVendorStatus('BLOCKED')).toBe('rejected');
    expect(cashfreeVendorStatus('DELETED')).toBe('rejected');
  });
  it('creates a vendor with bank, KYC and verification, then updates it by id', async () => {
    const { gw, http } = gateway();
    expect(gw.supportsSplits).toBe(true);
    expect(await gw.upsertVendor(vendor, false)).toEqual({ status: 'pending' });
    expect(http.calls[0]).toMatchObject({
      method: 'POST',
      path: '/easy-split/vendors',
      body: {
        vendor_id: vendor.vendorId,
        status: 'ACTIVE',
        name: 'Ravi Kumar',
        email: 'ravi@example.com',
        phone: '9000010003',
        verify_account: true,
        bank: {
          account_number: '50100123456789',
          account_holder: 'Ravi Kumar',
          ifsc: 'HDFC0001234',
        },
        kyc_details: { account_type: 'INDIVIDUAL', pan: 'ABCDE1234F' },
      },
    });
    await gw.upsertVendor(
      { ...vendor, bank: undefined, upi: { vpa: 'ravi@ybl', holderName: 'Ravi Kumar' } },
      true,
    );
    expect(http.calls[1]).toMatchObject({
      method: 'PATCH',
      path: `/easy-split/vendors/${vendor.vendorId}`,
      body: { upi: { vpa: 'ravi@ybl', account_holder: 'Ravi Kumar' } },
    });
  });
  it('splits a paid order by amount and closes it to more splits; retries are idempotent', async () => {
    const { gw, http } = gateway();
    await gw.splitPayment({
      providerOrderId: 'ord-1',
      vendorId: vendor.vendorId,
      amountPaise: 44_100,
      tags: { payoutId: 'p1' },
    });
    expect(http.calls[0]).toMatchObject({
      method: 'POST',
      path: '/easy-split/orders/ord-1/split',
      body: {
        split: [{ vendor_id: vendor.vendorId, amount: 441, tags: { payoutId: 'p1' } }],
        disable_split: true,
      },
    });
    expect(http.calls[0]?.headers['x-idempotency-key']).toBe('split-ord-1');
    http.failSplits.add('ord-2');
    await expect(
      gw.splitPayment({ providerOrderId: 'ord-2', vendorId: 'v', amountPaise: 1 }),
    ).rejects.toThrow(/400/);
    const duplicate = new CashfreePaymentsGateway(
      { appId: 'a', secretKey: 's', env: 'sandbox' },
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ message: 'Transaction already processed' }), {
            status: 409,
          }),
        ),
    );
    await expect(
      duplicate.splitPayment({ providerOrderId: 'o', vendorId: 'v', amountPaise: 1 }),
    ).resolves.toBeUndefined();
  });
  it('parses vendor status and settlement webhooks', () => {
    expect(
      parseCashfreeWebhook(
        cashfreeFixture('vendor-status.webhook', { vendor_id: 'tgv1', status: 'ACTIVE' }),
      ),
    ).toEqual({
      type: 'vendor.status',
      rawType: 'VENDOR_STATUS_UPDATE',
      vendorId: 'tgv1',
      vendorStatus: 'active',
    });
    const settled = (type: string) =>
      parseCashfreeWebhook(
        cashfreeFixture('vendor-settlement.webhook', {
          vendor_id: 'tgv1',
          utr: 'UTR998877',
          payment_till: '2026-12-16T23:59:59+05:30',
          type,
        }),
      );
    expect(settled('VENDOR_SETTLEMENT_SUCCESS')).toEqual({
      type: 'vendor.settlement.processed',
      rawType: 'VENDOR_SETTLEMENT_SUCCESS',
      vendorId: 'tgv1',
      settlementId: '5463910',
      utr: 'UTR998877',
      settledTill: '2026-12-16T23:59:59+05:30',
      amountPaise: 89_820,
    });
    expect(settled('VENDOR_SETTLEMENT_FAILED').type).toBe('vendor.settlement.failed');
    expect(settled('VENDOR_SETTLEMENT_REVERSED').type).toBe('vendor.settlement.failed');
    expect(settled('VENDOR_SETTLEMENT_INITIATED').type).toBe('unknown');
  });
});

describe('Cashfree webhooks → internal events', () => {
  it('payment success → payment.captured with the order amount and method', () => {
    const e = parseCashfreeWebhook(cashfreeFixture('payment-success.webhook', { order_id: 'o1' }));
    expect(e).toEqual({
      type: 'payment.captured',
      rawType: 'PAYMENT_SUCCESS_WEBHOOK',
      providerOrderId: 'o1',
      providerPaymentId: '5114915405847',
      providerRefundId: undefined,
      amountPaise: 49_900,
      method: 'upi',
    });
  });
  it('failed and user-dropped attempts → payment.failed', () => {
    expect(
      parseCashfreeWebhook(cashfreeFixture('payment-failed.webhook', { order_id: 'o1' })),
    ).toMatchObject({ type: 'payment.failed', providerOrderId: 'o1' });
    expect(
      parseCashfreeWebhook(cashfreeFixture('payment-user-dropped.webhook', { order_id: 'o1' })),
    ).toMatchObject({ type: 'payment.failed', method: 'netbanking' });
  });
  it('refund status by refund_status; pending ones wait', () => {
    const refund = (status: string) =>
      parseCashfreeWebhook(
        cashfreeFixture('refund-status.webhook', {
          order_id: 'o1',
          refund_id: 'rf-1',
          refund_status: status,
        }),
      );
    expect(refund('SUCCESS')).toMatchObject({
      type: 'refund.processed',
      providerRefundId: 'rf-1',
      providerOrderId: 'o1',
      providerPaymentId: '5114915405847',
      amountPaise: 49_900,
    });
    expect(refund('CANCELLED').type).toBe('refund.failed');
    expect(refund('REJECTED').type).toBe('refund.failed');
    expect(refund('PENDING').type).toBe('unknown');
    expect(refund('ONHOLD').type).toBe('unknown');
  });
  it('anything else is recorded and ignored', () => {
    expect(
      parseCashfreeWebhook(JSON.stringify({ type: 'SETTLEMENT_SUCCESS_WEBHOOK', data: {} })),
    ).toMatchObject({ type: 'unknown', rawType: 'SETTLEMENT_SUCCESS_WEBHOOK' });
    expect(parseCashfreeWebhook('{}')).toMatchObject({ type: 'unknown', rawType: 'unknown' });
  });
});
