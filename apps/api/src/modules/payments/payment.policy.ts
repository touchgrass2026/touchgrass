import {
  feeBreakdown,
  type RefundPolicy,
  type RefundQuote,
  refundFor,
  resalePriceAllowed,
  transferClosesAt,
} from '@touchgrass/shared';

/**
 * Money rules for paid seats (F-PAY-02/03, D-229). Pure: the services load the facts, these decide. Each rule
 * is unit-tested on its own.
 */

// ---------- refunds ----------

export type RefundQuoteReason = RefundQuote['reason'];

/**
 * A member cancelling (or quoting a cancel): nothing comes back once the seat was checked in; otherwise the
 * plan's refund window applies. A free entry (credit) comes back whole or not at all.
 */
export function memberCancelRefund(i: {
  policy: RefundPolicy;
  remainingPaise: number;
  startsAt: Date;
  now: Date;
  checkedIn: boolean;
  method: string | null;
}): { refundPaise: number; reason: RefundQuoteReason } {
  if (i.checkedIn) return { refundPaise: 0, reason: 'CHECKED_IN' };
  const quote = refundFor(i.policy, i.remainingPaise, i.startsAt, i.now);
  if (i.method === 'credit' && quote.refundPaise < i.remainingPaise)
    return { refundPaise: 0, reason: quote.reason };
  return quote;
}

/** The host called the plan off: everyone gets back everything still on the payment, whatever the policy. */
export function hostCancelRefund(remainingPaise: number): {
  refundPaise: number;
  reason: 'HOST_CANCELLED';
} {
  return { refundPaise: Math.max(0, remainingPaise), reason: 'HOST_CANCELLED' };
}

/**
 * Only a plan's own host cancelling costs reliability; staff taking a plan down, or an account deletion, does
 * not. Only plans people had paid for count.
 */
export function hostCancelCountsAgainstHost(i: {
  cancelledBy: string | null;
  primaryHostId: string | null;
  refundedTickets: number;
}): boolean {
  return i.cancelledBy !== null && i.cancelledBy === i.primaryHostId && i.refundedTickets > 0;
}

// ---------- disputes ----------

export type DisputeBlock = 'DISPUTE_WINDOW_CLOSED' | 'NOT_PAID_PLAN' | 'NO_TICKET';

/** A buyer may report a problem from capture until the dispute window after the plan ends. */
export function disputeBlock(i: {
  kind: string;
  status: string;
  endsAt: Date;
  now: Date;
  windowMs: number;
}): DisputeBlock | null {
  if (i.kind === 'deposit') return 'NOT_PAID_PLAN';
  if (!['captured', 'partially_refunded'].includes(i.status)) return 'NO_TICKET';
  if (i.now.getTime() > i.endsAt.getTime() + i.windowMs) return 'DISPUTE_WINDOW_CLOSED';
  return null;
}

/** Disputes are answered with the check-in record: a seat that was checked in is never refunded. */
export function disputeRefundAllowed(i: { checkedIn: boolean; remainingPaise: number }): boolean {
  return !i.checkedIn && i.remainingPaise > 0;
}

// ---------- transfers ----------

export type TransferBlock =
  | 'NOT_PAID_PLAN'
  | 'NO_TICKET'
  | 'CHECK_IN_OPEN'
  | 'PRICE_ABOVE_ORIGINAL'
  | 'RESALE_NOT_PAYER'
  | 'SELF'
  | 'UNCLAIMED_PLUS_ONE'
  | 'HOST';

/** Whether a seat holder may offer their paid seat to another member, at this price, now. */
export function transferBlock(i: {
  pricePaise: number;
  planPricePaise: number;
  planOpen: boolean;
  startsAt: Date;
  now: Date;
  holderStatus: string | null;
  holdsPaidSeat: boolean;
  originalPaise: number;
  holderIsPayer: boolean;
  fromUserId: string;
  toUserId: string;
  isHost: boolean;
  hasUnclaimedPlusOne: boolean;
}): TransferBlock | null {
  if (i.planPricePaise === 0) return 'NOT_PAID_PLAN';
  if (i.isHost) return 'HOST';
  if (!i.planOpen || i.now.getTime() >= transferClosesAt(i.startsAt).getTime())
    return 'CHECK_IN_OPEN';
  if (!i.holdsPaidSeat || i.holderStatus !== 'going') return 'NO_TICKET';
  if (i.fromUserId === i.toUserId) return 'SELF';
  if (!resalePriceAllowed(i.pricePaise, i.originalPaise)) return 'PRICE_ABOVE_ORIGINAL';
  if (i.pricePaise > 0 && !i.holderIsPayer) return 'RESALE_NOT_PAYER';
  if (i.hasUnclaimedPlusOne) return 'UNCLAIMED_PLUS_ONE';
  return null;
}

