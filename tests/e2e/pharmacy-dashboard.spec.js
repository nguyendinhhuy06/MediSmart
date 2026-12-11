import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Pharmacy Dashboard', () => {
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
        await page.goto('/pages/pharmacy/dashboard.html');

        await expect(page.locator('[data-metric="totalMedicineTypes"]')).toBeVisible();
        await expect(page.locator('#phMonthlyIoChart')).toBeVisible();
        await expect(page.locator('#phTopCategoriesChart')).toBeVisible();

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
        await page.screenshot({ path: path.join(dir, 'pharmacy-dashboard.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('displays all 9 KPIs, 4 attention lists, charts, and quick nav links', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'pharmacist');
        await page.goto('/pages/pharmacy/dashboard.html');

        for (const m of [
            'totalMedicineTypes', 'totalBatches', 'totalStockQuantity',
            'expiringSoonCount', 'expiredCount', 'lowStockCount',
            'outOfStockCount', 'pendingPrescriptionsCount', 'dispensedTodayCount'
        ]) {
            await expect(page.locator(`[data-metric="${m}"]`)).toBeVisible();
        }

        for (const id of ['#phLowStockList', '#phExpiringBatchesList', '#phPendingRxList', '#phProblematicRxList']) {
            await expect(page.locator(id)).toBeVisible();
        }

        for (const href of ['medicines.html', 'batches.html', 'dispense.html', 'alerts.html']) {
            await expect(page.locator(`.ph-quick-actions a[href="${href}"]`)).toBeVisible();
        }

        await page.click('.ph-quick-actions a[href="dispense.html"]');
        await expect(page).toHaveURL(/\/pages\/pharmacy\/dispense(\.html)?$/);
    });

    test('blocks non-pharmacist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/pharmacy/dashboard.html');
        await expect(page).not.toHaveURL(/\/pages\/pharmacy\/dashboard(\.html)?$/);
    });
});
