import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsRole, attachErrorCollectors } from './helpers.mjs';

const PATIENT_PAGES = [
  { name: 'dashboard', url: '/pages/patient/dashboard.html' },
  { name: 'booking', url: '/pages/patient/booking.html' },
  { name: 'appointments', url: '/pages/patient/appointments.html' },
  { name: 'records', url: '/pages/patient/records.html' },
  { name: 'profile', url: '/pages/patient/profile.html' },
];

const ADMIN_PAGES = [
  { name: 'dashboard', url: '/pages/admin/dashboard.html' },
  { name: 'doctors', url: '/pages/admin/doctors.html' },
  { name: 'specialties', url: '/pages/admin/specialties.html' },
  { name: 'services', url: '/pages/admin/services.html' },
  { name: 'users', url: '/pages/admin/users.html' },
  { name: 'settings', url: '/pages/admin/settings.html' },
  { name: 'audit-logs', url: '/pages/admin/audit-logs.html' },
  { name: 'reports', url: '/pages/admin/reports.html' },
];

async function verifyCommonPageInvariants(page, testInfo, label, url) {
  const { consoleErrors, failedRequests } = attachErrorCollectors(page);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);

  // Screenshot lưu vào test-results/screenshots/
  const shotDir = path.resolve(process.cwd(), 'test-results', 'screenshots', testInfo.project.name);
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, `${label}.png`), fullPage: false });

  // 1. Không có console.error hoặc request local thất bại
  const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
  expect(localFailures, `Failed local requests on ${url}`).toEqual([]);
  expect(consoleErrors, `Console errors on ${url}`).toEqual([]);

  // 2. Không tràn ngang
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth, `Horizontal overflow on ${url} (${testInfo.project.name})`).toBeLessThanOrEqual(overflow.innerWidth);

  // 3. Không xuất hiện chuỗi "undefined", "null", "NaN" trong nội dung hiển thị
  const badText = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const hits = [];
    if (/\bundefined\b/.test(text)) hits.push('undefined');
    if (/\bnull\b/.test(text)) hits.push('null');
    if (/\bNaN\b/.test(text)) hits.push('NaN');
    return hits;
  });
  expect(badText, `Found bad text tokens on ${url}`).toEqual([]);
}

test.describe('Part B - Common checks across all Patient & Admin pages', () => {
  test('Patient pages pass layout, console, text, SOS and screenshot checks', async ({ page }, testInfo) => {
    await loginAsRole(page, 'patient');

    for (const p of PATIENT_PAGES) {
      await verifyCommonPageInvariants(page, testInfo, `patient-${p.name}`, p.url);

      // 5. Thanh SOS: <a href="tel:115"> có mặt, không bị che bởi bottom nav
      const sosLink = page.locator('.portal-sos-bar a[href="tel:115"]');
      await expect(sosLink).toBeVisible();
      const box = await sosLink.boundingBox();
      expect(box).not.toBeNull();
      const topEl = await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return el ? Boolean(el.closest('a[href="tel:115"]')) : false;
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      expect(topEl, `tel:115 link covered on ${p.url}`).toBe(true);
    }

    // 5b. Chặn request API vẫn giữ nút 115
    await page.route('**/api/**', (route) => route.abort());
    await page.goto('/pages/patient/booking.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.portal-sos-bar a[href="tel:115"]')).toBeVisible();
    await page.unroute('**/api/**');
  });

  test('Admin pages pass layout, console, text and screenshot checks', async ({ page }, testInfo) => {
    await loginAsRole(page, 'admin');
    for (const p of ADMIN_PAGES) {
      await verifyCommonPageInvariants(page, testInfo, `admin-${p.name}`, p.url);
    }
  });

  test('Sidebar / Bottom Nav icons and stability across 5 navigations', async ({ page }, testInfo) => {
    await loginAsRole(page, 'patient');
    const isDesktop = testInfo.project.name === 'desktop';
    const sequence = [
      '/pages/patient/dashboard.html',
      '/pages/patient/booking.html',
      '/pages/patient/appointments.html',
      '/pages/patient/records.html',
      '/pages/patient/profile.html',
    ];

    const widths = [];
    const iconBoxes = [];
    for (const url of sequence) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (isDesktop) {
        const sbBox = await page.locator('#sidebar').boundingBox();
        const svgBox = await page.locator('#sidebarNav .nav-item svg').first().boundingBox();
        expect(sbBox).not.toBeNull();
        expect(svgBox).not.toBeNull();
        widths.push(Math.round(sbBox.width));
        iconBoxes.push(`${Math.round(svgBox.width)}x${Math.round(svgBox.height)}`);
      } else {
        const navCount = await page.locator('.patient-bottom-nav__item').count();
        expect(navCount).toBeGreaterThanOrEqual(4);
      }
    }
    if (isDesktop) {
      expect(new Set(widths).size).toBe(1);
      expect(new Set(iconBoxes).size).toBe(1);
    }
  });

  test('Auth guard blocks unauthenticated and cross-role access', async ({ page }) => {
    page.on('dialog', (d) => d.accept());

    // Unauthenticated -> redirected to login
    await page.goto('/pages/auth/login.html');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/pages/admin/doctors.html');
    await page.waitForURL((u) => u.pathname.includes('/auth/login'), { timeout: 8000 });

    // Patient visiting Admin -> blocked/redirected away from admin
    await loginAsRole(page, 'patient');
    await page.goto('/pages/admin/services.html');
    await page.waitForURL((u) => !u.pathname.includes('/admin/services'), { timeout: 8000 });

    // Admin visiting Patient -> blocked/redirected away from patient
    await loginAsRole(page, 'admin');
    await page.goto('/pages/patient/profile.html');
    await page.waitForURL((u) => !u.pathname.includes('/patient/profile'), { timeout: 8000 });
  });
});