/** An open offer lapses when check-in opens (the door list is final from then on). */
export function transferOpen(i: { status: string; closesAt: Date; now: Date }): boolean {
  return i.status === 'pending' && i.now.getTime() < i.closesAt.getTime();
}

// ---------- paid +1 ----------

export type PlusOneBlock =
  'NOT_PAID_PLAN' | 'NOT_GOING' | 'ALREADY_HAS_PLUS_ONE' | 'CHECK_IN_OPEN' | 'HOST';

/** A member going to a paid plan may buy one more seat for a friend, at the same price, until check-in. */
export function plusOneBlock(i: {
  planPricePaise: number;
  planOpen: boolean;
  startsAt: Date;
  now: Date;
  rsvp: string | null;
  isHost: boolean;
  hasPlusOne: boolean;
}): PlusOneBlock | null {
  if (i.planPricePaise === 0) return 'NOT_PAID_PLAN';
  if (i.isHost) return 'HOST';
  if (!i.planOpen || i.now.getTime() >= transferClosesAt(i.startsAt).getTime())
    return 'CHECK_IN_OPEN';
  if (i.rsvp !== 'going') return 'NOT_GOING';
  if (i.hasPlusOne) return 'ALREADY_HAS_PLUS_ONE';
  return null;
}

// ---------- refundable deposits ----------

/**
 * A deposit is asked only on free plans, only while the flag is on and the host set one, and only once the plan
 * is popular (few spots left or a waitlist). Returns the amount, or null.
 */
export function depositRequired(i: {
  flagOn: boolean;
  planPricePaise: number;
  depositPaise: number | null;
  popular: boolean;
}): number | null {
  if (!i.flagOn || i.planPricePaise > 0 || i.depositPaise === null || !i.popular) return null;
  return i.depositPaise;
}

export type DepositTrigger =
  'checked_in' | 'cancelled_early' | 'cancelled_late' | 'host_cancelled' | 'no_show';

/** Returned at check-in, on an early cancel or when the host calls it off; forfeited otherwise (D-229). */
export function depositOutcome(trigger: DepositTrigger): 'return' | 'forfeit' {
  return trigger === 'cancelled_late' || trigger === 'no_show' ? 'forfeit' : 'return';
}

// ---------- escrow payouts ----------

export interface EscrowShare {
  paymentId: string;
  amountPaise: number;
  /** Refunded plus refunds still on their way. */
  refundedPaise: number;
  feeBps: number;
  /** Whether whoever holds the seat this payment backs checked in. */
  checkedIn: boolean;
}

export interface EscrowLedger {
  gross: number;
  refunds: number;
  fee: number;
  gst: number;
  /** Host share of checked-in seats: what the payout sends. */
  net: number;
  /** Host share of paid seats nobody checked in to: kept back. */
  withheld: number;
  /** Host share of every paid seat: the most an admin adjustment may pay. */
  maxNet: number;
  paidSeats: number;
  checkedInSeats: number;
  /** Per payment: host share if paid in full (the transfer cap). */
  shares: { paymentId: string; hostPaise: number; checkedIn: boolean }[];
}

/**
 * Escrow (D-229): money kept from each payment is split into fee, GST on the fee and the host share; only seats
 * whose holder checked in are paid out. Fee and GST are reported on the money that is paid out.
 */
export function escrowLedger(shares: EscrowShare[]): EscrowLedger {
  const out: EscrowLedger = {
    gross: 0,
    refunds: 0,
    fee: 0,
    gst: 0,
    net: 0,
    withheld: 0,
    maxNet: 0,
    paidSeats: 0,
    checkedInSeats: 0,
    shares: [],
  };
  for (const s of shares) {
    const kept = Math.max(0, s.amountPaise - Math.min(s.amountPaise, s.refundedPaise));
    const b = feeBreakdown(kept, s.feeBps);
    out.gross += s.amountPaise;
    out.refunds += s.amountPaise - kept;
    out.maxNet += b.hostNetPaise;
    if (kept > 0) out.paidSeats += 1;
    if (s.checkedIn) {
      out.fee += b.platformFeePaise;
      out.gst += b.gstPaise;
      out.net += b.hostNetPaise;
      if (kept > 0) out.checkedInSeats += 1;
    } else out.withheld += b.hostNetPaise;
    out.shares.push({ paymentId: s.paymentId, hostPaise: b.hostNetPaise, checkedIn: s.checkedIn });
  }
  return out;
}

