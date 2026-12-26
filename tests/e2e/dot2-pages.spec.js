import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

const outDir = 'C:/Users/huyng/.gemini/antigravity/brain/7e409744-22d3-4f6b-a44a-3630b5baf83c/scratch/dot2-after';

test.describe('Đợt 2 - Tổng quan, Lịch hẹn, Cá nhân', () => {
  test('18px body, zero external CDN icons, >=44px targets, 0 overflow at 360/768/1280/zoom200', async ({ page }, testInfo) => {
    const vp = testInfo.project.name;
    if (vp === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    fs.mkdirSync(outDir, { recursive: true });
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'patient');

    for (const p of ['dashboard', 'appointments', 'profile']) {
      await page.goto(`/pages/patient/${p}.html`);
      await page.waitForTimeout(450);

      const m = await page.evaluate(() => ({
        bodyFs: parseFloat(getComputedStyle(document.body).fontSize),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        unconvertedLucide: document.querySelectorAll('i[data-lucide]').length,
        hasLucideCdn: Boolean(document.querySelector('script[src*="unpkg.com/lucide"]'))
      }));

      expect(m.bodyFs, `${p} body font-size >= 18`).toBeGreaterThanOrEqual(18);
      expect(m.scrollW, `${p} no horizontal overflow`).toBeLessThanOrEqual(m.innerW);
      expect(m.unconvertedLucide, `${p} all icons inline SVG`).toBe(0);
      expect(m.hasLucideCdn, `${p} no Lucide CDN script`).toBe(false);

      // SOS 115 visible & clickable
      const sosCheck = await page.evaluate(() => {
        const a = document.querySelector('.portal-sos-bar a[href="tel:115"]');
        const r = a?.getBoundingClientRect();
        if (!r || r.width < 44 || r.height < 44) return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && hit.closest('a[href="tel:115"]'));
      });
      expect(sosCheck, `${p} SOS 115 clickable`).toBe(true);

      if (vp === 'mobile') {
        await page.screenshot({ path: path.join(outDir, `${p}-360.png`) });
      } else if (vp === 'desktop') {
        await page.screenshot({ path: path.join(outDir, `${p}-1280.png`) });
      }
    }

    // Desktop 200% zoom (640x400) check on all 3 pages
    if (vp === 'desktop') {
      await page.setViewportSize({ width: 640, height: 400 });
      for (const p of ['dashboard', 'appointments', 'profile']) {
        await page.goto(`/pages/patient/${p}.html`);
        await page.waitForTimeout(350);
        const zm = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth
        }));
        expect(zm.scrollW, `${p} zoom 200% no overflow`).toBeLessThanOrEqual(zm.innerW);
        await page.screenshot({ path: path.join(outDir, `${p}-zoom200.png`) });
      }
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
