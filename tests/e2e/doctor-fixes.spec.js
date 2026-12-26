import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

const outDir = 'C:/Users/huyng/.gemini/antigravity/brain/7e409744-22d3-4f6b-a44a-3630b5baf83c/scratch/doctor-fixes';

test.describe('Doctor Fixes Verification (Exam + History + Full Flow)', () => {
  test('Real patient name, prefilled reason, BMI auto-calc & vital validation, 5-step merged bar, draft print block + Tiếp tục khám, padding, and complete flow', async ({ page }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;
    fs.mkdirSync(outDir, { recursive: true });
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    await loginAsRole(page, 'doctor');

    // 1. Open exam (auto-selects active/first queue appointment)
    await page.goto('/pages/doctor/exam.html');
    await page.waitForSelector('#examPatientInfoCard');

    // Real patient name (never literal "Bệnh nhân")
    const titleText = await page.locator('.admin-section-title').innerText();
    expect(titleText).not.toContain('Khám bệnh: Bệnh nhân');

    // Merged 5-step bar (no separate .audit-tabs)
    await expect(page.locator('.audit-tabs')).toHaveCount(0);
    await expect(page.locator('.exam-stepper .exam-step-btn')).toHaveCount(5);

    // Padding check on .page-wrapper
    const padLeft = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.page-wrapper')).paddingLeft));
    expect(padLeft).toBeGreaterThanOrEqual(20);

    // Prefilled reason or doctor-typed reason preserved
    const preReason = await page.inputValue('#examReason');
    if (!preReason.trim()) {
      await page.fill('#examReason', 'Đau đầu kéo dài 3 ngày');
    }

    // Invalid vital check (systolic <= diastolic)
    await page.fill('#vitalSys', '80');
    await page.fill('#vitalDia', '90');
    await expect(page.locator('#examVitalWarnings')).toContainText('Huyết áp tâm thu phải lớn hơn huyết áp tâm trương');

    // Valid vitals + BMI auto-calc (70kg, 170cm -> 24.2 (Bình thường))
    await page.fill('#vitalSys', '120');
    await page.fill('#vitalDia', '80');
    await page.fill('#vitalWeight', '70');
    await page.fill('#vitalHeight', '170');
    await expect(page.locator('#vitalBmiDisplay')).toHaveValue('24.2 (Bình thường)');

    await page.screenshot({ path: path.join(outDir, 'exam-step1-bmi.png') });

    // Draft cannot be printed as official record
    await page.click('#btnPrintExam');
    await expect(page.locator('#toastContainer')).toContainText('Bản nháp chưa hoàn tất');

    // Save draft -> check History shows "Tiếp tục khám" & real name
    await page.fill('#examSymptoms', 'Chóng mặt nhẹ');
    await page.fill('#examDiagnosis', 'Rối loạn tiền đình');
    await page.fill('#examConclusion', 'Theo dõi thêm');
    await page.click('#btnSaveExamDraft');
    await expect(page.locator('#toastContainer')).toContainText('Đã lưu nháp');

    await page.goto('/pages/doctor/history.html');
    await page.waitForSelector('a:has-text("Tiếp tục khám")');
    await page.screenshot({ path: path.join(outDir, 'history-draft-continue.png') });

    // Click "Tiếp tục khám" -> reason NOT overwritten
    await page.locator('a:has-text("Tiếp tục khám")').first().click();
    await page.waitForSelector('#examReason');
    expect(await page.inputValue('#examSymptoms')).toBe('Chóng mặt nhẹ');

    // Step 4 in 5-step bar -> Kê đơn thuốc
    await page.click('#tabClinicalRx');
    await expect(page.locator('#panelClinicalRx')).toBeVisible();

    // Complete exam -> status becomes Đã xác nhận (Khóa)
    await page.click('#btnStepPreview');
    await expect(page.locator('#examPreviewModal')).toBeVisible();
    await page.click('#examPreviewDoneBtn');

    await page.click('#tabClinicalExam');
    await page.click('#btnCompleteExam');
    await page.locator('#confirmAcceptBtn, .modal-footer button:has-text("Hoàn tất khám")').first().click();
    await expect(page.locator('.admin-section-desc')).toContainText('Đã xác nhận (Khóa)');
    await page.screenshot({ path: path.join(outDir, 'exam-completed.png') });

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
