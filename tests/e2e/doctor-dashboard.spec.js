import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Doctor Dashboard', () => {
    test('renders cleanly without overflow or console errors across viewports', async ({ page }, testInfo) => {
        const consoleErrors = [];
        const failedRequests = [];

        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('requestfailed', (req) => {
            failedRequests.push(`${req.method()} ${req.url()}`);
        });

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/doctor/dashboard.html');

        await expect(page.locator('[data-metric="assignedTotal"]')).toBeVisible();
        await expect(page.locator('#docDailyVisitsChart')).toBeVisible();
        await expect(page.locator('#docSpecialtyChart')).toBeVisible();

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
        await page.screenshot({ path: path.join(dir, 'doctor-dashboard.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('displays all 6 stats, schedule, queue, notifications, and navigates to queue', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/doctor/dashboard.html');

        for (const metric of ['assignedTotal', 'waitingCount', 'inProgressCount', 'completedCount', 'notArrivedCount', 'upcomingCount']) {
            await expect(page.locator(`[data-metric="${metric}"]`)).toBeVisible();
        }
        await expect(page.locator('#docQueueList')).toBeVisible();
        await expect(page.locator('#docNotificationsList')).toBeVisible();
        await expect(page.locator('[data-metric="completionRate"]')).toContainText('Tỷ lệ hoàn thành:');

        await page.click('a[href="queue.html"]');
        await expect(page).toHaveURL(/\/pages\/doctor\/queue(\.html)?$/);
    });

    test('blocks non-doctor role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/doctor/dashboard.html');
        await expect(page).not.toHaveURL(/\/pages\/doctor\/dashboard\.html$/);
    });
});
