import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Pharmacy Dispense', () => {
    test('renders cleanly without overflow or console errors across viewports', async ({ page }, testInfo) => {
        const consoleErrors = [];
        const failedRequests = [];

        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('requestfailed', (req) => {
            failedRequests.push(`${req.method()} ${req.url()}`);
        });

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/dispense.html');

        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#dispTableWrap table'
            : '#dispTableWrap .admin-mobile-card';
        await expect(page.locator(visibleSelector).first()).toBeVisible();

        const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth
        }));
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText).not.toMatch(/\b(undefined|NaN|Infinity)\b/);
        expect(bodyText).not.toMatch(/\bnull\b/);

        const dir = path.join('test-results', 'screenshots', testInfo.project.name);
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, 'pharmacy-dispense.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('executes dispense workflow, partial dispense, history tracking, and inactive warning', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/dispense.html');

        await expect(page.locator('#dispTableWrap table')).toBeVisible();

        // Check DT-2026-903 shows inactive/expired warnings
        await page.fill('#dispSearchInput', 'DT-2026-903');
        await expect(page.locator('#dispTableWrap')).toContainText('DT-2026-903');
        await page.locator('#dispTableWrap .disp-btn-open').first().click();
        await expect(page.locator('#dispDrawerPanel')).toContainText('ngừng sử dụng (inactive)');
        await expect(page.locator('#dispDrawerPanel')).toContainText('hết hạn sử dụng');
        await page.keyboard.press('Escape');

        // Dispense DT-2026-901 partially
        await page.fill('#dispSearchInput', 'DT-2026-901');
        await expect(page.locator('#dispTableWrap')).toContainText('DT-2026-901');
        await expect(page.locator('#dispTableWrap')).not.toContainText('DT-2026-903');
        await page.locator('#dispTableWrap .disp-btn-open').first().click();
        await expect(page.locator('#dispDrawerPanel')).toBeVisible();
        await expect(page.locator('#dispDrawerPanel')).toContainText('[FEFO]');

        // Set second medicine qty to 0 for partial dispense
        const qtyInputs = page.locator('#dispItemsContainer .disp-qty-input');
        await qtyInputs.nth(1).fill('0');
        await page.fill('#dispNoteInput', 'Cấp một phần E2E');
        await page.click('#dispConfirmBtn');

        await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
        await page.click('#confirmAcceptBtn');

        await expect(page.locator('#dispDrawerPanel')).toContainText('Cấp phát một phần');
        await expect(page.locator('#dispHistoryList')).toContainText('Cấp một phần E2E');
    });

    test('blocks non-pharmacist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/pharmacy/dispense.html');
        await expect(page).not.toHaveURL(/\/pages\/pharmacy\/dispense(\.html)?$/);
    });
});
