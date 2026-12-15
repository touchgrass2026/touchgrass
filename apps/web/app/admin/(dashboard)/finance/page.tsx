import {
  FinanceBadge,
  FinancePayoutList,
  FinanceSummary,
  type RevealedPayoutDetails,
  RevealedPayoutDetails as RevealedSchema,
} from '@touchgrass/shared';
import { canOpen } from '../../../../lib/admin-nav';
import { adminApi } from '../../../../lib/admin-session';
import {
  filterButton,
  inputClass,
  labelClass,
  NoAccess,
  secondaryButton,
} from '../../../../lib/admin-ui';
import { f, holdLabel, money, PayoutCard } from './ui';

interface Props {
  searchParams: Promise<{ period?: string; from?: string; to?: string; reveal?: string }>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const IST_MS = 330 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** IST calendar dates for the period presets. */
function period(p: { period?: string; from?: string; to?: string }): {
  from: string;
  to: string;
  key: string;
} {
  const now = new Date(Date.now() + IST_MS);
  const today = now.toISOString().slice(0, 10);
  if (
    p.period === 'custom' &&
    p.from &&
    p.to &&
    DATE.test(p.from) &&
    DATE.test(p.to) &&
    p.from <= p.to
  )
    return { from: p.from, to: p.to, key: 'custom' };
  if (p.period === 'week') {
    const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * 86_400_000);
    return { from: monday.toISOString().slice(0, 10), to: today, key: 'week' };
  }
  return { from: `${today.slice(0, 8)}01`, to: today, key: 'month' };
}

/**
 * Finance (D-236): money in from tickets and out to hosts for a period, the payouts to send today (with the
 * host's details, masked until a payout reviewer reveals them, audited), what is coming up and what is held.
 */
