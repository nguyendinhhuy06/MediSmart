import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

function getViewportFolder(testInfo) {
    return testInfo.project.name; // mobile | tablet | desktop
}

test.describe('Reception Dashboard', () => {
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
        await page.goto('/pages/reception/dashboard.html');

        await expect(page.locator('#receptionDashboardRoot [data-metric="totalTodayAppointments"]')).toBeVisible();
        await expect(page.locator('#recepWeeklyRevenueChart')).toBeVisible();
        // Verify DataTable renders rows or empty state (never blank)
        const hasTableOrCard = await page.locator('#recepTodayAppointmentsWrap table, #recepTodayAppointmentsWrap .admin-mobile-card, #recepTodayAppointmentsWrap .empty-state').count();
        expect(hasTableOrCard).toBeGreaterThan(0);

        // Check zero horizontal overflow
        const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth
        }));
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

        // Check no undefined / null / NaN / Infinity text
        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText).not.toMatch(/\b(undefined|NaN|Infinity)\b/);
        expect(bodyText).not.toMatch(/\bnull\b/);

        // Screenshot per viewport
        const folder = getViewportFolder(testInfo);
        const dir = path.join('test-results', 'screenshots', folder);
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, 'reception-dashboard.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('updates metrics dynamically when invoice, check-in, queue call, and SOS change', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/reception/dashboard.html');

        const revEl = page.locator('[data-metric="todayRevenue"]');
        const checkedInEl = page.locator('[data-metric="checkedInCount"]');
        const sosHeading = page.locator('section[aria-label="Yêu cầu SOS"] h3');

        await expect(revEl).toBeVisible();
        const initialRevText = await revEl.innerText();
        const initialCheckedIn = Number(await checkedInEl.innerText());

        // Mutate mock stores in localStorage and trigger refresh
        await page.evaluate(async () => {
            const { api } = await import('/js/api.js');
            const { toVnDateStr } = await import('/js/utils/reports.js');
            const today = toVnDateStr();

            // 1. Add paid invoice
            const invoices = JSON.parse(localStorage.getItem('medismart_mock_invoices') || '[]');
            invoices.push({
                id: 88801,
                code: 'INV-E2E-01',
                patientId: 1,
                specialtyId: 1,
                doctorId: 1,
                total: 500000,
                status: 'paid',
                paidAt: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                items: [{ name: 'Khám chuyên khoa', price: 500000, quantity: 1 }]
            });
            localStorage.setItem('medismart_mock_invoices', JSON.stringify(invoices));

            // 2. Add confirmed appointment and check-in + call ticket
            const appts = JSON.parse(localStorage.getItem('medismart_mock_appointments') || '[]');
            appts.push({
                id: 88802,
                code: 'APT-E2E-01',
                patientId: 1,
                patientName: 'Trần E2E Checkin',
                patientPhone: '0908887776',
                doctorId: 1,
                doctorName: 'PGS.TS Nguyễn Văn Minh',
                specialtyId: 1,
                specialty: 'Nội tổng quát',
                date: today,
                time: '16:00',
                status: 'confirmed',
                reason: 'Khám định kỳ',
                serviceName: 'Khám tổng quát',
                fee: 300000,
                createdAt: new Date().toISOString()
            });
            localStorage.setItem('medismart_mock_appointments', JSON.stringify(appts));

            const chk = await api.post('/queue/check-in', { appointmentId: 88802 });
            await api.patch(`/queue/${chk.data.id}/status`, { action: 'call' });

            // 3. Create SOS
            await api.post('/sos', {
                callerName: 'Lê E2E Khẩn Cấp',
                phone: '0911223344',
                location: 'Quận 10, TP.HCM',
                description: 'Khó thở cấp tính',
                priority: 'critical'
            });
        });

        await page.click('#recepRefreshBtn');
        await expect(revEl).not.toHaveText(initialRevText);
        await expect(checkedInEl).toHaveText(String(initialCheckedIn + 1));
        await expect(page.locator('#recepSosList')).toContainText('Lê E2E Khẩn Cấp');
        await expect(sosHeading).toContainText('Yêu cầu SOS');

        // Open appointment detail modal & close with Escape
        const detailBtn = page.locator('.recep-appt-detail-btn').first();
        if (await detailBtn.count() > 0) {
            await detailBtn.click();
            await expect(page.locator('#recepApptDetailModal')).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(page.locator('#recepApptDetailModal')).toHaveCount(0);
        }
    });

    test('blocks non-receptionist role from accessing reception dashboard', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'admin');
        await page.goto('/pages/reception/dashboard.html');
        await expect(page).not.toHaveURL(/\/pages\/reception\/dashboard\.html$/);
    });
});
