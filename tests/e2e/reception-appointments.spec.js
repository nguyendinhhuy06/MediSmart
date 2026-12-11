import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Receptionist Appointments (reception/appointments.html)', () => {
  test('Pending booking confirmed by receptionist -> Portal shows Confirmed + Walk-in enters queue across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    // 1. Patient creates a pending appointment via booking.html
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/booking.html');
    await page.locator('[data-specialty-id]').first().click();
    await page.locator('[data-doctor-id]:not(:disabled)').first().click();

    const availDates = page.locator('.booking-date-chip:not(:disabled)');
    const dateCount = await availDates.count();
    for (let i = 0; i < Math.min(dateCount, 5); i++) {
      if ((await page.locator('.booking-slot-chip:not(:disabled)').count()) > 0) break;
      await availDates.nth(i).click();
      await page.waitForTimeout(250);
    }
    await page.locator('.booking-slot-chip:not(:disabled)').first().click();
    await page.click('#btnNextToStep4');
    await page.fill('#bookingReasonInput', 'Kiểm tra xác nhận từ Lễ tân');
    await page.check('#bookingAgreeCheckbox');
    await page.click('#btnSubmitBooking');
    await expect(page.locator('#bookingWizardRoot')).toContainText(/APT-\d+/);
    const codeMatch = (await page.locator('#bookingWizardRoot').innerText()).match(/APT-\d+/);
    const createdCode = codeMatch[0];

    // 2. Receptionist sees pending appointment, confirms it, and tests walk-in
    await loginAsRole(page, 'receptionist', { clearStorage: false });
    await page.goto('/pages/reception/appointments.html');
    await page.waitForSelector('#recApptTableContainer');

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);

    await page.check('#recApptAllDates');
    await page.fill('.admin-table-search input', createdCode);
    await page.waitForTimeout(300);
    await expect(page.locator('#recApptTableContainer')).toContainText(createdCode);
    await page.locator('[data-appt-confirm]:visible').first().click();
    await expect(page.locator('.toast-container')).toContainText(/Đã xác nhận/i);

    // 3. Walk-in patient
    await page.click('#btnRecWalkIn');
    await expect(page.locator('#recWalkInDrawer')).toBeVisible();
    await page.locator('#recWalkInPatientPicker [data-patient-id]').first().click();
    await page.click('#recWalkInSubmitBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã tiếp nhận/i);

    await page.uncheck('#recApptAllDates');
    await page.fill('.admin-table-search input', '');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/reception-appointments.png`,
      fullPage: true,
    });

    // 4. Patient sees confirmed appointment & notification on portal
    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/appointments.html');
    await expect(page.locator('#mainContent')).toContainText(createdCode);
    await expect(page.locator('#mainContent')).toContainText('Đã xác nhận');

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
