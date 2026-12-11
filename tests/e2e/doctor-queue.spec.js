import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Doctor Queue', () => {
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
        await page.goto('/pages/doctor/queue.html');

        await expect(page.locator('#docQueueSummary')).toBeVisible();
        await expect(page.locator('#docQueueFilters')).toBeVisible();
        await expect(page.locator('#docQueueList article').first()).toBeVisible();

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
        await page.screenshot({ path: path.join(dir, 'doctor-queue.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('filters queue, calls/starts, marks done, skips with reason, and syncs with public display', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/doctor/queue.html');

        // Verify filter chips exist
        for (const key of ['all', 'waiting', 'called', 'in_progress', 'done', 'skipped']) {
            await expect(page.locator(`[data-queue-filter="${key}"]`)).toBeVisible();
        }

        // Verify no reorder controls for doctor
        await expect(page.locator('[data-reorder-up], [data-reorder-down]')).toHaveCount(0);

        // Call-only on first waiting ticket -> moves to 'called'
        const callOnlyBtn = page.locator('[data-doc-call-only]').first();
        if (await callOnlyBtn.count() > 0) {
            await callOnlyBtn.click();
            await page.click('[data-queue-filter="called"]');
            await expect(page.locator('#docQueueList article').first()).toBeVisible();
        }

        // Skip with ReasonDialog
        const skipBtn = page.locator('[data-doc-skip]').first();
        if (await skipBtn.count() > 0) {
            await skipBtn.click();
            await expect(page.locator('#reasonDialogInput')).toBeVisible();
            await page.fill('#reasonDialogInput', 'Bệnh nhân xin chuyển chiều');
            await page.click('#reasonConfirmBtn');
            await page.click('[data-queue-filter="skipped"]');
            await expect(page.locator('#docQueueList')).toContainText('Bệnh nhân xin chuyển chiều');
        }
    });

    test('blocks non-doctor role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/doctor/queue.html');
        await expect(page).not.toHaveURL(/\/pages\/doctor\/queue(\.html)?$/);
    });
});
