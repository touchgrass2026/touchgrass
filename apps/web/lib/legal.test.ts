import { describe, expect, it } from 'vitest';
import {
  companyDetails,
  deliveryPolicy,
  pricingPage,
  privacyPolicy,
  refundPolicy,
  termsOfUse,
} from './legal';

describe('legal pages', () => {
  it('reads company details from the environment, treating blanks as unset', () => {
    const c = companyDetails({
      SUPPORT_EMAIL: 'help@example.in',
      LEGAL_ENTITY_NAME: '  ',
      GRIEVANCE_OFFICER_NAME: 'A. Officer',
    });
    expect(c.entity).toBe('TouchGrass');
    expect(c.grievanceName).toBe('A. Officer');
    // Without a dedicated address, grievances go to support.
    expect(c.grievanceEmail).toBe('help@example.in');
  });

  it('every document has sections with text, and the policy names the grievance contact', () => {
    const c = companyDetails({ GRIEVANCE_OFFICER_EMAIL: 'grievance@example.in' });
    for (const doc of [
      privacyPolicy(c),
      termsOfUse(c),
      refundPolicy(c),
      pricingPage(c),
      deliveryPolicy(c),
    ]) {
      expect(doc.sections.length).toBeGreaterThan(0);
      for (const s of doc.sections) expect(s.paragraphs.join('').length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(privacyPolicy(c))).toContain('grievance@example.in');
  });

  it('pricing states the fee and GST, delivery says nothing is shipped, and payments name Cashfree', () => {
    const c = companyDetails({
      SUPPORT_EMAIL: 'help@example.in',
      SUPPORT_PHONE: '+91 90000 00000',
    });
    expect(c.supportPhone).toBe('+91 90000 00000');
    const pricing = JSON.stringify(pricingPage(c));
    expect(pricing).toContain('10%');
    expect(pricing).toContain('18% GST');
    expect(pricing).toContain('₹');
    const delivery = JSON.stringify(deliveryPolicy(c));
    expect(delivery).toContain('Nothing physical is shipped');
    expect(delivery).toContain('+91 90000 00000');
    for (const doc of [privacyPolicy(c), refundPolicy(c)])
      expect(JSON.stringify(doc)).not.toContain('Razorpay');
    expect(JSON.stringify(refundPolicy(c))).toContain('Cashfree');
  });
});
