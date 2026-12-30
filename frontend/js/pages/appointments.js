/**
 * MediSmart - Patient Appointments Page (ES Module)
 * Quản lý lịch hẹn, hủy/đổi lịch, theo dõi số thứ tự hàng chờ trực tiếp & thông báo
 */

import { initPatientShell, refreshPortalNotifications } from './patient-shell.js';
import { api } from '../api.js';
import { getUserDisplay } from '../auth.js';
import { refreshIcons } from '../app.js';
import { formatDate, formatDateTime, escapeHtml } from '../utils/helpers.js';
import {
    Toast,
    openModal,
    closeModal,
    renderSkeleton,
    renderEmptyState,
    renderErrorState,
    renderStatusBadge
} from '../components/portal-ui.js';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const UPCOMING_STATUSES = ['pending', 'confirmed', 'checked_in', 'in_progress'];
const HISTORY_STATUSES = ['completed', 'cancelled', 'no_show'];
const QUEUE_POLL_MS = 12000; // Polling 12 giây (trong khoảng 10–15 giây)

const state = {
    appointments: [],
    clinicSettings: {},
    activeTab: 'upcoming', // 'upcoming' | 'history'
    statusFilter: 'all',
    sortOrder: 'asc', // 'asc' | 'desc'

    // Hàng chờ
    queueData: null,
    queueAutoRefresh: true,
    queueTimerId: null,
    queueLastUpdated: '',

    // Modal hủy lịch
    cancellingAppt: null,
    submittingCancel: false
};

/**
 * Kiểm tra xem có đang bật chế độ giả lập phát triển (?dev=1) trên URL hay không
 */
function isDevEnvironment() {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('dev') === '1';
}

/**
 * Lấy ngày hiện tại YYYY-MM-DD theo múi giờ Việt Nam
 */
function getTodayVnDateStr() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

/**
 * Lấy giờ hiện tại HH:mm:ss theo múi giờ Việt Nam để hiển thị thời điểm đồng bộ hàng chờ
 */
function getCurrentVnTimeHms() {
    return new Intl.DateTimeFormat('vi-VN', {
        timeZone: VN_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).format(new Date());
}

/**
 * Chuẩn hóa chuỗi trạng thái lịch hẹn (đổi dấu gạch ngang sang gạch dưới nếu có)
 */
function normalizeStatus(status) {
    if (status === 'checked-in') return 'checked_in';
    if (status === 'in-progress') return 'in_progress';
    if (status === 'no-show') return 'no_show';
    return status || 'pending';
}

/**
 * Khởi tạo trang Quản lý lịch hẹn của bệnh nhân: kiểm tra quyền, gắn sự kiện và tải dữ liệu ban đầu
 */
export async function initAppointmentsPage() {
    const allowed = await initPatientShell({ activePage: 'appointments' });
    if (!allowed) return;

    setupStaticControls();
    setupVisibilityHandler();
    await loadAppointmentsPageData();
}

/**
 * Gắn sự kiện chuyển tab Sắp tới / Lịch sử, lọc trạng thái và sắp xếp danh sách
 */
function setupStaticControls() {
    // Tabs Sắp tới / Lịch sử
    document.querySelectorAll('.appt-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            if (!tab || tab === state.activeTab) return;
            state.activeTab = tab;
            state.statusFilter = 'all';
            state.sortOrder = tab === 'upcoming' ? 'asc' : 'desc';

            document.querySelectorAll('.appt-tab-btn').forEach(b => {
                const active = b.dataset.tab === tab;
                b.classList.toggle('is-active', active);
                b.setAttribute('aria-selected', String(active));
            });

            populateStatusFilterOptions();
            const sortSelect = document.getElementById('apptSortSelect');
            if (sortSelect) sortSelect.value = state.sortOrder;

            renderAppointmentsList();
        });
    });

    document.getElementById('apptStatusFilter')?.addEventListener('change', (e) => {
        state.statusFilter = e.target.value;
        renderAppointmentsList();
    });

    document.getElementById('apptSortSelect')?.addEventListener('change', (e) => {
        state.sortOrder = e.target.value;
        renderAppointmentsList();
    });

    populateStatusFilterOptions();
}

/**
 * Cập nhật các tùy chọn lọc trạng thái tương ứng với tab đang chọn (Sắp tới hoặc Lịch sử)
 */
