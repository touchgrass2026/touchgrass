import { describe, expect, it } from 'vitest';
import {
  adjustBlock,
  adminHoldAllowed,
  bankUploadCsv,
  carryOverDeduction,
  clawbackFor,
  csvCell,
  csvLines,
  detailsChangeEffect,
  istDayStart,
  manualStatus,
  markPaidBlock,
  payoutDueAt,
  payoutHold,
  payoutUrgency,
  releaseBlock,
  rupeesText,
  easySplitPortions,
  paidPlanBlock,
  SPLIT_WAIT_MS,
  splitRetryAt,
  vendorDebitFor,
} from './payment.policy.js';

const H = 3_600_000;
const END = new Date('2026-12-12T16:30:00.000Z'); // 10 pm IST on the 12th

describe('manual payout due date (D-236)', () => {
  it('is the end plus payout_due_hours, never before the payout is frozen', () => {
    expect(payoutDueAt(END, 48, 24)).toEqual(new Date(END.getTime() + 48 * H));
    expect(payoutDueAt(END, 12, 24)).toEqual(new Date(END.getTime() + 24 * H));
    expect(payoutDueAt(END, 0, 0)).toEqual(END);
  });
  it('is scheduled until then, due from then', () => {
    const due = payoutDueAt(END, 48, 24);
    expect(manualStatus(due, new Date(due.getTime() - 1))).toBe('scheduled');
    expect(manualStatus(due, due)).toBe('due');
  });
  it('days are IST days', () => {
    expect(istDayStart(new Date('2026-12-14T20:00:00.000Z'))).toEqual(
      new Date('2026-12-14T18:30:00.000Z'),
    );
    expect(istDayStart(new Date('2026-12-14T17:00:00.000Z'))).toEqual(
      new Date('2026-12-13T18:30:00.000Z'),
    );
  });
  it('urgency: scheduled, due today, overdue from the next IST day; nothing for other statuses', () => {
    const due = new Date('2026-12-14T16:30:00.000Z'); // 10 pm IST on the 14th
    expect(payoutUrgency('scheduled', due, new Date(due.getTime() - H))).toBe('scheduled');
    expect(payoutUrgency('due', due, new Date(due.getTime() + H))).toBe('due_today');
    expect(payoutUrgency('due', due, new Date('2026-12-14T18:31:00.000Z'))).toBe('overdue');
    expect(payoutUrgency('paid', due, due)).toBeNull();
    expect(payoutUrgency('on_hold', due, due)).toBeNull();
    expect(payoutUrgency('due', null, due)).toBeNull();
  });
});

describe('manual payout holds and actions (D-236)', () => {
  const ok = {
    openFlags: 0,
    openDisputes: 0,
    paidSeats: 2,
    checkedInSeats: 2,
    accountActive: false,
    netPaise: 1000,
  };
  it('needs payout details instead of KYC; the review holds still come first', () => {
    expect(payoutHold({ ...ok, method: 'manual', hasPayoutDetails: true })).toBeNull();
    expect(payoutHold({ ...ok, method: 'manual', hasPayoutDetails: false })).toBe(
      'MISSING_PAYOUT_DETAILS',
    );
    expect(payoutHold({ ...ok, method: 'easy_split', hasPayoutDetails: false })).toBe(
      'MISSING_PAYOUT_DETAILS',
    );
    expect(
      payoutHold({ ...ok, method: 'manual', hasPayoutDetails: false, netPaise: 0 }),
    ).toBeNull();
    expect(payoutHold({ ...ok, openDisputes: 1, method: 'manual', hasPayoutDetails: false })).toBe(
      'DISPUTE_OPEN',
    );
    expect(payoutHold({ ...ok, method: 'route' })).toBe('KYC_REQUIRED');
  });
  it('admins release details changes and their own holds, not missing details', () => {
    for (const reason of ['DETAILS_CHANGED', 'ADMIN_HOLD'])
      expect(releaseBlock({ status: 'on_hold', holdReason: reason, openDisputes: 0 })).toBeNull();
    expect(
      releaseBlock({ status: 'on_hold', holdReason: 'MISSING_PAYOUT_DETAILS', openDisputes: 0 }),
    ).toBe('NOT_HELD');
  });
  it('only manual scheduled or due payouts are marked paid', () => {
    expect(markPaidBlock({ method: 'manual', status: 'due' })).toBeNull();
    expect(markPaidBlock({ method: 'manual', status: 'scheduled' })).toBeNull();
    expect(markPaidBlock({ method: 'manual', status: 'on_hold' })).toBe('NOT_PAYABLE');
    expect(markPaidBlock({ method: 'manual', status: 'paid' })).toBe('NOT_PAYABLE');
    expect(markPaidBlock({ method: 'route', status: 'pending' })).toBe('NOT_MANUAL');
    expect(markPaidBlock({ method: 'easy_split', status: 'settling' })).toBe('NOT_MANUAL');
    expect(markPaidBlock({ method: 'easy_split', status: 'due', manualPaise: 0 })).toBe(
      'NOT_MANUAL',
    );
    expect(markPaidBlock({ method: 'easy_split', status: 'due', manualPaise: 500 })).toBeNull();
  });
  it('admins hold unsent manual and Easy Split payouts', () => {
    expect(adminHoldAllowed({ method: 'manual', status: 'due' })).toBe(true);
    expect(adminHoldAllowed({ method: 'easy_split', status: 'scheduled' })).toBe(true);
    expect(adminHoldAllowed({ method: 'manual', status: 'paid' })).toBe(false);
    expect(adminHoldAllowed({ method: 'easy_split', status: 'settling' })).toBe(false);
    expect(adminHoldAllowed({ method: 'route', status: 'pending' })).toBe(false);
  });
  it('scheduled and due payouts can still be adjusted', () => {
    expect(
      adjustBlock({ status: 'due', netPaise: 10, maxNetPaise: 20, transfersSent: 0 }),
    ).toBeNull();
    expect(
      adjustBlock({ status: 'settling', netPaise: 10, maxNetPaise: 20, transfersSent: 0 }),
    ).toBe('ALREADY_SENT');
  });
});

