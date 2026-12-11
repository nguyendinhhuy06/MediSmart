import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Receptionist Patients (reception/patients.html)', () => {
  test('Layout, duplicate phone warning, detail drawer, portal account & admin blocked across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'receptionist');

    await page.goto('/pages/reception/patients.html');
    await page.waitForSelector('[data-pat-detail]:visible');

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);

    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/reception-patients.png`,
      fullPage: true,
    });

    // 1. Duplicate phone warning when creating patient with BN-001 phone (0912345678)
    await page.click('#btnAddPatient');
    await page.fill('.admin-form-drawer input[name="fullName"]', 'Trùng SĐT Test');
    await page.fill('.admin-form-drawer input[name="dob"]', '1995-05-05');
    await page.fill('.admin-form-drawer input[name="phone"]', '0912345678');
    await page.click('[data-drawer-submit]');
    await expect(page.locator('#patientDuplicateModal')).toBeVisible();

    // Choose "Vẫn tạo mới" -> ReasonDialog -> creates new BN-xxx
    await page.click('#dupForceCreateBtn');
    await expect(page.locator('#reasonDialogInput')).toBeVisible();
    await page.fill('#reasonDialogInput', 'Dùng chung SĐT gia đình');
    await page.click('#reasonConfirmBtn');
    await expect(page.locator('#patientsTableContainer')).toContainText('Trùng SĐT Test');

    // 2. Open detail drawer -> AllergyBanner, appointments (no diagnosis), create portal account
    await page.locator('[data-pat-detail]:visible').first().click();
    await expect(page.locator('#patientDetailDrawer')).toBeVisible();
    await page.click('#btnCreatePortalAccount');
    await expect(page.locator('#patientOtpModal')).toBeVisible();
    const tempPwd = await page.locator('#patOtpValue').inputValue();
    expect(tempPwd.length).toBeGreaterThanOrEqual(8);
    await page.click('#patOtpDoneBtn');

    // 3. Edit allergy on BN-001 (Trần Thị Mai) -> verify visible on Patient Portal profile & records
    await page.fill('.admin-table-search input', 'BN-001');
    await page.waitForTimeout(300);
    await page.locator('[data-pat-edit="1"]:visible').click();
    await page.fill('.admin-form-drawer input[name="allergies"]', 'Penicillin, Dị ứng Lễ tân E2E');
    await page.click('[data-drawer-submit]');
    await expect(page.locator('.toast-container')).toContainText(/Đã cập nhật/i);

    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/profile.html');
    await page.locator('[data-profile-tab="health"]:visible, [data-profile-accordion="health"]:visible').first().click();
    await expect(page.locator('#profilePageRoot')).toContainText('Dị ứng Lễ tân E2E');
    await page.goto('/pages/patient/records.html');
    await expect(page.locator('#mainContent')).toContainText('Dị ứng Lễ tân E2E');

    // 4. Admin is blocked from reception/patients.html
    await loginAsRole(page, 'admin');
    page.on('dialog', (d) => d.accept());
    await page.goto('/pages/reception/patients.html');
    await page.waitForURL((u) => !u.pathname.includes('/reception/patients'), { timeout: 10000 });

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
