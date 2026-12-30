/**
 * MediSmart - Doctor Queue Controller (ES Module)
 * Vai trò: doctor. Chỉ xem, gọi, khám, hoàn thành hoặc bỏ lượt bệnh nhân của CHÍNH bác sĩ đang đăng nhập.
 * Không cho phép bác sĩ tự ý đổi thứ tự hàng chờ.
 * Dùng chung medismart_mock_queue với Lễ tân & Màn hình công khai.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { renderQueueTicketBadge } from '../components/queue-ticket-badge.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';
import { formatAge } from '../utils/formatters.js';

let pollTimer = null;
let currentFilter = 'all';
let latestTickets = [];

/**
 * Lấy giờ phút giây hiện tại HH:mm:ss theo múi giờ Việt Nam
 */
function getVnHms() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { if (p.type !== 'literal') map[p.type] = p.value; });
    return `${map.hour}:${map.minute}:${map.second}`;
}

/**
 * Định dạng mốc thời gian ISO sang HH:mm giờ Việt Nam
 */
function formatVnHm(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch (e) {
        return '—';
    }
}

/**
 * Hiển thị khung xương tải dữ liệu (skeleton) trong lúc chờ API hàng chờ bác sĩ
 */
function renderSkeletonState() {
    const listEl = document.getElementById('docQueueList');
    if (!listEl) return;
    listEl.innerHTML = [1, 2, 3].map(() => `
        <div class="admin-mobile-card"><div class="skeleton" style="height: 84px; width: 100%;"></div></div>
    `).join('');
}

/**
 * Render các chip lọc trạng thái hàng chờ kèm số lượng lượt khám tương ứng
 */
function renderFilterTabs(tickets) {
    const filterEl = document.getElementById('docQueueFilters');
    if (!filterEl) return;

    const counts = {
        all: tickets.length,
        waiting: tickets.filter(t => t.status === 'waiting').length,
        called: tickets.filter(t => t.status === 'called').length,
        in_progress: tickets.filter(t => t.status === 'in_progress').length,
        done: tickets.filter(t => t.status === 'done').length,
        skipped: tickets.filter(t => t.status === 'skipped').length
    };

    const tabs = [
        { key: 'all', label: 'Tất cả' },
        { key: 'waiting', label: 'Đang chờ' },
        { key: 'called', label: 'Đang gọi' },
        { key: 'in_progress', label: 'Đang khám' },
        { key: 'done', label: 'Hoàn thành' },
        { key: 'skipped', label: 'Bỏ lượt' }
    ];

    filterEl.innerHTML = tabs.map(tab => `
        <button type="button"
                class="doc-filter-chip ${currentFilter === tab.key ? 'active' : ''}"
                data-queue-filter="${tab.key}"
                aria-pressed="${currentFilter === tab.key ? 'true' : 'false'}">
            <span>${escapeHtml(tab.label)}</span>
            <span>(${counts[tab.key] ?? 0})</span>
        </button>
    `).join('');
}

/**
 * Render danh sách thẻ bệnh nhân trong hàng chờ của bác sĩ với banner dị ứng và nút thao tác
 */
