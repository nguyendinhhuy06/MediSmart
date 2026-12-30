/**
 * MediSmart - Receptionist Queue Dispatch Controller (ES Module)
 * Nối BE thật: GET /api/queues/today, POST /api/queues, PATCH /api/queues/:id/status, PATCH /api/queues/:id/number.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { renderQueueTicketBadge } from '../components/queue-ticket-badge.js';
import { promptReason } from '../components/reason-dialog.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';
import { toVnDateStr } from '../utils/reports.js';

const PRIORITY_VALUE_MAP = {
    normal: 0,
    child: 5,
    pregnant: 7,
    elderly: 8
};

/** Chuyển giá trị ưu tiên số thành nhãn mô tả nhóm đối tượng ưu tiên. */
function getPriorityLabel(priority) {
    const p = Number(priority || 0);
    if (p >= 8) return 'Ưu tiên: Người cao tuổi';
    if (p >= 7) return 'Ưu tiên: Thai phụ';
    if (p >= 5) return 'Ưu tiên: Trẻ nhỏ';
    if (p > 0) return `Ưu tiên (${p})`;
    return '';
}

const ACTION_TO_STATUS = {
    call: 'called',
    start: 'in_progress',
    done: 'done',
    skip: 'skipped',
    requeue: 'waiting'
};

const state = {
    todayStr: toVnDateStr(),
    confirmedToday: [],
    tickets: [],
    doctors: [],
    patients: [],
    doctorFilter: 'all',
    activeDrawer: null
};

