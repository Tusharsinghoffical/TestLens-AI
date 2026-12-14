import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SEEDED_SESSION_ID = '00000000-0000-0000-0000-000000000301';
const TESTER_EMAIL = process.env['TEST_TESTER_EMAIL'] ?? 'tester@testlens.local';
const TESTER_PASSWORD = process.env['TEST_TESTER_PASSWORD'] ?? 'TesterPass123!';

test.describe('TestLens Web E2E', () => {
  test('login, dark mode, accessibility scan, seeded report, seek, confirm issue, export, and admin guard', async ({
    page,
  }) => {
    // 1. Login page + axe accessibility scan
    await page.goto('/login');
    await expect(page.getByLabel(/email/i)).toBeVisible();

    const loginAxe = await new AxeBuilder({ page }).analyze();
    expect(loginAxe.violations).toEqual([]);

    await page.getByLabel(/email/i).fill(TESTER_EMAIL);
    await page.getByLabel(/password/i).fill(TESTER_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL('**/dashboard');

    // 2. Dashboard accessibility & dark mode smoke test
    const dashAxe = await new AxeBuilder({ page }).analyze();
    expect(dashAxe.violations).toEqual([]);

    const themeBtn = page.getByRole('button', { name: /theme|dark|light/i });
    if (await themeBtn.isVisible()) {
      await themeBtn.click();
    }

    // 3. Tester is blocked from /admin
    await page.goto('/admin');
    await expect(page).not.toHaveURL(/\/admin$/);

    // 4. Open seeded completed report, seek via timestamp, confirm issue, export markdown
    await page.goto(`/sessions/${SEEDED_SESSION_ID}`);
    await expect(page.getByText('Checkout Payment Regression QA')).toBeVisible();
    await expect(page.getByText('Pay Now button unresponsive on multi-item cart')).toBeVisible();

    const reportAxe = await new AxeBuilder({ page }).analyze();
    expect(reportAxe.violations).toEqual([]);

    await page
      .getByRole('button', { name: /00:01:05/i })
      .first()
      .click();
    await page
      .getByRole('button', { name: /confirm/i })
      .first()
      .click();

    const exportRes = await page.request.get(`/api/reports/${SEEDED_SESSION_ID}/export?format=md`);
    expect(exportRes.status()).toBe(200);
  });
});
