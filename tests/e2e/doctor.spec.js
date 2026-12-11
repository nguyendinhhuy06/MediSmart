import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Doctor Portal (dashboard, queue, exam, history)', () => {
  test('Queue -> Call into Exam -> Allergy Warning Rx -> Complete -> Patient Records sync + Role Guard across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    // 1. Login as Doctor #1
    await loginAsRole(page, 'doctor');
    await page.goto('/pages/doctor/dashboard.html');
    await page.waitForSelector('[data-metric="assignedTotal"]');
    await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/doctor-dashboard.png`, fullPage: true });

    // 2. Open queue.html -> check no overflow -> call A001 (Trần Thị Mai) into exam
    await page.goto('/pages/doctor/queue.html');
    await page.waitForSelector('[data-doc-call-start]:visible');
    const qOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(qOverflow.scrollW).toBeLessThanOrEqual(qOverflow.clientW);
    await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/doctor-queue.png`, fullPage: true });

    await page.locator('[data-doc-call-start]:visible').first().click();
    await page.waitForURL(/\/doctor\/exam/);
    await page.waitForSelector('#examAllergyArea');
    await expect(page.locator('#examAllergyArea')).toContainText('Penicillin');

    // Fill diagnosis & conclusion
    await page.fill('#examDiagnosis', 'Viêm họng cấp (J02.9)');
    await page.fill('#examConclusion', 'Điều trị ngoại trú theo đơn');

    // Switch to Prescription tab & add Amoxicillin (triggers Penicillin allergy red warning)
    await page.click('#tabClinicalRx');
    await page.selectOption('#rxMedSelect', '2');
    await page.click('#btnAddRxMed');
    await expect(page.locator('#rxSafetyWarningBox')).toBeVisible();

    await page.click('#btnSaveRx');
    await expect(page.locator('#reasonDialogInput')).toBeVisible();
    await page.fill('#reasonDialogInput', 'Đã kiểm tra dung nạp');
    await page.click('#reasonConfirmBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã lưu đơn thuốc/i);

    await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/doctor-exam.png`, fullPage: true });

    // Switch back to Exam tab & Complete exam (confirmDialog on top)
    await page.click('#tabClinicalExam');
    await page.click('#btnCompleteExam');
    await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
    await page.click('#confirmAcceptBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã hoàn tất khám/i);

    // 3. History page
    await page.goto('/pages/doctor/history.html?patientId=1');
    await expect(page.locator('#docHistoryListWrap')).toContainText('Viêm họng cấp');
    await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/doctor-history.png`, fullPage: true });

    // 4. Patient Portal records.html sees the completed exam & prescription
    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/records.html');
    await expect(page.locator('#mainContent')).toContainText('Viêm họng cấp');

    // 5. Admin is blocked from doctor/exam.html
    await loginAsRole(page, 'admin');
    page.on('dialog', (d) => d.accept());
    await page.goto('/pages/doctor/exam.html');
    await page.waitForURL((u) => !u.pathname.includes('/doctor/exam'), { timeout: 10000 });

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