function populateStatusFilterOptions() {
    const select = document.getElementById('apptStatusFilter');
    if (!select) return;

    const options = state.activeTab === 'upcoming'
        ? [
            { value: 'all', label: 'Tất cả trạng thái' },
            { value: 'pending', label: 'Chờ xác nhận' },
            { value: 'confirmed', label: 'Đã xác nhận' },
            { value: 'checked_in', label: 'Đã check-in' },
            { value: 'in_progress', label: 'Đang khám' }
        ]
        : [
            { value: 'all', label: 'Tất cả trạng thái' },
            { value: 'completed', label: 'Hoàn thành' },
            { value: 'cancelled', label: 'Đã hủy' },
            { value: 'no_show', label: 'Vắng mặt' }
        ];

    select.innerHTML = options.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    select.value = state.statusFilter;
}

/**
 * Gọi API tải danh sách lịch hẹn (/api/appointments) và cấu hình phòng khám (/api/clinic-settings)
 */
async function loadAppointmentsPageData() {
    const listContainer = document.getElementById('appointmentsListContainer');
    if (listContainer) renderSkeleton(listContainer, 3);

    try {
        const [apptsRes, settingsRes] = await Promise.all([
            api.get('/appointments'),
            api.get('/clinic-settings').catch(() => ({ success: false, data: {} }))
        ]);

        if (!apptsRes.success) throw new Error(apptsRes.message || 'Không tải được danh sách lịch hẹn.');

        state.appointments = (apptsRes.data || []).map(a => ({
            ...a,
            code: a.code || a.appointmentCode || '',
            specialty: a.specialtyName || a.specialty || '',
            time: a.slotStart || a.time || '',
            status: normalizeStatus(a.status)
        }));
        state.clinicSettings = settingsRes.success ? (settingsRes.data || {}) : {};

        renderDevSimulationBar();
        renderAppointmentsList();
        await syncQueueSection();
    } catch (err) {
        stopQueuePolling();
        if (listContainer) {
            renderErrorState(listContainer, {
                message: err.message || 'Không thể tải danh sách lịch hẹn. Vui lòng thử lại.',
                onRetry: loadAppointmentsPageData
            });
        }
    }
}

/* ============================================================
   DANH SÁCH CARD LỊCH HẸN
   ============================================================ */
/**
 * Lọc, sắp xếp và render danh sách thẻ lịch hẹn, đồng thời gắn sự kiện hủy lịch / giả lập check-in
 */
function renderAppointmentsList() {
    const listContainer = document.getElementById('appointmentsListContainer');
    if (!listContainer) return;

    const allowedStatuses = state.activeTab === 'upcoming' ? UPCOMING_STATUSES : HISTORY_STATUSES;
    let items = state.appointments.filter(a => allowedStatuses.includes(a.status));

    if (state.statusFilter !== 'all') {
        items = items.filter(a => a.status === state.statusFilter);
    }

    items.sort((a, b) => {
        const keyA = `${a.date || ''} ${a.time || ''}`;
        const keyB = `${b.date || ''} ${b.time || ''}`;
        return state.sortOrder === 'asc'
            ? keyA.localeCompare(keyB)
            : keyB.localeCompare(keyA);
    });

    if (items.length === 0) {
        renderEmptyState(listContainer, {
            icon: 'calendar-x',
            title: 'Bạn chưa có lịch hẹn',
            description: state.statusFilter !== 'all'
                ? 'Không có lịch hẹn nào ở trạng thái đang lọc.'
                : 'Hãy đặt lịch khám trực tuyến để chọn bác sĩ và khung giờ thuận tiện.',
            actionText: 'Đặt lịch khám ngay',
            actionHref: 'booking.html'
        });
        return;
    }

    listContainer.innerHTML = `<div class="appt-cards-list">${items.map(renderAppointmentCard).join('')}</div>`;
    refreshIcons(listContainer);

    // Gắn sự kiện nút Hủy lịch & Giả lập check-in (nếu ở dev)
    listContainer.querySelectorAll('[data-action="cancel"]').forEach(btn => {
        btn.addEventListener('click', () => {
            const apptId = Number(btn.dataset.apptId);
            const appt = state.appointments.find(a => Number(a.id) === apptId);
            if (appt) openCancelModal(appt);
        });
    });

    listContainer.querySelectorAll('[data-action="dev-checkin"]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const apptId = Number(btn.dataset.apptId);
            await simulateCheckIn(apptId);
        });
    });
}

