'use client';

import type { CheckoutPage, Translation } from '@touchgrass/shared';
import Script from 'next/script';
import { useState } from 'react';
import { simulateAction } from './actions';

interface RazorpayInstance {
  open: () => void;
}
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

/** Cashfree JS SDK v3 (sdk.cashfree.com/js/v3/cashfree.js): `Cashfree({ mode }).checkout({ … })` (D-236). */
interface CashfreeResult {
  error?: { message?: string };
  paymentDetails?: { paymentMessage?: string };
}
type CashfreeFactory = (options: { mode: 'sandbox' | 'production' }) => {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget: '_modal';
  }) => Promise<CashfreeResult>;
};

type Phase = 'ready' | 'paid' | 'failed' | 'dismissed';

/**
 * Opens the gateway's checkout: Cashfree's (in a modal, with the order's payment session, D-236) or Razorpay's
 * (UPI first). The page only reports what the person did: the ticket is confirmed by the API when the gateway's
 * signed webhook arrives, never by this page.
 */
export function CheckoutClient({
  token,
  page,
  t,
  language,
}: {
  token: string;
  page: CheckoutPage;
  t: Translation['payments'];
  language: string;
}) {
  const [phase, setPhase] = useState<Phase>(page.status === 'captured' ? 'paid' : 'ready');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = (): void => {
    const Razorpay = (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
    if (!Razorpay) return;
    new Razorpay({
      key: page.keyId,
      order_id: page.providerOrderId,
      amount: page.amountPaise,
      currency: 'INR',
      name: 'TouchGrass',
      description: page.eventTitle,
      config: {
        display: {
          blocks: { upi: { name: 'UPI', instruments: [{ method: 'upi' }] } },
          sequence: ['block.upi'],
          preferences: { show_default_blocks: true },
        },
      },
      modal: {
        ondismiss: () => {
          setPhase('dismissed');
        },
      },
      handler: () => {
        setPhase('paid');
      },
    }).open();
  };

  const openCashfree = (): void => {
    const factory = (window as unknown as { Cashfree?: CashfreeFactory }).Cashfree;
    if (!factory || !page.paymentSessionId || !page.gatewayMode) return;
    factory({ mode: page.gatewayMode })
      .checkout({ paymentSessionId: page.paymentSessionId, redirectTarget: '_modal' })
      .then((result) => {
        if (result.error) setPhase('dismissed');
        else if (result.paymentDetails) setPhase('paid');
      })
      .catch(() => {
        setPhase('failed');
      });
  };

  const simulate = async (outcome: 'success' | 'failure'): Promise<void> => {
    setBusy(true);
    const res = await simulateAction(token, outcome);
    setBusy(false);
    setPhase(res.ok && outcome === 'success' ? 'paid' : 'failed');
  };

  // One lime action (pay, or the test bank's success); everything else is a quiet outlined button (D-234).
  const button =
    'min-h-12 rounded-control bg-primary px-6 font-semibold text-on-primary disabled:opacity-50';
  const ghost =
    'min-h-11 rounded-control border border-hairline bg-surface-raised px-5 text-sm font-semibold text-text';
  return (
    <div className="flex flex-col gap-4" lang={language}>
      {phase === 'paid' ? (
        <p
          role="status"
          className="rounded-card border border-hairline bg-surface-raised px-4 py-3 text-lg font-semibold text-text"
          data-testid="checkout-paid"
        >
          {t.paid}
        </p>
      ) : phase === 'failed' ? (
        <p
          role="alert"
          className="font-semibold text-[var(--tg-danger)]"
          data-testid="checkout-failed"
        >
          {t.failed}
        </p>
      ) : null}
      {phase !== 'paid' ? (
        page.simulate ? (
          <>
            <p className="text-sm text-muted">{t.testMode}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => void simulate('success')}
              >
                {t.simulateSuccess}
              </button>
              <button
                type="button"
                className={ghost}
                disabled={busy}
                onClick={() => void simulate('failure')}
              >
                {t.simulateFailure}
              </button>
            </div>
          </>
        ) : page.provider === 'cashfree' ? (
          <>
            <Script
              src="https://sdk.cashfree.com/js/v3/cashfree.js"
              strategy="afterInteractive"
              onLoad={() => {
                setLoaded(true);
              }}
            />
            <button
              type="button"
              className={button}
              disabled={!loaded || !page.paymentSessionId}
              onClick={openCashfree}
              data-testid="open-cashfree"
            >
              {phase === 'dismissed' ? t.retry : t.payNow}
            </button>
          </>
        ) : (
          <>
            <Script
              src="https://checkout.razorpay.com/v1/checkout.js"
              strategy="afterInteractive"
              onLoad={() => {
                setLoaded(true);
              }}
            />
            <button
              type="button"
              className={button}
              disabled={!loaded}
              onClick={open}
              data-testid="open-razorpay"
            >
              {phase === 'dismissed' ? t.retry : t.payNow}
            </button>
          </>
        )
      ) : null}
      <a href={page.returnUrl} className={`${ghost} inline-flex items-center justify-center`}>
        {t.returnToApp}
      </a>
    </div>
  );
}
