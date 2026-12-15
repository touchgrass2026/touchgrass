import { BRAND } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { LegalPage } from '../../lib/legal-page';
import { companyDetails, deliveryPolicy } from '../../lib/legal';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: `Shipping and delivery policy · ${BRAND.name}` };

export default function ShippingPage() {
  return <LegalPage doc={deliveryPolicy(companyDetails())} />;
}