export default async function FinancePage({ searchParams }: Props) {
  if (!(await canOpen('payments'))) return <NoAccess />;
  const sp = await searchParams;
  const p = period(sp);
  const canAct = await canOpen('payoutReview');
  const [summary, list, badge] = await Promise.all([
    adminApi(
      `/v1/admin/finance/summary?from=${p.from}&to=${p.to}`,
      FinanceSummary,
      {},
      '/admin/finance',
    ),
    adminApi('/v1/admin/finance/payouts', FinancePayoutList, {}, '/admin/finance'),
    adminApi('/v1/admin/finance/badge', FinanceBadge, {}, '/admin/finance'),
  ]);
  let revealed: { hostId: string; details: RevealedPayoutDetails } | null = null;
  if (canAct && sp.reveal && UUID.test(sp.reveal))
    revealed = {
      hostId: sp.reveal,
      details: await adminApi(
        `/v1/admin/finance/hosts/${sp.reveal}/reveal`,
        RevealedSchema,
        { method: 'POST' },
        '/admin/finance',
      ),
    };
  const toPay = list.items.filter((x) => x.status === 'due');
  const upcoming = list.items.filter((x) =>
    ['scheduled', 'settling', 'processing'].includes(x.status),
  );
  const held = list.items.filter((x) => x.status === 'on_hold');
  const cards: [string, string, string][] = [
    ['received', f.received, money(summary.receivedPaise)],
    ['refunded', f.refunded, money(summary.refundedPaise)],
    ['net', f.netReceived, money(summary.netReceivedPaise)],
    ['fee', f.feeEarned, money(summary.platformFeePaise)],
    ['gst', f.gstOnFee, money(summary.gstPaise)],
    ['owed', f.owedToHosts, money(summary.owedToHostsPaise)],
    ['paid', f.paidToHosts, money(summary.paidToHostsPaise)],
    ['plans', f.paidPlans, String(summary.paidPlans)],
    ['tickets', f.ticketsSold, String(summary.ticketsSold)],
    [
      'cancellations',
      f.cancellations,
      f.cancellationsValue
        .replace('{{count}}', String(summary.cancellations))
        .replace('{{amount}}', money(summary.cancelledPaise)),
    ],
  ];
  const alerts = [
    badge.dueCount + badge.overdueCount > 0
      ? f.dueBadge
          .replace('{{due}}', String(badge.dueCount))
          .replace('{{overdue}}', String(badge.overdueCount))
      : null,
    badge.detailsChanged > 0
      ? `${holdLabel('DETAILS_CHANGED')}: ${String(badge.detailsChanged)}`
      : null,
    badge.fallbacks > 0 ? f.fallbackBadge.replace('{{count}}', String(badge.fallbacks)) : null,
    badge.failingSplits > 0
      ? f.failingSplits.replace('{{count}}', String(badge.failingSplits))
      : null,
    badge.vendorsNeedingAction > 0
      ? f.vendorsNeedingAction.replace('{{count}}', String(badge.vendorsNeedingAction))
      : null,
  ].filter((a): a is string => a !== null);
  const presets: [string, string][] = [
    ['week', f.thisWeek],
    ['month', f.thisMonth],
  ];
  return (
    <>
      <h1>{f.title}</h1>
      <p className="max-w-prose text-muted">{f.intro}</p>
      {alerts.length > 0 ? (
        <div
          role="status"
          className="admin-card border-[color:var(--tg-danger)]"
          data-testid="finance-alerts"
        >
          <ul className="flex flex-col gap-1">
            {alerts.map((a) => (
              <li key={a} className="font-semibold">
                {a}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <section aria-labelledby="period-title" className="flex flex-col gap-3">
        <h2 id="period-title">{f.period}</h2>
        <nav aria-label={f.period} className="flex flex-wrap gap-2">
          {presets.map(([key, label]) => (
            <a
              key={key}
              href={`/admin/finance?period=${key}`}
              aria-current={p.key === key ? 'page' : undefined}
              className={p.key === key ? filterButton : secondaryButton}
            >
              {label}
            </a>
          ))}
        </nav>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="period" value="custom" />
          <label className={labelClass} htmlFor="from">
            {f.from}
            <input
              id="from"
              name="from"
              type="date"
              defaultValue={p.from}
              required
              className={inputClass}
            />
          </label>
          <label className={labelClass} htmlFor="to">
            {f.to}
            <input
              id="to"
              name="to"
              type="date"
              defaultValue={p.to}
              required
              className={inputClass}
            />
          </label>
          <button type="submit" className={filterButton}>
            {f.show}
          </button>
        </form>
        <dl
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
          data-testid="finance-summary"
        >
          {cards.map(([key, label, value]) => (
            <div
              key={key}
              className="admin-card flex flex-col gap-1"
              data-testid={`summary-${key}`}
            >
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-display text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          {canAct ? (
            <a href="/admin/finance/export?kind=due" className={secondaryButton} download>
              {f.exportDue}
            </a>
          ) : null}
          <a
            href={`/admin/finance/export?kind=ledger&from=${p.from}&to=${p.to}`}
            className={secondaryButton}
            download
          >
            {f.exportLedger}
          </a>
        </div>
      </section>

      <section aria-labelledby="to-pay" className="flex flex-col gap-3">
        <h2 id="to-pay">{f.toPay}</h2>
        {toPay.length === 0 ? (
          <p>{f.toPayEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="to-pay">
            {toPay.map((x) => (
              <PayoutCard
                key={x.id}
                p={x}
                canAct={canAct}
                revealHref={`/admin/finance`}
                revealed={revealed?.hostId === x.host.id ? revealed.details : null}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="held" className="flex flex-col gap-3">
        <h2 id="held">{f.held}</h2>
        {held.length === 0 ? (
          <p>{f.heldEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {held.map((x) => (
              <PayoutCard
                key={x.id}
                p={x}
                canAct={canAct}
                revealHref="/admin/finance"
                revealed={revealed?.hostId === x.host.id ? revealed.details : null}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="upcoming" className="flex flex-col gap-3">
        <h2 id="upcoming">{f.upcoming}</h2>
        {upcoming.length === 0 ? (
          <p>{f.upcomingEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {upcoming.map((x) => (
              <PayoutCard
                key={x.id}
                p={x}
                canAct={canAct}
                revealHref="/admin/finance"
                revealed={revealed?.hostId === x.host.id ? revealed.details : null}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
