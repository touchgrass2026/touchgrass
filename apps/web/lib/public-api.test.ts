import { describe, expect, it } from 'vitest';
import { fillCount } from './public-api';

describe('fillCount', () => {
  const strings = {
    crewMembers: '{{count}} member',
    crewMembers_other: '{{count}} members',
    only: '{{count}} x',
  };

  it('uses the singular for exactly one', () => {
    expect(fillCount(strings, 'crewMembers', 1)).toBe('1 member');
  });

  it('uses the plural form for zero and many', () => {
    expect(fillCount(strings, 'crewMembers', 0)).toBe('0 members');
    expect(fillCount(strings, 'crewMembers', 7)).toBe('7 members');
  });

  it('falls back to the base string when there is no plural form', () => {
    expect(fillCount(strings, 'only', 3)).toBe('3 x');
  });
});