/**
 * Splits a payout across payments' transfers, never more than each payment's host share: checked-in seats
 * first, then the rest (an admin adjustment above the checked-in total pays for no-show seats too).
 */
export function allocateTransfers(
  shares: { paymentId: string; hostPaise: number; checkedIn: boolean }[],
  netPaise: number,
): { paymentId: string; amountPaise: number }[] {
  const ordered = [...shares.filter((s) => s.checkedIn), ...shares.filter((s) => !s.checkedIn)];
  let left = Math.max(0, netPaise);
  const out: { paymentId: string; amountPaise: number }[] = [];
  for (const s of ordered) {
    if (left <= 0) break;
    const amount = Math.min(left, s.hostPaise);
    if (amount > 0) out.push({ paymentId: s.paymentId, amountPaise: amount });
    left -= amount;
  }
  return out;
}

export type PayoutHold =
  | 'HEADCOUNT_FLAG'
  | 'DISPUTE_OPEN'
  | 'NO_CHECK_INS'
  | 'KYC_REQUIRED'
  | 'MISSING_PAYOUT_DETAILS'
  | 'DETAILS_CHANGED'
  | 'ADMIN_HOLD';

/**
 * Why a payout waits: open headcount flags or disputes need an admin, and so do paid seats with no check-ins at
 * all (a broken door scanner looks the same as a plan that never happened); a Route account needs KYC, a manual
 * or Easy Split payout needs the host's payout details (D-236).
 */
export function payoutHold(i: {
  openFlags: number;
  openDisputes: number;
  paidSeats: number;
  checkedInSeats: number;
  accountActive: boolean;
  netPaise: number;
  /** Non-route payouts (D-236): whether the host saved a bank account or UPI ID. */
  method?: 'route' | 'manual' | 'easy_split';
  hasPayoutDetails?: boolean;
}): PayoutHold | null {
  if (i.openFlags > 0) return 'HEADCOUNT_FLAG';
  if (i.openDisputes > 0) return 'DISPUTE_OPEN';
  if (i.paidSeats > 0 && i.checkedInSeats === 0) return 'NO_CHECK_INS';
  if (i.method !== undefined && i.method !== 'route')
    return i.netPaise > 0 && !i.hasPayoutDetails ? 'MISSING_PAYOUT_DETAILS' : null;
  if (i.netPaise > 0 && !i.accountActive) return 'KYC_REQUIRED';
  return null;
}

/**
 * Holds an admin clears. KYC clears itself on activation and missing payout details when the host adds them; a
 * change of payout details while a payout waits needs an admin to confirm it (fraud guard, D-236).
 */
export const REVIEW_HOLDS: readonly string[] = [
  'HEADCOUNT_FLAG',
  'DISPUTE_OPEN',
  'NO_CHECK_INS',
  'DETAILS_CHANGED',
  'ADMIN_HOLD',
];

export type PayoutReviewBlock = 'NOT_HELD' | 'DISPUTE_OPEN' | 'ABOVE_MAX' | 'ALREADY_SENT';

/** Releasing: only a review hold, and only once its disputes are answered. */
export function releaseBlock(i: {
  status: string;
  holdReason: string | null;
  openDisputes: number;
}): PayoutReviewBlock | null {
  if (i.status !== 'on_hold' || !REVIEW_HOLDS.includes(i.holdReason ?? '')) return 'NOT_HELD';
  if (i.openDisputes > 0) return 'DISPUTE_OPEN';
  return null;
}

/** Adjusting: any payout not yet sent, up to the host share of every paid seat. */
export function adjustBlock(i: {
  status: string;
  netPaise: number;
  maxNetPaise: number;
  transfersSent: number;
}): PayoutReviewBlock | null {
  if (
    !['on_hold', 'pending', 'failed', 'scheduled', 'due'].includes(i.status) ||
    i.transfersSent > 0
  )
    return 'ALREADY_SENT';
  if (i.netPaise > i.maxNetPaise) return 'ABOVE_MAX';
  return null;
}

// ---------- manual and Easy Split payouts (D-236) ----------

const HOUR_MS = 3_600_000;
const IST_OFFSET_MS = 330 * 60_000;

/**
 * When a manual payout must reach the host: the plan's end plus `payout_due_hours`, never before the payout is
 * frozen (`payout_delay_hours` after the end).
 */
