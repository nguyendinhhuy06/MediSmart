import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Doctor History', () => {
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
        await page.goto('/pages/doctor/history.html');

        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#docHistoryListWrap table'
            : '#docHistoryListWrap .admin-mobile-card';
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
        await page.screenshot({ path: path.join(dir, 'doctor-history.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('supports filtering, timeline view, detail drawer, print, and empty state', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/doctor/history.html');

        await expect(page.locator('#docHistoryListWrap table')).toBeVisible();

        // Open detail drawer & print
        await page.locator('#docHistoryListWrap .hist-btn-detail').first().click();
        await expect(page.locator('#histDrawerPanel')).toBeVisible();
        await page.evaluate(() => { window.print = () => {}; });
        await page.click('#histDrawerPrintBtn');
        await expect(page.locator('#historyPrintArea')).toContainText('PHÒNG KHÁM ĐA KHOA MEDISMART');
        await page.keyboard.press('Escape');
        await expect(page.locator('#histDrawerPanel')).toHaveCount(0);

        // Switch to timeline view
        await page.click('#btnViewModeTimeline');
        await expect(page.locator('#docHistoryTimelineList')).toBeVisible();

        // Filter non-existent -> empty state
        await page.fill('#docHistSearchInput', 'KHONG_TON_TAI_XYZ_999');
        await expect(page.locator('#docHistoryTimelineWrap')).toContainText('Không tìm thấy dữ liệu lịch sử khám');

        await page.click('#docHistClearFiltersBtn');
        await expect(page.locator('#docHistoryTimelineList')).toBeVisible();
    });

    test('blocks non-doctor role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/doctor/history.html');
        await expect(page).not.toHaveURL(/\/pages\/doctor\/history(\.html)?$/);
    });
});
