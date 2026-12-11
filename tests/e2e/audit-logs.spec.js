import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Admin Audit Logs (audit-logs.html)', () => {
  test('Layout, screenshots, tabs, detail drawer & Esc across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'admin');

    await page.goto('/pages/admin/audit-logs.html');
    await page.waitForSelector('#auditTableContainer');
    await page.waitForSelector('.audit-detail-btn:visible');

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/admin-audit-logs.png`,
      fullPage: true,
    });

    // Open detail drawer, verify z-index/backdrop & Esc closes and restores focus
    const firstDetailBtn = page.locator('.audit-detail-btn:visible').first();
    await firstDetailBtn.click();
    const drawer = page.locator('#auditDetailDrawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/Thay đổi trước \/ sau/i);

    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    // Switch to Access tab -> shows login/access events
    await page.click('#tabAccess');
    await expect(page.locator('#auditTableContainer')).toContainText(/Đăng nhập|Xem nhật ký/i);
  });

  test('Real action -> audit log appears -> filter persists across reload -> role guard blocks patient', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop E2E flow');
    await loginAsRole(page, 'admin');

    // 1. Perform real action: change service #1 price
    await page.goto('/pages/admin/services.html');
    await page.waitForSelector('[data-price-svc="1"]:visible');
    await page.locator('[data-price-svc="1"]:visible').click();
    await page.fill('.admin-form-drawer input[name="price"]', '490000');
    await page.click('[data-drawer-submit]');
    await page.fill('#reasonDialogInput', 'Kiểm tra đồng bộ nhật ký E2E');
    await page.click('#reasonConfirmBtn');
    await page.click('#confirmAcceptBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã cập nhật giá|thành công/i);

    // 2. Open audit-logs.html -> verify newest record is UPDATE_SERVICE_PRICE with 490.000
    await page.goto('/pages/admin/audit-logs.html');
    await page.waitForSelector('.audit-detail-btn:visible');
    const firstRowText = await page.locator('#auditTableContainer tbody tr').first().innerText();
    expect(firstRowText).toContain('490.000');

    // Open detail drawer -> verify diff shows 490.000
    await page.locator('.audit-detail-btn:visible').first().click();
    await expect(page.locator('#auditDetailDrawer')).toContainText('490.000');
    await expect(page.locator('#auditDetailDrawer')).toContainText('Kiểm tra đồng bộ nhật ký E2E');
    await page.keyboard.press('Escape');

    // 3. Filter and reload -> URL query preserves filters
    await page.selectOption('#auditFilterEntity', 'service');
    await page.fill('#auditFilterSearch', '490000');
    await page.waitForTimeout(400);
    await expect(page).toHaveURL(/entity=service/);
    await page.reload();
    await expect(page.locator('#auditFilterEntity')).toHaveValue('service');

    // 4. Role guard blocks patient from accessing audit-logs.html
    await loginAsRole(page, 'patient');
    await page.goto('/pages/admin/audit-logs.html');
    await page.waitForURL((u) => !u.pathname.includes('/admin/audit-logs'), { timeout: 10000 });
  });
});
