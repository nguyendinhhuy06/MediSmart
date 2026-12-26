import { test, expect } from '@playwright/test';
import { loginAsRole } from './helpers.mjs';

test.describe('Part C (1-4) - Patient Portal E2E Flows', () => {
  test('C1 (M): Booking 4-step wizard, on_leave doctor dimmed, create APT-xxxx & verify in appointments', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'tablet', 'Booking (M) runs on desktop and mobile 375px');
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/booking.html');

    // Step 1: pick first specialty (Nội tổng quát) - auto-advances to Step 2
    await page.locator('[data-specialty-id]').first().click();

    // Step 2: on_leave doctor (BS-007) is disabled
    const disabledDoc = page.locator('[data-doctor-id]:disabled');
    await expect(disabledDoc.first()).toBeDisabled();

    // Pick first active doctor - auto-advances to Step 3
    await page.locator('[data-doctor-id]:not(:disabled)').first().click();

    // Step 3: next button disabled with aria-disabled="true" & hint visible before selecting slot
    const nextBtn = page.locator('#btnNextToStep4');
    await expect(nextBtn).toBeDisabled();
    await expect(nextBtn).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#step3SelectHint')).toBeVisible();

    // Pick an available date chip that has open slots
    const availDates = page.locator('.booking-date-chip:not(:disabled)');
    const dateCount = await availDates.count();
    for (let i = 0; i < Math.min(dateCount, 5); i++) {
      if ((await page.locator('.booking-slot-chip:not(:disabled)').count()) > 0) break;
      await availDates.nth(i).click();
      await page.waitForTimeout(300);
    }
    await page.locator('.booking-slot-chip:not(:disabled)').first().click();
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Step 4: fill reason, agree, submit
    await page.fill('#bookingReasonInput', 'Khám sức khỏe tổng quát định kỳ');
    await page.check('#bookingAgreeCheckbox');
    await page.click('#btnSubmitBooking');

    await expect(page.locator('.booking-success-card, .booking-panel')).toContainText(/APT-\d+/);
    const codeMatch = (await page.locator('#bookingWizardRoot').innerText()).match(/APT-\d+/);
    expect(codeMatch).not.toBeNull();
    const createdCode = codeMatch[0];

    // Verify in appointments.html
    await page.goto('/pages/patient/appointments.html');
    await expect(page.locator('#appointmentsPageRoot, main')).toContainText(createdCode);
  });

  test('C2 (M): Appointments reschedule does NOT increase total count & notification bell works', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'tablet', 'Appointments (M) runs on desktop and mobile 375px');
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/appointments.html');

    await page.waitForSelector('.appt-card');
    const countBefore = await page.evaluate(() => {
      const raw = localStorage.getItem('medismart_mock_appointments');
      return raw ? JSON.parse(raw).length : 0;
    });

    // Click Đổi lịch on first reschedulable appointment
    const rescheduleLink = page.locator('a[href*="rescheduleId="]').first();
    const rescheduleHref = await rescheduleLink.getAttribute('href');
    await rescheduleLink.click();
    await page.waitForURL(/\/booking/);
    // Note: some clean-url static servers strip query params on .html -> clean-url 301 redirect
    if (!page.url().includes('rescheduleId=') && rescheduleHref) {
      await page.goto(`/pages/patient/${rescheduleHref.replace('booking.html', 'booking')}`);
    }
    await expect(page.locator('#bookingWizardRoot')).toContainText(/Đổi lịch|đổi lịch/i);

    // Pick another date/slot and confirm
    const availDates = page.locator('.booking-date-chip:not(:disabled)');
    const dateCount = await availDates.count();
    for (let i = 0; i < Math.min(dateCount, 5); i++) {
      if ((await page.locator('.booking-slot-chip:not(:disabled)').count()) > 0) break;
      await availDates.nth(i).click();
      await page.waitForTimeout(300);
    }
    await page.locator('.booking-slot-chip:not(:disabled)').first().click();
    await page.click('#btnNextToStep4');
    const currentReason = await page.inputValue('#bookingReasonInput');
    if (!currentReason.trim()) {
      await page.fill('#bookingReasonInput', 'Đổi lịch khám sức khỏe định kỳ');
    }
    await page.check('#bookingAgreeCheckbox');
    await page.click('#btnSubmitBooking');
    await expect(page.locator('#bookingWizardRoot')).toContainText(/Đã đổi lịch/i);

    const countAfter = await page.evaluate(() => {
      const raw = localStorage.getItem('medismart_mock_appointments');
      return raw ? JSON.parse(raw).length : 0;
    });
    expect(countAfter).toBe(countBefore);

    // Notification bell opens dropdown
    await page.goto('/pages/patient/appointments.html');
    await page.click('#patientNotifBtn');
    await expect(page.locator('#patientNotifMenu')).toHaveClass(/show/);
  });

  test('C3: Records privacy (other vs nonexistent ID same screen) & Ctrl+P print media hides chrome', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'patient');

    // Nonexistent record ID
    await page.goto('/pages/patient/records.html?id=999999');
    await page.waitForTimeout(700);
    const textMissing = await page.locator('#recordsDetailPanel, #recordsPageRoot').innerText();

    // Another patient's record ID (e.g. appointmentId 10 or 999998)
    await page.goto('/pages/patient/records.html?id=10');
    await page.waitForTimeout(700);
    const textOther = await page.locator('#recordsDetailPanel, #recordsPageRoot').innerText();
    expect(textOther.trim()).toBe(textMissing.trim());

    // Print media hides SOS bar, sidebar, bottom nav, footer
    await page.goto('/pages/patient/records.html');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.portal-sos-bar')).toBeHidden();
    await expect(page.locator('#sidebar')).toBeHidden();
    await expect(page.locator('.patient-footer')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
  });

  test('C4: Profile inline phone error, allergy sync to records, and logout resets mock profile', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/profile.html');

    // Edit personal info with invalid phone -> inline error
    await page.click('#btnStartEditPersonal');
    await page.fill('#profilePhoneInput', '12345');
    await page.click('#btnSavePersonal');
    await expect(page.locator('#err_phone')).not.toBeEmpty();

    // Add allergy in tab "Sức khỏe cơ bản" -> verify synced in records.html
    await page.click('#btnCancelEditPersonal');
    await page.click('[data-profile-tab="health"]');
    await page.fill('#allergyNameInput', 'Dị ứng Playwright Test');
    await page.click('#btnAddAllergy');
    await expect(page.locator('#profilePageRoot')).toContainText('Dị ứng Playwright Test');

    await page.goto('/pages/patient/records.html');
    await expect(page.locator('#mainContent')).toContainText('Dị ứng Playwright Test');

    // Logout clears medismart_mock_patient_profile
    await page.goto('/pages/patient/profile.html');
    await page.click('.btn-patient-logout >> nth=0');
    await page.click('#confirmAcceptBtn');
    await page.waitForURL(/\/auth\/login/);
    const profStorage = await page.evaluate(() => sessionStorage.getItem('medismart_mock_patient_profile'));
    expect(profStorage).toBeNull();
  });
});