/**
 * Tạo HTML cho từng thẻ lịch hẹn với thông báo từ phòng khám và các nút thao tác theo trạng thái
 */
function renderAppointmentCard(appt) {
    const st = appt.status;
    const isToday = appt.date === getTodayVnDateStr();
    const canModify = st === 'pending' || st === 'confirmed';
    const isCompleted = st === 'completed';

    const rescheduleUrl = `booking.html?rescheduleId=${encodeURIComponent(appt.id)}&doctorId=${encodeURIComponent(appt.doctorId || '')}&specialtyId=${encodeURIComponent(appt.specialtyId || '')}`;
    const rebookUrl = `booking.html?doctorId=${encodeURIComponent(appt.doctorId || '')}&specialtyId=${encodeURIComponent(appt.specialtyId || '')}`;
    const recordUrl = `records.html?id=${encodeURIComponent(appt.id)}`;

    let clinicBannerHtml = '';
    if (appt.needsReschedule && canModify) {
        clinicBannerHtml = `
            <div class="appt-card__clinic-banner appt-card__clinic-banner--rescheduled" role="alert">
                <i data-lucide="calendar-sync" style="width: 16px; height: 16px; flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
                <div>
                    <strong>Phòng khám đề nghị đổi giờ:</strong>
                    ${escapeHtml(appt.clinicNotice || 'Lịch làm việc của bác sĩ đã thay đổi, vui lòng chọn khung giờ khác.')}
                </div>
            </div>
        `;
    } else if (appt.clinicChanged && appt.clinicNotice) {
        const bannerCls = appt.clinicChangeType === 'cancelled'
            ? 'appt-card__clinic-banner--cancelled'
            : 'appt-card__clinic-banner--rescheduled';
        clinicBannerHtml = `
            <div class="appt-card__clinic-banner ${bannerCls}" role="alert">
                <i data-lucide="megaphone" style="width: 16px; height: 16px; flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
                <div><strong>Thông báo từ phòng khám:</strong> ${escapeHtml(appt.clinicNotice)}</div>
            </div>
        `;
    }

    let actionsHtml = '';
    if (canModify) {
        actionsHtml = `
            <a href="${rescheduleUrl}" class="btn ${appt.needsReschedule ? 'btn-primary' : 'btn-outline'} btn-sm">
                <i data-lucide="calendar-sync" aria-hidden="true"></i>
                <span>Đổi lịch</span>
            </a>
            <button type="button" class="btn btn-danger btn-sm" data-action="cancel" data-appt-id="${appt.id}">
                <i data-lucide="x-circle" aria-hidden="true"></i>
                <span>Hủy lịch</span>
            </button>
            ${isDevEnvironment() && isToday ? `
                <button type="button" class="btn btn-secondary btn-sm" data-action="dev-checkin" data-appt-id="${appt.id}">
                    <i data-lucide="log-in" aria-hidden="true"></i>
                    <span>Giả lập check-in</span>
                </button>
            ` : ''}
        `;
    } else if (st === 'checked_in' || st === 'in_progress') {
        actionsHtml = `
            <span style="font-size: var(--font-size-xs); color: var(--text-secondary);">
                ${st === 'checked_in' ? 'Đã check-in – Đang chờ gọi vào phòng khám' : 'Đang trong quá trình thăm khám'}
            </span>
        `;
    } else if (isCompleted) {
        actionsHtml = `
            <a href="${recordUrl}" class="btn btn-outline btn-sm">
                <i data-lucide="file-text" aria-hidden="true"></i>
                <span>Xem hồ sơ khám</span>
            </a>
            <a href="${rebookUrl}" class="btn btn-primary btn-sm">
                <i data-lucide="calendar-plus" aria-hidden="true"></i>
                <span>Đặt tái khám</span>
            </a>
        `;
    }

    return `
        <article class="appt-card" aria-label="Lịch hẹn ${escapeHtml(appt.code)}">
            <div class="appt-card__top">
                <div class="appt-card__code-row">
                    <span class="appt-card__code">${escapeHtml(appt.code)}</span>
                    ${renderStatusBadge(st)}
                </div>
                <div class="appt-card__datetime">
                    <i data-lucide="clock" style="width: 15px; height: 15px; color: var(--primary);" aria-hidden="true"></i>
                    <span>${escapeHtml(appt.time)} • ${formatDate(appt.date)}</span>
                </div>
            </div>

            ${clinicBannerHtml}

            <div class="appt-card__body">
                <div>
                    <h2 class="appt-card__doctor">${escapeHtml(appt.doctorName)}</h2>
                    <div class="appt-card__spec">
                        ${escapeHtml(appt.specialty)}
                        ${appt.room ? ` • ${escapeHtml(appt.room)}` : ''}
                    </div>
                    <p class="appt-card__reason">
                        <strong>Lý do khám:</strong> ${escapeHtml(appt.reason || 'Khám theo hẹn')}
                    </p>
                    ${st === 'cancelled' && appt.cancelReason ? `
                        <div class="appt-card__cancel-meta">
                            Lý do hủy: ${escapeHtml(appt.cancelReason)}
                            ${appt.cancelledAt ? ` (${formatDateTime(appt.cancelledAt)})` : ''}
                        </div>
                    ` : ''}
                </div>

                <div class="appt-card__actions">
                    ${actionsHtml}
                </div>
            </div>
        </article>
    `;
}

