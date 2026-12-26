import { test, expect } from '@playwright/test';
import { attachErrorCollectors } from './helpers.mjs';

test.describe('Public Quick Booking Modal (index.html)', () => {
  test('LỖI 1: Filters doctors by specialty_id, resets on change, and preselects from doctor card', async ({ page }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;
    const { consoleErrors } = attachErrorCollectors(page);

    await page.goto('/index.html');
    await page.waitForSelector('#bookingSpecialty option[value="1"]', { state: 'attached' });

    // 1. Click "Đặt lịch khám" on doctor #2 (TS.BS Trần Thị Lan, Tim mạch specialtyId=2)
    await page.locator('[data-open-booking][data-doctor-id="2"]').click();
    await expect(page.locator('#quickBookingModal')).toHaveClass(/show/);
    await expect(page.locator('#bookingSpecialty')).toHaveValue('2');
    await expect(page.locator('#bookingDoctor')).toHaveValue('2');

    // Only doctors in specialty 2 should be listed
    const docOptions = await page.locator('#bookingDoctor option').allTextContents();
    expect(docOptions[0]).toContain('-- Bất kỳ bác sĩ sẵn sàng --');
    expect(docOptions.some((t) => t.includes('Nguyễn Văn Minh'))).toBe(false);
    expect(docOptions.some((t) => t.includes('Trần Thị Lan'))).toBe(true);

    // 2. Change specialty to 1 -> resets doctor to "" ("Bất kỳ") and lists only specialty 1 doctors
    await page.selectOption('#bookingSpecialty', '1');
    await expect(page.locator('#bookingDoctor')).toHaveValue('');
    await expect(page.locator('#bookingDoctor')).toContainText('Nguyễn Văn Minh');
    const spec1Docs = await page.locator('#bookingDoctor option').allTextContents();
    expect(spec1Docs.some((t) => t.includes('Nguyễn Văn Minh'))).toBe(true);
    expect(spec1Docs.some((t) => t.includes('Trần Thị Lan'))).toBe(false);

    expect(consoleErrors).toEqual([]);
  });

  test('LỖI 2: Two tabs booking same doctor, date, slot -> second tab gets 409 inside modal and reloads slots', async ({ context }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;

    const tab1 = await context.newPage();
    const tab2 = await context.newPage();

    await tab1.goto('/index.html');
    await tab2.goto('/index.html');

    // Open modal in both tabs for Doctor 1, Future date (today + 3 days), Slot 09:00
    const futureDate = await tab1.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      return d.toISOString().slice(0, 10);
    });
    await tab1.locator('[data-open-booking][data-doctor-id="1"]').click();
    await tab1.fill('#bookingName', 'Nguyễn Văn A');
    await tab1.fill('#bookingPhone', '0911111111');
    await tab1.fill('#bookingDate', futureDate);
    await tab1.waitForTimeout(250);
    await tab1.selectOption('#bookingTime', '09:00');

    await tab2.locator('[data-open-booking][data-doctor-id="1"]').click();
    await tab2.fill('#bookingName', 'Trần Thị B');
    await tab2.fill('#bookingPhone', '0922222222');
    await tab2.fill('#bookingDate', futureDate);
    await tab2.waitForTimeout(250);
    await tab2.selectOption('#bookingTime', '09:00');

    // Tab 1 submits -> succeeds and closes modal
    await tab1.click('#submitBookingBtn');
    await expect(tab1.locator('#quickBookingModal')).not.toHaveClass(/show/);
    await expect(tab1.locator('#toastContainer')).toContainText('Đặt lịch thành công');

    // Tab 2 submits same doctor + date + slot -> rejected with 409, modal stays open, error shown, slot marked (đã kín)
    await tab2.click('#submitBookingBtn');
    await expect(tab2.locator('#quickBookingModal')).toHaveClass(/show/);
    await expect(tab2.locator('#bookingModalError')).toBeVisible();
    await expect(tab2.locator('#bookingModalError')).toContainText('Khung giờ này vừa có người đặt');
    await expect(tab2.locator('#bookingTime option[value="09:00"]')).toBeDisabled();
    await expect(tab2.locator('#bookingTime option[value="09:00"]')).toContainText('(đã kín)');

    await tab1.close();
    await tab2.close();
  });
});
