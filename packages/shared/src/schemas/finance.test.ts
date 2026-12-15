import { describe, expect, it } from 'vitest';
import {
  FinancePeriodQuery,
  isValidIfsc,
  isValidUpiId,
  MarkPayoutPaidBody,
  maskTail,
  PayoutDetailsBody,
} from './finance';

describe('payout details (D-236)', () => {
  it('accepts real IFSC codes and rejects lookalikes', () => {
    expect(isValidIfsc('HDFC0001234')).toBe(true);
    expect(isValidIfsc('SBIN0RRAPGB')).toBe(true);
    expect(isValidIfsc('HDFC1001234')).toBe(false); // fifth character must be 0
    expect(isValidIfsc('HDF00001234')).toBe(false);
    expect(isValidIfsc('hdfc0001234')).toBe(false);
    expect(isValidIfsc('HDFC000123')).toBe(false);
  });

  it('accepts UPI IDs and rejects anything without a handle and provider', () => {
    expect(isValidUpiId('ravi.k@okhdfcbank')).toBe(true);
    expect(isValidUpiId('9876543210@ybl')).toBe(true);
    expect(isValidUpiId('ravi@')).toBe(false);
    expect(isValidUpiId('@ybl')).toBe(false);
    expect(isValidUpiId('ravi k@ybl')).toBe(false);
    expect(isValidUpiId('ravi@ybl.com')).toBe(false);
  });

  it('normalises a bank body (spaces in the number, lower-case IFSC)', () => {
    const parsed = PayoutDetailsBody.parse({
      kind: 'bank',
      holderName: ' Ravi Kumar ',
      accountNumber: '5010 0123 4567 89',
      ifsc: 'hdfc0001234',
    });
    expect(parsed).toEqual({
      kind: 'bank',
      holderName: 'Ravi Kumar',
      accountNumber: '50100123456789',
      ifsc: 'HDFC0001234',
    });
    expect(
      PayoutDetailsBody.safeParse({
        kind: 'bank',
        holderName: 'Ravi',
        accountNumber: '1234',
        ifsc: 'HDFC0001234',
      }).success,
    ).toBe(false);
    expect(
      PayoutDetailsBody.safeParse({ kind: 'upi', holderName: 'Ravi', upiId: 'not-a-upi' }).success,
    ).toBe(false);
  });

  it('masks to the last four', () => {
    expect(maskTail('50100123456789')).toBe('••••6789');
    expect(maskTail('ravi@ybl')).toBe('••••@ybl');
  });

  it('validates a mark-paid body and a period', () => {
    expect(
      MarkPayoutPaidBody.safeParse({ reference: 'UTR123456789', paidOn: '2026-12-14' }).success,
    ).toBe(true);
    expect(MarkPayoutPaidBody.safeParse({ reference: 'x', paidOn: '2026-12-14' }).success).toBe(
      false,
    );
    expect(FinancePeriodQuery.safeParse({ from: '2026-12-01', to: '2026-12-31' }).success).toBe(
      true,
    );
    expect(FinancePeriodQuery.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(
      false,
    );
  });
});

describe('Easy Split vendor KYC (D-236)', () => {
  it('takes an optional PAN and email, normalised', () => {
    const parsed = PayoutDetailsBody.parse({
      kind: 'upi',
      holderName: 'Ravi Kumar',
      upiId: 'ravi@ybl',
      pan: 'abcde1234f',
      email: 'ravi@example.com',
    });
    expect(parsed).toMatchObject({ pan: 'ABCDE1234F', email: 'ravi@example.com' });
    expect(
      PayoutDetailsBody.safeParse({
        kind: 'upi',
        holderName: 'Ravi',
        upiId: 'ravi@ybl',
        pan: '1234',
      }).success,
    ).toBe(false);
  });
});