/* ============================================================
   MODAL HỦY LỊCH (CHỌN LÝ DO + CHÍNH SÁCH HỦY)
   ============================================================ */
/**
 * Mở modal xác nhận hủy lịch hẹn kèm chính sách hủy và danh sách lý do
 */
function openCancelModal(appt) {
    state.cancellingAppt = appt;
    const modalBody = document.getElementById('cancelApptModalBody');
    if (!modalBody) return;

    const reasons = state.clinicSettings.cancelReasons || [
        'Bận công việc đột xuất',
        'Đã khám ở nơi khác / triệu chứng đã thuyên giảm',
        'Đặt nhầm ngày giờ hoặc chuyên khoa',
        'Thay đổi kế hoạch cá nhân',
        'Khác'
    ];
    const policy = state.clinicSettings.cancellationPolicy ||
        'Bệnh nhân được hủy hoặc đổi lịch miễn phí trước giờ khám ít nhất 2 giờ.';

    modalBody.innerHTML = `
        <form id="cancelApptForm" novalidate>
            <div style="background-color: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); font-size: var(--font-size-sm);">
                <div><strong>Mã lịch:</strong> ${escapeHtml(appt.code)}</div>
                <div><strong>Bác sĩ:</strong> ${escapeHtml(appt.doctorName)} (${escapeHtml(appt.specialty)})</div>
                <div><strong>Thời gian:</strong> ${escapeHtml(appt.time)} • ${formatDate(appt.date)}</div>
            </div>

            <div class="booking-alert-banner booking-alert-banner--warning" style="margin-bottom: var(--space-4);">
                <i data-lucide="info" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
                <div><strong>Chính sách hủy lịch:</strong> ${escapeHtml(policy)}</div>
            </div>

            <fieldset style="border: none; padding: 0; margin: 0 0 var(--space-4) 0;">
                <legend class="form-label" style="margin-bottom: var(--space-2);">Chọn lý do hủy lịch <span class="required">*</span></legend>
                <div style="display: flex; flex-direction: column; gap: var(--space-2);">
                    ${reasons.map((r, idx) => `
                        <label style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); cursor: pointer; font-size: var(--font-size-sm);">
                            <input type="radio" name="cancelReasonOption" value="${escapeHtml(r)}" ${idx === 0 ? 'checked' : ''}>
                            <span>${escapeHtml(r)}</span>
                        </label>
                    `).join('')}
                </div>
            </fieldset>

            <div class="form-group" id="customCancelReasonGroup" style="display: none;">
                <label for="customCancelReasonInput" class="form-label">Nhập lý do cụ thể <span class="required">*</span></label>
                <textarea id="customCancelReasonInput" class="form-textarea" rows="2" maxlength="200" placeholder="Nhập lý do hủy lịch của bạn..."></textarea>
            </div>
            <span class="form-error" id="cancelReasonError"></span>

            <div class="modal-footer" style="padding: var(--space-4) 0 0 0; border-top: 1px solid var(--border-light); margin-top: var(--space-4);">
                <button type="button" class="btn btn-outline" data-dismiss="modal">Giữ lại lịch</button>
                <button type="submit" class="btn btn-danger" id="btnConfirmCancelAppt">Xác nhận hủy lịch</button>
            </div>
        </form>
    `;

    openModal('cancelApptModal');
    refreshIcons(modalBody);

    const customGroup = document.getElementById('customCancelReasonGroup');
    const customInput = document.getElementById('customCancelReasonInput');
    const errorEl = document.getElementById('cancelReasonError');

    modalBody.querySelectorAll('input[name="cancelReasonOption"]').forEach(radio => {
        radio.addEventListener('change', () => {
            if (errorEl) errorEl.textContent = '';
            const isOther = radio.value === 'Khác' && radio.checked;
            if (customGroup) customGroup.style.display = isOther ? 'block' : 'none';
            if (isOther) customInput?.focus();
        });
    });

    document.getElementById('cancelApptForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.submittingCancel) return;

        const selectedRadio = modalBody.querySelector('input[name="cancelReasonOption"]:checked');
        let reason = selectedRadio ? selectedRadio.value : '';
        if (reason === 'Khác') {
            reason = (customInput?.value || '').trim();
        }

        if (!reason) {
            if (errorEl) errorEl.textContent = 'Vui lòng nhập lý do hủy lịch.';
            return;
        }

        const submitBtn = document.getElementById('btnConfirmCancelAppt');
        state.submittingCancel = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.classList.add('btn-loading');
        }

        try {
            const res = await api.post(`/appointments/${appt.id}/cancel`, { reason });
            if (!res.success) throw new Error(res.message || 'Không thể hủy lịch.');

            closeModal('cancelApptModal');
            Toast.success(`Đã hủy lịch hẹn ${appt.code}.`);
            await loadAppointmentsPageData();
            await refreshPortalNotifications();
        } catch (err) {
            const msg = err.message || 'Không thể hủy lịch hẹn.';
            if (errorEl) {
                const hotlineTel = err.hotlineTel || state.clinicSettings?.hotlineTel || '19001234';
                const hotlineDisplay = err.hotlineDisplay || state.clinicSettings?.hotlineDisplay || '1900 1234';
                errorEl.innerHTML = err.statusCode === 409
                    ? `${escapeHtml(msg)} <a href="tel:${escapeHtml(hotlineTel)}" style="font-weight: 600; text-decoration: underline;">Gọi ${escapeHtml(hotlineDisplay)}</a>`
                    : escapeHtml(msg);
            }
            Toast.error(msg);
        } finally {
            state.submittingCancel = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.classList.remove('btn-loading');
            }
        }
    });
}

