import {
  type FinancePayoutRow,
  formatPaise,
  type PayoutDetailsView,
  resources,
  type RevealedPayoutDetails,
} from '@touchgrass/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { randomUUID } from 'node:crypto';
import { filterButton, inputClass, labelClass, secondaryButton } from '../../../../lib/admin-ui';
import { holdAction, markPaidAction, releaseAction } from './actions';

export const f = resources.en.admin.finance;
const holdReasons = resources.en.tickets.admin.holdReasons as Record<string, string>;
export const money = (n: number): string => formatPaise(n, 'en');
export const istDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});
export const fmtDate = (iso: string | null): string => (iso ? istDate.format(new Date(iso)) : '—');

export function holdLabel(reason: string | null): string {
  return (reason ? holdReasons[reason] : null) ?? reason ?? '';
}
export function fallbackLabel(reason: string | null): string | null {
  if (!reason) return null;
  return (f.fallbackReasons as Record<string, string>)[reason] ?? reason;
}
export function statusLabel(status: string): string {
  return (f.statuses as Record<string, string>)[status] ?? status;
}

export function Details({ d }: { d: PayoutDetailsView | null }) {
  if (!d) return <span>{f.noDetails}</span>;
  return (
    <span>
      {d.kind === 'bank' ? f.accountNumber : f.upiId} {d.masked}
      {d.ifsc ? ` · ${d.ifsc}` : ''} · {d.holderName}
    </span>
  );
}

export function Revealed({ r }: { r: RevealedPayoutDetails }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm" data-testid="revealed-details">
      <dt className="text-muted">{f.holderName}</dt>
      <dd>{r.holderName}</dd>
      {r.accountNumber ? (
        <>
          <dt className="text-muted">{f.accountNumber}</dt>
          <dd className="font-mono">{r.accountNumber}</dd>
          <dt className="text-muted">{f.ifsc}</dt>
          <dd className="font-mono">{r.ifsc}</dd>
        </>
      ) : (
        <>
          <dt className="text-muted">{f.upiId}</dt>
          <dd className="font-mono">{r.upiId}</dd>
        </>
      )}
    </dl>
  );
}

