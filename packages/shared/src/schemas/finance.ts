import { z } from 'zod';
import { PayoutStatus } from './payments';
import { PersonCard } from './social';

const Paise = z.number().int().min(0);

/**
 * Host earnings and manual payouts (D-236). With Cashfree the platform collects every ticket and pays each host by
 * bank transfer or UPI within two days of the plan ending; an admin records each transfer (UTR) in the finance
 * console. Razorpay Route payouts (`method: 'route'`) keep working as before.
 */

/** Indian Financial System Code: 4 letters (bank), a zero, 6 letters or digits (branch). */
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
/** A UPI ID (VPA): a handle, `@`, the provider (`name.1@okhdfcbank`, `9876543210@ybl`). */
export const UPI_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,255}@[A-Za-z][A-Za-z0-9]{1,63}$/;
/** Indian bank account numbers are 9 to 18 digits. */
export const BANK_ACCOUNT_PATTERN = /^\d{9,18}$/;

export function isValidIfsc(value: string): boolean {
  return IFSC_PATTERN.test(value);
}
export function isValidUpiId(value: string): boolean {
  return UPI_PATTERN.test(value);
}

/** The last four characters behind dots ("••••1234"); the only form payout details are shown in outside finance. */
export function maskTail(value: string, visible = 4): string {
  const tail = value.slice(-visible);
  return `••••${tail}`;
}

export const PayoutMethodKind = z.enum(['bank', 'upi']);
export type PayoutMethodKind = z.infer<typeof PayoutMethodKind>;

const HolderName = z.string().trim().min(2).max(100);

/** Permanent Account Number: 5 letters, 4 digits, a letter. */
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/**
 * Extra fields Cashfree's Easy Split vendor onboarding needs (PAN for its KYC, an email); the app asks for them
 * only when Easy Split is on, and the API then requires them (D-236).
 */
const VendorKyc = {
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(PAN_PATTERN, 'Enter a PAN like ABCDE1234F'))
    .optional(),
  email: z.email().max(254).optional(),
};

export const PayoutDetailsBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bank'),
    holderName: HolderName,
    accountNumber: z
      .string()
      .transform((v) => v.replace(/[\s-]/g, ''))
      .pipe(z.string().regex(BANK_ACCOUNT_PATTERN, 'Enter 9 to 18 digits')),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.string().regex(IFSC_PATTERN, 'Enter an IFSC like HDFC0001234')),
    ...VendorKyc,
  }),
  z.object({
    kind: z.literal('upi'),
    holderName: HolderName,
    upiId: z.string().trim().pipe(z.string().regex(UPI_PATTERN, 'Enter a UPI ID like name@bank')),
    ...VendorKyc,
  }),
]);
export type PayoutDetailsBody = z.infer<typeof PayoutDetailsBody>;

/** What anyone but a finance admin sees: masked. */
export const PayoutDetailsView = z.object({
  kind: PayoutMethodKind,
  holderName: z.string(),
  /** "••••1234" (bank account or the UPI ID's last four). */
  masked: z.string(),
  /** Bank branch code (not secret; shown to help the host spot a typo). Null for UPI. */
  ifsc: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** Cashfree Easy Split vendor account, when one was set up. */
  vendorStatus: z.enum(['pending', 'active', 'rejected']).nullable().default(null),
});
export type PayoutDetailsView = z.infer<typeof PayoutDetailsView>;
export const PayoutDetailsState = z.object({ details: PayoutDetailsView.nullable() });
export type PayoutDetailsState = z.infer<typeof PayoutDetailsState>;

/** The full details, for an admin who is about to send the money (audited). */
export const RevealedPayoutDetails = z.object({
  kind: PayoutMethodKind,
  holderName: z.string(),
  accountNumber: z.string().nullable(),
  ifsc: z.string().nullable(),
  upiId: z.string().nullable(),
});
export type RevealedPayoutDetails = z.infer<typeof RevealedPayoutDetails>;

