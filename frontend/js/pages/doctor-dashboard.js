/**
 * MediSmart - Doctor Dashboard (ES Module)
 * Vai trò: doctor. Chỉ hiển thị dữ liệu thuộc phạm vi bác sĩ được phân công (GET /doctor/dashboard).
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
import { escapeHtml, formatDate } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 8000;

const APPT_STATUS_MAP = {
    pending: { label: 'Chờ xác nhận', variant: 'warning' },
    confirmed: { label: 'Đã xác nhận', variant: 'info' },
    checked_in: { label: 'Đã check-in', variant: 'primary' },
    in_progress: { label: 'Đang khám', variant: 'primary' },
    completed: { label: 'Hoàn thành', variant: 'success' },
    cancelled: { label: 'Đã hủy', variant: 'danger' },
    no_show: { label: 'Vắng mặt', variant: 'neutral' }
};

const PRIORITY_BADGE_MAP = {
    critical: { label: 'Khẩn cấp', variant: 'danger' },
    elderly: { label: 'Người cao tuổi', variant: 'warning' },
    pregnant: { label: 'Thai phụ', variant: 'warning' },
    child: { label: 'Trẻ nhỏ', variant: 'info' },
    normal: { label: 'Thường', variant: 'neutral' }
};

const NOTIF_META = {
    checked_in: { label: 'Check-in mới', variant: 'primary' },
    draft_record: { label: 'Hồ sơ nháp', variant: 'warning' },
    new_appointment: { label: 'Lịch sắp tới', variant: 'info' },
    cancelled: { label: 'Lịch bị hủy', variant: 'danger' }
};

let pollTimer = null;
let selectedScheduleDate = '';
let lastData = null;
let isFetching = false;
let dailyChart = null;
let specChart = null;

function getVnHms() {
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

function formatVnTimeShort(isoStr) {
    if (!isoStr) return '';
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
        return '';
    }
}

function renderCharts(charts) {
    if (typeof window.Chart === 'undefined') return;

    const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#2563EB';
    const successColor = getComputedStyle(document.documentElement).getPropertyValue('--success').trim() || '#16A34A';
    const infoColor = getComputedStyle(document.documentElement).getPropertyValue('--info').trim() || '#0EA5E9';
    const warningColor = getComputedStyle(document.documentElement).getPropertyValue('--warning').trim() || '#F59E0B';

    const dailyCanvas = document.getElementById('docDailyVisitsChart');
    if (dailyCanvas) {
        if (dailyChart) { dailyChart.destroy(); dailyChart = null; }
        const series = Array.isArray(charts?.dailyVisits) ? charts.dailyVisits : [];
        dailyChart = new window.Chart(dailyCanvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: series.map(d => d.label),
                datasets: [
                    {
                        label: 'Tổng lịch hẹn',
                        data: series.map(d => d.total),
                        backgroundColor: infoColor,
                        borderRadius: 6
                    },
                    {
                        label: 'Đã hoàn thành',
                        data: series.map(d => d.completed),
                        backgroundColor: successColor,
                        borderRadius: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } }
                }
            }
        });
    }

    const specCanvas = document.getElementById('docSpecialtyChart');
    if (specCanvas) {
        if (specChart) { specChart.destroy(); specChart = null; }
        const specs = Array.isArray(charts?.bySpecialty) ? charts.bySpecialty : [];
        const hasData = specs.length > 0;
        specChart = new window.Chart(specCanvas.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: hasData ? specs.map(s => s.name) : ['Chưa có dữ liệu'],
                datasets: [{
                    data: hasData ? specs.map(s => s.count) : [1],
                    backgroundColor: hasData
                        ? [primaryColor, successColor, warningColor, infoColor]
                        : ['#CBD5E1']
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'bottom' }
                }
            }
        });
    }
}

function renderDashboard(data) {
    const root = document.getElementById('doctorDashboardRoot');
    if (!root) return;

    const stats = data.todayStats || {};
    const schedule = Array.isArray(data.schedule) ? data.schedule : [];
    const queue = Array.isArray(data.queue) ? data.queue : [];
    const notifications = Array.isArray(data.notifications) ? data.notifications : [];
    const charts = data.charts || {};
    const comp = charts.completionRate || { completed: 0, total: 0, ratePct: 0 };

    if (!selectedScheduleDate) selectedScheduleDate = data.scheduleDate || data.today;

    root.innerHTML = `
        ${buildStaffWelcomeBannerHtml({
            roleLabel: 'Bác sĩ',
            pills: [
                `Hôm nay: ${formatDate(data.today)}`,
                `Đang chờ khám: ${stats.waiting ?? 0}`,
                `Đã khám xong: ${stats.completed ?? 0}`
            ],
            description: 'Quản lý lịch khám theo ngày, gọi số từ hàng đợi, thực hiện khám bệnh, kê đơn điện tử và theo dõi lịch sử bệnh nhân.'
        })}
        <section class="doc-dash-header">
            <div>
                <h2>Tổng quan Ca trực Bác sĩ</h2>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:var(--font-size-sm);color:var(--text-secondary);">
                    <span>Hôm nay: <strong>${escapeHtml(formatDate(data.today))}</strong></span>
                    <span>•</span>
                    <span id="docDashUpdatedAt">Cập nhật lúc ${escapeHtml(getVnHms())}</span>
                </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);">
                <button type="button" class="btn btn-outline" id="docRefreshBtn" style="min-height:44px;">
                    <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                    <span>Làm mới</span>
                </button>
                <a href="queue.html" class="btn btn-primary" style="min-height:44px;">
                    <i data-lucide="users" style="width:16px;height:16px;"></i>
                    <span>Mở hàng chờ khám</span>
                </a>
            </div>
        </section>

        <!-- 1. Thống kê hôm nay (6 chỉ số) -->
        <section class="doc-kpi-grid" aria-label="Thống kê hôm nay của bác sĩ">
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Được phân công</div>
                <div class="doc-kpi-val" data-metric="assignedTotal">${stats.assignedTotal ?? 0}</div>
            </div>
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Đang chờ khám</div>
                <div class="doc-kpi-val" data-metric="waitingCount" style="color:var(--warning);">${stats.waitingCount ?? 0}</div>
            </div>
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Đang khám</div>
                <div class="doc-kpi-val" data-metric="inProgressCount" style="color:var(--primary);">${stats.inProgressCount ?? 0}</div>
            </div>
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Đã khám xong</div>
                <div class="doc-kpi-val" data-metric="completedCount" style="color:var(--success);">${stats.completedCount ?? 0}</div>
            </div>
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Chưa đến</div>
                <div class="doc-kpi-val" data-metric="notArrivedCount">${stats.notArrivedCount ?? 0}</div>
            </div>
            <div class="doc-kpi-card">
                <div class="doc-kpi-label">Lịch hẹn sắp tới</div>
                <div class="doc-kpi-val" data-metric="upcomingCount" style="color:var(--info);">${stats.upcomingCount ?? 0}</div>
            </div>
        </section>

        <!-- 2, 3, 4. Lịch làm việc + Hàng chờ + Thông báo -->
        <div class="doc-main-grid">
            <section class="doc-card" aria-label="Lịch làm việc theo ngày">
                <div class="doc-card-header">
                    <h3 class="doc-card-title">
                        <i data-lucide="calendar-days" style="width:18px;height:18px;color:var(--primary);"></i>
                        <span>Lịch làm việc (${schedule.length})</span>
                    </h3>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <label for="docScheduleDateInput" class="form-label" style="margin:0;font-size:12px;">Ngày:</label>
                        <input type="date" id="docScheduleDateInput" class="form-input" value="${escapeHtml(data.scheduleDate || data.today)}" style="min-height:40px;width:auto;">
                    </div>
                </div>
                <div id="docScheduleTableWrap"></div>
            </section>

            <div class="doc-side-stack">
                <!-- 3. Hàng chờ -->
                <section class="doc-card" aria-label="Hàng chờ khám">
                    <div class="doc-card-header">
                        <h3 class="doc-card-title">
                            <i data-lucide="list-ordered" style="width:18px;height:18px;color:var(--primary);"></i>
                            <span>Hàng chờ (${queue.length})</span>
                        </h3>
                        <a href="queue.html" class="btn btn-sm btn-outline" style="min-height:36px;">Đi tới Hàng chờ →</a>
                    </div>
                    <div class="doc-list-stack" id="docQueueList">
                        ${queue.length > 0 ? queue.map(q => `
                            <div class="doc-list-item">
                                <div class="doc-list-item-top">
                                    <strong>${escapeHtml(q.patientName)}</strong>
                                    ${renderQueueTicketBadge(q.ticketCode, q.status)}
                                </div>
                                <div style="font-size:var(--font-size-xs);color:var(--text-secondary);">
                                    ${escapeHtml(q.reason || 'Khám chuyên khoa')}
                                </div>
                                <div class="doc-list-item-top" style="margin-top:4px;font-size:var(--font-size-xs);">
                                    <span>
                                        ${renderStatusBadge(q.priority, { customMap: PRIORITY_BADGE_MAP })}
                                        ${q.hasAllergies ? ' <span class="badge badge-danger">Dị ứng</span>' : ''}
                                    </span>
                                    <span class="text-muted">Chờ: <strong>${q.waitMinutes} phút</strong></span>
                                </div>
                            </div>
                        `).join('') : '<div class="text-muted" style="font-size:var(--font-size-sm);">Hiện không có bệnh nhân trong hàng chờ.</div>'}
                    </div>
                </section>

                <!-- 4. Thông báo -->
                <section class="doc-card" aria-label="Thông báo bác sĩ">
                    <div class="doc-card-header">
                        <h3 class="doc-card-title">
                            <i data-lucide="bell" style="width:18px;height:18px;color:var(--warning);"></i>
                            <span>Thông báo (${notifications.length})</span>
                        </h3>
                    </div>
                    <div class="doc-list-stack" id="docNotificationsList">
                        ${notifications.length > 0 ? notifications.slice(0, 6).map(n => {
                            const meta = NOTIF_META[n.type] || { label: 'Thông báo', variant: 'info' };
                            return `
                                <div class="doc-list-item">
                                    <div class="doc-list-item-top">
                                        <span class="badge badge-${escapeHtml(meta.variant)}">${escapeHtml(meta.label)}</span>
                                        <span class="text-muted" style="font-size:11px;">${escapeHtml(formatVnTimeShort(n.time))}</span>
                                    </div>
                                    <strong style="font-size:var(--font-size-sm);">${escapeHtml(n.title)}</strong>
                                    <div style="font-size:var(--font-size-xs);color:var(--text-secondary);">${escapeHtml(n.message)}</div>
                                    ${n.link ? `<div><a href="${escapeHtml(n.link)}" style="font-size:12px;color:var(--primary);font-weight:500;">Mở xử lý →</a></div>` : ''}
                                </div>
                            `;
                        }).join('') : '<div class="text-muted" style="font-size:var(--font-size-sm);">Chưa có thông báo mới.</div>'}
                    </div>
                </section>
            </div>
        </div>

        <!-- 5. Biểu đồ -->
        <section class="doc-card" aria-label="Biểu đồ hoạt động khám">
            <div class="doc-card-header">
                <h3 class="doc-card-title">
                    <i data-lucide="bar-chart-2" style="width:18px;height:18px;color:var(--primary);"></i>
                    <span>Thống kê lượt khám 7 ngày & Chuyên khoa</span>
                </h3>
                <div class="badge badge-success" data-metric="completionRate">
                    Tỷ lệ hoàn thành: ${comp.ratePct}% (${comp.completed}/${comp.total})
                </div>
            </div>
            <div class="doc-charts-grid">
                <div class="report-chart-scroll">
                    <div class="report-chart-canvas-wrap" style="height:240px;">
                        <canvas id="docDailyVisitsChart" aria-label="Biểu đồ số lượt khám theo ngày"></canvas>
                    </div>
                </div>
                <div class="report-chart-scroll">
                    <div class="report-chart-canvas-wrap" style="height:240px;">
                        <canvas id="docSpecialtyChart" aria-label="Biểu đồ số bệnh nhân theo chuyên khoa"></canvas>
                    </div>
                </div>
            </div>
        </section>
    `;

    const schedWrap = document.getElementById('docScheduleTableWrap');
    if (schedWrap) {
        if (schedule.length === 0) {
            renderEmptyState(schedWrap, {
                icon: 'calendar',
                title: 'Không có lịch khám trong ngày này',
                message: 'Chọn ngày khác hoặc kiểm tra hàng chờ.'
            });
        } else {
            const dt = new DataTable({
                container: schedWrap,
                searchable: false,
                pageSize: 8,
                columns: [
                    {
                        key: 'time',
                        label: 'Giờ',
                        render: (_v, row) => `<strong>${escapeHtml(row.time || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.code || '')}</div>`
                    },
                    {
                        key: 'patientName',
                        label: 'Bệnh nhân',
                        render: (_v, row) => `<strong>${escapeHtml(row.patientName)}</strong>`
                    },
                    {
                        key: 'specialty',
                        label: 'Chuyên khoa & Lý do',
                        render: (_v, row) => `
                            <div>${escapeHtml(row.specialty)}</div>
                            <div class="text-muted" style="font-size:12px;">${escapeHtml(row.reason)}</div>
                        `
                    },
                    {
                        key: 'ticketCode',
                        label: 'STT',
                        render: (_v, row) => row.ticketCode
                            ? renderQueueTicketBadge(row.ticketCode, row.status === 'in_progress' ? 'in_progress' : (row.status === 'completed' ? 'done' : 'waiting'))
                            : '<span class="text-muted">Chưa check-in</span>'
                    },
                    {
                        key: 'status',
                        label: 'Trạng thái',
                        render: (_v, row) => renderStatusBadge(row.status, { customMap: APPT_STATUS_MAP })
                    },
                    {
                        key: 'actions',
                        label: 'Khám',
                        render: (_v, row) => row.status !== 'cancelled'
                            ? `<a href="exam.html?appointmentId=${escapeHtml(String(row.id))}" class="btn btn-sm btn-outline" style="white-space:nowrap;">Khám</a>`
                            : '—'
                    }
                ]
            });
            dt.setData(schedule);
        }
    }

    document.getElementById('docScheduleDateInput')?.addEventListener('change', (e) => {
        selectedScheduleDate = e.target.value;
        loadDoctorDashboard({ showToast: false });
    });

    document.getElementById('docRefreshBtn')?.addEventListener('click', () => {
        loadDoctorDashboard({ showToast: true });
    });

    renderCharts(charts);
    refreshIcons();
}

async function loadDoctorDashboard({ initial = false, showToast = false } = {}) {
    if (isFetching) return;
    isFetching = true;
    const root = document.getElementById('doctorDashboardRoot');
    if (initial && root && !lastData) {
        renderSkeleton(root, 4);
    }
    try {
        const qs = selectedScheduleDate ? `?date=${encodeURIComponent(selectedScheduleDate)}` : '';
        const res = await api.get(`/doctor/dashboard${qs}`);
        lastData = res.data;
        renderDashboard(res.data);
        if (showToast) Toast.success('Đã cập nhật số liệu bác sĩ.');
    } catch (err) {
        if (!lastData && root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải tổng quan bác sĩ.',
                onRetry: () => loadDoctorDashboard({ initial: true })
            });
        }
    } finally {
        isFetching = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const shell = initStaffShell({ allowedRoles: ['doctor'], activePage: 'dashboard' });
    if (!shell) return;

    loadDoctorDashboard({ initial: true });

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        if (!document.hidden) loadDoctorDashboard();
    }, POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) loadDoctorDashboard();
    });

    window.addEventListener('storage', (e) => {
        if (e.key && e.key.startsWith('medismart_mock_')) {
            loadDoctorDashboard();
        }
    });
});
