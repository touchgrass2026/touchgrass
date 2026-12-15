import { BRAND } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { LegalPage } from '../../lib/legal-page';
import { companyDetails, pricingPage } from '../../lib/legal';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: `Pricing · ${BRAND.name}` };

export default function PricingPage() {
  return <LegalPage doc={pricingPage(companyDetails())} />;
}
