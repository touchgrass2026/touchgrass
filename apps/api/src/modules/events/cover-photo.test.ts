import { describe, expect, it } from 'vitest';
import { stockCover } from './cover-photo.js';

const base = { coverMediaId: null, coverPhoto: null, mystery: false };

describe('stockCover (D-231)', () => {
  it("uses the category's own photo by default", () => {
    expect(stockCover(base, { slug: 'biryani', category: 'food' })).toBe('biryani');
  });

  it("prefers the host's pick", () => {
    expect(stockCover({ ...base, coverPhoto: 'trek' }, { slug: 'biryani' })).toBe('trek');
  });

  it('ignores a name that is no longer in the library', () => {
    expect(stockCover({ ...base, coverPhoto: 'gone' }, { slug: 'chai' })).toBe('chai');
  });

  it('shows none with an uploaded cover, for mystery plans, or with no fitting photo', () => {
    expect(stockCover({ ...base, coverMediaId: 'm1' }, { slug: 'chai' })).toBeNull();
    expect(stockCover({ ...base, mystery: true, coverPhoto: 'trek' }, { slug: 'chai' })).toBeNull();
    expect(stockCover(base, null)).toBeNull();
    expect(stockCover(base, { slug: 'x', name: { en: 'Something new' } })).toBeNull();
  });
});