describe('payout details changes (fraud guard, D-236)', () => {
  it('holds an unsent payout when existing details change', () => {
    expect(
      detailsChangeEffect({ hadDetails: true, method: 'manual', status: 'due', holdReason: null }),
    ).toBe('hold');
    expect(
      detailsChangeEffect({
        hadDetails: true,
        method: 'easy_split',
        status: 'scheduled',
        holdReason: null,
      }),
    ).toBe('hold');
  });
  it('first details release a missing-details hold; nothing else moves', () => {
    expect(
      detailsChangeEffect({
        hadDetails: false,
        method: 'manual',
        status: 'on_hold',
        holdReason: 'MISSING_PAYOUT_DETAILS',
      }),
    ).toBe('release');
    expect(
      detailsChangeEffect({ hadDetails: false, method: 'manual', status: 'due', holdReason: null }),
    ).toBeNull();
    expect(
      detailsChangeEffect({ hadDetails: true, method: 'manual', status: 'paid', holdReason: null }),
    ).toBeNull();
    expect(
      detailsChangeEffect({
        hadDetails: true,
        method: 'route',
        status: 'pending',
        holdReason: null,
      }),
    ).toBeNull();
  });
});

describe('negative balance carried into the next payout (D-236)', () => {
  it('claws back what was paid above the new entitlement, once', () => {
    // Paid 79 380 for two checked-in seats; one seat (44 100 host share) refunded afterwards.
    expect(
      clawbackFor({
        paidSharePaise: 79_380,
        adjusted: false,
        ledgerNet: 35_280,
        ledgerMaxNet: 35_280,
        alreadyOwedPaise: 0,
      }),
    ).toBe(44_100);
    expect(
      clawbackFor({
        paidSharePaise: 79_380,
        adjusted: false,
        ledgerNet: 35_280,
        ledgerMaxNet: 35_280,
        alreadyOwedPaise: 44_100,
      }),
    ).toBe(0);
  });
  it('refunding a no-show seat costs the host nothing unless an admin paid for it', () => {
    expect(
      clawbackFor({
        paidSharePaise: 35_280,
        adjusted: false,
        ledgerNet: 35_280,
        ledgerMaxNet: 35_280,
        alreadyOwedPaise: 0,
      }),
    ).toBe(0);
    expect(
      clawbackFor({
        paidSharePaise: 79_380,
        adjusted: true,
        ledgerNet: 35_280,
        ledgerMaxNet: 35_280,
        alreadyOwedPaise: 0,
      }),
    ).toBe(44_100);
    expect(
      clawbackFor({
        paidSharePaise: 70_000,
        adjusted: true,
        ledgerNet: 35_280,
        ledgerMaxNet: 79_380,
        alreadyOwedPaise: 0,
      }),
    ).toBe(0);
  });
  it('a new payout takes off what is owed, up to its own net', () => {
    expect(carryOverDeduction(44_100, 100_000)).toBe(44_100);
    expect(carryOverDeduction(44_100, 30_000)).toBe(30_000);
    expect(carryOverDeduction(0, 30_000)).toBe(0);
    expect(carryOverDeduction(-5, 30_000)).toBe(0);
  });
});

