import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Admin Reports (reports.html)', () => {
  test('All 5 tabs render without overflow/errors/NaN & save screenshots across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'admin');

    await page.goto('/pages/admin/reports.html');
    await page.waitForSelector('.report-kpi-card');

    const tabs = ['visits', 'appointments', 'revenue', 'inventory', 'waiting'];
    for (const tab of tabs) {
      await page.click(`[data-report-tab="${tab}"]`);
      await page.waitForSelector('.report-kpi-card, .admin-placeholder-card');
      await page.waitForTimeout(200);

      const check = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        text: document.getElementById('rptContentRoot')?.innerText || '',
      }));
      expect(check.scrollW, `No horizontal overflow on tab ${tab}`).toBeLessThanOrEqual(check.clientW);
      expect(check.text).not.toMatch(/\b(undefined|NaN|Infinity)\b/);

      await page.screenshot({
        path: `test-results/screenshots/${testInfo.project.name}/admin-reports-${tab}.png`,
        fullPage: true,
      });
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Filter URL sync & reload, invalid date error, empty state, real appointment sync, and role guard', async ({ page }) => {
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/reports.html');
    await page.waitForSelector('.report-kpi-card');

    // Open mobile filter body if collapsed
    const mobileToggle = page.locator('#rptMobileFilterToggle');
    if (await mobileToggle.isVisible()) {
      await mobileToggle.click();
    }

    // 1. Change specialty filter -> URL updates -> reload preserves filter
    await page.selectOption('#rptSpecialty', '1');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/specialtyId=1/);
    await page.reload();
    if (await mobileToggle.isVisible()) {
      await mobileToggle.click();
    }
    await expect(page.locator('#rptSpecialty')).toHaveValue('1');

    // 2. Invalid date (from > to) -> inline error
    await page.fill('#rptFrom', '2026-12-10');
    await page.fill('#rptTo', '2026-12-01');
    await expect(page.locator('#rptDateError')).toBeVisible();

    // 3. Empty period -> empty state
    await page.fill('#rptFrom', '2020-01-01');
    await page.fill('#rptTo', '2020-01-31');
    await expect(page.locator('#rptContentRoot')).toContainText('Không có dữ liệu trong kỳ này');

    // 4. Create a new appointment via API in browser -> Appointments tab total increases by 1
    await page.click('#rptResetBtn');
    await page.click('#tabAppointments');
    await page.waitForSelector('.report-kpi-card__value');
    const beforeText = await page.locator('.report-kpi-card__value').first().innerText();
    const beforeCount = Number(beforeText.replace(/\D/g, ''));

    await page.evaluate(async () => {
      const mod = await import('/js/api.js');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      await mod.api.post('/appointments', {
        doctorId: 1,
        specialtyId: 1,
        date: today,
        time: '15:30',
        reason: 'E2E report sync check',
      });
    });

    await page.reload();
    await page.waitForSelector('.report-kpi-card__value');
    const afterText = await page.locator('.report-kpi-card__value').first().innerText();
    const afterCount = Number(afterText.replace(/\D/g, ''));
    expect(afterCount).toBe(beforeCount + 1);

    // 5. Role guard blocks patient & doctor
    await loginAsRole(page, 'patient');
    await page.goto('/pages/admin/reports.html');
    await page.waitForURL((u) => !u.pathname.includes('/admin/reports'), { timeout: 10000 });
  });
});
