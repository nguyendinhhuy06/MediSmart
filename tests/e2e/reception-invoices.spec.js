import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Reception Invoices', () => {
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
        await page.goto('/pages/reception/invoices.html');

        await expect(page.locator('#invSumCount')).toBeVisible();
        const visibleSelector = testInfo.project.name === 'desktop'
            ? '#invTableWrap table'
            : '#invTableWrap .admin-mobile-card';
        await expect(page.locator(visibleSelector).first()).toBeVisible();
        const hasTableOrCard = await page.locator(visibleSelector).count();
        expect(hasTableOrCard).toBeGreaterThan(0);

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
        await page.screenshot({ path: path.join(dir, 'reception-invoices.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('create invoice, partial/full payment, persistence on reload, and print area', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/reception/invoices.html');

        // Create invoice via drawer
        await page.click('#invCreateOpenBtn');
        await expect(page.locator('#invDrawerPanel')).toBeVisible();

        const patVal = await page.locator('#invPatientSelect option').nth(1).getAttribute('value');
        await page.selectOption('#invPatientSelect', patVal);

        const svcVal = await page.locator('#invServiceAddSelect option').nth(1).getAttribute('value');
        await page.selectOption('#invServiceAddSelect', svcVal);
        await page.click('#invAddServiceBtn');
        await page.click('#invAddExtraFeeBtn');

        await page.click('#invCreateSubmitBtn');

        // Detail drawer opens for created invoice
        await expect(page.locator('#invDetailDrawerTitle')).toBeVisible();
        const titleText = await page.locator('#invDetailDrawerTitle').innerText();
        const codeMatch = titleText.match(/HD-\d{4}-\d+/);
        expect(codeMatch).toBeTruthy();
        const createdCode = codeMatch[0];

        // Partial payment (100,000 VND cash)
        await page.click('#invDetailPayBtn');
        await expect(page.locator('#invPayModalBackdrop')).toBeVisible();
        await page.click('[data-pay-mode="partial"]');
        await page.fill('#invPayAmountInput', '100000');
        await page.selectOption('#invPayMethodSelect', 'cash');
        await page.click('#invPaySubmitBtn');

        // Detail drawer reloads with partially_paid & 1 payment
        await expect(page.locator('#invDrawerPanel')).toContainText('Thanh toán một phần');
        await expect(page.locator('#invDrawerPanel')).toContainText('Lần 1: 100.000');

        // Reload page and verify persistence
        await page.reload();
        await page.fill('#invSearchInput', createdCode);
        await expect(page.locator('#invTableWrap')).toContainText(createdCode);
        await expect(page.locator('#invTableWrap')).toContainText('Thanh toán một phần');

        // Pay remaining amount (full mode, transfer)
        await page.locator('#invTableWrap .inv-btn-pay').first().click();
        await expect(page.locator('#invPayModalBackdrop')).toBeVisible();
        await page.selectOption('#invPayMethodSelect', 'transfer');
        await page.click('#invPaySubmitBtn');

        await expect(page.locator('#invDrawerPanel')).toContainText('Đã thanh toán');
        await expect(page.locator('#invDrawerPanel')).toContainText('Lần 2:');
        await expect(page.locator('#invDetailPayBtn')).toHaveCount(0);

        // Trigger print preparation (stub window.print so browser dialog doesn't block)
        await page.evaluate(() => { window.print = () => {}; });
        await page.click('#invDetailPrintBtn');
        await expect(page.locator('#invoicePrintArea')).toContainText('PHÒNG KHÁM ĐA KHOA MEDISMART');
        await expect(page.locator('#invoicePrintArea')).toContainText(createdCode);
    });

    test('blocks non-receptionist role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'patient');
        await page.goto('/pages/reception/invoices.html');
        await expect(page).not.toHaveURL(/\/pages\/reception\/invoices\.html$/);
    });
});
