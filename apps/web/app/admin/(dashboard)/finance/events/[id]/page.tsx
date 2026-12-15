import { FinanceEventDetail } from '@touchgrass/shared';
import Link from 'next/link';
import { canOpen } from '../../../../../../lib/admin-nav';
import { adminApi } from '../../../../../../lib/admin-session';
import { istDateTime, NoAccess } from '../../../../../../lib/admin-ui';
import { f, fmtDate, money, PayoutCard } from '../../ui';

interface Props {
  params: Promise<{ id: string }>;
}

const th = 'p-2 text-left';

/** One plan's money (D-236): every payment, the payout worked out step by step, and its audit trail. */
export default async function FinanceEventPage({ params }: Props) {
  if (!(await canOpen('payments'))) return <NoAccess />;
  const { id } = await params;
  const [d, canAct] = await Promise.all([
    adminApi(
      `/v1/admin/finance/events/${id}`,
      FinanceEventDetail,
      {},
      `/admin/finance/events/${id}`,
    ),
    canOpen('payoutReview'),
  ]);
  const steps = f.steps as Record<string, string>;
  return (
    <>
      <p>
        <Link href="/admin/finance" className="underline-offset-4 hover:underline">
          {f.title}
        </Link>
      </p>
      <h1>{d.title}</h1>
      <p className="text-muted">
        {fmtDate(d.startsAt)} ·{' '}
        <Link
          href={`/admin/finance/hosts/${d.host.id}`}
          className="underline-offset-4 hover:underline"
        >
          {d.host.displayName}
        </Link>
      </p>

      <section aria-labelledby="calc" className="flex flex-col gap-3">
        <h2 id="calc">{f.calculation}</h2>
        <dl
          className="admin-card grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1"
          data-testid="payout-steps"
        >
          {d.steps.map((s) => (
            <div key={s.key} className="contents">
              <dt className={s.key === 'net' ? 'font-semibold' : undefined}>
                {steps[s.key] ?? s.key}
              </dt>
              <dd className={`text-right tabular-nums ${s.key === 'net' ? 'font-semibold' : ''}`}>
                {s.amountPaise < 0 ? `− ${money(-s.amountPaise)}` : money(s.amountPaise)}
              </dd>
            </div>
          ))}
        </dl>
        {d.payout ? (
          <ul className="flex flex-col gap-3">
            <PayoutCard p={d.payout} canAct={canAct} revealed={null} revealHref="/admin/finance" />
          </ul>
        ) : (
          <p>{f.noPlanPayout}</p>
        )}
      </section>

      <section aria-labelledby="payments" className="flex flex-col gap-3">
        <h2 id="payments">{f.payments}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left" data-testid="plan-payments">
            <thead>
              <tr className="border-b border-hairline">
                <th scope="col" className={th}>
                  {f.buyer}
                </th>
                <th scope="col" className={th}>
                  {f.amount}
                </th>
                <th scope="col" className={th}>
                  {f.status}
                </th>
                <th scope="col" className={th}>
                  {f.refund}
                </th>
                <th scope="col" className={th}>
                  {f.refundReason}
                </th>
                <th scope="col" className={th}>
                  {f.checkedIn}
                </th>
              </tr>
            </thead>
            <tbody>
              {d.payments.map((p) => (
                <tr key={p.id} className="border-b border-hairline">
                  <td className="p-2">{p.buyerFirstName}</td>
                  <td className="p-2 tabular-nums">{money(p.amountPaise)}</td>
                  <td className="p-2">
                    {p.status}
                    {p.method ? ` · ${p.method.toUpperCase()}` : ''}
                  </td>
                  <td className="p-2 tabular-nums">
                    {p.refundedPaise > 0 ? money(p.refundedPaise) : '—'}
                  </td>
                  <td className="p-2">{p.refundReasons.join(', ') || '—'}</td>
                  <td className="p-2">{p.checkedIn ? f.yes : f.no}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {f.cancellations}: {d.cancellations}
        </p>
      </section>

      <section aria-labelledby="audit" className="flex flex-col gap-3">
        <h2 id="audit">{f.audit}</h2>
        {d.audit.length === 0 ? (
          <p>{f.auditEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="payout-audit">
            {d.audit.map((a) => (
              <li key={`${a.action}-${a.createdAt}`}>
                {istDateTime.format(new Date(a.createdAt))} · {a.action} · {a.adminName ?? '—'}
                {a.note ? ` · “${a.note}”` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
