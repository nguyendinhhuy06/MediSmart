import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Pharmacy Medicines', () => {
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
        await page.goto('/pages/pharmacy/medicines.html');

        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#medTableWrap table'
            : '#medTableWrap .admin-mobile-card';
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
        await page.screenshot({ path: path.join(dir, 'pharmacy-medicines.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('search, create medicine, edit with confirm, and deactivate with reason', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/medicines.html');

        await expect(page.locator('#medTableWrap table')).toBeVisible();

        // Search inactive seed medicine TH-204
        await page.fill('#medSearchInput', 'TH-204');
        await expect(page.locator('#medTableWrap')).toContainText('Chloramphenicol 250mg');
        await expect(page.locator('#medTableWrap')).toContainText('Ngừng sử dụng');
        await page.click('#medClearFiltersBtn');

        // Create new medicine
        await page.click('#medCreateBtn');
        await expect(page.locator('#medDrawerPanel')).toBeVisible();
        await expect(page.locator('#medCodeInput')).toBeDisabled();
        await page.fill('#medNameInput', 'Loratadine Test E2E');
        await page.fill('#medIngredientInput', 'Loratadine');
        await page.fill('#medStrengthInput', '10mg');
        await page.click('#medFormSubmitBtn');

        await page.fill('#medSearchInput', 'Loratadine Test E2E');
        await expect(page.locator('#medTableWrap')).toContainText('Loratadine Test E2E');

        // Edit with confirmDialog
        await page.locator('#medTableWrap .med-btn-edit').first().click();
        await expect(page.locator('#medCodeInput')).toBeDisabled();
        await page.fill('#medStrengthInput', '20mg');
        await page.click('#medFormSubmitBtn');
        await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
        await page.click('#confirmAcceptBtn');
        await expect(page.locator('#medTableWrap')).toContainText('20mg');

        // Deactivate with ReasonDialog
        await page.locator('#medTableWrap .med-btn-toggle').first().click();
        await expect(page.locator('#reasonDialogInput')).toBeVisible();
        await page.fill('#reasonDialogInput', 'Ngừng sử dụng kiểm thử E2E');
        await page.click('#reasonConfirmBtn');
        await expect(page.locator('#medTableWrap')).toContainText('Ngừng sử dụng');
    });

    test('blocks non-pharmacist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/pharmacy/medicines.html');
        await expect(page).not.toHaveURL(/\/pages\/pharmacy\/medicines(\.html)?$/);
    });
});