/* ============================================================
   KHỐI "SỐ THỨ TỰ HÀNG CHỜ" (CHỈ HIỆN KHI CÓ LỊCH HÔM NAY CHECKED_IN)
   ============================================================ */
/**
 * Tìm lịch hẹn trong ngày hôm nay đã ở trạng thái checked_in để hiển thị khối hàng chờ
 */
function getTodayCheckedInAppointment() {
    const today = getTodayVnDateStr();
    return state.appointments.find(a => a.date === today && a.status === 'checked_in') || null;
}

/**
 * Đồng bộ hiển thị khối Số thứ tự hàng chờ và bật/tắt cơ chế polling tự động
 */
async function syncQueueSection() {
    const queueContainer = document.getElementById('queueWidgetContainer');
    if (!queueContainer) return;

    const checkedInAppt = getTodayCheckedInAppointment();
    if (!checkedInAppt) {
        stopQueuePolling();
        queueContainer.innerHTML = '';
        return;
    }

    await fetchAndRenderQueue(checkedInAppt.id);
    if (state.queueAutoRefresh && !document.hidden) {
        startQueuePolling();
    }
}

/**
 * Gọi API GET /api/queues/today để cập nhật thông tin vé hàng chờ trực tiếp của bệnh nhân
 */
async function fetchAndRenderQueue(appointmentId) {
    const queueContainer = document.getElementById('queueWidgetContainer');
    if (!queueContainer) return;

    try {
        const res = await api.get('/queues/today');
        const list = Array.isArray(res?.data) ? res.data : [];
        const ticket = list.find(t => Number(t.appointmentId) === Number(appointmentId)) || list[0];
        if (!ticket) return;

        const statusLabels = {
            waiting: 'Đang chờ gọi số',
            called: 'Đang mời vào phòng',
            in_progress: 'Đang khám',
            done: 'Đã khám xong',
            skipped: 'Tạm bỏ lượt'
        };

        const mapped = {
            appointmentCode: ticket.appointmentCode || `#${ticket.ticketNumber}`,
            patientInitials: ticket.patientName || 'Bệnh nhân',
            myNumber: ticket.ticketNumber,
            currentNumber: ticket.ticketNumber,
            peopleAhead: Number(ticket.peopleAhead ?? 0),
            queueStatus: statusLabels[ticket.status] || ticket.status
        };

        state.queueData = mapped;
        state.queueLastUpdated = getCurrentVnTimeHms();
        renderQueueCard(queueContainer, mapped);
    } catch (err) {
        console.warn('[Queue] Không tải được trạng thái hàng chờ:', err.message);
    }
}

