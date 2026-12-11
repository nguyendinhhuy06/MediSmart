import { test, expect } from '@playwright/test';
import { attachErrorCollectors, loginAsRole } from './helpers.mjs';

test.describe('Receptionist Queue & Public Display', () => {
  test('Check-in -> Call ticket -> Public Display updates (masked) & Portal syncs across 3 viewports', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await loginAsRole(page, 'receptionist');

    // Create a today confirmed appointment for BN-001 (Trần Thị Mai)
    await page.goto('/pages/reception/queue.html');
    await page.evaluate(async () => {
      const mod = await import('/js/api.js');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      await mod.api.post('/appointments', {
        patientId: 1,
        patientName: 'Trần Thị Mai',
        doctorId: 1,
        date: today,
        time: '14:00',
        reason: 'E2E Queue Check-in',
        status: 'confirmed',
      });
    });

    await page.reload();
    await page.waitForSelector('[data-open-checkin]:visible');
    await page.locator('[data-open-checkin]:visible').first().click();

    await expect(page.locator('#recCheckinDrawer')).toBeVisible();
    await expect(page.locator('#recCheckinDrawer')).toContainText('Penicillin');
    await page.click('#checkinConfirmBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã cấp số/i);

    await page.waitForSelector('[data-q-action="call"]:visible');
    await page.locator('[data-q-action="call"]:visible').first().click();
    await expect(page.locator('#recQueueList')).toContainText('Đang gọi');

    const overflowQ = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflowQ.scrollW).toBeLessThanOrEqual(overflowQ.clientW);
    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/reception-queue.png`,
      fullPage: true,
    });

    // Open public/queue-display.html -> shows A001 & initials, NEVER full name
    await page.goto('/pages/public/queue-display.html');
    await expect(page.locator('#pubQueueBoards')).toContainText(/A\d{3}/);
    await expect(page.locator('#pubQueueBoards')).not.toContainText('Trần Thị Mai');
    await expect(page.locator('#pubQueueUpdatedAt')).toContainText('Cập nhật lúc');

    const overflowPub = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflowPub.scrollW).toBeLessThanOrEqual(overflowPub.clientW);
    await page.screenshot({
      path: `test-results/screenshots/${testInfo.project.name}/public-queue-display-live.png`,
      fullPage: true,
    });

    // Check Patient Portal appointments.html reads same queue store
    await loginAsRole(page, 'patient', { clearStorage: false });
    await page.goto('/pages/patient/appointments.html');
    await expect(page.locator('#mainContent')).toContainText(/Đã check-in|Đang chờ/i);

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