function renderTicketsList() {
    const listEl = document.getElementById('docQueueList');
    if (!listEl) return;

    const filtered = currentFilter === 'all'
        ? latestTickets
        : latestTickets.filter(t => t.status === currentFilter);

    if (!filtered.length) {
        listEl.innerHTML = `
            <div class="admin-placeholder-card">
                <h3>${latestTickets.length ? 'Không có lượt khám ở trạng thái này' : 'Chưa có bệnh nhân chờ'}</h3>
                <p>${latestTickets.length ? 'Thử chọn bộ lọc trạng thái khác.' : 'Danh sách hàng chờ hôm nay của bạn hiện đang trống.'}</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = filtered.map((t) => {
        const ageStr = t.dob ? formatAge(t.dob) : '—';
        const genderStr = t.gender || '—';
        const checkInStr = formatVnHm(t.checkedInAt);
        const waitStr = `${Number(t.waitMinutes || 0)} phút`;
        const showBanner = t.hasAllergies || (Array.isArray(t.chronicDiseases) && t.chronicDiseases.length > 0);

        return `
            <article class="admin-mobile-card ${t.isLongWait ? 'doc-queue-card--longwait' : ''}" data-ticket-id="${t.id}" style="display: flex; flex-direction: column; gap: var(--space-2);">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        ${renderQueueTicketBadge(t.ticketCode, t.status)}
                        ${t.priority !== 'normal' ? `<span class="badge badge-warning">Ưu tiên: ${escapeHtml(t.priorityLabel)}</span>` : ''}
                        ${t.isLongWait ? `<span class="badge badge-danger">Chờ quá lâu (${escapeHtml(waitStr)})</span>` : ''}
                    </div>
                    <span style="font-size: 12px; color: var(--text-secondary);">Đã gọi: <strong>${t.callCount || 0}/3</strong></span>
                </div>

                <div style="font-size: 14px;">
                    <strong>${escapeHtml(t.patientName)}</strong>
                    <span class="badge badge-neutral" style="margin-left: 6px;">${escapeHtml(t.patientCode || 'BN')}</span>
                </div>

                <div class="doc-queue-meta-grid">
                    <span>Tuổi: <strong>${escapeHtml(ageStr)}</strong></span>
                    <span>Giới tính: <strong>${escapeHtml(genderStr)}</strong></span>
                    <span>Check-in: <strong>${escapeHtml(checkInStr)}</strong></span>
                    <span>Thời gian chờ: <strong>${escapeHtml(waitStr)}</strong></span>
                </div>

                <div style="font-size: 13px; color: var(--text-secondary);">
                    Lý do khám: <strong>${escapeHtml(t.reason)}</strong>
                </div>

                ${showBanner ? buildAllergyBannerHtml({ allergies: t.allergies, chronicDiseases: t.chronicDiseases, compact: true }) : ''}

                ${t.status === 'skipped' && t.skipReason ? `
                    <div style="font-size: 12px; color: var(--danger);">
                        Lý do bỏ lượt: <strong>${escapeHtml(t.skipReason)}</strong>
                    </div>
                ` : ''}

                <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;">
                    ${t.status === 'waiting' ? `
                        <button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-doc-call-start="${t.id}" data-appt-id="${t.appointmentId}">Gọi vào khám</button>
                        <button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-doc-call-only="${t.id}">Gọi loa (${t.callCount || 0}/3)</button>
                        <button type="button" class="btn btn-danger btn-sm" style="min-height: 44px;" data-doc-skip="${t.id}" data-calls="${t.callCount || 0}">Bỏ lượt</button>
                    ` : ''}
                    ${t.status === 'called' ? `
                        <button type="button" class="btn btn-primary btn-sm" style="min-height: 44px;" data-doc-start-only="${t.id}" data-appt-id="${t.appointmentId}">Bắt đầu khám</button>
                        <button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-doc-call-only="${t.id}">Gọi lại (${t.callCount || 0}/3)</button>
                        <button type="button" class="btn btn-danger btn-sm" style="min-height: 44px;" data-doc-skip="${t.id}" data-calls="${t.callCount || 0}">Bỏ lượt</button>
                    ` : ''}
                    ${t.status === 'in_progress' ? `
                        <a href="${t.appointmentId ? `exam.html?appointmentId=${t.appointmentId}` : `exam.html?patientId=${t.patientId}`}" class="btn btn-primary btn-sm" style="min-height: 44px; display: inline-flex; align-items: center;">Tiếp tục khám</a>
                        <button type="button" class="btn btn-outline btn-sm" style="min-height: 44px;" data-doc-done="${t.id}" data-code="${escapeHtml(t.ticketCode)}">Đánh dấu hoàn thành</button>
                    ` : ''}
                    <a href="history.html?patientId=${t.patientId}" class="btn btn-outline btn-sm" style="min-height: 44px; display: inline-flex; align-items: center;">Lịch sử</a>
                </div>
            </article>
        `;
    }).join('');
}

/**
 * Gọi API GET /api/doctor/queue để tải và cập nhật hàng chờ khám hôm nay của bác sĩ
 */
async function loadDoctorQueue(showLoader = false) {
    const listEl = document.getElementById('docQueueList');
    const summaryEl = document.getElementById('docQueueSummary');
    const updatedEl = document.getElementById('docQueueUpdatedAt');
    const callNextBtn = document.getElementById('docCallNextBtn');
    if (showLoader) renderSkeletonState();

    try {
        const res = await api.get('/doctor/queue');
        const rawTickets = Array.isArray(res?.data) ? res.data : (res?.data?.tickets || []);
        latestTickets = rawTickets.map((t) => ({
            ...t,
            ticketCode: t.ticketCode || `#${t.ticketNumber}`,
            priorityLabel: Number(t.priority || 0) > 0 ? `Mức ${t.priority}` : '',
            priority: Number(t.priority || 0) > 0 ? 'priority' : 'normal',
            reason: t.appointmentReason || t.reason || (t.appointmentId ? 'Khám theo hẹn' : 'Khám trực tiếp'),
            waitMinutes: t.checkedInAt ? Math.max(0, Math.round((Date.now() - new Date(t.checkedInAt).getTime()) / 60000)) : 0
        }));

        const summary = res?.meta?.summary || {};
        const waitingCount = Number(summary.waiting ?? latestTickets.filter(t => t.status === 'waiting' || t.status === 'called').length);
        const inProgressCount = Number(summary.inProgress ?? latestTickets.filter(t => t.status === 'in_progress').length);
        const doneCount = Number(summary.done ?? latestTickets.filter(t => t.status === 'done').length);

        if (updatedEl) updatedEl.textContent = `Cập nhật lúc ${getVnHms()}`;
        if (summaryEl) {
            summaryEl.innerHTML = `
                <div class="report-kpi-card"><div class="report-kpi-card__label">Đang chờ / Gọi</div><div class="report-kpi-card__value">${waitingCount}</div></div>
                <div class="report-kpi-card"><div class="report-kpi-card__label">Đang khám</div><div class="report-kpi-card__value" style="color: var(--primary);">${inProgressCount}</div></div>
                <div class="report-kpi-card"><div class="report-kpi-card__label">Hoàn thành</div><div class="report-kpi-card__value" style="color: var(--success);">${doneCount}</div></div>
            `;
        }

        const nextWaiting = latestTickets.find(t => t.status === 'waiting' || t.status === 'called');
        if (callNextBtn) {
            callNextBtn.disabled = !nextWaiting;
            callNextBtn.setAttribute('data-next-id', nextWaiting ? String(nextWaiting.id) : '');
            callNextBtn.setAttribute('data-next-appt', nextWaiting ? String(nextWaiting.appointmentId) : '');
        }

        renderFilterTabs(latestTickets);
        renderTicketsList();
    } catch (err) {
        if (listEl) {
            listEl.innerHTML = `
                <div class="admin-placeholder-card" role="alert">
                    <p>${escapeHtml(err?.message || 'Không thể tải hàng chờ bác sĩ.')}</p>
                    <button type="button" class="btn btn-primary btn-sm" id="docQueueRetryBtn">Thử lại</button>
                </div>
            `;
            document.getElementById('docQueueRetryBtn')?.addEventListener('click', () => loadDoctorQueue(true));
        }
    }
}

