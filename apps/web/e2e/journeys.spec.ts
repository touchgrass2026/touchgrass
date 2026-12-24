import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type Route, test } from '@playwright/test';
import { freshIp } from './api-helpers';

/**
 * Journeys the other specs leave out, found with the e2e-test journey method and the qaskills
 * console-error-hunter, angry-user-simulator, loading-state-tester, accessibility-manual-audit and
 * dark-mode-bug-finder checklists.
 */

const PUBLIC_PAGES = [
  '/',
  '/?lang=te',
  '/?lang=hi',
  '/about',
  '/privacy',
  '/terms',
  '/refunds',
  '/pricing',
  '/shipping',
  '/contact',
  '/delete-account',
];

/** Collects console errors and uncaught exceptions, attached before the first navigation. */
function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

test.describe('console stays clean', () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} loads without console errors or uncaught exceptions`, async ({ page }) => {
      const problems = watchConsole(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(problems).toEqual([]);
    });
  }

  test('the 404 page logs only the 404 itself', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(problems.filter((p) => !/status of 404/.test(p))).toEqual([]);
  });
});

/** Server actions post back to the page; hold them so the in-flight state can be checked. */
async function holdServerActions(
  page: Page,
): Promise<{ count: () => number; release: () => void }> {
  let posts = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/*', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'POST' && req.headers()['next-action']) {
      posts += 1;
      await gate;
    }
    await route.continue();
  });
  return { count: () => posts, release };
}

test.describe('impatient users get one result and see it is working', () => {
  test('joining the waitlist: busy while sending, a second click sends nothing', async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders(freshIp());
    await page.goto('/?lang=en');
    const form = page.locator('#waitlist');
    await form.getByLabel('Your name').fill('Impatient Waitlister');
    await form
      .getByLabel('Mobile number or email')
      .fill(`e2e-busy-${String(Date.now())}-${String(Math.random()).slice(2, 8)}@example.com`);
    await form.getByRole('checkbox').check();
    const held = await holdServerActions(page);
    const submit = form.getByRole('button', { name: 'Join the waitlist' });
    await submit.click();

    const busy = form.getByRole('button', { name: 'Joining…' });
    await expect(busy).toBeDisabled();
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    // Mash it: a disabled button ignores clicks, and Enter in a field doesn't resubmit either.
    await busy.click({ force: true });
    await busy.click({ force: true });
    await form.getByLabel('Your name').press('Enter');
    expect(held.count()).toBe(1);

    held.release();
    await expect(page.getByTestId('waitlist-done')).toHaveCount(1);
    await expect(page.getByTestId('waitlist-done')).toBeVisible();
    // No error in the form (Next's route announcer is a page-level role=alert, so scope to the form).
    await expect(form.getByRole('alert')).toHaveCount(0);
    expect(held.count()).toBe(1);
  });

  test('checking an invite code: busy while checking, then exactly one answer', async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders(freshIp());
    await page.goto('/?lang=en');
    await page.getByRole('textbox', { name: 'Invite code' }).fill('GRASS-2026');
    const held = await holdServerActions(page);
    await page.getByRole('button', { name: 'Check code' }).click();
    const busy = page.getByRole('button', { name: 'Checking…' });
    await expect(busy).toBeDisabled();
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await busy.click({ force: true });
    expect(held.count()).toBe(1);
    held.release();
    await expect(page.getByTestId('invite-result')).toContainText('This code works.');
    await expect(page.getByRole('button', { name: 'Check code' })).toBeEnabled();
  });
});

test.describe('keyboard only', () => {
  test('checks an invite code without a mouse, with a visible focus ring', async ({ page }) => {
    await page.setExtraHTTPHeaders(freshIp());
    await page.goto('/?lang=en');
    const field = page.getByRole('textbox', { name: 'Invite code' });
    await field.focus();
    await page.keyboard.type('GRASS-2026');
    // Tab reaches the submit button next, and the focus ring shows.
    await page.keyboard.press('Tab');
    const button = page.getByRole('button', { name: 'Check code' });
    await expect(button).toBeFocused();
    const outline = await button.evaluate((el) => {
      const style = getComputedStyle(el);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(outline.style).not.toBe('none');
    expect(outline.width).toBeGreaterThanOrEqual(2);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('invite-result')).toContainText('This code works.');
  });

  test('the header waitlist link moves focus to the form', async ({ page }) => {
    await page.goto('/?lang=en');
    await page
      .getByRole('link', { name: /waitlist/i })
      .first()
      .focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#waitlist$/);
    await expect(page.locator('#waitlist')).toBeInViewport();
  });
});

test.describe('dark mode passes axe (contrast in both themes)', () => {
  for (const path of ['/', '/about', '/privacy', '/delete-account', '/no-such-page']) {
    test(`${path} in dark mode`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: 'dark' });
      const page = await context.newPage();
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(results.violations).toEqual([]);
      await context.close();
    });
  }
});
