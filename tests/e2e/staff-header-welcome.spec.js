import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

const outDir = 'C:/Users/huyng/.gemini/antigravity/brain/7e409744-22d3-4f6b-a44a-3630b5baf83c/scratch/staff-header-welcome';

test.describe('Staff & Admin User Dropdown + Welcome Banner', () => {
  test('Dropdown works across dashboard and subpages, and Welcome Banner renders on Reception, Doctor, Pharmacy', async ({ page }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;
    fs.mkdirSync(outDir, { recursive: true });
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    const cases = [
      { role: 'receptionist', dash: '/pages/reception/dashboard.html', sub: '/pages/reception/invoices.html', expectRoleText: 'Tài khoản Lễ tân / Thu ngân', hasStaffBanner: true },
      { role: 'pharmacist', dash: '/pages/pharmacy/dashboard.html', sub: '/pages/pharmacy/dispense.html', expectRoleText: 'Tài khoản Dược sĩ', hasStaffBanner: true },
      { role: 'doctor', dash: '/pages/doctor/dashboard.html', sub: '/pages/doctor/queue.html', expectRoleText: 'Tài khoản Bác sĩ', hasStaffBanner: true },
      { role: 'admin', dash: '/pages/admin/dashboard.html', sub: '/pages/admin/doctors.html', expectRoleText: 'Tài khoản Quản trị viên', hasStaffBanner: false }
    ];

    for (const c of cases) {
      await loginAsRole(page, c.role);
      await page.goto(c.dash, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(550);

      if (c.hasStaffBanner) {
        await expect(page.locator('.staff-welcome-card')).toBeVisible();
        await expect(page.locator('.staff-welcome-card__title')).toContainText(/Chào buổi/i);
      }

      // Click header user button on dashboard
      const btnSel = c.role === 'admin' ? '#userBtn' : '#userDropdownBtn';
      const menuSel = c.role === 'admin' ? '#userMenu' : '#userDropdownMenu';
      await page.click(btnSel);
      await expect(page.locator(menuSel)).toHaveClass(/show/);
      await expect(page.locator(menuSel)).toContainText('Đăng xuất');
      if (c.role !== 'admin') {
        await expect(page.locator(menuSel)).toContainText(c.expectRoleText);
      }
      if (c.role === 'receptionist') {
        await page.screenshot({ path: path.join(outDir, 'reception-dashboard-menu.png') });
      }
      await page.keyboard.press('Escape');
      await expect(page.locator(menuSel)).not.toHaveClass(/show/);

      // Navigate to subpage and verify #userDropdownBtn STILL works
      await page.goto(c.sub, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(550);
      await page.click('#userDropdownBtn');
      await expect(page.locator('#userDropdownMenu')).toHaveClass(/show/);
      await expect(page.locator('#userDropdownMenu')).toContainText(c.expectRoleText);
      await expect(page.locator('#userDropdownMenu')).toContainText('Đăng xuất');
      await page.keyboard.press('Escape');
      await expect(page.locator('#userDropdownMenu')).not.toHaveClass(/show/);
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