/**
 * Chuyển trạng thái vé sang in_progress và điều hướng bác sĩ vào màn hình khám bệnh
 */
async function handleCallAndStart(ticketId, apptId) {
    try {
        await api.patch(`/queues/${ticketId}/status`, { status: 'in_progress' });
        const found = latestTickets.find((t) => Number(t.id) === Number(ticketId));
        if (apptId) {
            window.location.href = `exam.html?appointmentId=${encodeURIComponent(apptId)}`;
        } else if (found?.patientId) {
            window.location.href = `exam.html?patientId=${encodeURIComponent(found.patientId)}`;
        } else {
            Toast.success('Đã bắt đầu khám cho bệnh nhân.');
            await loadDoctorQueue(false);
        }
    } catch (err) {
        Toast.error(err?.message || 'Không thể gọi vào khám.');
    }
}

/**
 * Bắt đầu khám cho bệnh nhân đã được gọi loa (called -> in_progress) và mở màn hình khám
 */
async function handleStartOnly(ticketId, apptId) {
    try {
        await api.patch(`/queues/${ticketId}/status`, { status: 'in_progress' });
        const found = latestTickets.find((t) => Number(t.id) === Number(ticketId));
        if (apptId) {
            window.location.href = `exam.html?appointmentId=${encodeURIComponent(apptId)}`;
        } else if (found?.patientId) {
            window.location.href = `exam.html?patientId=${encodeURIComponent(found.patientId)}`;
        } else {
            Toast.success('Đã bắt đầu khám cho bệnh nhân.');
            await loadDoctorQueue(false);
        }
    } catch (err) {
        Toast.error(err?.message || 'Không thể bắt đầu khám.');
    }
}

/**
 * Gọi API cập nhật trạng thái vé sang called để phát thông báo gọi loa mời bệnh nhân
 */
async function handleCallOnly(ticketId) {
    try {
        await api.patch(`/queues/${ticketId}/status`, { status: 'called' });
        Toast.success('Đã phát thông báo gọi số.');
        await loadDoctorQueue(false);
    } catch (err) {
        Toast.error(err?.message || 'Không thể gọi số.');
    }
}

/**
 * Xác nhận và cập nhật trạng thái lượt khám sang hoàn thành (done)
 */
async function handleMarkDone(ticketId, ticketCode) {
    const ok = await confirmDialog({
        title: 'Đánh dấu hoàn thành lượt khám',
        message: `Xác nhận hoàn tất lượt khám ${ticketCode || ''}? Trạng thái sẽ đồng bộ với Lễ tân và Dashboard.`,
        confirmText: 'Hoàn thành',
        type: 'info'
    });
    if (!ok) return;
    try {
        await api.patch(`/queues/${ticketId}/status`, { status: 'done' });
        Toast.success('Đã đánh dấu hoàn thành lượt khám.');
        await loadDoctorQueue(false);
    } catch (err) {
        Toast.error(err?.message || 'Không thể đánh dấu hoàn thành.');
    }
}

