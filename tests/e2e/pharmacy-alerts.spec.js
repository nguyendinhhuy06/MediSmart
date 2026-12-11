import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Pharmacy Alerts', () => {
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
        await page.goto('/pages/pharmacy/alerts.html');

        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#alTableWrap table'
            : '#alTableWrap .admin-mobile-card';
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
        await page.screenshot({ path: path.join(dir, 'pharmacy-alerts.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('blocks resolving expired alert until batch locked, persists notes without duplicates', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/alerts.html');

        await expect(page.locator('#alTableWrap table')).toBeVisible();
        const totalBefore = await page.locator('#alSumTotal').innerText();

        // Filter expired
        await page.selectOption('#alTypeFilter', 'expired');
        await expect(page.locator('#alTableWrap')).toContainText('Thuốc đã hết hạn');
        await expect(page.locator('#alTableWrap')).not.toContainText('Thuốc sắp hết hạn');
        await page.locator('#alTableWrap .al-btn-detail').first().click();
        await expect(page.locator('#alDrawerPanel')).toBeVisible();
        await expect(page.locator('#alLockExpiredBatchBtn')).toBeVisible();

        // Try resolve before locking -> shows error
        await page.click('#alResolveBtn');
        await expect(page.locator('#alDrawerError')).toContainText('Không thể đánh dấu hoàn thành');

        // Lock batch, add note, resolve
        await page.click('#alLockExpiredBatchBtn');
        await expect(page.locator('#alLockExpiredBatchBtn')).toHaveCount(0);
        await expect(page.locator('#alDrawerPanel')).toContainText('[Đã khóa xuất]');
        await page.fill('#alNoteInput', 'Đã khóa xuất lô hết hạn E2E');
        await page.click('#alSaveNoteBtn');
        await expect(page.locator('#alNotesList')).toContainText('Đã khóa xuất lô hết hạn E2E');

        await page.click('#alResolveBtn');
        await expect(page.locator('#alDrawerPanel')).toContainText('Đã hoàn thành');

        // Reload & verify no duplicates
        await page.reload();
        await expect(page.locator('#alSumTotal')).toHaveText(totalBefore);
    });

    test('blocks non-pharmacist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/pharmacy/alerts.html');
        await expect(page).not.toHaveURL(/\/pages\/pharmacy\/alerts(\.html)?$/);
    });
});
