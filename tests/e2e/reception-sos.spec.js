import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Reception SOS', () => {
    test('renders cleanly without overflow or console errors across viewports', async ({ page }, testInfo) => {
        const consoleErrors = [];
        const failedRequests = [];

        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('requestfailed', (req) => {
            failedRequests.push(`${req.method()} ${req.url()}`);
        });

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/reception/sos.html');

        await expect(page.locator('#sosSumUnhandled')).toBeVisible();
        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#sosTableWrap table'
            : '#sosTableWrap .admin-mobile-card';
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
        await page.screenshot({ path: path.join(dir, 'reception-sos.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('handles SOS workflow transitions, notes, history, and new SOS notification', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/reception/sos.html');

        await expect(page.locator('#sosNewAlertBanner')).toContainText('SOS mới tiếp nhận');

        // Filter only new
        await page.selectOption('#sosStatusFilter', 'new');
        await expect(page.locator('#sosTableWrap')).toContainText('SOS-001');

        // Open detail drawer
        await page.locator('#sosTableWrap .sos-btn-detail').first().click();
        await expect(page.locator('#sosDrawerPanel')).toBeVisible();
        await expect(page.locator('#sosDrawerPanel a[href^="tel:"]')).toBeVisible();
        await expect(page.locator('#sosCopyPhoneBtn')).toBeVisible();

        // Transition new -> contacting
        await page.fill('#sosStatusNoteInput', 'Đã gọi điện kiểm tra');
        await page.click('.sos-transition-btn[data-to-status="contacting"]');
        await expect(page.locator('#sosDrawerPanel')).toContainText('Đang liên hệ');
        await expect(page.locator('#sosHistoryList')).toContainText('Đã gọi điện kiểm tra');

        // Add note
        await page.fill('#sosNewNoteInput', 'Bệnh nhân tỉnh táo, đang chờ hỗ trợ');
        await page.click('#sosAddNoteBtn');
        await expect(page.locator('#sosDrawerPanel')).toContainText('Bệnh nhân tỉnh táo, đang chờ hỗ trợ');

        // Reload & verify persistence
        await page.reload();
        await page.fill('#sosSearchInput', 'SOS-001');
        await expect(page.locator('#sosTableWrap')).toContainText('Đang liên hệ');

        // Inject a brand new SOS into mock store and refresh -> toast notification fires
        await page.evaluate(async () => {
            const { api } = await import('/js/api.js');
            await api.post('/sos', {
                patientName: 'Đặng SOS Mới',
                phone: '0905556677',
                description: 'Cần hỗ trợ gấp',
                priority: 'critical'
            });
        });
        await page.click('#sosRefreshBtn');
        await expect(page.locator('#toastContainer')).toContainText('Có yêu cầu SOS mới');
    });

    test('blocks non-receptionist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'patient');
        await page.goto('/pages/reception/sos.html');
        await expect(page).not.toHaveURL(/\/pages\/reception\/sos\.html$/);
    });
});
