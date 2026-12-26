import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Đợt 1 - Hồ sơ khám (records.html)', () => {
  test('Labels, date range validation, no [S], mobile detail keeps SOS visible + Escape restores focus, 0 overflow', async ({ page }, testInfo) => {
    const vp = testInfo.project.name;
    if (vp === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/records.html');
    await page.waitForSelector('.records-visit-card');

    // 1. Visible labels Từ ngày / Đến ngày
    await expect(page.locator('label[for="recordFromDate"]')).toContainText('Từ ngày');
    await expect(page.locator('label[for="recordToDate"]')).toContainText('Đến ngày');

    // 2. No [S] leaked in UI
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toContain('[S]');

    // 3. Body font-size 18px & 0px overflow
    const metrics = await page.evaluate(() => ({
      bodyFs: parseFloat(getComputedStyle(document.body).fontSize),
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth
    }));
    expect(metrics.bodyFs).toBeGreaterThanOrEqual(18);
    expect(metrics.scrollW).toBeLessThanOrEqual(metrics.innerW);

    const outDir = path.resolve('test-results/impeccable-dot1');
    fs.mkdirSync(outDir, { recursive: true });
    if (vp === 'mobile') {
      await page.screenshot({ path: path.join(outDir, 'records-360.png') });
    } else if (vp === 'desktop') {
      await page.screenshot({ path: path.join(outDir, 'records-1280.png') });
    }

    // 4. Date range error when fromDate > toDate
    await page.fill('#recordFromDate', '2026-12-20');
    await page.fill('#recordToDate', '2026-12-01');
    await expect(page.locator('#recordsDateError')).toContainText('Ngày bắt đầu');
    await page.fill('#recordFromDate', '');
    await page.fill('#recordToDate', '');
    await expect(page.locator('#recordsDateError')).toHaveText('');

    // 5. On mobile/tablet (<1024px): open detail -> SOS 115 still clickable, focus on close btn, Escape closes & restores focus
    if (vp === 'mobile' || vp === 'tablet') {
      const firstCard = page.locator('.records-visit-card').first();
      await firstCard.click();
      await expect(page.locator('#recordsDetailPanel')).toHaveClass(/is-mobile-open/);

      if (vp === 'mobile') {
        await page.screenshot({ path: path.join(outDir, 'records-detail-360.png') });
      }

      // SOS 115 must still be on top and clickable
      const sosCheck = await page.evaluate(() => {
        const a = document.querySelector('.portal-sos-bar a[href="tel:115"]');
        const r = a?.getBoundingClientRect();
        const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
        return Boolean(hit && hit.closest('a[href="tel:115"]'));
      });
      expect(sosCheck).toBe(true);

      // Escape closes detail and restores focus to firstCard
      await page.keyboard.press('Escape');
      await expect(page.locator('#recordsDetailPanel')).not.toHaveClass(/is-mobile-open/);
      const isFocusedBack = await firstCard.evaluate((el) => document.activeElement === el);
      expect(isFocusedBack).toBe(true);
    }

    // 6. Desktop 200% zoom (640x400) check
    if (vp === 'desktop') {
      await page.setViewportSize({ width: 640, height: 400 });
      await page.reload();
      await page.waitForSelector('.records-visit-card');
      const zoomMetrics = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      }));
      expect(zoomMetrics.scrollW).toBeLessThanOrEqual(zoomMetrics.innerW);
      await page.screenshot({ path: path.join(outDir, 'records-zoom200.png') });
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
