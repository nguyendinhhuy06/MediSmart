/**
 * MediSmart - Receptionist Queue Dispatch Controller (ES Module)
 * Vai trò: receptionist (Lễ tân / Thu ngân)
 * - Check-in từ lịch confirmed hôm nay -> AllergyBanner + rà soát -> cấp số A001...
 * - Điều phối hàng chờ theo bác sĩ: Gọi số (call), Bắt đầu (start), Hoàn thành (done), Bỏ lượt (skip), Đưa lại vào hàng (requeue)
 * - Đổi thứ tự (Lên / Xuống) bắt buộc ReasonDialog + ghi audit trước/sau
 * - Gắn nhãn ưu tiên [S] (Người cao tuổi / Thai phụ / Trẻ nhỏ)
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { renderQueueTicketBadge } from '../components/queue-ticket-badge.js';
import { promptReason } from '../components/reason-dialog.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';
import { toVnDateStr } from '../utils/reports.js';

const state = {
    todayStr: toVnDateStr(),
    confirmedToday: [],
    tickets: [],
    doctors: [],
    patients: [],
    doctorFilter: 'all',
    activeDrawer: null
};

function closeDrawer() {
    if (!state.activeDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDrawer = null;
}

async function loadQueueData() {
    try {
        const [apptRes, queueRes, docRes, patRes] = await Promise.all([
            api.get('/appointments'),
            api.get(`/queue?date=${encodeURIComponent(state.todayStr)}&doctorId=${encodeURIComponent(state.doctorFilter)}`),
            api.get('/doctors'),
            api.get('/patients?includeInactive=1')
        ]);

        state.doctors = docRes?.data || [];
        state.patients = patRes?.data || [];
        state.confirmedToday = (apptRes?.data || []).filter(
            (a) => a.date === state.todayStr && a.status === 'confirmed'
        );
        state.tickets = queueRes?.data || [];

        const docSel = document.getElementById('recQueueDoctorFilter');
        if (docSel && docSel.options.length <= 1) {
            docSel.innerHTML = [
                '<option value="all">Tất cả bác sĩ</option>',
                ...state.doctors.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.room || 'Phòng khám')})</option>`)
            ].join('');
            docSel.value = state.doctorFilter;
        }

        renderContent();
    } catch (err) {
        Toast.error(err?.message || 'Không thể tải hàng chờ.');
    }
}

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
            queueEl.innerHTML = state.tickets.map((t, idx) => {
                const isWaiting = t.status === 'waiting';
                const isCalled = t.status === 'called';
                const isInProg = t.status === 'in_progress';
                const isSkipped = t.status === 'skipped';
                return `
                    <article class="admin-mobile-card" style="display: flex; flex-direction: column; gap: var(--space-2);">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                            <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                                ${renderQueueTicketBadge(t.ticketCode, t.status)}
                                ${t.priority !== 'normal' ? `<span class="badge badge-warning">${escapeHtml(t.priorityLabel)}</span>` : ''}
                                ${t.hasAllergies ? `<span class="badge badge-danger">Có dị ứng</span>` : ''}
                            </div>
                            <span style="font-size: 12px; color: var(--text-secondary);">Đã gọi: <strong>${t.callCount || 0}/3</strong></span>
                        </div>
                        <div style="font-size: 14px;">
                            <strong>${escapeHtml(t.patientName)}</strong> (${escapeHtml(t.appointmentCode)})
                            <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(t.doctorName)} • ${escapeHtml(t.room)}</div>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;">
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-q-action="call" data-q-id="${t.id}">Gọi số</button>` : ''}
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-secondary btn-sm" style="min-height: 44px;" data-q-action="start" data-q-id="${t.id}">Vào khám</button>` : ''}
                            ${isInProg ? `<button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-q-action="done" data-q-id="${t.id}">Hoàn thành</button>` : ''}
                            ${(isWaiting || isCalled) ? `<button type="button" class="btn btn-danger btn-sm" style="min-height: 44px;" data-q-action="skip" data-q-id="${t.id}" data-q-calls="${t.callCount || 0}">Bỏ lượt</button>` : ''}
                            ${isSkipped ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-action="requeue" data-q-id="${t.id}">Đưa lại vào hàng</button>` : ''}
                            ${isWaiting && idx > 0 ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-move="up" data-q-id="${t.id}">Lên</button>` : ''}
                            ${isWaiting && idx < state.tickets.length - 1 ? `<button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-q-move="down" data-q-id="${t.id}">Xuống</button>` : ''}
                        </div>
                    </article>
                `;
            }).join('');
        }
    }
}

function openCheckInDrawer(appt) {
    closeDrawer();
    const patient = state.patients.find((p) => Number(p.id) === Number(appt.patientId));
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
                ${buildAllergyBannerHtml({ allergies: patient?.allergies || [], chronicDiseases: patient?.chronicDiseases || [] })}
            </div>
            <div style="background: var(--bg); border: 1px solid var(--border-light); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-4); font-size: 14px;">
                <div><strong>Bệnh nhân:</strong> ${escapeHtml(patient?.fullName || appt.patientName)} (${escapeHtml(patient?.code || `BN-${appt.patientId}`)})</div>
                <div><strong>Số điện thoại:</strong> ${escapeHtml(patient?.phone || '—')}</div>
                <div><strong>Giờ hẹn:</strong> ${escapeHtml(appt.time)} • ${escapeHtml(appt.room || 'Phòng khám')}</div>
            </div>
            <div class="form-group">
                <label for="checkinPrioritySelect" class="form-label">Nhóm ưu tiên (tùy chọn)</label>
                <select id="checkinPrioritySelect" class="form-select">
                    <option value="normal">Thường</option>
                    <option value="elderly">Ưu tiên: Người cao tuổi</option>
                    <option value="pregnant">Ưu tiên: Thai phụ</option>
                    <option value="child">Ưu tiên: Trẻ nhỏ</option>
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
    document.getElementById('checkinConfirmBtn')?.addEventListener('click', async () => {
        try {
            const priority = document.getElementById('checkinPrioritySelect')?.value || 'normal';
            const res = await api.post('/queue/check-in', { appointmentId: appt.id, priority });
            Toast.success(res?.message || 'Đã cấp số thứ tự.');
            closeDrawer();
            await loadQueueData();
        } catch (err) {
            Toast.error(err?.message || 'Không thể check-in.');
        }
    });
}

async function handleQueueAction(id, action, callCount = 0) {
    let reason = '';
    if (action === 'skip' && Number(callCount) < 3) {
        reason = await promptReason({
            title: 'Bỏ lượt trước 3 lần gọi',
            message: 'Nhập lý do bỏ lượt (hoặc gọi đủ 3 lần trước khi bỏ lượt):',
            placeholder: 'Ví dụ: Bệnh nhân xin dời sang cuối buổi...',
            confirmText: 'Xác nhận bỏ lượt'
        });
        if (!reason) return;
    }
    try {
        await api.patch(`/queue/${id}/status`, { action, reason });
        Toast.success('Đã cập nhật trạng thái hàng chờ.');
        await loadQueueData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể cập nhật hàng chờ.');
    }
}

async function handleReorder(ticketId, direction) {
    const target = state.tickets.find((t) => Number(t.id) === Number(ticketId));
    if (!target) return;
    const sameDoc = state.tickets.filter((t) => Number(t.doctorId) === Number(target.doctorId));
    const idx = sameDoc.findIndex((t) => Number(t.id) === Number(ticketId));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sameDoc.length) return;

    const reason = await promptReason({
        title: 'Lý do đổi thứ tự hàng chờ',
        message: `Đổi vị trí số ${target.ticketCode} (${direction === 'up' ? 'lên trước' : 'xuống sau'}) bắt buộc ghi nhận lý do:`,
        placeholder: 'Ví dụ: Ưu tiên ca cấp cứu / người cao tuổi...',
        confirmText: 'Lưu thứ tự'
    });
    if (!reason) return;

    const reordered = [...sameDoc];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    try {
        await api.patch('/queue/reorder', {
            doctorId: target.doctorId,
            date: state.todayStr,
            orderedIds: reordered.map((x) => x.id),
            reason
        });
        Toast.success('Đã cập nhật thứ tự hàng chờ.');
        await loadQueueData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể đổi thứ tự.');
    }
}

async function initReceptionQueuePage() {
    if (!initStaffShell({ allowedRoles: ['receptionist'], activePage: 'queue' })) return;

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
            return handleQueueAction(Number(actBtn.dataset.qId), actBtn.dataset.qAction, actBtn.dataset.qCalls);
        }
        const moveBtn = e.target.closest('[data-q-move]');
        if (moveBtn) {
            return handleReorder(Number(moveBtn.dataset.qId), moveBtn.dataset.qMove);
        }
    });

    await loadQueueData();
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReceptionQueuePage);
}