export function payoutDueAt(endsAt: Date, dueHours: number, delayHours: number): Date {
  return new Date(endsAt.getTime() + Math.max(dueHours, delayHours) * HOUR_MS);
}

/** Start of the IST calendar day containing `at`. */
export function istDayStart(at: Date): Date {
  const local = at.getTime() + IST_OFFSET_MS;
  return new Date(local - (local % (24 * HOUR_MS)) - IST_OFFSET_MS);
}

/** A frozen manual payout is `scheduled` until its due time, then `due`. */
export function manualStatus(dueAt: Date, now: Date): 'scheduled' | 'due' {
  return now.getTime() >= dueAt.getTime() ? 'due' : 'scheduled';
}

/**
 * How pressing an unpaid manual payout is: not due yet, due today (IST), or overdue (it was due before today).
 * Null for anything not waiting on an admin's transfer.
 */
export function payoutUrgency(
  status: string,
  dueAt: Date | null,
  now: Date,
): 'scheduled' | 'due_today' | 'overdue' | null {
  if (!dueAt || !['scheduled', 'due'].includes(status)) return null;
  if (now.getTime() < dueAt.getTime()) return 'scheduled';
  return dueAt.getTime() < istDayStart(now).getTime() ? 'overdue' : 'due_today';
}

export type MarkPaidBlock = 'NOT_MANUAL' | 'NOT_PAYABLE';

/**
 * Only a manual payout, or the manual part of an Easy Split one, that is scheduled or due can be marked as sent
 * (held ones are released first).
 */
export function markPaidBlock(i: {
  method: string;
  status: string;
  manualPaise?: number;
}): MarkPaidBlock | null {
  if (i.method === 'route' || (i.method === 'easy_split' && (i.manualPaise ?? 0) <= 0))
    return 'NOT_MANUAL';
  if (!['scheduled', 'due'].includes(i.status)) return 'NOT_PAYABLE';
  return null;
}

/** An admin can hold anything not yet sent. */
export function adminHoldAllowed(i: { method: string; status: string }): boolean {
  return i.method !== 'route' && ['scheduled', 'due'].includes(i.status);
}

/**
 * Changing payout details while a payout is frozen and unsent puts it on hold for an admin (someone with the
 * host's phone must not be able to redirect money already owed). The first details ever saved release a
 * MISSING_PAYOUT_DETAILS hold instead.
 */
export function detailsChangeEffect(i: {
  hadDetails: boolean;
  method: string;
  status: string;
  holdReason: string | null;
}): 'hold' | 'release' | null {
  if (i.method === 'route') return null;
  if (i.status === 'on_hold' && i.holdReason === 'MISSING_PAYOUT_DETAILS') return 'release';
  if (i.hadDetails && ['scheduled', 'due'].includes(i.status)) return 'hold';
  return null;
}

/**
 * Refunds after a payout was sent: what the host now owes back. They were paid `paidSharePaise` (net sent plus
 * what an earlier carry-over took off); after the refund they are entitled to the ledger's checked-in share, or,
 * when an admin had adjusted the payout up, to that amount capped by the host share of every seat still paid for.
 * Minus whatever this payout already owes back.
 */
export function clawbackFor(i: {
  paidSharePaise: number;
  adjusted: boolean;
  ledgerNet: number;
  ledgerMaxNet: number;
  alreadyOwedPaise: number;
}): number {
  const entitled = i.adjusted ? Math.min(i.paidSharePaise, i.ledgerMaxNet) : i.ledgerNet;
  return Math.max(0, i.paidSharePaise - entitled - i.alreadyOwedPaise);
}

/** What a new payout takes off for refunds after earlier payouts: all that is owed, up to its own net. */
export function carryOverDeduction(owedPaise: number, netPaise: number): number {
  return Math.max(0, Math.min(owedPaise, netPaise));
}

/** Why (part of) an Easy Split payout is paid by hand or needs an admin. */
export type SplitFallback =
  'VENDOR_NOT_ACTIVE' | 'SPLIT_WINDOW_CLOSED' | 'RELEASE_FAILED' | 'SETTLEMENT_FAILED';

// ---------- bank-upload CSV (D-236) ----------