/** Đóng drawer check-in đang mở và gỡ sự kiện bàn phím. */
function closeDrawer() {
    if (!state.activeDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDrawer = null;
}

/** Tải đồng thời danh sách lịch đã xác nhận hôm nay, hàng chờ hiện tại, bác sĩ và bệnh nhân. */
async function loadQueueData() {
    try {
        const qParams = new URLSearchParams({ date: state.todayStr });
        if (state.doctorFilter && state.doctorFilter !== 'all') {
            qParams.set('doctorId', state.doctorFilter);
        }

        const [apptRes, queueRes, docRes, patRes] = await Promise.all([
            api.get(`/appointments?date=${encodeURIComponent(state.todayStr)}&status=confirmed`),
            api.get(`/queues/today?${qParams.toString()}`),
            api.get('/doctors'),
            api.get('/patients?limit=200')
        ]);

        state.doctors = (docRes?.data || []).map((d) => ({
            ...d,
            name: d.displayName || d.fullName || d.name || '',
            specialty: d.specialtyName || d.specialty || ''
        }));
        state.patients = (patRes?.data || []).map((p) => ({
            ...p,
            code: p.patientCode || p.code || ''
        }));
        state.confirmedToday = (apptRes?.data || []).map((a) => ({
            ...a,
            code: a.code || a.appointmentCode || '',
            time: a.slotStart || a.time || '',
            specialty: a.specialtyName || a.specialty || ''
        }));
        state.tickets = queueRes?.data || [];

        const docSel = document.getElementById('recQueueDoctorFilter');
        if (docSel && docSel.options.length <= 1) {
            docSel.innerHTML = [
                '<option value="all">Tất cả bác sĩ</option>',
                ...state.doctors.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.specialty || 'Phòng khám')})</option>`)
            ].join('');
            docSel.value = state.doctorFilter;
        }

        renderContent();
    } catch (err) {
        Toast.error(err?.message || 'Không thể tải hàng chờ.');
    }
}

/** Render danh sách lịch hẹn chờ check-in và danh sách vé đang trong hàng chờ theo bác sĩ. */
function renderContent() {
    const checkinEl = document.getElementById('recCheckinList');
    const queueEl = document.getElementById('recQueueList');

    if (checkinEl) {
        if (!state.confirmedToday.length) {
            checkinEl.innerHTML = `<p style="font-size: 13px; color: var(--text-secondary);">Không còn lịch đã xác nhận nào chờ check-in hôm nay.</p>`;
        } else {
            checkinEl.innerHTML = state.confirmedToday.map((a) => `
                <div style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3); background: var(--surface); display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); flex-wrap: wrap;">
                    <div>
                        <strong>${escapeHtml(a.code)} – ${escapeHtml(a.patientName)}</strong>
                        <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(a.time)} • ${escapeHtml(a.doctorName)} (${escapeHtml(a.specialty)})</div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-open-checkin="${a.id}">Check-in &amp; Cấp số</button>
                </div>
            `).join('');
        }
    }

    if (queueEl) {
        if (!state.tickets.length) {
            queueEl.innerHTML = `<div class="admin-placeholder-card"><p>Chưa có bệnh nhân nào trong hàng chờ hôm nay.</p></div>`;
        } else {
            queueEl.innerHTML = state.tickets.map((t) => {
                const isWaiting = t.status === 'waiting';
                const isCalled = t.status === 'called';
                const isInProg = t.status === 'in_progress';
                const isSkipped = t.status === 'skipped';
                const prioLabel = getPriorityLabel(t.priority);
                const sameDocWaiting = state.tickets.filter(
                    (x) => Number(x.doctorId) === Number(t.doctorId) && x.status === 'waiting'
                );
                const waitIdx = sameDocWaiting.findIndex((x) => Number(x.id) === Number(t.id));
                const pat = state.patients.find((p) => Number(p.id) === Number(t.patientId));
                const hasAllergies = Number(pat?.allergyCount || 0) > 0;

                return `
                    <article class="admin-mobile-card" style="display: flex; flex-direction: column; gap: var(--space-2);">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                            <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                                ${renderQueueTicketBadge(t.ticketCode || `#${t.ticketNumber}`, t.status)}
                                ${prioLabel ? `<span class="badge badge-warning">${escapeHtml(prioLabel)}</span>` : ''}
                                ${hasAllergies ? `<span class="badge badge-danger">Có dị ứng</span>` : ''}
                                ${!t.appointmentId ? `<span class="badge badge-info">Khách trực tiếp</span>` : ''}
                            </div>
                            <span style="font-size: 12px; color: var(--text-secondary);">STT: <strong>#${t.ticketNumber}</strong></span>
                        </div>
                        <div style="font-size: 14px;">
                            <strong>${escapeHtml(t.patientName || '')}</strong>${t.appointmentCode ? ` (${escapeHtml(t.appointmentCode)})` : ''}
                            <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(t.doctorName || '')} • ${escapeHtml(t.specialtyName || '')}</div>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;">
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-q-action="call" data-q-id="${t.id}">Gọi số</button>` : ''}
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-secondary btn-sm" style="min-height: 44px;" data-q-action="start" data-q-id="${t.id}">Vào khám</button>` : ''}
                            ${isInProg ? `<button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-q-action="done" data-q-id="${t.id}">Hoàn thành</button>` : ''}
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-danger btn-sm" style="min-height: 44px;" data-q-action="skip" data-q-id="${t.id}">Bỏ lượt</button>` : ''}
                            ${isSkipped ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-action="requeue" data-q-id="${t.id}">Đưa lại vào hàng</button>` : ''}
                            ${isWaiting && waitIdx > 0 ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-move="up" data-q-id="${t.id}">Lên</button>` : ''}
                            ${isWaiting && waitIdx >= 0 && waitIdx < sameDocWaiting.length - 1 ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-move="down" data-q-id="${t.id}">Xuống</button>` : ''}
                        </div>
                    </article>
                `;
            }).join('');
        }
    }
}

/**
 * Mở drawer check-in cho lịch hẹn đã xác nhận: hiển thị cảnh báo dị ứng/bệnh nền và chọn nhóm ưu tiên.
 * @param {Object} appt - Thông tin lịch hẹn cần check-in.
 */
