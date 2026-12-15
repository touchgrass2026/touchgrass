import { describe, expect, it } from 'vitest';
import { Sealer } from './sealed.js';

const secret = 'x'.repeat(40);

describe('Sealer (D-236)', () => {
  it('round-trips and never stores the plain value', () => {
    const s = new Sealer(secret);
    const sealed = s.seal('50100123456789', 'payout-details:u1');
    expect(sealed).not.toContain('50100123456789');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(s.open(sealed, 'payout-details:u1')).toBe('50100123456789');
  });
  it('uses a fresh IV each time', () => {
    const s = new Sealer(secret);
    expect(s.seal('a', 'c')).not.toBe(s.seal('a', 'c'));
  });
  it('refuses another record, another key, tampering and short secrets', () => {
    const s = new Sealer(secret);
    const sealed = s.seal('ravi@ybl', 'payout-details:u1');
    expect(() => s.open(sealed, 'payout-details:u2')).toThrow();
    expect(() => new Sealer('y'.repeat(40)).open(sealed, 'payout-details:u1')).toThrow();
    const parts = sealed.split('.');
    const tampered = [parts[0], parts[1], parts[2], Buffer.from('zzzz').toString('base64url')].join(
      '.',
    );
    expect(() => s.open(tampered, 'payout-details:u1')).toThrow();
    expect(() => s.open('v2.a.b.c', 'payout-details:u1')).toThrow(/format/);
    expect(() => new Sealer('short')).toThrow(/32/);
  });
});
