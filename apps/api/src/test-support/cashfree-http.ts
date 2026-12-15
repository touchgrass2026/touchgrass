import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Cashfree's HTTP API played from recorded fixtures (`test/fixtures/cashfree`, the shapes of Cashfree's API
 * reference: create order, create refund, payment and refund webhooks). Unit and integration tests run the real
 * adapter against it; nothing reaches the network.
 */
export type CashfreeFixture =
  | 'create-order.response'
  | 'create-refund.response'
  | 'payment-success.webhook'
  | 'payment-failed.webhook'
  | 'payment-user-dropped.webhook'
  | 'refund-status.webhook'
  | 'create-vendor.response'
  | 'vendor-status.webhook'
  | 'vendor-settlement.webhook';

export function cashfreeFixture(name: CashfreeFixture, vars: Record<string, string> = {}): string {
  const raw = readFileSync(
    new URL(`../../test/fixtures/cashfree/${name}.json`, import.meta.url),
    'utf8',
  );
  const all: Record<string, string> = { cf_payment_id: '5114915405847', ...vars };
  return raw.replace(/\{\{(\w+)\}\}/g, (_, k: string) => all[k] ?? `{{${k}}}`);
}

export interface CashfreeCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

/** A fetch double that answers Cashfree's PG endpoints from the fixtures and records every request. */
export function cashfreeHttp(): {
  fetch: typeof fetch;
  calls: CashfreeCall[];
  orders: Map<string, { amount: number; status: string }>;
  /** Order ids whose split Cashfree should refuse (400). */
  failSplits: Set<string>;
} {
  const calls: CashfreeCall[] = [];
  const orders = new Map<string, { amount: number; status: string }>();
  const failSplits = new Set<string>();
  const reply = (status: number, body: string): Promise<Response> =>
    Promise.resolve(
      new Response(body, { status, headers: { 'content-type': 'application/json' } }),
    );
  const fn = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const path = url.pathname.replace(/^\/pg/, '');
    calls.push({ method, path, headers: { ...(init?.headers as Record<string, string>) }, body });
    if (method === 'POST' && path === '/orders' && body) {
      const orderId = String(body.order_id);
      const amount = Number(body.order_amount);
      orders.set(orderId, { amount, status: 'ACTIVE' });
      const fixture = JSON.parse(
        cashfreeFixture('create-order.response', { order_id: orderId }),
      ) as {
        order_amount: number;
      };
      fixture.order_amount = amount;
      return reply(200, JSON.stringify(fixture));
    }
    if (
      /^\/api\/v2\/easy-split\/orders\/[^/]+\/settlement-eligibility\/vendors\/[^/]+$/.test(
        url.pathname,
      )
    )
      return reply(
        200,
        JSON.stringify({ status: 'OK', message: 'Settlement eligibility updated' }),
      );
    if (/^\/easy-split\/vendors\/[^/]+\/adjustment$/.test(path))
      return reply(200, JSON.stringify({ status: 'SUCCESS', message: 'Adjustment created' }));
    if (path === '/easy-split/vendors' || path.startsWith('/easy-split/vendors/')) {
      const vendorId =
        path.split('/')[3] ?? (typeof body?.vendor_id === 'string' ? body.vendor_id : '');
      return reply(
        200,
        cashfreeFixture('create-vendor.response', { vendor_id: decodeURIComponent(vendorId) }),
      );
    }
    const split = /^\/easy-split\/orders\/([^/]+)\/split$/.exec(path);
    if (split?.[1]) {
      if (failSplits.has(decodeURIComponent(split[1])))
        return reply(
          400,
          JSON.stringify({
            message: 'Invalid vendor id',
            code: 'request_failed',
            type: 'invalid_request_error',
          }),
        );
      return reply(200, JSON.stringify({ status: 'OK', message: 'Order split created' }));
    }
    const refund = /^\/orders\/([^/]+)\/refunds(?:\/([^/]+))?$/.exec(path);
    if (refund?.[1]) {
      const orderId = decodeURIComponent(refund[1]);
      const refundId = refund[2]
        ? decodeURIComponent(refund[2])
        : typeof body?.refund_id === 'string'
          ? body.refund_id
          : '';
      const fixture = JSON.parse(
        cashfreeFixture('create-refund.response', { order_id: orderId, refund_id: refundId }),
      ) as { refund_amount: number; refund_status: string };
      if (body?.refund_amount !== undefined) fixture.refund_amount = Number(body.refund_amount);
      if (method === 'GET') fixture.refund_status = 'SUCCESS';
      return reply(200, JSON.stringify(fixture));
    }
    const order = /^\/orders\/([^/]+)$/.exec(path);
    if (order?.[1] && method === 'GET') {
      const known = orders.get(decodeURIComponent(order[1]));
      if (!known)
        return reply(404, JSON.stringify({ message: 'order not found', code: 'order_not_found' }));
      return reply(
        200,
        JSON.stringify({
          order_id: order[1],
          order_amount: known.amount,
          order_status: known.status,
        }),
      );
    }
    return reply(404, JSON.stringify({ message: 'unknown endpoint' }));
  };
  return { fetch: fn, calls, orders, failSplits };
}

/** A webhook delivery signed the way Cashfree signs it: base64(HMAC-SHA256(secret, timestamp + body)). */
export function signedCashfreeWebhook(
  secret: string,
  rawBody: string,
  timestamp: string = String(Date.now()),
): { rawBody: string; timestamp: string; signature: string } {
  const signature = createHmac('sha256', secret)
    .update(timestamp + rawBody)
    .digest('base64');
  return { rawBody, timestamp, signature };
}