async function openCheckInDrawer(appt) {
    closeDrawer();
    let patient = state.patients.find((p) => Number(p.id) === Number(appt.patientId));
    try {
        const res = await api.get(`/patients/${appt.patientId}`);
        if (res?.data) patient = res.data;
    } catch {}

    const bannerAllergies = (patient?.allergies || []).map((a) => ({
        name: a.allergen || a.name,
        severity: a.severity || 'moderate'
    }));
    const bannerConditions = (patient?.conditions || []).map((c) => ({
        name: c.conditionName || c.name
    }));

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.className = 'admin-form-drawer show';
    drawer.id = 'recCheckinDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');

    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h2 class="admin-drawer-title">Check-in &amp; Cấp số thứ tự</h2>
                <p class="admin-drawer-subtitle">${escapeHtml(appt.code)} • ${escapeHtml(appt.doctorName)}</p>
            </div>
            <button type="button" class="modal-close" id="checkinDrawerCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="admin-drawer-body">
            <div style="margin-bottom: var(--space-4);">
                ${buildAllergyBannerHtml({ allergies: bannerAllergies, chronicDiseases: bannerConditions })}
            </div>
            <div style="background: var(--bg); border: 1px solid var(--border-light); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-4); font-size: 14px;">
                <div><strong>Bệnh nhân:</strong> ${escapeHtml(patient?.fullName || appt.patientName)} (${escapeHtml(patient?.patientCode || patient?.code || `BN-${appt.patientId}`)})</div>
                <div><strong>Số điện thoại:</strong> ${escapeHtml(patient?.phone || '—')}</div>
                <div><strong>Giờ hẹn:</strong> ${escapeHtml(appt.time)} • ${escapeHtml(appt.specialty || 'Phòng khám')}</div>
            </div>
            <div class="form-group">
                <label for="checkinPrioritySelect" class="form-label">Nhóm ưu tiên (tùy chọn)</label>
                <select id="checkinPrioritySelect" class="form-select">
                    <option value="normal">Thường (0)</option>
                    <option value="child">Ưu tiên: Trẻ nhỏ (5)</option>
                    <option value="pregnant">Ưu tiên: Thai phụ (7)</option>
                    <option value="elderly">Ưu tiên: Người cao tuổi (8)</option>
                </select>
            </div>
        </div>
        <div class="admin-drawer-footer">
            <button type="button" class="btn btn-outline" id="checkinDrawerCancelBtn">Hủy</button>
            <button type="button" class="btn btn-primary" id="checkinConfirmBtn">Xác nhận Check-in</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => { if (e.key === 'Escape') closeDrawer(); };
    document.addEventListener('keydown', onKeyDown);
    state.activeDrawer = { backdrop, drawer, onKeyDown };
    backdrop.addEventListener('click', closeDrawer);
    document.getElementById('checkinDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    document.getElementById('checkinDrawerCancelBtn')?.addEventListener('click', closeDrawer);
    // Gửi POST /api/queues để check-in lịch hẹn và cấp số thứ tự
    document.getElementById('checkinConfirmBtn')?.addEventListener('click', async () => {
        try {
            const rawPrio = document.getElementById('checkinPrioritySelect')?.value || 'normal';
            const priority = PRIORITY_VALUE_MAP[rawPrio] ?? 0;
            const res = await api.post('/queues', { appointmentId: appt.id, priority });
            Toast.success(res?.message || 'Đã cấp số thứ tự.');
            closeDrawer();
            await loadQueueData();
        } catch (err) {
            Toast.error(err?.message || 'Không thể check-in.');
        }
    });
}

/**
 * Cập nhật trạng thái vé hàng chờ (gọi số, vào khám, hoàn thành, bỏ lượt, đưa lại vào hàng).
 * @param {number} id - ID vé hàng chờ.
 * @param {'call'|'start'|'done'|'skip'|'requeue'} action - Hành động điều phối.
 */
async function handleQueueAction(id, action) {
    const status = ACTION_TO_STATUS[action];
    if (!status) return;
    let reason = null;
    if (action === 'skip') {
        reason = await promptReason({
            title: 'Bỏ lượt bệnh nhân',
            message: 'Nhập lý do bỏ lượt:',
            placeholder: 'Ví dụ: Đã gọi nhiều lần không có mặt / Bệnh nhân xin dời lượt...',
            confirmText: 'Xác nhận bỏ lượt'
        });
        if (!reason) return;
    } else if (action === 'requeue') {
        reason = 'Đưa lại vào hàng chờ';
    }

    try {
        await api.patch(`/queues/${id}/status`, { status, ...(reason ? { reason } : {}) });
        Toast.success('Đã cập nhật trạng thái hàng chờ.');
        await loadQueueData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể cập nhật hàng chờ.');
    }
}

/**
 * Đổi thứ tự ưu tiên lên/xuống giữa hai vé đang chờ của cùng bác sĩ (yêu cầu nhập lý do).
 * @param {number} ticketId - ID vé cần di chuyển.
 * @param {'up'|'down'} direction - Hướng đổi vị trí.
 */
