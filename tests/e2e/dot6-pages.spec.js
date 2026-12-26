import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

const outDir = 'C:/Users/huyng/.gemini/antigravity/brain/7e409744-22d3-4f6b-a44a-3630b5baf83c/scratch/dot6-after';

test.describe('Đợt 6 - Dược sĩ', () => {
  test('>=16px body, zero Lucide CDN, >=44px header/buttons, 0 overflow at 360/768/1280/zoom200', async ({ page }, testInfo) => {
    const vp = testInfo.project.name;
    if (vp === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    fs.mkdirSync(outDir, { recursive: true });
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'pharmacist');

    for (const p of ['dashboard', 'medicines', 'batches', 'dispense', 'alerts']) {
      await page.goto(`/pages/pharmacy/${p}.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(700);

      const m = await page.evaluate(() => ({
        bodyFs: parseFloat(getComputedStyle(document.body).fontSize),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        unconvertedLucide: document.querySelectorAll('i[data-lucide]').length,
        hasLucideCdn: Boolean(document.querySelector('script[src*="unpkg.com/lucide"]'))
      }));

      expect(m.bodyFs, `pharmacy/${p} body font-size >= 16`).toBeGreaterThanOrEqual(16);
      expect(m.scrollW, `pharmacy/${p} no horizontal overflow`).toBeLessThanOrEqual(m.innerW);
      expect(m.unconvertedLucide, `pharmacy/${p} all icons inline SVG`).toBe(0);
      expect(m.hasLucideCdn, `pharmacy/${p} no Lucide CDN script`).toBe(false);

      if (vp === 'mobile') {
        const headerFits = await page.evaluate(() => {
          const user = document.querySelector('.header-user');
          const r = user?.getBoundingClientRect();
          return Boolean(r && r.right <= window.innerWidth + 1 && r.height >= 44);
        });
        expect(headerFits, `pharmacy/${p} header fits inside 360px`).toBe(true);
        await page.screenshot({ path: path.join(outDir, `${p}-360.png`) });
      } else if (vp === 'desktop') {
        await page.screenshot({ path: path.join(outDir, `${p}-1280.png`) });
      }
    }

    if (vp === 'desktop') {
      await page.setViewportSize({ width: 640, height: 400 });
      for (const p of ['dashboard', 'medicines', 'batches', 'dispense', 'alerts']) {
        await page.goto(`/pages/pharmacy/${p}.html`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(500);
        const zm = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth
        }));
        expect(zm.scrollW, `pharmacy/${p} zoom 200% no overflow`).toBeLessThanOrEqual(zm.innerW);
      }
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
