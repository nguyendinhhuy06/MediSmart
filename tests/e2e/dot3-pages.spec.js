import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors } from './helpers.mjs';

const outDir = 'C:/Users/huyng/.gemini/antigravity/brain/7e409744-22d3-4f6b-a44a-3630b5baf83c/scratch/dot3-after';

test.describe('Đợt 3 - Trang chủ, Đăng nhập/Đăng ký, Màn hình hàng chờ', () => {
  test('>=16px body, zero Lucide CDN, 0 overflow at 360/768/1280/zoom200, floating bar fits 360px', async ({ page }, testInfo) => {
    const vp = testInfo.project.name;
    if (vp === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    fs.mkdirSync(outDir, { recursive: true });
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);

    const targets = [
      { name: 'index', url: '/index.html' },
      { name: 'login', url: '/pages/auth/login.html' },
      { name: 'register', url: '/pages/auth/register.html' },
      { name: 'queue-display', url: '/pages/public/queue-display.html' }
    ];

    for (const t of targets) {
      await page.goto(t.url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);

      const m = await page.evaluate(() => ({
        bodyFs: parseFloat(getComputedStyle(document.body).fontSize),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        unconvertedLucide: document.querySelectorAll('i[data-lucide]').length,
        hasLucideCdn: Boolean(document.querySelector('script[src*="unpkg.com/lucide"]'))
      }));

      expect(m.bodyFs, `${t.name} body font-size >= 16`).toBeGreaterThanOrEqual(16);
      expect(m.scrollW, `${t.name} no horizontal overflow`).toBeLessThanOrEqual(m.innerW);
      expect(m.unconvertedLucide, `${t.name} all icons inline SVG`).toBe(0);
      expect(m.hasLucideCdn, `${t.name} no Lucide CDN script`).toBe(false);

      if (t.name === 'index' && vp === 'mobile') {
        const floatingFits = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('.floating-pill-btn'));
          return btns.length === 3 && btns.every((b) => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= window.innerWidth + 1 && r.height >= 44;
          });
        });
        expect(floatingFits, 'index 360px floating bar buttons fit inside viewport & >=44px').toBe(true);
      }

      if (vp === 'mobile') {
        await page.screenshot({ path: path.join(outDir, `${t.name}-360.png`) });
      } else if (vp === 'desktop') {
        await page.screenshot({ path: path.join(outDir, `${t.name}-1280.png`) });
      }
    }

    if (vp === 'desktop') {
      await page.setViewportSize({ width: 640, height: 400 });
      for (const t of targets) {
        await page.goto(t.url, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const zm = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth
        }));
        expect(zm.scrollW, `${t.name} zoom 200% no overflow`).toBeLessThanOrEqual(zm.innerW);
      }
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
