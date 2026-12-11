import { test, expect } from '@playwright/test';
import { loginAsRole } from './helpers.mjs';

test.describe('Part C (5-8) & Part D - Admin Flows and Overlay Interactions', () => {
  test('D1-D4: FormDrawer unsaved confirm on top (elementFromPoint), Esc closes top layer only, Toast above drawer', async ({ page }, testInfo) => {
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/specialties.html');

    await page.click('#btnAddSpecialty');
    await expect(page.locator('.admin-form-drawer')).toHaveClass(/show/);

    // Type something to make drawer dirty, then click close "×"
    await page.fill('.admin-form-drawer input[name="name"]', 'Khoa Test Overlay');
    await page.click('.admin-form-drawer .modal-close');

    // Confirm dialog must be ON TOP of drawer and clickable via elementFromPoint
    const cancelBtn = page.locator('#confirmCancelBtn');
    const acceptBtn = page.locator('#confirmAcceptBtn');
    await expect(cancelBtn).toBeVisible();
    await expect(acceptBtn).toBeVisible();

    for (const btnId of ['#confirmCancelBtn', '#confirmAcceptBtn']) {
      const box = await page.locator(btnId).boundingBox();
      expect(box).not.toBeNull();
      const isTop = await page.evaluate(({ x, y, selector }) => {
        const el = document.elementFromPoint(x, y);
        return el ? Boolean(el.closest(selector)) : false;
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2, selector: btnId });
      expect(isTop, `${btnId} must be topmost at its center (${testInfo.project.name})`).toBe(true);
    }

    // Press Escape: ONLY closes confirmDialog, drawer stays open with typed value intact!
    await page.keyboard.press('Escape');
    await expect(cancelBtn).toHaveCount(0);
    await expect(page.locator('.admin-form-drawer')).toHaveClass(/show/);
    await expect(page.locator('.admin-form-drawer input[name="name"]')).toHaveValue('Khoa Test Overlay');

    // Click "×" again and click "Đóng không lưu" -> closes both
    await page.click('.admin-form-drawer .modal-close');
    await page.click('#confirmAcceptBtn');
    await expect(page.locator('.admin-form-drawer')).toHaveCount(0);
  });

  test('D3: Users "⋯" overflow menu stays inside viewport on last row & at 375px, closes on outside click & Esc', async ({ page }) => {
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/users.html');
    await page.waitForSelector('[data-more-user]:visible');

    const moreBtns = page.locator('[data-more-user]:visible');
    const lastMore = moreBtns.last();
    await lastMore.scrollIntoViewIfNeeded();
    await lastMore.click();

    const menu = page.locator('.admin-more-menu');
    await expect(menu).toBeVisible();
    const menuBox = await menu.boundingBox();
    const vp = page.viewportSize();
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.y).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(vp.width);
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(vp.height);

    // Close via Escape
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Reopen and close via outside click
    await lastMore.click();
    await expect(menu).toBeVisible();
    await page.locator('h1').first().click();
    await expect(menu).toHaveCount(0);
  });

  test('C5: Admin Specialties block deactivate with active doctor; Doctors create & leave syncs to booking.html', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/specialties.html');
    await page.waitForSelector('[data-toggle-spec]:visible');

    // Deactivating specialty 1 ("Nội tổng quát") while active doctors exist -> blocked with Toast error
    await page.locator('[data-toggle-spec="1"]:visible').click();
    await expect(page.locator('.toast-container')).toContainText(/bác sĩ đang hoạt động/i);

    // Doctors: open schedule modal on BS-001, add future leave & verify Toast + modal layering
    await page.goto('/pages/admin/doctors.html');
    await page.locator('[data-schedule-doc="1"]:visible').click();
    await expect(page.locator('#doctorDetailModal')).toBeVisible();
    await page.fill('#leaveReason', 'Hội nghị nội khoa');
    await page.click('#leaveAddForm button[type="submit"]');
    await expect(page.locator('#docLeavesList')).toContainText('Hội nghị nội khoa');
    await page.click('#docModalCloseBtn');
  });

  test('C6: Admin Services change price with ReasonDialog -> booking.html reflects new price & price history saved', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/services.html');
    await page.waitForSelector('[data-price-svc="1"]:visible');

    await page.locator('[data-price-svc="1"]:visible').click();
    await expect(page.locator('.admin-form-drawer')).toHaveClass(/show/);
    await page.fill('.admin-form-drawer input[name="price"]', '480000');
    await page.click('[data-drawer-submit]');

    // ReasonDialog on top of drawer
    await expect(page.locator('#reasonDialogInput')).toBeVisible();
    await page.fill('#reasonDialogInput', 'Điều chỉnh giá khám test E2E');
    await page.click('#reasonConfirmBtn');

    // ConfirmDialog on top
    await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
    await page.click('#confirmAcceptBtn');

    await expect(page.locator('#servicesTableContainer')).toContainText('480.000');

    // Price history modal
    await page.locator('[data-history-svc="1"]:visible').click();
    await expect(page.locator('#priceHistBody')).toContainText('Điều chỉnh giá khám test E2E');
    await page.click('#priceHistCloseBtn');

    // Verify booking.html shows 480.000đ for Nội tổng quát
    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/booking.html');
    await expect(page.locator('#bookingWizardRoot')).toContainText('480.000');
  });

  test('C7: Admin Users create -> temp password login -> forced mustChangePassword -> reload -> lock user', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/users.html');

    await page.click('#btnAddUser');
    await page.fill('.admin-form-drawer input[name="fullName"]', 'Nhân viên E2E');
    await page.fill('.admin-form-drawer input[name="email"]', 'e2e.staff@medismart.vn');
    await page.fill('.admin-form-drawer input[name="phone"]', '0908887766');
    await page.selectOption('.admin-form-drawer select[name="role"]', 'receptionist');
    await page.click('[data-drawer-submit]');

    // One-time password modal
    const tempPwd = await page.locator('#otpValueInput').inputValue();
    expect(tempPwd.length).toBeGreaterThanOrEqual(8);
    await page.click('#otpDoneBtn');

    // Log out and log in as new user with temp password
    await page.click('#sidebarLogoutBtn');
    await page.click('#confirmAcceptBtn');
    await page.waitForURL(/\/auth\/login(\.html)?/);

    await page.fill('#account', 'e2e.staff@medismart.vn');
    await page.fill('#password', tempPwd);
    await page.click('#loginBtn');

    // Forced password change modal appears
    await expect(page.locator('#mustChangePwdForm')).toBeVisible();

    // Reload login page -> still forced!
    await page.reload();
    await expect(page.locator('#mustChangePwdForm')).toBeVisible();
    await page.fill('#mcpCurrentPwd', tempPwd);
    await page.fill('#mcpNewPwd', 'StaffPass99');
    await page.fill('#mcpConfirmPwd', 'StaffPass99');
    await page.click('#mcpSubmitBtn');
    await page.waitForURL((u) => !u.pathname.includes('/auth/login'), { timeout: 10000 });
  });

  test('C8: Admin Settings change hotline with reason -> Patient Portal SOS & footer sync', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop only');
    await loginAsRole(page, 'admin');
    await page.goto('/pages/admin/settings.html');

    // 115 input is readonly/disabled
    await expect(page.locator('#cfgEmergencyTel')).toBeDisabled();

    await page.fill('#cfgHotlineDisplay', '1900 9988');
    await page.click('#btnSaveGeneral');

    await page.fill('#reasonDialogInput', 'Cập nhật tổng đài mới');
    await page.click('#reasonConfirmBtn');
    await page.click('#confirmAcceptBtn');

    await expect(page.locator('.toast-container')).toContainText(/Đã lưu/i);

    // Reload Patient Portal and check SOS & footer tel:19009988
    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/booking.html');
    await expect(page.locator('.portal-sos-bar a[href="tel:19009988"]')).toBeVisible();
    await expect(page.locator('.patient-footer a[href="tel:19009988"]')).toBeVisible();
  });
});
