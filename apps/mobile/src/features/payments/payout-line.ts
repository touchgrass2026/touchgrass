import type { HostPlanEarnings } from '@touchgrass/shared';
import { formatDay } from '../events/format';

type T = (key: string, opts?: Record<string, unknown>) => string;

/** Cashfree settles to the vendor on its cycle after the release (T+2 by default). */
const SETTLEMENT_MS = 2 * 86_400_000;

/** Where a plan's money stands, in plain words (D-236). */
export function payoutLine(t: T, p: HostPlanEarnings, language: string): string {
  const day = (iso: string): string => formatDay(new Date(iso), language);
  const payout = p.payout;
  if (!payout) {
    if (p.eventStatus === 'cancelled') return t('hosting.cancelled');
    return p.splitSeats > 0
      ? t('hosting.heldByCashfree')
      : t('hosting.payoutEstimate', { date: day(p.expectedPayoutAt) });
  }
  switch (payout.status) {
    case 'paid':
      return payout.referenceMasked
        ? t('hosting.payoutPaidOn', {
            date: day(payout.paidAt ?? p.expectedPayoutAt),
            ref: payout.referenceMasked,
          })
        : t('hosting.payoutStatus.paid');
    case 'on_hold':
      return `${t('hosting.payoutStatus.on_hold')}: ${t(`hosting.holdReasons.${payout.holdReason ?? 'ADMIN_HOLD'}`)}`;
    case 'settling':
      return t('hosting.releasedArrives', {
        date: day(
          new Date(
            new Date(payout.releasedAt ?? p.expectedPayoutAt).getTime() + SETTLEMENT_MS,
          ).toISOString(),
        ),
      });
    case 'due':
      return t('hosting.payoutDueToday');
    case 'scheduled':
      return payout.method === 'easy_split'
        ? t('hosting.heldByCashfree')
        : t('hosting.payoutScheduledFor', { date: day(payout.dueAt ?? p.expectedPayoutAt) });
    default:
      return t(`hosting.payoutStatus.${payout.status}`);
  }
}