export const PayoutMethod = z.enum(['route', 'manual', 'easy_split']);
export type PayoutMethod = z.infer<typeof PayoutMethod>;

export const HostPlanPayout = z.object({
  id: z.uuid(),
  method: PayoutMethod,
  status: PayoutStatus,
  holdReason: z.string().nullable(),
  dueAt: z.iso.datetime().nullable(),
  paidAt: z.iso.datetime().nullable(),
  /** The bank reference's last four ("••••7781"). */
  referenceMasked: z.string().nullable(),
  /** Easy Split: released to Cashfree for settlement at. */
  releasedAt: z.iso.datetime().nullable().default(null),
  /** Taken off this payout for refunds after an earlier payout was sent (D-236). */
  carryOverPaise: Paise,
  netPaise: Paise,
});
export type HostPlanPayout = z.infer<typeof HostPlanPayout>;

/** One paid plan on the host's earnings dashboard. Before the payout exists the figures are a live estimate. */
export const HostPlanEarnings = z.object({
  eventId: z.uuid(),
  title: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  eventStatus: z.string(),
  ticketsSold: z.number().int(),
  cancelled: z.number().int(),
  refundedPaise: Paise,
  grossPaise: Paise,
  feePaise: Paise,
  gstPaise: Paise,
  netPaise: Paise,
  /** Easy Split: seats whose host share already sits with Cashfree, held until the payout. */
  splitSeats: z.number().int().default(0),
  /** When the money is due to reach the host (end + payout_due_hours). */
  expectedPayoutAt: z.iso.datetime(),
  payout: HostPlanPayout.nullable(),
});
export type HostPlanEarnings = z.infer<typeof HostPlanEarnings>;

export const HostEarnings = z.object({
  payoutMethod: PayoutMethod,
  /** Easy Split is on: the payout form also asks for PAN and email (Cashfree vendor KYC). */
  needsVendorKyc: z.boolean().default(false),
  totals: z.object({
    earnedPaise: Paise,
    paidOutPaise: Paise,
    pendingPaise: Paise,
    /** Refunds after a payout was sent, still to be taken off the next one. */
    owedBackPaise: Paise,
  }),
  details: PayoutDetailsView.nullable(),
  plans: z.array(HostPlanEarnings),
});
export type HostEarnings = z.infer<typeof HostEarnings>;

// ---------- admin finance console ----------

export const FinancePeriodQuery = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((q) => q.from <= q.to, { message: 'From must be on or before To' });
export type FinancePeriodQuery = z.infer<typeof FinancePeriodQuery>;

export const FinanceSummary = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  receivedPaise: Paise,
  refundedPaise: Paise,
  netReceivedPaise: z.number().int(),
  platformFeePaise: Paise,
  gstPaise: Paise,
  owedToHostsPaise: Paise,
  paidToHostsPaise: Paise,
  paidPlans: z.number().int(),
  ticketsSold: z.number().int(),
  cancellations: z.number().int(),
  cancelledPaise: Paise,
  /** Payouts due today or overdue right now (the console's badge). */
  dueCount: z.number().int(),
  overdueCount: z.number().int(),
});
export type FinanceSummary = z.infer<typeof FinanceSummary>;

export const PayoutUrgency = z.enum(['scheduled', 'due_today', 'overdue']);
export type PayoutUrgency = z.infer<typeof PayoutUrgency>;

