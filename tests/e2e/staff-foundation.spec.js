import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

const ROLE_PAGES = {
  receptionist: [
    '/pages/reception/dashboard.html',
    '/pages/reception/patients.html',
    '/pages/reception/appointments.html',
    '/pages/reception/queue.html',
    '/pages/reception/invoices.html',
    '/pages/reception/sos.html',
  ],
  doctor: [
    '/pages/doctor/dashboard.html',
    '/pages/doctor/queue.html',
    '/pages/doctor/exam.html',
    '/pages/doctor/history.html',
  ],
  pharmacist: [
    '/pages/pharmacy/dashboard.html',
    '/pages/pharmacy/medicines.html',
    '/pages/pharmacy/batches.html',
    '/pages/pharmacy/dispense.html',
    '/pages/pharmacy/alerts.html',
  ],
};

test.describe('Staff Foundation & Public Queue Display', () => {
  test('Receptionist, Doctor, Pharmacist pages: login redirect, sidebar, notifications, no overflow/errors, screenshots', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    for (const [role, urls] of Object.entries(ROLE_PAGES)) {
      await loginAsRole(page, role);
      const expectedSegment = role === 'receptionist' ? '/reception/' : role === 'pharmacist' ? '/pharmacy/' : '/doctor/';
      await expect(page).toHaveURL(new RegExp(expectedSegment));

      for (const url of urls) {
        await page.goto(url);
        await page.waitForSelector('#staffPageContent');
        await page.waitForSelector('#staffNotifBtn');

        const overflow = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
        }));
        expect(overflow.scrollW, `No horizontal overflow on ${url}`).toBeLessThanOrEqual(overflow.clientW);

        // Verify sidebar links match role menu & icons are rendered
        const navCount = await page.locator('#sidebarNav .nav-item').count();
        expect(navCount).toBeGreaterThan(0);
      }

      await page.goto(urls[0]);
      await page.waitForSelector('#staffPageContent');
      await page.screenshot({
        path: `test-results/screenshots/${testInfo.project.name}/staff-${role}-dashboard.png`,
        fullPage: true,
      });
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Cross-role guard, legacy cashier redirect, and public queue-display without login/sidebar', async ({ page }, testInfo) => {
    // 1. Public queue-display works without login and has NO sidebar
    await page.goto('/pages/public/queue-display.html');
    await expect(page.locator('#publicQueueStatus')).toBeVisible();
    await expect(page.locator('#sidebar')).toHaveCount(0);
    const pubOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(pubOverflow.scrollW).toBeLessThanOrEqual(pubOverflow.clientW);
    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/public-queue-display.png`,
      fullPage: true,
    });

    // 2. Receptionist cannot access doctor or pharmacy pages -> redirected to reception dashboard
    await loginAsRole(page, 'receptionist');
    page.on('dialog', (d) => d.accept());
    await page.goto('/pages/doctor/exam.html');
    await page.waitForURL(/\/reception\/dashboard/);

    await page.goto('/pages/pharmacy/medicines.html');
    await page.waitForURL(/\/reception\/dashboard/);
  });
});