/** One payout to act on: the numbers, the host's details, and (for payout reviewers) mark paid / hold / release. */
export function PayoutCard({
  p,
  canAct,
  revealed,
  revealHref,
}: {
  p: FinancePayoutRow;
  canAct: boolean;
  revealed: RevealedPayoutDetails | null;
  revealHref: string;
}) {
  const overdue = p.urgency === 'overdue';
  const toSend = p.method === 'easy_split' ? p.manualPaise : p.netPaise;
  const fallback = fallbackLabel(p.fallbackReason);
  return (
    <li className="admin-card flex flex-col gap-3" data-testid={`finance-payout-${p.eventTitle}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">
          <Link
            href={`/admin/finance/events/${p.eventId}`}
            aria-label={f.openPlanFor.replace('{{title}}', p.eventTitle)}
            className="underline-offset-4 hover:underline"
          >
            {p.eventTitle}
          </Link>
        </h3>
        <span className="text-sm">
          {statusLabel(p.status)} · {(f.methods as Record<string, string>)[p.method] ?? p.method}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted">{f.host}</dt>
          <dd>
            <Link
              href={`/admin/finance/hosts/${p.host.id}`}
              aria-label={f.openHost.replace('{{name}}', p.host.displayName)}
              className="underline-offset-4 hover:underline"
            >
              {p.host.displayName}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-muted">{f.eventDate}</dt>
          <dd>{fmtDate(p.eventStartsAt)}</dd>
        </div>
        <div>
          <dt className="text-muted">{f.tickets}</dt>
          <dd>
            {p.ticketsSold} · {f.cancelled.toLowerCase()} {p.cancelled}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{f.dueDate}</dt>
          <dd
            className={overdue ? 'font-semibold text-[var(--tg-danger)]' : undefined}
            data-testid="due-date"
          >
            {fmtDate(p.dueAt)}
            {overdue ? ` · ${f.overdue}` : p.urgency === 'due_today' ? ` · ${f.dueToday}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{f.gross}</dt>
          <dd>{money(p.grossPaise)}</dd>
        </div>
        <div>
          <dt className="text-muted">{f.refund}</dt>
          <dd>{money(p.refundsPaise)}</dd>
        </div>
        <div>
          <dt className="text-muted">{f.feeGst}</dt>
          <dd>{money(p.feeAndGstPaise)}</dd>
        </div>
        {p.carryOverPaise > 0 ? (
          <div>
            <dt className="text-muted">{f.carryOver}</dt>
            <dd>− {money(p.carryOverPaise)}</dd>
          </div>
        ) : null}
        {p.method !== 'easy_split' || toSend > 0 ? (
          <div>
            <dt className="text-muted">{f.netToSend}</dt>
            <dd className="font-display text-xl font-bold tabular-nums" data-testid="net-to-send">
              {money(toSend)}
            </dd>
          </div>
        ) : null}
      </dl>
      {p.method === 'easy_split' && p.autoPaise > 0 ? (
        <p className="font-semibold" data-testid="auto-pays">
          {f.autoPays.replace('{{amount}}', money(p.autoPaise))}
        </p>
      ) : null}
      {p.holdReason ? (
        <p className="text-sm">
          {holdLabel(p.holdReason)}
          {p.holdNote ? ` · “${p.holdNote}”` : ''}
        </p>
      ) : null}
      {fallback ? (
        <p role="note" className="text-sm font-semibold text-[var(--tg-danger)]">
          {fallback}
        </p>
      ) : null}
      {p.splits.length > 0 ? (
        <p className="text-sm text-muted">
          {f.splits}:{' '}
          {p.splits
            .map((s) => `${s.orderId.slice(0, 8)} ${money(s.amountPaise)} ${s.status}`)
            .join(' · ')}
          {p.settlementId ? ` · ${f.settlement.replace('{{id}}', p.settlementId)}` : ''}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 text-sm">
        <span className="text-muted">{f.details}</span>
        {revealed ? <Revealed r={revealed} /> : <Details d={p.details} />}
        {canAct && p.details && !revealed ? (
          <form method="get" action={revealHref}>
            <input type="hidden" name="reveal" value={p.host.id} />
            <button
              type="submit"
              className={secondaryButton}
              aria-label={f.revealFor.replace('{{name}}', p.host.displayName)}
            >
              {f.reveal}
            </button>
          </form>
        ) : null}
      </div>
      {canAct ? <Actions p={p} toSend={toSend} /> : null}
    </li>
  );
}

/** A button that opens its form inline (no script needed): keeps each card short. */
function Disclosure({
  label,
  primary,
  children,
}: {
  label: string;
  primary: boolean;
  children: ReactNode;
}) {
  return (
    <details>
      <summary className={`${primary ? filterButton : secondaryButton} cursor-pointer list-none`}>
        {label}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function Actions({ p, toSend }: { p: FinancePayoutRow; toSend: number }) {
  const payable =
    (p.status === 'due' || p.status === 'scheduled') && toSend > 0 && p.method !== 'route';
  const holdable = p.status === 'due' || p.status === 'scheduled';
  const releasable =
    p.status === 'on_hold' &&
    p.holdReason !== 'MISSING_PAYOUT_DETAILS' &&
    p.holdReason !== 'KYC_REQUIRED';
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return (
    <div className="flex flex-wrap items-start gap-3">
      {payable ? (
        <Disclosure label={f.markPaid} primary>
          <form
            action={markPaidAction}
            aria-label={f.markPaidFor.replace('{{title}}', p.eventTitle)}
            className="flex flex-col gap-2"
          >
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="key" value={randomUUID()} />
            <label className={labelClass} htmlFor={`ref-${p.id}`}>
              {f.reference}
              <input
                id={`ref-${p.id}`}
                name="reference"
                required
                minLength={6}
                maxLength={40}
                pattern="[A-Za-z0-9/\-]+"
                className={inputClass}
                autoComplete="off"
              />
            </label>
            <label className={labelClass} htmlFor={`on-${p.id}`}>
              {f.paidOn}
              <input
                id={`on-${p.id}`}
                name="paidOn"
                type="date"
                required
                defaultValue={today}
                className={inputClass}
              />
            </label>
            <label className={labelClass} htmlFor={`note-${p.id}`}>
              {f.note}
              <input id={`note-${p.id}`} name="note" maxLength={500} className={inputClass} />
            </label>
            <button type="submit" className={filterButton}>
              {f.confirmPaid}
            </button>
          </form>
        </Disclosure>
      ) : null}
      {holdable ? (
        <Disclosure label={f.hold} primary={false}>
          <form
            action={holdAction}
            aria-label={f.holdFor.replace('{{title}}', p.eventTitle)}
            className="flex flex-col gap-2"
          >
            <input type="hidden" name="id" value={p.id} />
            <label className={labelClass} htmlFor={`hold-${p.id}`}>
              {f.holdNote}
              <input
                id={`hold-${p.id}`}
                name="note"
                required
                minLength={3}
                maxLength={500}
                className={inputClass}
              />
            </label>
            <button type="submit" className={secondaryButton}>
              {f.confirmHold}
            </button>
          </form>
        </Disclosure>
      ) : null}
      {releasable ? (
        <form
          action={releaseAction}
          aria-label={f.releaseFor.replace('{{title}}', p.eventTitle)}
          className="flex flex-col gap-2"
        >
          <input type="hidden" name="id" value={p.id} />
          <label className={labelClass} htmlFor={`release-${p.id}`}>
            {f.releaseNote}
            <input
              id={`release-${p.id}`}
              name="note"
              required
              minLength={3}
              maxLength={500}
              className={inputClass}
            />
          </label>
          <button type="submit" className={secondaryButton}>
            {f.release}
          </button>
        </form>
      ) : null}
    </div>
  );
}
