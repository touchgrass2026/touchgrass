import { FinanceHostDetail } from '@touchgrass/shared';
import Link from 'next/link';
import { canOpen } from '../../../../../../lib/admin-nav';
import { adminApi } from '../../../../../../lib/admin-session';
import { NoAccess } from '../../../../../../lib/admin-ui';
import { Details, f, fmtDate, money, statusLabel } from '../../ui';

interface Props {
  params: Promise<{ id: string }>;
}

const th = 'p-2 text-left';

/** One host's earnings (D-236): every paid plan's payout, totals earned, paid and pending. */
export default async function FinanceHostPage({ params }: Props) {
  if (!(await canOpen('payments'))) return <NoAccess />;
  const { id } = await params;
  const d = await adminApi(
    `/v1/admin/finance/hosts/${id}`,
    FinanceHostDetail,
    {},
    `/admin/finance/hosts/${id}`,
  );
  const totals: [string, number][] = [
    [f.earned, d.totals.earnedPaise],
    [f.paid, d.totals.paidPaise],
    [f.pending, d.totals.pendingPaise],
    [f.owedBack, d.totals.owedBackPaise],
  ];
  return (
    <>
      <p>
        <Link href="/admin/finance" className="underline-offset-4 hover:underline">
          {f.title}
        </Link>
      </p>
      <h1>
        {f.hostView}: {d.host.displayName}
      </h1>
      <p>
        <Details d={d.details} />
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="host-totals">
        {totals.map(([label, value]) => (
          <div key={label} className="admin-card flex flex-col gap-1">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-display text-xl font-bold tabular-nums">{money(value)}</dd>
          </div>
        ))}
      </dl>
      <h2>{f.allPayouts}</h2>
      {d.payouts.length === 0 ? (
        <p>{f.noPayouts}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left" data-testid="host-payouts">
            <thead>
              <tr className="border-b border-hairline">
                <th scope="col" className={th}>
                  {f.plan}
                </th>
                <th scope="col" className={th}>
                  {f.eventDate}
                </th>
                <th scope="col" className={th}>
                  {f.tickets}
                </th>
                <th scope="col" className={th}>
                  {f.netToSend}
                </th>
                <th scope="col" className={th}>
                  {f.status}
                </th>
                <th scope="col" className={th}>
                  {f.dueDate}
                </th>
              </tr>
            </thead>
            <tbody>
              {d.payouts.map((p) => (
                <tr key={p.id} className="border-b border-hairline">
                  <td className="p-2">
                    <Link
                      href={`/admin/finance/events/${p.eventId}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {p.eventTitle}
                    </Link>
                  </td>
                  <td className="p-2">{fmtDate(p.eventStartsAt)}</td>
                  <td className="p-2">{p.ticketsSold}</td>
                  <td className="p-2 tabular-nums">{money(p.netPaise)}</td>
                  <td className="p-2">
                    {statusLabel(p.status)} ·{' '}
                    {(f.methods as Record<string, string>)[p.method] ?? p.method}
                    {p.paidReference ? ` · ${p.paidReference}` : ''}
                  </td>
                  <td className="p-2">{fmtDate(p.dueAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
