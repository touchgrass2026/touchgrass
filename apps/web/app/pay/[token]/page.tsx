import { BRAND, formatPaise } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import {
  displayTitle,
  MetaRows,
  PublicShell,
  statusCard,
} from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { checkoutPage, fill, formatWhen } from '../../../lib/public-api';
import { CheckoutClient } from './checkout-client';

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export const metadata: Metadata = { title: `Checkout · ${BRAND.name}`, robots: { index: false } };

/** Checkout page opened from the app (F-PAY-01). The token is unguessable and only reads one order. */
export default async function PayPage({ params, searchParams }: Props) {
  const [{ token }, { lang }] = await Promise.all([params, searchParams]);
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  const page = await checkoutPage(token);
  return (
    <PublicShell lang={language} home={null}>
      {page ? (
        <section className="flex flex-col gap-6">
          <h1 className={displayTitle}>{page.eventTitle}</h1>
          <div className="flex flex-col gap-1 rounded-card border border-hairline bg-surface px-5 py-5">
            <p
              className="font-display text-[2.5rem] leading-none font-bold tracking-[-0.02em]"
              data-testid="checkout-amount"
            >
              {formatPaise(page.amountPaise, language)}
            </p>
            <p className="text-sm text-muted">{t.payments.secureCheckout}</p>
          </div>
          <MetaRows
            rows={[{ label: t.share.when, value: formatWhen(page.eventStartsAt, language) }]}
          />
          {page.status === 'created' || page.status === 'failed' || page.status === 'captured' ? (
            <>
              {page.status !== 'captured' ? (
                <p className="text-sm text-muted">
                  {fill(t.payments.holdNotice, { time: formatWhen(page.holdExpiresAt, language) })}
                </p>
              ) : null}
              <CheckoutClient token={token} page={page} t={t.payments} language={language} />
            </>
          ) : (
            <p role="alert" className={statusCard}>
              {t.payments.holdExpired}
            </p>
          )}
        </section>
      ) : (
        <h1 className={displayTitle}>{t.errors.NOT_FOUND}</h1>
      )}
    </PublicShell>
  );
}
