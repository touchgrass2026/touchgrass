import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** Seeded in apps/api/src/seed/finance.seed.ts: one payout per state (D-236). */
const DUE = 'Terrace pottery night';
const OVERDUE = 'Old city food crawl';
const PAID = 'Acoustic jam session';
const CHANGED = 'Rooftop salsa night';
const SETTLING = 'Craft beer tasting';

async function axe(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('the finance console shows the period, what to pay today and what is overdue', async ({
  page,
}) => {
  await page.goto('/admin/finance');
  await expect(page.getByRole('heading', { name: 'Finance', level: 1 })).toBeVisible();
  await expect(page.getByTestId('summary-received')).toContainText('₹');
  await expect(page.getByTestId('finance-alerts')).toContainText('overdue');
  const due = page.getByTestId(`finance-payout-${DUE}`);
  await expect(due).toContainText('Due today');
  await expect(due).toContainText('••••bank');
  const overdue = page.getByTestId(`finance-payout-${OVERDUE}`);
  await expect(overdue.getByTestId('due-date')).toContainText('Overdue');
  await expect(overdue).toContainText('••••6789');
  await expect(page.getByTestId(`finance-payout-${SETTLING}`)).toContainText('Cashfree Easy Split');
  await expect(page.getByTestId(`finance-payout-${SETTLING}`).getByTestId('auto-pays')).toHaveText(
    'Cashfree pays the host ₹1,320.36 automatically',
  );
  await expect(
    page.getByTestId(`finance-payout-${SETTLING}`).getByTestId('net-to-send'),
  ).toHaveCount(0);
  await axe(page);

  await page.getByRole('link', { name: 'This week' }).click();
  await expect(page.getByRole('link', { name: 'This week' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('a payout reviewer reveals details, downloads the bank sheet, marks one paid and holds another', async ({
  page,
}) => {
  await page.goto('/admin/finance');
  const overdue = page.getByTestId(`finance-payout-${OVERDUE}`);
  await overdue.getByRole('button', { name: /Reveal payout details/ }).click();
  await expect(
    page.getByTestId(`finance-payout-${OVERDUE}`).getByTestId('revealed-details'),
  ).toContainText('50100123456789');

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export due payouts (CSV)' }).click();
  const file = await download;
  const path = await file.path();
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile(path, 'utf8');
  expect(csv.split('\r\n')[0]).toBe(
    'Beneficiary name,Payment mode,Account number,IFSC,UPI ID,Amount (INR),Reference,Remarks',
  );
  expect(csv).toContain('seedhost2@okhdfcbank');

  const due = page.getByTestId(`finance-payout-${DUE}`);
  await due.getByText('Mark as paid', { exact: true }).click();
  await due.getByLabel('UTR or reference').fill('UTIB00099887');
  await due.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByTestId('admin-saved')).toBeVisible();
  await expect(page.getByTestId('to-pay').getByTestId(`finance-payout-${DUE}`)).toHaveCount(0);

  const later = page.getByTestId(`finance-payout-${OVERDUE}`);
  await later.getByText('Hold', { exact: true }).click();
  await later.getByLabel('Reason for the hold').fill('Bank asked us to re-check the IFSC');
  await later.getByRole('button', { name: 'Hold payout' }).click();
  await expect(page.getByTestId('admin-saved')).toBeVisible();
  await expect(page.getByTestId(`finance-payout-${OVERDUE}`)).toContainText('Held by an admin');

  const changed = page.getByTestId(`finance-payout-${CHANGED}`);
  await changed.getByLabel('Note for the audit log').fill('Host confirmed the new UPI on a call');
  await changed.getByRole('button', { name: 'Release' }).click();
  await expect(page.getByTestId('admin-saved')).toBeVisible();
});

test('a plan shows its payments, the payout step by step and its audit trail; a host their totals', async ({
  page,
}) => {
  await page.goto('/admin/finance');
  await page.getByRole('link', { name: `Money details for ${SETTLING}` }).click();
  await expect(page.getByRole('heading', { name: SETTLING, level: 1 })).toBeVisible();
  await expect(page.getByTestId('payout-steps')).toContainText('Net to send');
  await expect(page.getByTestId('plan-payments').locator('tbody tr')).toHaveCount(3);
  await axe(page);
  await page.locator('main a[href^="/admin/finance/hosts/"]').first().click();
  await expect(page.getByTestId('host-totals')).toContainText('₹');
  await expect(page.getByTestId('host-payouts')).toContainText(PAID);
  await expect(page.getByTestId('host-payouts')).toContainText('UTIB0001234567');
  await axe(page);
});
