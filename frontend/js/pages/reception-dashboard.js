/**
 * MediSmart - Trang Tổng quan Lễ tân / Thu ngân
 * Dữ liệu hoàn toàn động từ Mock Data (GET /reception/dashboard), tự cập nhật khi Mock Data thay đổi.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { buildStaffWelcomeBannerHtml } from '../components/header.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderQueueTicketBadge } from '../components/queue-ticket-badge.js';
import { renderSkeleton, renderEmptyState, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { APPOINTMENT_STATUSES } from '../utils/constants.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 8000;

const APPT_BADGE_MAP = {
    pending: { label: 'Chờ xác nhận', variant: 'warning' },
    confirmed: { label: 'Đã xác nhận', variant: 'info' },
    checked_in: { label: 'Đã check-in', variant: 'primary' },
    in_progress: { label: 'Đang khám', variant: 'primary' },
    completed: { label: 'Hoàn thành', variant: 'success' },
    cancelled: { label: 'Đã hủy', variant: 'danger' },
    no_show: { label: 'Vắng mặt', variant: 'neutral' }
};

let pollTimer = null;
let revenueChartInstance = null;
let lastLoadedData = null;
let isLoading = false;
let activeModalTriggerEl = null;

function formatVnTimeNow() {
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).format(new Date());
    } catch (e) {
        return new Date().toLocaleTimeString('vi-VN');
    }
}

function formatVnDateTimeShort(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch (e) {
        return String(isoStr);
    }
}

function getSosStatusMeta(status) {
    const map = {
        new: { label: 'Mới tiếp nhận', cls: 'badge-danger' },
        in_progress: { label: 'Đang xử lý', cls: 'badge-warning' },
        resolved: { label: 'Đã xử lý', cls: 'badge-success' }
    };
    return map[status] || { label: status || 'Mới', cls: 'badge-neutral' };
}

function getSosPriorityMeta(priority, label) {
    const map = {
        critical: { label: label || 'Khẩn cấp cao', cls: 'badge-danger', itemCls: 'recep-sos-item-critical' },
        high: { label: label || 'Ưu tiên cao', cls: 'badge-warning', itemCls: 'recep-sos-item-high' },
        medium: { label: label || 'Trung bình', cls: 'badge-info', itemCls: '' }
    };
    return map[priority] || { label: label || 'Ưu tiên', cls: 'badge-neutral', itemCls: '' };
}

function closeDetailModal() {
    const backdrop = document.getElementById('recepApptDetailModal');
    if (backdrop) backdrop.remove();
    if (activeModalTriggerEl && typeof activeModalTriggerEl.focus === 'function') {
        activeModalTriggerEl.focus();
    }
    activeModalTriggerEl = null;
}

function openAppointmentDetailModal(appt, triggerEl) {
    closeDetailModal();
    activeModalTriggerEl = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'recepApptDetailModal';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'var(--z-modal, 1010)';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'recepApptDetailTitle');

    backdrop.innerHTML = `
        <div class="modal show" style="max-width: 520px; width: calc(100% - 24px);">
            <div class="modal-header">
                <h3 class="modal-title" id="recepApptDetailTitle">Chi tiết lịch hẹn ${escapeHtml(appt.code || '')}</h3>
                <button type="button" class="btn-icon" id="recepApptDetailClose" aria-label="Đóng hộp thoại">
                    <i data-lucide="x" style="width:18px;height:18px;"></i>
                </button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="text-muted">Trạng thái</span>
                    <span>${renderStatusBadge(appt.status, { customMap: APPT_BADGE_MAP })}</span>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;gap:8px;font-size:var(--text-sm);">
                    <span class="text-muted">Bệnh nhân:</span>
                    <strong>${escapeHtml(appt.patientName || 'Bệnh nhân')}</strong>
                    <span class="text-muted">Số điện thoại:</span>
                    <span>${escapeHtml(appt.patientPhone || 'Chưa cập nhật')}</span>
                    <span class="text-muted">Thời gian:</span>
                    <span>${escapeHtml(appt.time || '—')} · ${escapeHtml(formatDate(appt.date))}</span>
                    <span class="text-muted">Bác sĩ:</span>
                    <span>${escapeHtml(appt.doctorName || '—')}</span>
                    <span class="text-muted">Chuyên khoa:</span>
                    <span>${escapeHtml(appt.specialty || '—')}</span>
                    <span class="text-muted">Dịch vụ:</span>
                    <span>${escapeHtml(appt.serviceName || 'Khám chuyên khoa')}</span>
                    <span class="text-muted">Phí dự kiến:</span>
                    <strong>${escapeHtml(formatCurrency(appt.fee || 0))}</strong>
                    <span class="text-muted">Lý do khám:</span>
                    <span>${escapeHtml(appt.reason || 'Không ghi chú')}</span>
                </div>
            </div>
            <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);flex-wrap:wrap;">
                <button type="button" class="btn btn-outline" id="recepApptDetailCloseBtn" style="min-height:44px;">Đóng</button>
                <a href="appointments.html" class="btn btn-primary" style="min-height:44px;">Xử lý tại Lịch hẹn</a>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    refreshIcons();

    const closeBtn = backdrop.querySelector('#recepApptDetailClose');
    const closeBtnFooter = backdrop.querySelector('#recepApptDetailCloseBtn');
    closeBtn?.addEventListener('click', closeDetailModal);
    closeBtnFooter?.addEventListener('click', closeDetailModal);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeDetailModal();
    });
    closeBtn?.focus();
}

function renderRevenueChart(weeklyRevenue) {
    const canvas = document.getElementById('recepWeeklyRevenueChart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    const series = Array.isArray(weeklyRevenue?.series) ? weeklyRevenue.series : [];
    const labels = series.map(item => item.label || item.key || '');
    const values = series.map(item => Number(item.amount || 0));

    if (revenueChartInstance) {
        revenueChartInstance.destroy();
        revenueChartInstance = null;
    }

    const total7Days = values.reduce((sum, v) => sum + v, 0);
    canvas.setAttribute(
        'aria-label',
        `Biểu đồ doanh thu 7 ngày gần nhất, tổng cộng ${formatCurrency(total7Days)}`
    );

    const primaryColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--primary').trim() || '#2563EB';

    revenueChartInstance = new window.Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels,
            datasets: [
                {
                    label: 'Doanh thu (VND)',
                    data: values,
                    backgroundColor: primaryColor,
                    borderRadius: 6,
                    maxBarThickness: 36
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => `Doanh thu: ${formatCurrency(ctx.parsed.y || 0)}`
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: (val) => {
                            const num = Number(val || 0);
                            if (num >= 1000000) return `${(num / 1000000).toFixed(1)}tr`;
                            if (num >= 1000) return `${Math.round(num / 1000)}k`;
                            return String(num);
                        }
                    }
                }
            }
        }
    });
}

function renderDashboard(data) {
    const root = document.getElementById('receptionDashboardRoot');
    if (!root) return;

    const ov = data.overview || {};
    const appts = Array.isArray(data.todayAppointments) ? data.todayAppointments : [];
    const queue = data.queueSummary || {};
    const sosList = Array.isArray(data.sosRequests) ? data.sosRequests : [];
    const weeklyRevenue = data.weeklyRevenue || { series: [] };

    const calledTickets = Array.isArray(queue.calledTickets) ? queue.calledTickets : [];
    const inProgressTickets = Array.isArray(queue.inProgressTickets) ? queue.inProgressTickets : [];
    const priorityTickets = Array.isArray(queue.priorityTickets) ? queue.priorityTickets : [];
    const newSosList = sosList.filter(s => s.status !== 'resolved');

    root.innerHTML = `
        ${buildStaffWelcomeBannerHtml({
            roleLabel: 'Lễ tân / Thu ngân',
            pills: [
                `Ngày làm việc: ${formatDate(data.today)}`,
                `Lịch hôm nay: ${ov.totalAppointmentsToday ?? 0}`,
                `SOS đang mở: ${newSosList.length}`
            ],
            description: 'Theo dõi lịch hẹn trong ngày, điều phối hàng chờ khám, thu phí hóa đơn và tiếp nhận cảnh báo SOS kịp thời.'
        })}
        <section class="recep-dash-header">
            <div class="recep-dash-title-group">
                <h2>Tổng quan Lễ tân / Thu ngân</h2>
                <div class="recep-dash-meta">
                    <span>Ngày làm việc: <strong>${escapeHtml(formatDate(data.today))}</strong></span>
                    <span>•</span>
                    <span id="recepLastUpdated">Cập nhật lúc ${escapeHtml(formatVnTimeNow())}</span>
                </div>
            </div>
            <div class="recep-quick-actions">
                <button type="button" class="btn btn-outline" id="recepRefreshBtn" aria-label="Làm mới số liệu">
                    <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                    <span>Làm mới</span>
                </button>
                <a href="appointments.html" class="btn btn-outline">
                    <i data-lucide="calendar-plus" style="width:16px;height:16px;"></i>
                    <span>Lịch hẹn</span>
                </a>
                <a href="queue.html" class="btn btn-outline">
                    <i data-lucide="list-ordered" style="width:16px;height:16px;"></i>
                    <span>Hàng chờ</span>
                </a>
                <a href="invoices.html" class="btn btn-primary">
                    <i data-lucide="receipt" style="width:16px;height:16px;"></i>
                    <span>Thu phí</span>
                </a>
            </div>
        </section>

        <!-- 1. Tổng quan hoạt động (9 chỉ số gom gọn trong 4 thẻ rõ ràng) -->
        <section aria-label="Tổng quan hoạt động hôm nay">
            <div class="recep-kpi-grid">
                <div class="recep-kpi-card">
                    <div class="recep-kpi-top">
                        <span class="recep-kpi-label">Tổng lịch hẹn hôm nay</span>
                        <i data-lucide="calendar-days" style="width:18px;height:18px;color:var(--primary);"></i>
                    </div>
                    <div class="recep-kpi-value" data-metric="totalTodayAppointments">${ov.totalTodayAppointments ?? 0}</div>
                    <div class="recep-kpi-sub">
                        <span class="recep-kpi-pill">Chờ xác nhận: <strong data-metric="pendingCount">${ov.pendingCount ?? 0}</strong></span>
                        <span class="recep-kpi-pill">Hủy / Vắng: <strong data-metric="cancelledAndNoShowCount">${ov.cancelledAndNoShowCount ?? 0}</strong></span>
                    </div>
                </div>

                <div class="recep-kpi-card">
                    <div class="recep-kpi-top">
                        <span class="recep-kpi-label">Bệnh nhân đã check-in</span>
                        <i data-lucide="user-check" style="width:18px;height:18px;color:var(--info);"></i>
                    </div>
                    <div class="recep-kpi-value" data-metric="checkedInCount">${ov.checkedInCount ?? 0}</div>
                    <div class="recep-kpi-sub">
                        <span class="recep-kpi-pill">Đang chờ khám: <strong data-metric="waitingQueueCount">${ov.waitingQueueCount ?? 0}</strong></span>
                        <span class="recep-kpi-pill">Đang khám: <strong data-metric="inProgressCount">${ov.inProgressCount ?? 0}</strong></span>
                    </div>
                </div>

                <div class="recep-kpi-card">
                    <div class="recep-kpi-top">
                        <span class="recep-kpi-label">Lượt khám hoàn thành</span>
                        <i data-lucide="check-circle-2" style="width:18px;height:18px;color:var(--success);"></i>
                    </div>
                    <div class="recep-kpi-value" data-metric="completedCount">${ov.completedCount ?? 0}</div>
                    <div class="recep-kpi-sub">
                        <span class="recep-kpi-pill">Tính trong ngày ${escapeHtml(formatDate(data.today))}</span>
                    </div>
                </div>

                <div class="recep-kpi-card">
                    <div class="recep-kpi-top">
                        <span class="recep-kpi-label">Tổng doanh thu hôm nay</span>
                        <i data-lucide="banknote" style="width:18px;height:18px;color:var(--success);"></i>
                    </div>
                    <div class="recep-kpi-value" data-metric="todayRevenue">${escapeHtml(formatCurrency(ov.todayRevenue || 0))}</div>
                    <div class="recep-kpi-sub">
                        <span class="recep-kpi-pill">HĐ chưa thanh toán: <strong data-metric="unpaidInvoicesCount">${ov.unpaidInvoicesCount ?? 0}</strong></span>
                    </div>
                </div>
            </div>
        </section>

        <!-- 2, 3, 4. Lịch hẹn trong ngày + Hàng chờ khám + SOS -->
        <div class="recep-main-grid">
            <section class="recep-card" aria-label="Lịch hẹn trong ngày">
                <div class="recep-card-header">
                    <h3 class="recep-card-title">
                        <i data-lucide="clock" style="width:18px;height:18px;color:var(--primary);"></i>
                        <span>Lịch hẹn trong ngày (${appts.length})</span>
                    </h3>
                    <a href="appointments.html" class="recep-card-link">Xử lý lịch hẹn →</a>
                </div>
                <div id="recepTodayAppointmentsWrap"></div>
            </section>

            <div class="recep-side-stack">
                <!-- 3. Hàng chờ khám -->
                <section class="recep-card" aria-label="Hàng chờ khám">
                    <div class="recep-card-header">
                        <h3 class="recep-card-title">
                            <i data-lucide="users" style="width:18px;height:18px;color:var(--primary);"></i>
                            <span>Hàng chờ khám</span>
                        </h3>
                        <a href="queue.html" class="recep-card-link">Điều phối →</a>
                    </div>
                    <div class="recep-queue-stats">
                        <div class="recep-stat-box">
                            <div class="recep-stat-box-label">Đang chờ gọi</div>
                            <div class="recep-stat-box-val" data-metric="queueWaiting">${queue.waitingCount ?? 0}</div>
                        </div>
                        <div class="recep-stat-box">
                            <div class="recep-stat-box-label">Đang gọi số</div>
                            <div class="recep-stat-box-val" data-metric="queueCalled">
                                ${calledTickets.length > 0
                                    ? calledTickets.map(t => renderQueueTicketBadge(t.ticketCode, t.status)).join(' ')
                                    : '<span style="font-size:var(--text-sm);font-weight:500;color:var(--text-secondary);">Chưa có số</span>'}
                            </div>
                        </div>
                    </div>
                    <div style="margin-bottom:var(--space-3);">
                        <div class="text-muted" style="font-size:var(--text-xs);margin-bottom:6px;font-weight:600;">BỆNH NHÂN ĐANG KHÁM (${inProgressTickets.length})</div>
                        <div class="recep-list-stack" id="recepInProgressQueueList">
                            ${inProgressTickets.length > 0
                                ? inProgressTickets.map(t => `
                                    <div class="recep-list-item">
                                        <div class="recep-list-item-top">
                                            <strong>${escapeHtml(t.patientName || 'Bệnh nhân')}</strong>
                                            ${renderQueueTicketBadge(t.ticketCode, t.status)}
                                        </div>
                                        <div class="text-muted" style="font-size:var(--text-xs);">
                                            ${escapeHtml(t.doctorName || '')} • ${escapeHtml(t.room || 'Phòng khám')}
                                        </div>
                                    </div>
                                `).join('')
                                : '<div class="text-muted" style="font-size:var(--text-sm);">Hiện chưa có bệnh nhân đang trong phòng khám.</div>'}
                        </div>
                    </div>
                    <div>
                        <div class="text-muted" style="font-size:var(--text-xs);margin-bottom:6px;font-weight:600;">ƯU TIÊN TRONG HÀNG CHỜ (${priorityTickets.length})</div>
                        ${priorityTickets.length > 0
                            ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">
                                ${priorityTickets.map(t => `
                                    <span class="badge badge-warning">
                                        ${escapeHtml(t.ticketCode)} · ${escapeHtml(t.priorityLabel || 'Ưu tiên')}
                                    </span>
                                `).join('')}
                            </div>`
                            : '<div class="text-muted" style="font-size:var(--text-sm);">Không có vé ưu tiên đang chờ.</div>'}
                    </div>
                </section>

                <!-- 4. SOS -->
                <section class="recep-card" aria-label="Yêu cầu SOS">
                    <div class="recep-card-header">
                        <h3 class="recep-card-title">
                            <i data-lucide="siren" style="width:18px;height:18px;color:var(--danger);"></i>
                            <span>Yêu cầu SOS (${newSosList.length} đang mở)</span>
                        </h3>
                        <a href="sos.html" class="recep-card-link">Xem trang SOS →</a>
                    </div>
                    <div class="recep-list-stack" id="recepSosList">
                        ${sosList.length > 0
                            ? sosList.slice(0, 4).map(sos => {
                                const st = getSosStatusMeta(sos.status);
                                const pr = getSosPriorityMeta(sos.priority, sos.priorityLabel);
                                return `
                                    <div class="recep-list-item ${pr.itemCls}">
                                        <div class="recep-list-item-top">
                                            <strong>${escapeHtml(sos.code || 'SOS')} · ${escapeHtml(sos.callerName || 'Khẩn cấp')}</strong>
                                            <span class="badge ${st.cls}">${escapeHtml(st.label)}</span>
                                        </div>
                                        <div style="font-size:var(--text-xs);color:var(--text-secondary);">
                                            ${escapeHtml(sos.description || '')}
                                        </div>
                                        <div class="recep-list-item-top" style="margin-top:4px;font-size:var(--text-xs);">
                                            <span class="badge ${pr.cls}">${escapeHtml(pr.label)}</span>
                                            <span class="text-muted">Tiếp nhận: ${escapeHtml(formatVnTimeOnlyOrDate(sos.receivedAt))}</span>
                                        </div>
                                    </div>
                                `;
                            }).join('')
                            : '<div class="text-muted" style="font-size:var(--text-sm);">Chưa có yêu cầu SOS nào.</div>'}
                    </div>
                </section>
            </div>
        </div>

        <!-- 5. Doanh thu -->
        <section class="recep-card" aria-label="Doanh thu trong ngày và theo tuần">
            <div class="recep-card-header">
                <h3 class="recep-card-title">
                    <i data-lucide="bar-chart-3" style="width:18px;height:18px;color:var(--primary);"></i>
                    <span>Doanh thu & Hóa đơn (7 ngày gần nhất)</span>
                </h3>
                <a href="invoices.html" class="recep-card-link">Quản lý hóa đơn →</a>
            </div>
            <div class="recep-revenue-summary">
                <div class="recep-stat-box">
                    <div class="recep-stat-box-label">Tổng doanh thu hôm nay</div>
                    <div class="recep-stat-box-val" data-metric="revToday">${escapeHtml(formatCurrency(ov.todayRevenue || 0))}</div>
                </div>
                <div class="recep-stat-box">
                    <div class="recep-stat-box-label">Hóa đơn đã thanh toán hôm nay</div>
                    <div class="recep-stat-box-val" data-metric="paidInvoicesCount">${ov.paidInvoicesCount ?? 0}</div>
                </div>
                <div class="recep-stat-box">
                    <div class="recep-stat-box-label">Hóa đơn chưa thanh toán</div>
                    <div class="recep-stat-box-val" data-metric="revUnpaidCount">${ov.unpaidInvoicesCount ?? 0}</div>
                </div>
            </div>
            <div class="report-chart-scroll">
                <div class="report-chart-canvas-wrap" style="height:260px;">
                    <canvas id="recepWeeklyRevenueChart"></canvas>
                </div>
            </div>
        </section>
    `;

    // Render DataTable for today appointments
    const apptWrap = document.getElementById('recepTodayAppointmentsWrap');
    if (apptWrap) {
        if (appts.length === 0) {
            renderEmptyState(apptWrap, {
                icon: 'calendar',
                title: 'Chưa có lịch hẹn hôm nay',
                message: 'Các lịch hẹn trong ngày sẽ hiển thị tại đây.',
                actionLabel: 'Đặt lịch cho bệnh nhân',
                onAction: () => { window.location.href = 'appointments.html'; }
            });
        } else {
            const dt = new DataTable({
                container: apptWrap,
                searchable: false,
                columns: [
                    {
                        key: 'time',
                        label: 'Giờ',
                        render: (_val, row) => `<strong>${escapeHtml(row.time || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.code || '')}</div>`
                    },
                    {
                        key: 'patientName',
                        label: 'Bệnh nhân',
                        render: (_val, row) => `<strong>${escapeHtml(row.patientName || 'Bệnh nhân')}</strong>`
                    },
                    {
                        key: 'doctorName',
                        label: 'Bác sĩ & Chuyên khoa',
                        render: (_val, row) => `
                            <div>${escapeHtml(row.doctorName || '—')}</div>
                            <div class="text-muted" style="font-size:12px;">${escapeHtml(row.specialty || '')}</div>
                        `
                    },
                    {
                        key: 'status',
                        label: 'Trạng thái',
                        render: (_val, row) => renderStatusBadge(row.status, { customMap: APPT_BADGE_MAP })
                    },
                    {
                        key: 'actions',
                        label: 'Thao tác',
                        render: (_val, row) => `
                            <button type="button" class="btn btn-sm btn-outline recep-appt-detail-btn" data-appt-id="${escapeHtml(String(row.id))}" aria-label="Xem chi tiết lịch hẹn ${escapeHtml(row.code || '')}" style="min-height:44px;">
                                Chi tiết
                            </button>
                        `
                    }
                ],
                pageSize: 6,
                emptyTitle: 'Chưa có lịch hẹn hôm nay',
                emptyDescription: 'Không có lịch hẹn trong ngày.'
            });
            dt.setData(appts);

            apptWrap.addEventListener('click', (e) => {
                const btn = e.target.closest('.recep-appt-detail-btn');
                if (!btn) return;
                const id = btn.getAttribute('data-appt-id');
                const found = appts.find(a => String(a.id) === String(id));
                if (found) openAppointmentDetailModal(found, btn);
            });
        }
    }

    document.getElementById('recepRefreshBtn')?.addEventListener('click', () => {
        loadDashboard({ showToastOnSuccess: true });
    });

    renderRevenueChart(weeklyRevenue);
    refreshIcons();
}

function formatVnTimeOnlyOrDate(isoStr) {
    return formatVnDateTimeShort(isoStr);
}

async function loadDashboard({ initial = false, showToastOnSuccess = false } = {}) {
    if (isLoading) return;
    isLoading = true;
    const root = document.getElementById('receptionDashboardRoot');
    if (initial && root && !lastLoadedData) {
        renderSkeleton(root, 4);
    }

    try {
        const res = await api.get('/reception/dashboard');
        lastLoadedData = res.data;
        renderDashboard(res.data);
        if (showToastOnSuccess) {
            Toast.success('Đã cập nhật số liệu tổng quan.');
        }
    } catch (err) {
        if (!lastLoadedData && root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải dữ liệu tổng quan Lễ tân.',
                onRetry: () => loadDashboard({ initial: true })
            });
        } else if (showToastOnSuccess) {
            Toast.error(err?.message || 'Không thể làm mới số liệu.');
        }
    } finally {
        isLoading = false;
    }
}

function setupAutoRefresh() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        if (!document.hidden) {
            loadDashboard({ initial: false });
        }
    }, POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            loadDashboard({ initial: false });
        }
    });

    window.addEventListener('storage', (e) => {
        if (e.key && e.key.startsWith('medismart_mock_')) {
            loadDashboard({ initial: false });
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeDetailModal();
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    const shell = initStaffShell({ allowedRoles: ['receptionist'], activePage: 'dashboard' });
    if (!shell) return;
    setupAutoRefresh();
    loadDashboard({ initial: true });
});
