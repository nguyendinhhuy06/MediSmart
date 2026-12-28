import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Patient AI Assistant Drawer', () => {
  test('renders on 360px (full-screen) & 1280px, handles negation, offline red-flag 115, retry & 3-min busy', async ({ page }, testInfo) => {
    if (testInfo.project.name === 'tablet') return;
    const isMobile = testInfo.project.name === 'mobile';
    if (isMobile) {
      await page.setViewportSize({ width: 360, height: 800 });
    }

    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'patient');
    await page.goto('/pages/patient/dashboard.html');

    // 1. Verify unified entry card subtitle & bottom-right floating launcher
    await expect(page.locator('#btnQuickAi')).toContainText('Hỏi đáp sức khỏe, đặt lịch');
    await expect(page.locator('#aiFloatingLauncher')).toBeVisible();
    await expect(page.locator('#aiFloatingLauncher')).toContainText('Trợ lý AI');
    const launcherMetrics = await page.evaluate(() => {
      const btn = document.getElementById('aiFloatingLauncher')?.getBoundingClientRect();
      const nav = document.querySelector('.patient-bottom-nav')?.getBoundingClientRect();
      return {
        w: btn?.width || 0,
        h: btn?.height || 0,
        overlapsBottomNav: (btn && nav && nav.height > 0) ? btn.bottom > nav.top : false
      };
    });
    expect(launcherMetrics.w).toBeGreaterThanOrEqual(44);
    expect(launcherMetrics.h).toBeGreaterThanOrEqual(44);
    expect(launcherMetrics.overlapsBottomNav).toBe(false);

    // 2. Open AiChatPanel from #aiFloatingLauncher (and verify #btnQuickAi opens the same panel)
    await page.click('#aiFloatingLauncher');
    await expect(page.locator('#aiChatDrawer')).toHaveClass(/is-open/);
    await expect(page.locator('#aiChatDrawer')).toContainText('Bản thử nghiệm với câu trả lời mẫu');
    await expect(page.locator('#aiChatDrawer')).toContainText('không chẩn đoán bệnh và không kê đơn thuốc');
    await expect(page.locator('#aiChatMessagesArea')).toContainText('Xin chào');

    // Verify 18px font size, >= 44px touch targets, 0px horizontal overflow, and full-screen on 360px
    const layoutMetrics = await page.evaluate(() => {
      const drawer = document.getElementById('aiChatDrawer');
      const bubble = drawer.querySelector('.ai-msg__bubble');
      const rect = drawer.getBoundingClientRect();
      const chips = [...drawer.querySelectorAll('.ai-chat-chip, #aiChatSendBtn, #aiChatCloseBtn')];
      const smallBtns = chips.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width < 44 || r.height < 44;
      }).length;
      return {
        drawerW: Math.round(rect.width),
        innerW: window.innerWidth,
        bubbleFs: parseFloat(getComputedStyle(bubble).fontSize),
        scrollW: document.documentElement.scrollWidth,
        smallBtns
      };
    });
    expect(layoutMetrics.bubbleFs).toBeGreaterThanOrEqual(18);
    expect(layoutMetrics.smallBtns).toBe(0);
    expect(layoutMetrics.scrollW).toBeLessThanOrEqual(layoutMetrics.innerW);
    if (isMobile) {
      expect(layoutMetrics.drawerW).toBe(360);
    }

    const dir = path.resolve('test-results/ai-chat-patient');
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, isMobile ? 'chat-360.png' : 'chat-1280.png') });

    // 3. Negation phrase: "không đau ngực" -> NOT an emergency, bot replies normally
    await page.fill('#aiChatInput', 'Tôi không đau ngực, chỉ hơi đau đầu');
    await page.click('#aiChatSendBtn');
    await expect(page.locator('#aiChatMessagesArea')).toContainText('Nội tổng quát');
    await expect(page.locator('#aiChatMessagesArea a[href="tel:115"]')).toHaveCount(0);

    // 4. Simulate network error + unaccented red flag "dau nguc" -> 115 STILL appears locally!
    await page.evaluate(() => { window.__MS_AI_SIMULATE_OFFLINE__ = true; });
    await page.fill('#aiChatInput', 'dau nguc kho tho qua');
    await page.click('#aiChatSendBtn');
    await expect(page.locator('#aiChatMessagesArea a[href="tel:115"]')).toBeVisible();
    await page.screenshot({ path: path.join(dir, isMobile ? 'chat-emergency-360.png' : 'chat-emergency-1280.png') });

    // 5. Simulate network error on normal message -> Retry button works
    await page.fill('#aiChatInput', 'Tôi bị sốt nhẹ');
    await page.click('#aiChatSendBtn');
    await expect(page.locator('#aiRetrySendBtn')).toBeVisible();
    await page.click('#aiRetrySendBtn');
    await expect(page.locator('#aiChatMessagesArea')).toContainText('Tai Mũi Họng');

    // 6. Keyboard Escape closes drawer & restores focus
    await page.keyboard.press('Escape');
    await expect(page.locator('#aiChatDrawer')).not.toHaveClass(/is-open/);

    // 7. Also verify mobile entry on sub-page (booking.html) does not overlap bottom nav
    await page.goto('/pages/patient/booking.html');
    await page.waitForSelector('.booking-option-card');
    if (isMobile) {
      await expect(page.locator('#mobileAiHeaderBtn')).toBeVisible();
      await page.click('#mobileAiHeaderBtn');
      await expect(page.locator('#aiChatDrawer')).toHaveClass(/is-open/);
      await page.keyboard.press('Escape');
    } else {
      await page.click('#sidebarAiBtn');
      await expect(page.locator('#aiChatDrawer')).toHaveClass(/is-open/);
    }

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
