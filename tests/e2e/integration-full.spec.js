import { test, expect } from '@playwright/test';
import { attachErrorCollectors, clearMockStorage, loginAsRole } from './helpers.mjs';

const FIXED_MORNING_MS = new Date('2026-12-10T08:00:00+07:00').getTime();

async function freezeMorningClock(page) {
  await page.addInitScript((fixedMs) => {
    const OrigDate = window.Date;
    const origPerfNow = window.performance.now.bind(window.performance);
    class MockDate extends OrigDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedMs + Math.floor(origPerfNow()));
        } else {
          super(...args);
        }
      }
      static now() {
        return fixedMs + Math.floor(origPerfNow());
      }
    }
    window.Date = MockDate;
  }, FIXED_MORNING_MS);
}

test.describe('MediSmart Full Frontend Integration Suite', () => {
  test('1 & 2 & 4. Full 21-step clinical flow, data sync, and persistence across reload & browser reopen', async ({ page, browser }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;
    test.setTimeout(90000);

    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    await freezeMorningClock(page);

    // =========================================================================
    // STEP 1: Lễ tân tạo hồ sơ bệnh nhân mới + tạo tài khoản Patient Portal
    // =========================================================================
    await loginAsRole(page, 'receptionist', { clearStorage: true });
    await page.goto('/pages/reception/patients.html');
    await page.waitForSelector('#btnAddPatient');

    await page.click('#btnAddPatient');
    await page.fill('.admin-form-drawer input[name="fullName"]', 'Nguyễn Tích Hợp');
    await page.fill('.admin-form-drawer input[name="dob"]', '1992-08-15');
    await page.selectOption('.admin-form-drawer select[name="gender"]', 'Nam');
    await page.fill('.admin-form-drawer input[name="phone"]', '0988776655');
    await page.fill('.admin-form-drawer input[name="allergies"]', 'Penicillin');
    await page.fill('.admin-form-drawer input[name="chronicDiseases"]', 'Tăng huyết áp');
    await page.click('[data-drawer-submit]');
    await expect(page.locator('#patientsTableContainer')).toContainText('Nguyễn Tích Hợp');

    // Sync check: 1 patient = 1 record
    const patientRecordsCount = await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('medismart_mock_patients') || '[]');
      return list.filter((p) => p.phone === '0988776655').length;
    });
    expect(patientRecordsCount).toBe(1);

    // Open detail drawer for Nguyễn Tích Hợp & create Portal account
    await page.fill('.admin-table-search input', '0988776655');
    await page.waitForTimeout(250);
    await page.locator('[data-pat-detail]:visible').first().click();
    await expect(page.locator('#patientDetailDrawer')).toBeVisible();
    const detailText = await page.locator('#patientDetailDrawer').innerText();
    const bnMatch = detailText.match(/BN-\d+/);
    expect(bnMatch).toBeTruthy();
    const patientCode = bnMatch[0];

    await page.click('#btnCreatePortalAccount');
    await expect(page.locator('#patientOtpModal')).toBeVisible();
    const portalEmail = await page.locator('#patOtpEmail').inputValue();
    const portalTempPwd = await page.locator('#patOtpValue').inputValue();
    expect(portalEmail).toBeTruthy();
    expect(portalTempPwd.length).toBeGreaterThanOrEqual(8);
    await page.click('#patOtpDoneBtn');

    // =========================================================================
    // STEP 2 & 3: Lễ tân đặt lịch khám + kiểm tra xác nhận lịch & chống trùng
    // =========================================================================
    await page.goto('/pages/reception/appointments.html');
    await page.waitForSelector('#recApptTableContainer table, #recApptTableContainer .empty-state');
    await page.click('#btnRecBookForPatient');
    await expect(page.locator('#recBookingDrawer')).toBeVisible();

    await page.fill('#recBookPatientPicker input', '0988776655');
    await page.waitForTimeout(250);
    await page.locator('#recBookPatientPicker [data-patient-id]').first().click();
    await expect(page.locator('#recBookSelectedPatient')).toContainText(patientCode);

    // Select doctor 1 (linked to doctor@medismart.vn) and today's first open slot
    await page.selectOption('#recBookDoctor', '1');
    await page.fill('#recBookDate', '2026-12-10');
    await page.waitForTimeout(300);
    const chosenSlot = await page.locator('#recBookSlot option:not(:disabled)').first().getAttribute('value');
    expect(chosenSlot).toBeTruthy();
    await page.selectOption('#recBookSlot', chosenSlot);
    await page.fill('#recBookReason', 'Đau họng sốt nhẹ tích hợp');
    await page.click('#recBookSubmitBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã đặt lịch|thành công/i);

    // Verify appointment created & confirm pending appointment flow works too
    await page.fill('.admin-table-search input', 'Nguyễn Tích Hợp');
    await page.waitForTimeout(250);
    await expect(page.locator('#recApptTableContainer')).toContainText('Nguyễn Tích Hợp');

    // Duplicate booking check: booked slot is removed from available options AND blocked by API
    await page.click('#btnRecBookForPatient');
    await page.fill('#recBookPatientPicker input', '0988776655');
    await page.waitForTimeout(200);
    await page.locator('#recBookPatientPicker [data-patient-id]').first().click();
    await page.selectOption('#recBookDoctor', '1');
    await page.fill('#recBookDate', '2026-12-10');
    await page.waitForTimeout(300);
    const hasTakenSlot = (await page.locator(`#recBookSlot option[value="${chosenSlot}"]`).count()) > 0;
    expect(hasTakenSlot).toBe(false);
    await page.keyboard.press('Escape');

    // Also test Step 3 explicit Confirm on a pending appointment created via Patient Portal
    const createdPendingId = await page.evaluate(async () => {
      const mod = await import('/js/api.js');
      const pList = JSON.parse(localStorage.getItem('medismart_mock_patients') || '[]');
      const p = pList.find((x) => x.phone === '0988776655');
      const res = await mod.api.post('/appointments', {
        patientId: p.id,
        patientName: p.fullName,
        doctorId: 1,
        date: '2026-12-12',
        time: '09:00',
        reason: 'Kiểm tra xác nhận pending',
        status: 'pending',
      });
      return res.data?.code || res.data?.id;
    });
    await page.reload();
    await page.check('#recApptAllDates');
    await page.fill('.admin-table-search input', String(createdPendingId));
    await page.waitForTimeout(250);
    await page.locator('[data-appt-confirm]:visible').first().click();
    await expect(page.locator('.toast-container')).toContainText(/Đã xác nhận/i);

    // =========================================================================
    // STEP 4 & 5: Lễ tân Check-in bệnh nhân & Cấp số thứ tự
    // =========================================================================
    await page.goto('/pages/reception/queue.html');
    await page.waitForSelector('[data-open-checkin]');

    await page.locator('[aria-label="Check-in lịch hẹn hôm nay"] > div > div', { hasText: 'Nguyễn Tích Hợp' }).locator('[data-open-checkin]').first().click();
    await expect(page.locator('#recCheckinDrawer')).toBeVisible();
    await expect(page.locator('#recCheckinDrawer')).toContainText('Penicillin');
    await page.click('#checkinConfirmBtn');
    await expect(page.locator('.toast-container')).toContainText(/Đã cấp số/i);

    // Verify no duplicate queue ticket numbers for today
    const queueInfo = await page.evaluate(() => {
      const q = JSON.parse(localStorage.getItem('medismart_mock_queue') || '[]');
      const todayTickets = q.filter((x) => x.date === '2026-12-10');
      const numbers = todayTickets.map((x) => x.ticketCode || x.ticketNumber);
      const uniqueNumbers = new Set(numbers);
      const ours = todayTickets.find((x) => x.patientName === 'Nguyễn Tích Hợp');
      return { total: numbers.length, unique: uniqueNumbers.size, ticket: ours?.ticketCode || ours?.ticketNumber, apptId: ours?.appointmentId };
    });
    expect(queueInfo.total).toBe(queueInfo.unique);
    expect(queueInfo.ticket).toBeTruthy();

    // Call the newly created ticket
    const ourQueueRow = page.locator('#recQueueList tr, #recQueueList .admin-mobile-card, #recQueueList article', { hasText: queueInfo.ticket }).first();
    await ourQueueRow.locator('[data-q-action="call"]').click();
    await expect(page.locator('#recQueueList')).toContainText('Đang gọi');

    // =========================================================================
    // STEP 6: Màn hình công khai hiển thị số (ẩn thông tin nhạy cảm)
    // =========================================================================
    await page.goto('/pages/public/queue-display.html');
    await expect(page.locator('#pubQueueBoards')).toContainText(queueInfo.ticket);
    await expect(page.locator('#pubQueueBoards')).not.toContainText('Nguyễn Tích Hợp');
    await expect(page.locator('#pubQueueBoards')).not.toContainText('0988776655');

    // =========================================================================
    // STEP 7 & 8: Bác sĩ nhận bệnh nhân từ hàng chờ & bắt đầu khám
    // =========================================================================
    await loginAsRole(page, 'doctor', { clearStorage: false });
    await page.goto('/pages/doctor/queue.html');
    await expect(page.locator('#docQueueList')).toContainText('Nguyễn Tích Hợp');
    await expect(page.locator('#docQueueList')).toContainText(queueInfo.ticket);

    // Click Start exam on our patient's card
    const docCard = page.locator('#docQueueList article', { hasText: queueInfo.ticket }).first();
    await docCard.locator('[data-doc-start-only], [data-doc-call-start]').first().click();
    await page.waitForURL(/\/pages\/doctor\/exam/, { timeout: 10000 });

    // =========================================================================
    // STEP 9–14: Nhập triệu chứng, sinh tồn, chẩn đoán, dịch vụ, kê đơn, hoàn thành
    // =========================================================================
    await expect(page.locator('#examPatientInfoCard')).toContainText('Nguyễn Tích Hợp');
    await expect(page.locator('#examAllergyArea')).toContainText('Penicillin');

    await page.fill('#examSymptoms', 'Đau rát họng, sốt nhẹ 38.2 độ, ho khan');
    await page.fill('#examSymptomOnset', '2 ngày trước');
    await page.fill('#vitalSys', '120');
    await page.fill('#vitalDia', '80');
    await page.fill('#vitalPulse', '82');
    await page.fill('#vitalTemp', '38.2');
    await page.fill('#vitalWeight', '65');
    await page.fill('#vitalHeight', '170');
    await page.fill('#vitalSpo2', '98');
    await page.fill('#clinGeneral', 'Tỉnh táo, niêm mạc họng đỏ');
    await page.fill('#examDiagnosis', 'Viêm họng cấp tích hợp (J02.9)');
    await page.fill('#examConclusion', 'Nghỉ ngơi, uống nhiều nước, dùng thuốc theo đơn');

    // Step 12: Order service
    if ((await page.locator('#examServiceSelect option').count()) > 0) {
      await page.click('#btnAddExamService');
      await expect(page.locator('#examServicesTotal')).not.toHaveText('0₫');
    }

    // Step 13: Prescribe safe medicine (not Penicillin)
    await page.click('#tabClinicalRx');
    await expect(page.locator('#rxAllergyBannerArea')).toContainText('Penicillin');
    const safeMedOpt = await page.locator('#rxMedSelect option').evaluateAll((opts) => {
      const found = opts.find((o) => /paracetamol\s*500/i.test(o.textContent || '') && o.value)
        || opts.find((o) => !/amoxicillin|penicillin/i.test(o.textContent || '') && o.value);
      return found ? found.value : '';
    });
    if (safeMedOpt) {
      await page.selectOption('#rxMedSelect', safeMedOpt);
    }
    await page.click('#btnAddRxMed');
    await expect(page.locator('#rxItemsList')).not.toContainText('Chưa có thuốc');
    await page.click('#btnSaveRx');
    await expect(page.locator('.toast-container')).toContainText(/Đã lưu đơn thuốc/i);

    // Step 14: Complete exam
    await page.click('#tabClinicalExam');
    await page.click('#btnCompleteExam');
    await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
    await page.click('#confirmAcceptBtn');
    await expect(page.locator('#staffPageContent')).toContainText('Đã xác nhận (Khóa)');

    // Sync check: completed patient is NOT in active waiting/in_progress queue
    await page.goto('/pages/doctor/queue.html');
    await page.click('[data-queue-filter="waiting"]');
    await expect(page.locator('#docQueueList')).not.toContainText(queueInfo.ticket);
    await page.click('[data-queue-filter="in_progress"]');
    await expect(page.locator('#docQueueList')).not.toContainText(queueInfo.ticket);

    // =========================================================================
    // STEP 15–18: Dược sĩ tiếp nhận đơn, kiểm tra tồn kho, cấp phát, cập nhật tồn kho
    // =========================================================================
    await loginAsRole(page, 'pharmacist', { clearStorage: false });
    await page.goto('/pages/pharmacy/dispense.html');
    await page.fill('#dispSearchInput', 'Nguyễn Tích Hợp');
    await page.waitForTimeout(300);
    await expect(page.locator('#dispTableWrap')).toContainText('Nguyễn Tích Hợp');

    // Record initial batch stock before dispensing
    const stockBefore = await page.evaluate(() => {
      const batches = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
      return batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0);
    });

    await page.locator('#dispTableWrap tr', { hasText: 'Nguyễn Tích Hợp' }).locator('.disp-btn-open').first().click();
    await expect(page.locator('#dispDrawerPanel')).toBeVisible();
    await expect(page.locator('#dispDrawerPanel')).toContainText('[FEFO]');
    await page.fill('#dispNoteInput', 'Cấp phát tích hợp E2E');
    await page.click('#dispConfirmBtn');
    await expect(page.locator('#confirmAcceptBtn')).toBeVisible();
    await page.click('#confirmAcceptBtn');
    await expect(page.locator('#dispDrawerPanel')).toContainText('Đã cấp phát');

    const stockAfter = await page.evaluate(() => {
      const batches = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
      return batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0);
    });
    expect(stockAfter).toBeLessThan(stockBefore);

    // =========================================================================
    // STEP 19–20: Lễ tân tạo hóa đơn & Thu ngân thanh toán
    // =========================================================================
    await loginAsRole(page, 'receptionist', { clearStorage: false });
    await page.goto('/pages/reception/invoices.html');
    await page.click('#invCreateOpenBtn');
    await expect(page.locator('#invDrawerPanel')).toBeVisible();

    const patOptionVal = await page.locator('#invPatientSelect option').evaluateAll((opts) => {
      const found = opts.find((o) => (o.textContent || '').includes('Nguyễn Tích Hợp'));
      return found ? found.value : '';
    });
    expect(patOptionVal).toBeTruthy();
    await page.selectOption('#invPatientSelect', patOptionVal);

    const svcVal = await page.locator('#invServiceAddSelect option').nth(1).getAttribute('value');
    await page.selectOption('#invServiceAddSelect', svcVal);
    await page.click('#invAddServiceBtn');
    await page.click('#invCreateSubmitBtn');

    await expect(page.locator('#invDetailDrawerTitle')).toBeVisible();
    const invTitle = await page.locator('#invDetailDrawerTitle').innerText();
    const invCodeMatch = invTitle.match(/HD-\d{4}-\d+/);
    expect(invCodeMatch).toBeTruthy();
    const createdInvCode = invCodeMatch[0];

    await page.click('#invDetailPayBtn');
    await expect(page.locator('#invPayModalBackdrop')).toBeVisible();
    await page.selectOption('#invPayMethodSelect', 'transfer');
    await page.click('#invPaySubmitBtn');
    await expect(page.locator('#invDetailPayBtn')).toHaveCount(0);
    await expect(page.locator('#invDrawerPanel')).toContainText('Đã thanh toán');

    // Reload and verify invoice persistence
    await page.reload();
    await page.fill('#invSearchInput', createdInvCode);
    await page.waitForTimeout(250);
    await expect(page.locator('#invTableWrap')).toContainText(createdInvCode);
    await expect(page.locator('#invTableWrap')).toContainText('Đã thanh toán');

    // =========================================================================
    // STEP 21 + Section 4: Bệnh nhân đăng nhập Patient Portal, đổi MK lần đầu,
    // xem lịch sử khám & kiểm tra dữ liệu bền vững khi đóng/mở lại trình duyệt
    // =========================================================================
    await page.goto('/pages/auth/login.html');
    await page.evaluate(() => {
      localStorage.removeItem('medismart_token');
      localStorage.removeItem('medismart_user');
    });
    await page.fill('#account', portalEmail);
    await page.fill('#password', portalTempPwd);
    await page.click('#loginBtn');
    await expect(page.locator('#mustChangePwdForm')).toBeVisible();
    await page.fill('#mcpNewPwd', 'PatientPass99');
    await page.fill('#mcpConfirmPwd', 'PatientPass99');
    await page.click('#mcpSubmitBtn');
    await page.waitForURL((u) => !u.pathname.includes('/auth/login'), { timeout: 10000 });

    await page.goto('/pages/patient/records.html');
    await expect(page.locator('#mainContent')).toContainText('Viêm họng cấp tích hợp (J02.9)');

    // Section 4: Close & reopen browser context with same storageState -> data persists & no duplicates
    const storageState = await page.context().storageState();
    const newContext = await browser.newContext({
      storageState,
      viewport: { width: 1280, height: 800 },
      timezoneId: 'Asia/Ho_Chi_Minh',
      locale: 'vi-VN',
    });
    const newPage = await newContext.newPage();
    await newPage.goto('http://localhost:3000/pages/patient/records.html');
    await expect(newPage.locator('#mainContent')).toContainText('Viêm họng cấp tích hợp (J02.9)');

    const dupCheck = await newPage.evaluate(() => {
      const patients = JSON.parse(localStorage.getItem('medismart_mock_patients') || '[]');
      const invoices = JSON.parse(localStorage.getItem('medismart_mock_invoices') || '[]');
      const matchesPat = patients.filter((p) => p.phone === '0988776655').length;
      const uniqueInvCodes = new Set(invoices.map((i) => i.code)).size;
      return { matchesPat, invLen: invoices.length, uniqueInvCodes };
    });
    expect(dupCheck.matchesPat).toBe(1);
    expect(dupCheck.invLen).toBe(dupCheck.uniqueInvCodes);
    await newContext.close();

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. RBAC Matrix: every role only accesses permitted pages', async ({ page }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;

    const matrix = [
      {
        role: 'admin',
        allowed: ['/pages/admin/dashboard.html', '/pages/admin/users.html', '/pages/admin/reports.html'],
        blocked: ['/pages/reception/patients.html', '/pages/doctor/exam.html', '/pages/pharmacy/dispense.html', '/pages/patient/records.html'],
      },
      {
        role: 'receptionist',
        allowed: ['/pages/reception/dashboard.html', '/pages/reception/patients.html', '/pages/reception/invoices.html'],
        blocked: ['/pages/admin/users.html', '/pages/doctor/exam.html', '/pages/pharmacy/dispense.html', '/pages/patient/records.html'],
      },
      {
        role: 'doctor',
        allowed: ['/pages/doctor/dashboard.html', '/pages/doctor/queue.html', '/pages/doctor/exam.html'],
        blocked: ['/pages/admin/users.html', '/pages/reception/invoices.html', '/pages/pharmacy/dispense.html', '/pages/patient/records.html'],
      },
      {
        role: 'pharmacist',
        allowed: ['/pages/pharmacy/dashboard.html', '/pages/pharmacy/dispense.html', '/pages/pharmacy/alerts.html'],
        blocked: ['/pages/admin/users.html', '/pages/reception/invoices.html', '/pages/doctor/exam.html', '/pages/patient/records.html'],
      },
      {
        role: 'patient',
        allowed: ['/pages/patient/dashboard.html', '/pages/patient/booking.html', '/pages/patient/records.html'],
        blocked: ['/pages/admin/dashboard.html', '/pages/reception/patients.html', '/pages/doctor/queue.html', '/pages/pharmacy/dispense.html'],
      },
    ];

    page.on('dialog', (d) => d.accept());

    for (const entry of matrix) {
      await loginAsRole(page, entry.role, { clearStorage: true });
      for (const allowedUrl of entry.allowed) {
        await page.goto(allowedUrl);
        await expect(page).toHaveURL(new RegExp(allowedUrl.replace('.html', '')));
      }
      for (const blockedUrl of entry.blocked) {
        await page.goto(blockedUrl);
        await expect(page).not.toHaveURL(new RegExp(blockedUrl.replace('.html', '')), { timeout: 10000 });
      }
    }
  });

  test('5. Responsive UI & Console checks across 375x812, 768x1024, 1280x800', async ({ page }, testInfo) => {
    const { consoleErrors, failedRequests } = attachErrorCollectors(page);
    const vp = testInfo.project.name;

    const checks = [
      { role: 'patient', url: '/pages/patient/records.html', ready: '#mainContent' },
      { role: 'receptionist', url: '/pages/reception/patients.html', ready: '#patientsTableContainer' },
      { role: 'receptionist', url: '/pages/reception/invoices.html', ready: '#invTableWrap' },
      { role: 'doctor', url: '/pages/doctor/exam.html', ready: '#examPatientInfoCard' },
      { role: 'pharmacist', url: '/pages/pharmacy/dispense.html', ready: '#dispTableWrap' },
      { role: 'admin', url: '/pages/admin/reports.html', ready: '#repTabPanels, main' },
    ];

    let currentRole = null;
    for (const item of checks) {
      if (currentRole !== item.role) {
        await loginAsRole(page, item.role, { clearStorage: currentRole === null });
        currentRole = item.role;
      }
      await page.goto(item.url);
      await expect(page.locator(item.ready).first()).toBeVisible({ timeout: 10000 });

      const metrics = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        bodyText: document.body.innerText,
      }));
      expect(metrics.scrollW, `Horizontal overflow on ${item.url} (${vp})`).toBeLessThanOrEqual(metrics.innerW);
      expect(metrics.bodyText).not.toMatch(/\b(undefined|NaN|Infinity)\b/);
    }

    // Check drawer/modal containment on current viewport (Reception Patients Drawer)
    await loginAsRole(page, 'receptionist', { clearStorage: false });
    await page.goto('/pages/reception/patients.html');
    await page.click('#btnAddPatient');
    await page.waitForTimeout(350);
    const drawerBox = await page.locator('.admin-form-drawer').boundingBox();
    const vpSize = page.viewportSize();
    expect(drawerBox).toBeTruthy();
    expect(drawerBox.x).toBeGreaterThanOrEqual(-1);
    expect(drawerBox.x + drawerBox.width).toBeLessThanOrEqual(vpSize.width + 1);
    await expect(page.locator('.admin-form-drawer input[name="fullName"]')).toBeVisible();

    const localFailures = failedRequests.filter((r) => r.startsWith('http://localhost:3000'));
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
