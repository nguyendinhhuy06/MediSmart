import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Pharmacy Batches', () => {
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
        await page.goto('/pages/pharmacy/batches.html');

        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#batTableWrap table'
            : '#batTableWrap .admin-mobile-card';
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
        await page.screenshot({ path: path.join(dir, 'pharmacy-batches.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('imports batch with validation, displays FEFO, filters alerts, and views detail', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/batches.html');

        await expect(page.locator('#batTableWrap table')).toBeVisible();
        await expect(page.locator('#batTableWrap')).toContainText('Ưu tiên FEFO');

        // Quick filter expired
        await page.click('[data-quick-status="expired"]');
        await expect(page.locator('#batStatusFilter')).toHaveValue('expired');
        await page.click('#batClearFiltersBtn');

        // Import new batch
        await page.click('#batImportBtn');
        await expect(page.locator('#batDrawerPanel')).toBeVisible();
        const medVal = await page.locator('#batMedSelect option').nth(1).getAttribute('value');
        await page.selectOption('#batMedSelect', medVal);
        await page.fill('#batCodeInput', 'LO-E2E-888');
        await page.fill('#batExpiryInput', '2028-12-31');
        await page.fill('#batQtyInput', '75');
        await page.click('#batImportSubmitBtn');

        await page.fill('#batSearchInput', 'LO-E2E-888');
        await expect(page.locator('#batTableWrap')).toContainText('LO-E2E-888');

        // View detail drawer
        await page.locator('#batTableWrap .bat-btn-detail').first().click();
        await expect(page.locator('#batDrawerPanel')).toContainText('SL đã nhập');
        await expect(page.locator('#batDrawerPanel')).toContainText('75');
        await expect(page.locator('#batDrawerPanel')).toContainText('Lịch sử nhập / xuất lô');
    });

    test('blocks non-pharmacist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/pharmacy/batches.html');
        await expect(page).not.toHaveURL(/\/pages\/pharmacy\/batches(\.html)?$/);
    });
});
