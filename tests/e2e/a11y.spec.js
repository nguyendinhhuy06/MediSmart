import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAsRole } from './helpers.mjs';

test.describe('Part E - Basic Accessibility & Axe Scan', () => {
  test('Keyboard Tab through booking wizard & axe-core scan on Patient + Admin pages', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Run full axe scan on desktop project');

    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/booking.html');

    // Tab navigation check: pressing Tab 10 times moves focus without getting trapped
    const focusedTags = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      const tag = await page.evaluate(() => document.activeElement?.tagName || '');
      focusedTags.push(tag);
    }
    expect(focusedTags.some((t) => ['A', 'BUTTON', 'INPUT', 'SELECT'].includes(t))).toBe(true);

    // Axe scan on booking.html & profile.html
    for (const url of ['/pages/patient/booking.html', '/pages/patient/profile.html']) {
      await page.goto(url);
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).analyze();
      const seriousOrCritical = results.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      if (seriousOrCritical.length > 0) {
        console.log(`[Axe ${url}]`, JSON.stringify(seriousOrCritical.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))));
      }
      expect(seriousOrCritical, `Serious/critical axe violations on ${url}`).toEqual([]);
    }

    // Axe scan on Admin specialties.html & settings.html
    await loginAsRole(page, 'admin');
    for (const url of ['/pages/admin/specialties.html', '/pages/admin/settings.html']) {
      await page.goto(url);
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).analyze();
      const seriousOrCritical = results.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      if (seriousOrCritical.length > 0) {
        console.log(`[Axe ${url}]`, JSON.stringify(seriousOrCritical.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))));
      }
      expect(seriousOrCritical, `Serious/critical axe violations on ${url}`).toEqual([]);
    }
  });
});