/** Paise as rupees with two decimals, no grouping ("1234.50"): what bank bulk-upload sheets expect. */
export function rupeesText(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  return `${sign}${String(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * One CSV cell (RFC 4180): quoted when it holds a comma, quote or line break. A cell starting with = + - @ (or a
 * tab / CR) gets a leading apostrophe so a spreadsheet never runs it as a formula; amounts are passed as
 * already-formatted numbers and do not start with those characters unless negative.
 */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLines(header: string[], rows: (string | number | null)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export interface BankUploadRow {
  payoutId: string;
  beneficiaryName: string;
  kind: 'bank' | 'upi';
  accountNumber: string | null;
  ifsc: string | null;
  upiId: string | null;
  amountPaise: number;
  planTitle: string;
}

export const BANK_UPLOAD_HEADER = [
  'Beneficiary name',
  'Payment mode',
  'Account number',
  'IFSC',
  'UPI ID',
  'Amount (INR)',
  'Reference',
  'Remarks',
];

/** Due manual payouts in a bulk-transfer layout: one row each, the payout id as the reference. */
export function bankUploadCsv(rows: BankUploadRow[]): string {
  return csvLines(
    BANK_UPLOAD_HEADER,
    rows.map((r) => [
      r.beneficiaryName,
      r.kind === 'upi' ? 'UPI' : 'NEFT',
      r.accountNumber,
      r.ifsc,
      r.upiId,
      rupeesText(r.amountPaise),
      r.payoutId,
      `TouchGrass payout ${r.planTitle}`.slice(0, 60),
    ]),
  );
}

// ---------- Easy Split, fully automatic (D-236) ----------

/** Our Cashfree vendor reference for a host: stable, alphanumeric, from their user id. */
export const vendorIdFor = (userId: string): string => `tg${userId.replace(/-/g, '')}`;

/** Cashfree accepts a split after payment only two minutes after the payment succeeded; we wait a little more. */
export const SPLIT_WAIT_MS = 150_000;

/** Retry a failed split after 2, 4, 8 … minutes, at most an hour apart. */
export function splitRetryAt(now: Date, attempts: number): Date {
  const minutes = Math.min(60, 2 ** Math.max(1, attempts));
  return new Date(now.getTime() + minutes * 60_000);
}

export type PaidPlanBlock = 'PAID_TOO_FAR_AHEAD' | 'PAID_NEEDS_PAYOUT_ACCOUNT';

/**
 * A paid plan may start at most `maxDays` from now (Cashfree holds vendor money for a fixed number of days from
 * the payment); with Easy Split on, the host needs an active Cashfree vendor account.
 */
export function paidPlanBlock(i: {
  startsAt: Date;
  now: Date;
  maxDays: number;
  easySplit: boolean;
  vendorActive: boolean;
}): PaidPlanBlock | null {
  if (i.startsAt.getTime() - i.now.getTime() > i.maxDays * 24 * HOUR_MS)
    return 'PAID_TOO_FAR_AHEAD';
  if (i.easySplit && !i.vendorActive) return 'PAID_NEEDS_PAYOUT_ACCOUNT';
  return null;
}

/**
 * What to take back from the vendor for one split seat at payout time: the split, minus what Cashfree already
 * recovered from the vendor through refunds (proportional to the vendor's share by default), minus what the
 * host earns for the seat (nothing for a no-show).
 */
export function vendorDebitFor(i: {
  splitPaise: number;
  paymentPaise: number;
  refundedPaise: number;
  earnedPaise: number;
}): number {
  const recovered =
    i.paymentPaise > 0
      ? Math.round((i.splitPaise * Math.min(i.refundedPaise, i.paymentPaise)) / i.paymentPaise)
      : 0;
  return Math.max(0, i.splitPaise - recovered - i.earnedPaise);
}

/**
 * Splits a frozen payout between Cashfree and a manual transfer: each seat's earned share is automatic when its
 * payment was split, manual otherwise; money owed back for earlier refunds comes off the manual part first, the
 * rest is debited from the vendor.
 */
export function easySplitPortions(i: {
  allocations: { paymentId: string; amountPaise: number }[];
  splitPaymentIds: ReadonlySet<string>;
  carryOverPaise: number;
}): { autoPaise: number; manualPaise: number; vendorCarryPaise: number } {
  let auto = 0;
  let manual = 0;
  for (const a of i.allocations)
    if (i.splitPaymentIds.has(a.paymentId)) auto += a.amountPaise;
    else manual += a.amountPaise;
  const fromManual = Math.min(manual, i.carryOverPaise);
  const vendorCarry = Math.min(auto, i.carryOverPaise - fromManual);
  return {
    autoPaise: auto - vendorCarry,
    manualPaise: manual - fromManual,
    vendorCarryPaise: vendorCarry,
  };
}