async function handleReorder(ticketId, direction) {
    const target = state.tickets.find((t) => Number(t.id) === Number(ticketId));
    if (!target) return;
    const sameDocWaiting = state.tickets.filter(
        (t) => Number(t.doctorId) === Number(target.doctorId) && t.status === 'waiting'
    );
    const idx = sameDocWaiting.findIndex((t) => Number(t.id) === Number(ticketId));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sameDocWaiting.length) return;
    const neighbor = sameDocWaiting[swapIdx];

    const reason = await promptReason({
        title: 'Lý do đổi thứ tự hàng chờ',
        message: `Đổi số #${target.ticketNumber} với số #${neighbor.ticketNumber} (${direction === 'up' ? 'lên trước' : 'xuống sau'}) bắt buộc ghi nhận lý do:`,
        placeholder: 'Ví dụ: Ưu tiên ca cấp cứu / người cao tuổi...',
        confirmText: 'Lưu thứ tự'
    });
    if (!reason) return;

    try {
        await api.patch(`/queues/${target.id}/number`, {
            ticketNumber: Number(neighbor.ticketNumber),
            swap: true,
            reason
        });
        Toast.success('Đã cập nhật thứ tự hàng chờ.');
        await loadQueueData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể đổi thứ tự.');
    }
}

/** Khởi tạo trang Điều phối Hàng chờ Khám bệnh cho Lễ tân / Admin. */
async function initReceptionQueuePage() {
    if (!(await initStaffShell({ allowedRoles: ['receptionist', 'admin'], activePage: 'queue' }))) return;

    const root = document.getElementById('staffPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Điều phối Hàng chờ Khám bệnh</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Check-in lịch hẹn hôm nay, cấp số thứ tự và điều phối gọi số theo bác sĩ.</p>
            </div>
            <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                <a href="../public/queue-display.html" target="_blank" rel="noopener" class="btn btn-outline">Mở màn hình TV công khai</a>
                <button type="button" class="btn btn-primary" id="btnRefreshQueue">Làm mới</button>
            </div>
        </div>

        <section class="audit-filter-card" aria-label="Check-in lịch hẹn hôm nay">
            <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-3);">Lịch hẹn Đã xác nhận hôm nay (Chờ Check-in)</h3>
            <div id="recCheckinList" style="display: flex; flex-direction: column; gap: var(--space-2);"></div>
        </section>

        <section class="audit-filter-card" aria-label="Danh sách hàng chờ">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); flex-wrap: wrap; margin-bottom: var(--space-3);">
                <h3 style="font-size: var(--font-size-base); font-weight: 600; margin: 0;">Danh sách đang chờ / đang khám</h3>
                <div class="form-group" style="margin: 0; min-width: 240px;">
                    <label for="recQueueDoctorFilter" class="form-label">Lọc theo bác sĩ</label>
                    <select id="recQueueDoctorFilter" class="form-select"><option value="all">Tất cả bác sĩ</option></select>
                </div>
            </div>
            <div id="recQueueList" style="display: flex; flex-direction: column; gap: var(--space-3);"></div>
        </section>
    `;

    document.getElementById('btnRefreshQueue')?.addEventListener('click', loadQueueData);
    document.getElementById('recQueueDoctorFilter')?.addEventListener('change', (e) => {
        state.doctorFilter = e.target.value;
        loadQueueData();
    });

    root.addEventListener('click', (e) => {
        const checkinBtn = e.target.closest('[data-open-checkin]');
        if (checkinBtn) {
            const appt = state.confirmedToday.find((a) => Number(a.id) === Number(checkinBtn.dataset.openCheckin));
            if (appt) openCheckInDrawer(appt);
            return;
        }
        const actBtn = e.target.closest('[data-q-action]');
        if (actBtn) {
            return handleQueueAction(Number(actBtn.dataset.qId), actBtn.dataset.qAction);
        }
        const moveBtn = e.target.closest('[data-q-move]');
        if (moveBtn) {
            return handleReorder(Number(moveBtn.dataset.qId), moveBtn.dataset.qMove);
        }
    });

    await loadQueueData();
}

// Tự động khởi tạo trang khi DOM sẵn sàng
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReceptionQueuePage);
}