export const FinancePayoutRow = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  eventTitle: z.string(),
  eventStartsAt: z.iso.datetime(),
  host: PersonCard,
  method: PayoutMethod,
  status: HostPlanPayout.shape.status,
  holdReason: z.string().nullable(),
  holdNote: z.string().nullable(),
  ticketsSold: z.number().int(),
  cancelled: z.number().int(),
  grossPaise: Paise,
  refundsPaise: Paise,
  feeAndGstPaise: Paise,
  carryOverPaise: Paise,
  netPaise: Paise,
  dueAt: z.iso.datetime().nullable(),
  urgency: PayoutUrgency.nullable(),
  details: PayoutDetailsView.nullable(),
  paidAt: z.iso.datetime().nullable(),
  paidReference: z.string().nullable(),
  /** Easy Split: the part Cashfree pays the host, and the part an admin sends by hand. */
  autoPaise: Paise.default(0),
  manualPaise: Paise.default(0),
  releasedAt: z.iso.datetime().nullable().default(null),
  /** Easy Split: why it fell back to a manual transfer (an admin alert until paid). */
  fallbackReason: z.string().nullable().default(null),
  /** Easy Split: Cashfree's vendor settlement id. */
  settlementId: z.string().nullable().default(null),
  /** Easy Split: one split per payment, with its order and state. */
  splits: z
    .array(
      z.object({
        orderId: z.string(),
        amountPaise: Paise,
        status: z.string(),
        debitedPaise: Paise.default(0),
      }),
    )
    .default([]),
});
export type FinancePayoutRow = z.infer<typeof FinancePayoutRow>;
export const FinancePayoutList = z.object({ items: z.array(FinancePayoutRow) });
export type FinancePayoutList = z.infer<typeof FinancePayoutList>;

export const MarkPayoutPaidBody = z.object({
  /** UTR / bank reference of the transfer. */
  reference: z
    .string()
    .trim()
    .min(6)
    .max(40)
    .regex(/^[A-Za-z0-9/-]+$/, 'Letters, digits, / and - only'),
  paidOn: z.iso.date(),
  note: z.string().trim().max(500).default(''),
});
export type MarkPayoutPaidBody = z.infer<typeof MarkPayoutPaidBody>;
export const HoldPayoutBody = z.object({ note: z.string().trim().min(3).max(500) });
export type HoldPayoutBody = z.infer<typeof HoldPayoutBody>;

export const FinancePaymentRow = z.object({
  id: z.uuid(),
  buyerFirstName: z.string(),
  kind: z.string(),
  amountPaise: Paise,
  status: z.string(),
  method: z.string().nullable(),
  refundedPaise: Paise,
  refundReasons: z.array(z.string()),
  checkedIn: z.boolean(),
  capturedAt: z.iso.datetime().nullable(),
});
export type FinancePaymentRow = z.infer<typeof FinancePaymentRow>;

export const FinanceStep = z.object({
  /** Stable key, rendered with the console's label for it. */
  key: z.string(),
  amountPaise: z.number().int(),
});
export type FinanceStep = z.infer<typeof FinanceStep>;

export const FinanceAuditEntry = z.object({
  action: z.string(),
  adminName: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type FinanceAuditEntry = z.infer<typeof FinanceAuditEntry>;

export const FinanceEventDetail = z.object({
  eventId: z.uuid(),
  title: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  eventStatus: z.string(),
  host: PersonCard,
  payments: z.array(FinancePaymentRow),
  cancellations: z.number().int(),
  steps: z.array(FinanceStep),
  payout: FinancePayoutRow.nullable(),
  audit: z.array(FinanceAuditEntry),
});
export type FinanceEventDetail = z.infer<typeof FinanceEventDetail>;

export const FinanceHostDetail = z.object({
  host: PersonCard,
  details: PayoutDetailsView.nullable(),
  totals: z.object({
    earnedPaise: Paise,
    paidPaise: Paise,
    pendingPaise: Paise,
    owedBackPaise: Paise,
  }),
  payouts: z.array(FinancePayoutRow),
});
export type FinanceHostDetail = z.infer<typeof FinanceHostDetail>;

export const FinanceBadge = z.object({
  dueCount: z.number().int(),
  overdueCount: z.number().int(),
  detailsChanged: z.number().int(),
  /** Easy Split payouts that fell back to manual transfers. */
  fallbacks: z.number().int().default(0),
  /** Splits still failing within 6 hours of their deadline. */
  failingSplits: z.number().int().default(0),
  /** Hosts whose Cashfree vendor account needs action. */
  vendorsNeedingAction: z.number().int().default(0),
});
export type FinanceBadge = z.infer<typeof FinanceBadge>;