/**
 * Render thẻ hiển thị số thứ tự hiện tại, số đang gọi và nút bật/tắt tự động làm mới
 */
function renderQueueCard(container, q) {
    // Lưu ý bảo mật: chỉ hiển thị số thứ tự, mã lịch và tên viết tắt; KHÔNG hiển thị thông tin y tế
    container.innerHTML = `
        <section class="queue-live-card" aria-labelledby="queueTitle">
            <div class="queue-live-card__header">
                <div>
                    <h2 class="queue-live-card__title" id="queueTitle">
                        <i data-lucide="list-ordered" style="color: var(--primary); width: 20px; height: 20px;" aria-hidden="true"></i>
                        <span>Số thứ tự hàng chờ hôm nay</span>
                    </h2>
                    <div class="queue-live-card__meta">
                        <span>Mã lịch: <strong>${escapeHtml(q.appointmentCode)}</strong></span>
                        <span>•</span>
                        <span>Bệnh nhân: <strong>${escapeHtml(q.patientInitials)}</strong></span>
                        <span>•</span>
                        <span id="queueUpdatedAtText">Cập nhật lúc ${escapeHtml(state.queueLastUpdated)}</span>
                    </div>
                </div>

                <label class="queue-toggle-label">
                    <input type="checkbox" id="queueAutoRefreshToggle" ${state.queueAutoRefresh ? 'checked' : ''}>
                    <span>Tự động cập nhật (12s)</span>
                </label>
            </div>

            <div class="queue-numbers-grid">
                <div class="queue-metric-box queue-metric-box--highlight">
                    <span class="queue-metric-box__label">Số của tôi</span>
                    <span class="queue-metric-box__value">#${q.myNumber}</span>
                </div>
                <div class="queue-metric-box">
                    <span class="queue-metric-box__label">Số đang được gọi</span>
                    <span class="queue-metric-box__value">#${q.currentNumber}</span>
                </div>
                <div class="queue-metric-box">
                    <span class="queue-metric-box__label">Người đứng trước</span>
                    <span class="queue-metric-box__value">${q.peopleAhead}</span>
                </div>
                <div class="queue-metric-box">
                    <span class="queue-metric-box__label">Trạng thái</span>
                    <span class="queue-metric-box__value" style="font-size: var(--font-size-md); color: var(--primary-dark);">${escapeHtml(q.queueStatus)}</span>
                </div>
            </div>
        </section>
    `;
    refreshIcons(container);

    document.getElementById('queueAutoRefreshToggle')?.addEventListener('change', (e) => {
        state.queueAutoRefresh = e.target.checked;
        if (state.queueAutoRefresh && !document.hidden) {
            startQueuePolling();
            const checkedIn = getTodayCheckedInAppointment();
            if (checkedIn) fetchAndRenderQueue(checkedIn.id);
        } else {
            stopQueuePolling();
        }
    });
}

/**
 * Bắt đầu vòng lặp polling cập nhật hàng chờ định kỳ mỗi QUEUE_POLL_MS giây
 */