describe('Easy Split, fully automatic (D-236)', () => {
  it('waits for Cashfree after payment and backs off between retries, an hour at most', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    expect(SPLIT_WAIT_MS).toBeGreaterThanOrEqual(120_000);
    expect(splitRetryAt(now, 1).getTime() - now.getTime()).toBe(2 * 60_000);
    expect(splitRetryAt(now, 3).getTime() - now.getTime()).toBe(8 * 60_000);
    expect(splitRetryAt(now, 12).getTime() - now.getTime()).toBe(60 * 60_000);
    expect(splitRetryAt(now, 0).getTime() - now.getTime()).toBe(2 * 60_000);
  });
  it('paid plans: at most max_paid_sale_days ahead, and an active vendor with Easy Split', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const base = { now, maxDays: 45, easySplit: true, vendorActive: true };
    expect(paidPlanBlock({ ...base, startsAt: new Date(now.getTime() + 45 * 24 * H) })).toBeNull();
    expect(paidPlanBlock({ ...base, startsAt: new Date(now.getTime() + 46 * 24 * H) })).toBe(
      'PAID_TOO_FAR_AHEAD',
    );
    expect(
      paidPlanBlock({ ...base, vendorActive: false, startsAt: new Date(now.getTime() + H) }),
    ).toBe('PAID_NEEDS_PAYOUT_ACCOUNT');
    expect(
      paidPlanBlock({
        ...base,
        easySplit: false,
        vendorActive: false,
        startsAt: new Date(now.getTime() + H),
      }),
    ).toBeNull();
  });
  it('takes a no-show share back from the vendor, net of what Cashfree recovered through refunds', () => {
    // ₹500 seat, host share ₹441: the buyer never came.
    expect(
      vendorDebitFor({
        splitPaise: 44_100,
        paymentPaise: 50_000,
        refundedPaise: 0,
        earnedPaise: 0,
      }),
    ).toBe(44_100);
    // They came: nothing to take back.
    expect(
      vendorDebitFor({
        splitPaise: 44_100,
        paymentPaise: 50_000,
        refundedPaise: 0,
        earnedPaise: 44_100,
      }),
    ).toBe(0);
    // Half refunded after the split: Cashfree already took half of the vendor's share back.
    expect(
      vendorDebitFor({
        splitPaise: 44_100,
        paymentPaise: 50_000,
        refundedPaise: 25_000,
        earnedPaise: 0,
      }),
    ).toBe(22_050);
    expect(
      vendorDebitFor({ splitPaise: 44_100, paymentPaise: 0, refundedPaise: 0, earnedPaise: 0 }),
    ).toBe(44_100);
  });
  it('divides a payout between Cashfree and a manual transfer; owed refunds come off manual first', () => {
    const allocations = [
      { paymentId: 'a', amountPaise: 44_100 },
      { paymentId: 'b', amountPaise: 35_280 },
    ];
    expect(
      easySplitPortions({ allocations, splitPaymentIds: new Set(['a', 'b']), carryOverPaise: 0 }),
    ).toEqual({ autoPaise: 79_380, manualPaise: 0, vendorCarryPaise: 0 });
    expect(
      easySplitPortions({ allocations, splitPaymentIds: new Set(['a']), carryOverPaise: 10_000 }),
    ).toEqual({ autoPaise: 44_100, manualPaise: 25_280, vendorCarryPaise: 0 });
    expect(
      easySplitPortions({ allocations, splitPaymentIds: new Set(['a']), carryOverPaise: 40_000 }),
    ).toEqual({ autoPaise: 39_380, manualPaise: 0, vendorCarryPaise: 4_720 });
  });
});

describe('bank-upload CSV (D-236)', () => {
  it('formats rupees with two decimals and no grouping', () => {
    expect(rupeesText(123_450)).toBe('1234.50');
    expect(rupeesText(5)).toBe('0.05');
    expect(rupeesText(0)).toBe('0.00');
    expect(rupeesText(-1_000)).toBe('-10.00');
  });
  it('quotes and neutralises cells', () => {
    expect(csvCell('Ravi')).toBe('Ravi');
    expect(csvCell('Rao, Ravi')).toBe('"Rao, Ravi"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91')).toBe("'+91");
    expect(csvCell(12)).toBe('12');
    expect(csvCell(null)).toBe('');
    expect(csvLines(['a', 'b'], [[1, 'x\ny']])).toBe('a,b\r\n1,"x\ny"\r\n');
  });
  it('lays out one row per payout for a bulk transfer', () => {
    const csv = bankUploadCsv([
      {
        payoutId: '0193f1c2-0000-7000-8000-000000000001',
        beneficiaryName: 'Ravi Kumar',
        kind: 'bank',
        accountNumber: '50100123456789',
        ifsc: 'HDFC0001234',
        upiId: null,
        amountPaise: 79_380,
        planTitle: 'Pottery, wheel night',
      },
      {
        payoutId: '0193f1c2-0000-7000-8000-000000000002',
        beneficiaryName: 'Asha',
        kind: 'upi',
        accountNumber: null,
        ifsc: null,
        upiId: 'asha@ybl',
        amountPaise: 1_000,
        planTitle: 'Chai walk',
      },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Beneficiary name,Payment mode,Account number,IFSC,UPI ID,Amount (INR),Reference,Remarks',
      'Ravi Kumar,NEFT,50100123456789,HDFC0001234,,793.80,0193f1c2-0000-7000-8000-000000000001,"TouchGrass payout Pottery, wheel night"',
      'Asha,UPI,,,asha@ybl,10.00,0193f1c2-0000-7000-8000-000000000002,TouchGrass payout Chai walk',
      '',
    ]);
  });
});