/**
 * Yêu cầu nhập lý do và chuyển trạng thái lượt khám sang bỏ lượt (skipped)
 */
async function handleSkip(ticketId) {
    const reason = await promptReason({
        title: 'Bỏ lượt bệnh nhân',
        message: 'Vui lòng nhập lý do bỏ lượt:',
        placeholder: 'Ví dụ: Bệnh nhân vắng mặt khi gọi / Xin chuyển sang buổi chiều...',
        confirmText: 'Xác nhận bỏ lượt'
    });
    if (!reason) return;
    try {
        await api.patch(`/queues/${ticketId}/status`, { status: 'skipped', reason });
        Toast.success('Đã bỏ lượt bệnh nhân.');
        await loadDoctorQueue(false);
    } catch (err) {
        Toast.error(err?.message || 'Không thể bỏ lượt.');
    }
}

/**
 * Bắt đầu vòng lặp polling 7 giây tự động đồng bộ hàng chờ bác sĩ khi tab đang hiển thị
 */
function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    if (document.hidden) return;
    loadDoctorQueue(true);
    pollTimer = setInterval(() => {
        if (!document.hidden) loadDoctorQueue(false);
    }, 7000);
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!(await initStaffShell({ allowedRoles: ['doctor'], activePage: 'doctor-queue' }))) return;

    const root = document.getElementById('staffPageContent');
    if (!root) return;
    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Hàng chờ Khám bệnh của tôi</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Chỉ hiển thị bệnh nhân thuộc lịch khám của bạn hôm nay.</p>
            </div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span class="badge badge-info" id="docQueueUpdatedAt">Đang tải...</span>
                <button type="button" class="btn btn-primary btn-sm" id="docCallNextBtn" style="min-height: 44px;" disabled>Gọi bệnh nhân tiếp theo</button>
                <button type="button" class="btn btn-outline btn-sm" id="docQueueRefreshBtn" style="min-height: 44px;">Làm mới</button>
            </div>
        </div>
        <div class="report-kpi-grid" id="docQueueSummary"></div>
        <div class="doc-queue-filters" id="docQueueFilters" role="tablist" aria-label="Lọc trạng thái hàng chờ"></div>
        <div id="docQueueList" style="display: flex; flex-direction: column; gap: var(--space-3);"></div>
    `;

    document.getElementById('docQueueRefreshBtn')?.addEventListener('click', () => loadDoctorQueue(true));
    document.getElementById('docCallNextBtn')?.addEventListener('click', (e) => {
        const btn = e.currentTarget;
        const tid = Number(btn.getAttribute('data-next-id'));
        const aid = Number(btn.getAttribute('data-next-appt'));
        if (tid) handleCallAndStart(tid, aid);
    });

    root.addEventListener('click', (e) => {
        const filterBtn = e.target.closest('[data-queue-filter]');
        if (filterBtn) {
            currentFilter = filterBtn.getAttribute('data-queue-filter') || 'all';
            renderFilterTabs(latestTickets);
            renderTicketsList();
            return;
        }

        const startBtn = e.target.closest('[data-doc-call-start]');
        if (startBtn) return handleCallAndStart(Number(startBtn.dataset.docCallStart), Number(startBtn.dataset.apptId));

        const startOnlyBtn = e.target.closest('[data-doc-start-only]');
        if (startOnlyBtn) return handleStartOnly(Number(startOnlyBtn.dataset.docStartOnly), Number(startOnlyBtn.dataset.apptId));

        const callOnlyBtn = e.target.closest('[data-doc-call-only]');
        if (callOnlyBtn) return handleCallOnly(Number(callOnlyBtn.dataset.docCallOnly));

        const doneBtn = e.target.closest('[data-doc-done]');
        if (doneBtn) return handleMarkDone(Number(doneBtn.dataset.docDone), doneBtn.dataset.code);

        const skipBtn = e.target.closest('[data-doc-skip]');
        if (skipBtn) return handleSkip(Number(skipBtn.dataset.docSkip), Number(skipBtn.dataset.calls));
    });

    window.addEventListener('storage', (e) => {
        if (e.key === 'medismart_mock_queue' || e.key === 'medismart_mock_appointments') {
            loadDoctorQueue(false);
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            if (pollTimer) clearInterval(pollTimer);
        } else {
            startPolling();
        }
    });

    startPolling();
});
