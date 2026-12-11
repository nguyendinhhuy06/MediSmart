import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole } from './helpers.mjs';

test.describe('Doctor Exam', () => {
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
        await page.goto('/pages/doctor/exam.html');

        await expect(page.locator('#examPatientInfoCard')).toBeVisible();
        await expect(page.locator('#examAllergyArea')).toBeVisible();
        await expect(page.locator('.exam-stepper')).toBeVisible();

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
        await page.screenshot({ path: path.join(dir, 'doctor-exam.png'), fullPage: true });

        expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
        expect(failedRequests, `Failed requests: ${failedRequests.join('; ')}`).toEqual([]);
    });

    test('saves draft across reload, orders service, previews, prescribes, and completes exam', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'doctor');
        await page.goto('/pages/doctor/exam.html');

        await expect(page.locator('#examPatientInfoCard')).toBeVisible();

        await page.fill('#examSymptomOnset', '3 ngày trước');
        await page.fill('#clinGeneral', 'Tỉnh táo, tiếp xúc tốt');
        await page.fill('#examDiagnosis', 'Viêm họng cấp (J02.9)');
        await page.fill('#examConclusion', 'Theo dõi và dùng thuốc');

        // Order a service
        if (await page.locator('#examServiceSelect option').count() > 0) {
            await page.click('#btnAddExamService');
            await expect(page.locator('#examServicesTotal')).not.toHaveText('0₫');
        }

        // Save draft & reload -> persists
        await page.click('#btnSaveExamDraft');
        await expect(page.locator('#toastContainer')).toContainText('Đã lưu nháp hồ sơ khám');
        await page.reload();
        await expect(page.locator('#examSymptomOnset')).toHaveValue('3 ngày trước');
        await expect(page.locator('#clinGeneral')).toHaveValue('Tỉnh táo, tiếp xúc tốt');

        // Preview modal
        await page.click('#btnPreviewExam');
        await expect(page.locator('#examPreviewModal')).toBeVisible();
        await page.click('#examPreviewDoneBtn');

        // Switch to Rx tab & check AllergyBanner before Rx area
        await page.click('#tabClinicalRx');
        await expect(page.locator('#rxAllergyBannerArea')).toBeVisible();
        await page.click('#btnAddRxMed');
        await expect(page.locator('#rxItemsList')).not.toContainText('Chưa có thuốc');

        // Back to exam & complete
        await page.click('#tabClinicalExam');
        await page.click('#btnCompleteExam');
        await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
        await page.click('#confirmAcceptBtn');
        await expect(page.locator('#staffPageContent')).toContainText('Đã xác nhận (Khóa)');
    });

    test('blocks non-doctor role', async ({ page }, testInfo) => {
        if (testInfo.project.name !== 'desktop') return;

        await loginAsRole(page, 'receptionist');
        await page.goto('/pages/doctor/exam.html');
        await expect(page).not.toHaveURL(/\/pages\/doctor\/exam(\.html)?$/);
    });
});