function startQueuePolling() {
    stopQueuePolling();
    if (!state.queueAutoRefresh || document.hidden) return;

    state.queueTimerId = setInterval(() => {
        if (document.hidden || !state.queueAutoRefresh) return;
        const checkedIn = getTodayCheckedInAppointment();
        if (checkedIn) {
            fetchAndRenderQueue(checkedIn.id);
        } else {
            stopQueuePolling();
        }
    }, QUEUE_POLL_MS);
}

/**
 * Dừng vòng lặp polling cập nhật hàng chờ
 */
function stopQueuePolling() {
    if (state.queueTimerId) {
        clearInterval(state.queueTimerId);
        state.queueTimerId = null;
    }
}

/**
 * Tạm dừng polling khi tab trình duyệt ẩn và tự động cập nhật lại khi người dùng quay lại tab
 */
function setupVisibilityHandler() {
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopQueuePolling();
        } else if (state.queueAutoRefresh && getTodayCheckedInAppointment()) {
            const checkedIn = getTodayCheckedInAppointment();
            if (checkedIn) fetchAndRenderQueue(checkedIn.id);
            startQueuePolling();
        }
    });
}

/* ============================================================
   CÔNG CỤ GIẢ LẬP DEV (CHỈ HIỆN Ở LOCALHOST / DEV)
   ============================================================ */
/**
 * Gọi API chuyển trạng thái lịch hẹn sang checked_in phục vụ kiểm thử trong môi trường dev
 */
async function simulateCheckIn(apptId) {
    try {
        const res = await api.patch(`/appointments/${apptId}/status`, { status: 'checked_in' });
        if (res.success) {
            Toast.success('Đã giả lập check-in! Khối hàng chờ đã kích hoạt.');
            await loadAppointmentsPageData();
            await refreshPortalNotifications();
        }
    } catch (err) {
        Toast.error(err.message || 'Không thể giả lập check-in.');
    }
}

/**
 * Render thanh công cụ giả lập sự kiện phòng khám (chỉ hiện khi có ?dev=1)
 */
function renderDevSimulationBar() {
    const devBar = document.getElementById('apptDevToolbar');
    if (!devBar) return;

    if (!isDevEnvironment()) {
        devBar.style.display = 'none';
        return;
    }

    const upcomingModifiable = state.appointments.find(a => a.status === 'pending' || a.status === 'confirmed');
    devBar.style.display = 'flex';
    devBar.innerHTML = `
        <strong>[Dev Test]:</strong>
        <button type="button" class="btn btn-outline btn-sm" id="devSimConfirmBtn" ${!upcomingModifiable ? 'disabled' : ''}>
            Giả lập phòng khám xác nhận
        </button>
        <button type="button" class="btn btn-outline btn-sm" id="devSimRescheduleBtn" ${!upcomingModifiable ? 'disabled' : ''}>
            Giả lập phòng khám đổi giờ
        </button>
        <button type="button" class="btn btn-outline btn-sm" id="devSimClinicCancelBtn" ${!upcomingModifiable ? 'disabled' : ''}>
            Giả lập phòng khám hủy
        </button>
    `;

    document.getElementById('devSimConfirmBtn')?.addEventListener('click', async () => {
        if (!upcomingModifiable) return;
        await api.patch(`/appointments/${upcomingModifiable.id}/status`, { status: 'confirmed' });
        Toast.info(`Đã tạo thông báo xác nhận cho ${upcomingModifiable.code}.`);
        await loadAppointmentsPageData();
        await refreshPortalNotifications();
    });

    document.getElementById('devSimRescheduleBtn')?.addEventListener('click', async () => {
        if (!upcomingModifiable) return;
        await api.patch(`/appointments/${upcomingModifiable.id}/reschedule`, {
            time: '15:30',
            byClinic: true
        });
        Toast.warning(`Phòng khám đã đổi giờ ${upcomingModifiable.code} sang 15:30.`);
        await loadAppointmentsPageData();
        await refreshPortalNotifications();
    });

    document.getElementById('devSimClinicCancelBtn')?.addEventListener('click', async () => {
        if (!upcomingModifiable) return;
        await api.patch(`/appointments/${upcomingModifiable.id}/cancel`, {
            reason: 'Bác sĩ có lịch phẫu thuật đột xuất',
            byClinic: true
        });
        Toast.error(`Phòng khám đã hủy ${upcomingModifiable.code}.`);
        await loadAppointmentsPageData();
        await refreshPortalNotifications();
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initAppointmentsPage);
}
