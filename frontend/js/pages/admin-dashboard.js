/**
 * MediSmart - Admin Dashboard Page (ES Module)
 * Nối trực tiếp Backend REST API:
 * - GET /api/dashboard/overview (KPIs, Alerts, Recent Activities)
 * - GET /api/reports/revenue?from=...&to=... (Biểu đồ doanh thu 6 tháng)
 * - GET /api/reports/visits?from=...&to=... (Biểu đồ lượt khám 7 ngày)
 * - GET /api/appointments (Bảng lịch hẹn gần đây)
 * - PATCH /api/appointments/:id/confirm (Xác nhận nhanh lịch hẹn)
 */

import { api } from '../api.js';
import { getUserDisplay, requireAuth } from '../auth.js';
import { formatCurrency, formatNumber, formatDate, getGreeting, escapeHtml } from '../utils/helpers.js';
import { initApp, refreshIcons } from '../app.js';
import { openModal } from '../components/modal.js';
import { Toast } from '../components/toast.js';

// Trạng thái dùng chung của trang Tổng quan Quản trị (dữ liệu KPI, biểu đồ, bảng lịch hẹn)
const state = {
    overview: null,
    revenueSeries: null,
    visitsSeries: null,
    appointments: [],
    filterStatus: 'all',
    searchQuery: '',
    currentPage: 1,
    pageSize: 6,
    loading: {
        overview: true,
        charts: true,
        appointments: true
    },
    charts: {
        revenue: null,
        visits: null
    }
};

/**
 * Lấy chuỗi ngày YYYY-MM-DD theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), hỗ trợ cộng/trừ ngày
 */
function getVnDateStr(offsetDays = 0) {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(now);
    const y = Number(parts.find(p => p.type === 'year').value);
    const m = Number(parts.find(p => p.type === 'month').value);
    const d = Number(parts.find(p => p.type === 'day').value);
    const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
    return dt.toISOString().slice(0, 10);
}

/**
 * Tính ngày đầu tiên của khoảng 6 tháng gần nhất (YYYY-MM-DD) để truy vấn biểu đồ doanh thu
 */
function getSixMonthsStartStr() {
    const todayStr = getVnDateStr(0);
    const [y, m] = todayStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 6, 1));
    return dt.toISOString().slice(0, 10);
}

/**
 * Định dạng thời gian theo chuẩn Việt Nam (dd/mm/yyyy HH:mm)
 */
function formatDateTimeVn(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(d);
}

/**
 * Khởi tạo trang Admin Dashboard: kiểm tra quyền admin, dựng giao diện chào mừng, gắn sự kiện và tải dữ liệu song song
 */
export async function initDashboard() {
    if (!(await requireAuth(['admin']))) {
        return;
    }

    initApp();

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

    renderWelcomeSection();
    setupEventListeners();

    await Promise.all([
        loadOverview(),
        loadChartsData(),
        loadAppointments()
    ]);
}

/**
 * Hiển thị lời chào theo thời gian trong ngày và ngày tháng hiện tại
 */
function renderWelcomeSection() {
    const user = getUserDisplay();
    const greetingEl = document.getElementById('welcomeGreeting');
    const dateEl = document.getElementById('welcomeDate');

    if (greetingEl) {
        greetingEl.textContent = `${getGreeting()}, ${user.name}!`;
    }

    if (dateEl) {
        const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
        const now = new Date();
        dateEl.textContent = `Hôm nay là ${days[now.getDay()]}, ngày ${formatDate(now)}`;
    }
}

/**
 * Gọi API GET /api/dashboard/overview để lấy KPI, cảnh báo và nhật ký hoạt động gần đây
 */
async function loadOverview() {
    state.loading.overview = true;
    try {
        const response = await api.get('/dashboard/overview');
        if (!response.success || !response.data) {
            throw new Error(response.message || 'Không thể tải số liệu tổng quan.');
        }

        state.overview = response.data;
        renderKpiCards();
        renderAlerts();
        renderActivities();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải overview:', err);
        renderKpiError(err.message);
        renderAlertsError(err.message);
        renderActivitiesError(err.message);
    } finally {
        state.loading.overview = false;
    }
}

/**
 * Render 4 thẻ KPI tổng quan (bệnh nhân, lịch hẹn, lượt khám hoàn thành, doanh thu)
 */
function renderKpiCards() {
    const container = document.getElementById('kpiContainer');
    if (!container || !state.overview) return;

    const kpis = state.overview.kpis || {};
    const byStatus = kpis.todayAppointmentsByStatus || {};
    const pendingCount = Number(byStatus.pending || 0);
    const activeDoctors = Number(kpis.activeDoctors || 0);

    container.innerHTML = `
        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Tổng số bệnh nhân</div>
                <div class="kpi-icon primary">
                    <i data-lucide="users"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(kpis.totalPatients || 0)}</div>
            <div class="kpi-bottom">
                <span class="kpi-subtext">${formatNumber(activeDoctors)} bác sĩ đang hoạt động</span>
            </div>
        </div>

        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Lịch hẹn hôm nay</div>
                <div class="kpi-icon warning">
                    <i data-lucide="calendar"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(kpis.todayAppointmentsTotal || 0)}</div>
            <div class="kpi-bottom">
                <span class="kpi-trend neutral">
                    <i data-lucide="clock" style="width: 12px; height: 12px;"></i>
                    ${formatNumber(pendingCount)} chờ duyệt
                </span>
                <span class="kpi-subtext">${formatNumber(byStatus.confirmed || 0)} đã xác nhận</span>
            </div>
        </div>

        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Lượt khám đã hoàn thành</div>
                <div class="kpi-icon success">
                    <i data-lucide="check-circle"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(kpis.todayCompletedVisits || 0)}</div>
            <div class="kpi-bottom">
                <span class="kpi-subtext">Hoàn tất trong hôm nay</span>
            </div>
        </div>

        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Doanh thu hôm nay</div>
                <div class="kpi-icon secondary">
                    <i data-lucide="wallet"></i>
                </div>
            </div>
            <div class="kpi-value">${formatCurrency(kpis.todayRevenue || 0)}</div>
            <div class="kpi-bottom">
                <span class="kpi-subtext">Tháng này: ${formatCurrency(kpis.monthRevenue || 0)}</span>
            </div>
        </div>
    `;

    refreshIcons(container);
}

/**
 * Hiển thị trạng thái lỗi kèm nút thử lại khi tải KPI tổng quan thất bại
 */
function renderKpiError(message) {
    const container = document.getElementById('kpiContainer');
    if (!container) return;
    container.innerHTML = `
        <div style="grid-column: 1 / -1; padding: 24px; background: var(--surface); border: 1px dashed var(--danger); border-radius: var(--radius-xl); text-align: center;">
            <p style="color: var(--danger); font-size: 14px; margin-bottom: 8px;">Không thể tải dữ liệu chỉ số tổng quan: ${escapeHtml(message || 'Lỗi kết nối')}</p>
            <button type="button" class="btn btn-outline btn-sm" id="retryKpiBtn">
                <i data-lucide="rotate-cw" style="width: 14px; height: 14px;"></i> Thử lại
            </button>
        </div>
    `;
    refreshIcons(container);
    document.getElementById('retryKpiBtn')?.addEventListener('click', loadOverview);
}

/**
 * Tải song song dữ liệu báo cáo doanh thu 6 tháng và lượt khám 7 ngày từ Backend
 */
async function loadChartsData() {
    state.loading.charts = true;

    try {
        const todayStr = getVnDateStr(0);
        const sixMonthsStart = getSixMonthsStartStr();
        const sevenDaysStart = getVnDateStr(-6);

        const [revenueRes, visitsRes] = await Promise.all([
            api.get(`/reports/revenue?from=${sixMonthsStart}&to=${todayStr}`),
            api.get(`/reports/visits?from=${sevenDaysStart}&to=${todayStr}`)
        ]);

        // Gom doanh thu theo 6 tháng gần nhất (đơn vị triệu VNĐ)
        const monthBuckets = [];
        const [curY, curM] = todayStr.split('-').map(Number);
        for (let i = 5; i >= 0; i--) {
            const dt = new Date(Date.UTC(curY, curM - 1 - i, 1));
            const ym = dt.toISOString().slice(0, 7);
            const mm = ym.slice(5, 7);
            const yy = ym.slice(2, 4);
            monthBuckets.push({ ym, label: `T${Number(mm)}/${yy}`, total: 0 });
        }
        const monthMap = new Map(monthBuckets.map(b => [b.ym, b]));
        const revByDate = Array.isArray(revenueRes?.data?.byDate) ? revenueRes.data.byDate : [];
        revByDate.forEach(row => {
            const ym = String(row.date || '').slice(0, 7);
            const bucket = monthMap.get(ym);
            if (bucket) {
                bucket.total += Number(row.netRevenue ?? row.amount ?? 0);
            }
        });
        state.revenueSeries = {
            labels: monthBuckets.map(b => b.label),
            values: monthBuckets.map(b => Number((b.total / 1_000_000).toFixed(2))),
            unit: 'triệu VNĐ'
        };

        // Lượt khám theo 7 ngày gần nhất
        const dayBuckets = [];
        for (let i = -6; i <= 0; i++) {
            const iso = getVnDateStr(i);
            dayBuckets.push({
                date: iso,
                label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
                count: 0
            });
        }
        const dayMap = new Map(dayBuckets.map(b => [b.date, b]));
        const visByDate = Array.isArray(visitsRes?.data?.byDate) ? visitsRes.data.byDate : [];
        visByDate.forEach(row => {
            const key = String(row.date || '').slice(0, 10);
            const bucket = dayMap.get(key);
            if (bucket) bucket.count += Number(row.count || 0);
        });
        state.visitsSeries = {
            labels: dayBuckets.map(b => b.label),
            values: dayBuckets.map(b => b.count)
        };

        renderCharts();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải dữ liệu biểu đồ:', err);
    } finally {
        state.loading.charts = false;
    }
}

/**
 * Khởi tạo và vẽ biểu đồ đường doanh thu & biểu đồ cột lượt khám bằng Chart.js
 */
function renderCharts() {
    if (typeof Chart === 'undefined') {
        console.warn('[Dashboard] Chart.js chưa được nạp.');
        return;
    }

    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.color = '#64748B';

    const ctxRev = document.getElementById('chartRevenue');
    if (ctxRev && state.revenueSeries) {
        if (state.charts.revenue) state.charts.revenue.destroy();
        const { labels, values, unit } = state.revenueSeries;

        const gradient = ctxRev.getContext('2d').createLinearGradient(0, 0, 0, 260);
        gradient.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
        gradient.addColorStop(1, 'rgba(37, 99, 235, 0.00)');

        state.charts.revenue = new Chart(ctxRev, {
            type: 'line',
            data: {
                labels,
                datasets: [{
                    label: `Doanh thu (${unit})`,
                    data: values,
                    borderColor: '#2563EB',
                    backgroundColor: gradient,
                    borderWidth: 2.5,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: '#FFFFFF',
                    pointBorderColor: '#2563EB',
                    pointBorderWidth: 2,
                    pointRadius: 4,
                    pointHoverRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#0F172A',
                        padding: 10,
                        callbacks: {
                            label: (ctx) => ` Doanh thu thực thu: ${ctx.parsed.y} ${unit}`
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { size: 12 } } },
                    y: {
                        beginAtZero: true,
                        border: { dash: [4, 4] },
                        grid: { color: '#E2E8F0' },
                        ticks: { font: { size: 12 }, callback: (v) => `${v} tr` }
                    }
                }
            }
        });
    }

    const ctxVis = document.getElementById('chartVisits');
    if (ctxVis && state.visitsSeries) {
        if (state.charts.visits) state.charts.visits.destroy();
        const { labels, values } = state.visitsSeries;

        state.charts.visits = new Chart(ctxVis, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Lượt khám',
                    data: values,
                    backgroundColor: '#0D9488',
                    hoverBackgroundColor: '#0F766E',
                    borderRadius: 6,
                    barThickness: 22
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#0F172A',
                        padding: 10,
                        callbacks: {
                            label: (ctx) => ` Lượt khám: ${ctx.parsed.y} hồ sơ`
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { size: 12 } } },
                    y: {
                        beginAtZero: true,
                        border: { dash: [4, 4] },
                        grid: { color: '#E2E8F0' },
                        ticks: { precision: 0, font: { size: 12 } }
                    }
                }
            }
        });
    }
}

/**
 * Gọi API GET /api/appointments và lọc cục bộ theo từ khóa tìm kiếm để hiển thị bảng lịch hẹn
 */
async function loadAppointments() {
    state.loading.appointments = true;

    try {
        const params = new URLSearchParams();
        params.set('limit', '30');
        if (state.filterStatus !== 'all') {
            params.set('status', state.filterStatus);
        }

        const response = await api.get(`/appointments?${params.toString()}`);
        const rows = Array.isArray(response.data) ? response.data : [];

        const q = state.searchQuery.trim().toLowerCase();
        state.appointments = q
            ? rows.filter(a =>
                String(a.patientName || '').toLowerCase().includes(q) ||
                String(a.doctorName || '').toLowerCase().includes(q) ||
                String(a.specialtyName || '').toLowerCase().includes(q) ||
                `lk-${a.id}`.includes(q)
            )
            : rows;

        renderAppointmentsTable();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải lịch hẹn:', err);
        renderAppointmentsError(err.message);
    } finally {
        state.loading.appointments = false;
    }
}

/**
 * Render bảng danh sách lịch hẹn kèm phân trang và các nút xem chi tiết / xác nhận nhanh
 */
function renderAppointmentsTable() {
    const tbody = document.getElementById('appointmentsTableBody');
    const paginationEl = document.getElementById('tablePagination');
    const countBadge = document.getElementById('appointmentsCountBadge');

    if (!tbody) return;

    if (countBadge) {
        countBadge.textContent = `${state.appointments.length} lịch hẹn`;
    }

    if (state.appointments.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center" style="padding: 48px 16px;">
                    <div style="color: var(--text-muted); margin-bottom: 12px;">
                        <i data-lucide="calendar-x" style="width: 42px; height: 42px; margin: 0 auto; stroke-width: 1.5;"></i>
                    </div>
                    <div style="font-weight: 600; font-size: 15px; color: var(--text-primary); margin-bottom: 4px;">
                        Không có lịch hẹn nào
                    </div>
                    <div style="font-size: 13px; color: var(--text-muted);">
                        ${state.searchQuery ? 'Không tìm thấy kết quả phù hợp với từ khóa tìm kiếm.' : 'Chưa có lịch hẹn nào được ghi nhận trong danh mục này.'}
                    </div>
                </td>
            </tr>
        `;
        if (paginationEl) paginationEl.innerHTML = '';
        refreshIcons(tbody);
        return;
    }

    const totalPages = Math.ceil(state.appointments.length / state.pageSize) || 1;
    if (state.currentPage > totalPages) state.currentPage = totalPages;

    const startIndex = (state.currentPage - 1) * state.pageSize;
    const pagedItems = state.appointments.slice(startIndex, startIndex + state.pageSize);

    const statusBadgeMap = {
        pending: { label: 'Chờ xác nhận', badgeClass: 'badge-warning' },
        confirmed: { label: 'Đã xác nhận', badgeClass: 'badge-primary' },
        checked_in: { label: 'Đã check-in', badgeClass: 'badge-info' },
        in_progress: { label: 'Đang khám', badgeClass: 'badge-secondary' },
        completed: { label: 'Hoàn thành', badgeClass: 'badge-success' },
        cancelled: { label: 'Đã hủy', badgeClass: 'badge-danger' },
        no_show: { label: 'Vắng mặt', badgeClass: 'badge-secondary' }
    };

    const avatarColors = [
        { bg: '#DBEAFE', text: '#2563EB' },
        { bg: '#CCFBF1', text: '#0D9488' },
        { bg: '#EDE9FE', text: '#7C3AED' },
        { bg: '#DCFCE7', text: '#16A34A' },
        { bg: '#FEF3C7', text: '#D97706' }
    ];

    tbody.innerHTML = pagedItems.map((item, idx) => {
        const st = statusBadgeMap[item.status] || { label: item.status || '—', badgeClass: 'badge-secondary' };
        const color = avatarColors[idx % avatarColors.length];
        const name = item.patientName || 'Bệnh nhân';
        const initials = name.split(/\s+/).map(w => w[0]).slice(-2).join('').toUpperCase() || 'BN';
        const timeStr = String(item.startTime || '').slice(0, 5) || '—';
        const dateStr = item.appointmentDate ? formatDate(item.appointmentDate) : '—';

        return `
            <tr data-id="${item.id}">
                <td style="font-weight: 600; color: var(--primary); font-size: 13px;">${escapeHtml(`LK-${String(item.id).padStart(4, '0')}`)}</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div class="user-avatar-mini" style="background-color: ${color.bg}; color: ${color.text};">
                            ${escapeHtml(initials)}
                        </div>
                        <div>
                            <div style="font-weight: 500; color: var(--text-primary); font-size: 14px;">${escapeHtml(name)}</div>
                            <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(dateStr)}</div>
                        </div>
                    </div>
                </td>
                <td style="font-size: 13px; color: var(--text-secondary);">${escapeHtml(item.doctorName || 'Chưa phân công')}</td>
                <td><span class="badge badge-secondary" style="font-size: 11px;">${escapeHtml(item.specialtyName || 'Tổng quát')}</span></td>
                <td style="font-weight: 600; font-size: 13px;">${escapeHtml(timeStr)}</td>
                <td><span class="badge ${st.badgeClass}">${escapeHtml(st.label)}</span></td>
                <td style="text-align: right; padding-right: 16px;">
                    <div style="display: inline-flex; gap: 4px;">
                        <button type="button" class="btn btn-ghost btn-sm view-appt-btn" data-id="${item.id}" title="Xem chi tiết" style="padding: 5px 8px;">
                            <i data-lucide="eye" style="width: 15px; height: 15px;"></i>
                        </button>
                        ${item.status === 'pending' ? `
                            <button type="button" class="btn btn-ghost btn-sm confirm-appt-btn" data-id="${item.id}" title="Xác nhận" style="padding: 5px 8px; color: var(--success);">
                                <i data-lucide="check" style="width: 15px; height: 15px;"></i>
                            </button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    if (paginationEl) {
        if (totalPages <= 1) {
            paginationEl.innerHTML = '';
        } else {
            let pagesHtml = '';
            for (let i = 1; i <= totalPages; i++) {
                pagesHtml += `
                    <button type="button" class="page-btn ${i === state.currentPage ? 'active' : ''}" data-page="${i}">
                        ${i}
                    </button>
                `;
            }
            paginationEl.innerHTML = `
                <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 12px 16px; font-size: 12px; color: var(--text-secondary);">
                    <span>Hiển thị <strong>${startIndex + 1} - ${Math.min(startIndex + state.pageSize, state.appointments.length)}</strong> của <strong>${state.appointments.length}</strong> lịch hẹn</span>
                    <div style="display: flex; gap: 4px;">
                        <button type="button" class="page-btn" id="prevPageBtn" ${state.currentPage === 1 ? 'disabled' : ''}>
                            <i data-lucide="chevron-left" style="width: 14px; height: 14px;"></i>
                        </button>
                        ${pagesHtml}
                        <button type="button" class="page-btn" id="nextPageBtn" ${state.currentPage === totalPages ? 'disabled' : ''}>
                            <i data-lucide="chevron-right" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                </div>
            `;
        }
    }

    refreshIcons(tbody);
    if (paginationEl) refreshIcons(paginationEl);
}

/**
 * Hiển thị thông báo lỗi và nút thử lại khi tải danh sách lịch hẹn thất bại
 */
function renderAppointmentsError(message) {
    const tbody = document.getElementById('appointmentsTableBody');
    if (!tbody) return;
    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="text-center" style="padding: 32px 16px;">
                <p style="color: var(--danger); font-size: 14px; margin-bottom: 8px;">Lỗi tải dữ liệu lịch hẹn: ${escapeHtml(message || 'Lỗi kết nối')}</p>
                <button type="button" class="btn btn-outline btn-sm" id="retryApptsBtn">Thử lại</button>
            </td>
        </tr>
    `;
    document.getElementById('retryApptsBtn')?.addEventListener('click', loadAppointments);
}

/**
 * Tổng hợp và render danh sách cảnh báo vận hành (SOS quá hạn, thuốc hết hạn/sắp hết hạn, tồn kho thấp)
 */
function renderAlerts() {
    const container = document.getElementById('alertsContainer');
    if (!container || !state.overview) return;

    const a = state.overview.alerts || {};
    const items = [];

    if (Number(a.overdueSosCount || 0) > 0) {
        items.push({
            type: 'danger',
            icon: 'siren',
            title: `${a.overdueSosCount} yêu cầu SOS quá hạn xử lý`,
            desc: `Tổng cộng ${a.openSosCount || 0} yêu cầu SOS đang mở cần lễ tân tiếp nhận ngay.`,
            time: 'Khẩn cấp'
        });
    } else if (Number(a.openSosCount || 0) > 0) {
        items.push({
            type: 'warning',
            icon: 'phone-call',
            title: `${a.openSosCount} yêu cầu SOS đang mở`,
            desc: 'Có yêu cầu hỗ trợ khẩn cấp cần theo dõi tại quầy lễ tân.',
            time: 'Đang mở'
        });
    }

    if (Number(a.expiredBatchesCount || 0) > 0) {
        items.push({
            type: 'danger',
            icon: 'calendar-x',
            title: `${a.expiredBatchesCount} lô thuốc đã hết hạn sử dụng`,
            desc: 'Cần dược sĩ kiểm tra và thực hiện xuất hủy theo quy định.',
            time: 'Kho dược'
        });
    }

    if (Number(a.expiringSoonBatchesCount || 0) > 0) {
        items.push({
            type: 'warning',
            icon: 'clock',
            title: `${a.expiringSoonBatchesCount} lô thuốc sắp hết hạn`,
            desc: 'Các lô thuốc gần hạn cần ưu tiên xuất theo nguyên tắc FEFO.',
            time: 'Kho dược'
        });
    }

    if (Number(a.lowStockMedicinesCount || 0) > 0) {
        items.push({
            type: 'warning',
            icon: 'package-minus',
            title: `${a.lowStockMedicinesCount} thuốc dưới mức tồn kho tối thiểu`,
            desc: 'Cần lập kế hoạch nhập bổ sung để tránh gián đoạn cấp phát.',
            time: 'Kho dược'
        });
    }

    if (items.length === 0) {
        container.innerHTML = `
            <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                Hệ thống ổn định, không có cảnh báo cần xử lý.
            </div>
        `;
        return;
    }

    container.innerHTML = items.map(item => `
        <div class="alert-card-item ${item.type}">
            <div class="alert-item-icon">
                <i data-lucide="${item.icon}"></i>
            </div>
            <div class="alert-item-content">
                <div class="alert-item-title">${escapeHtml(item.title)}</div>
                <div class="alert-item-desc">${escapeHtml(item.desc)}</div>
                <div class="alert-item-time">${escapeHtml(item.time)}</div>
            </div>
        </div>
    `).join('');

    refreshIcons(container);
}

/**
 * Hiển thị thông báo lỗi tại khu vực cảnh báo vận hành
 */
function renderAlertsError(message) {
    const container = document.getElementById('alertsContainer');
    if (!container) return;
    container.innerHTML = `<div style="padding: 16px; color: var(--danger); font-size: 13px;">Lỗi tải cảnh báo: ${escapeHtml(message || '')}</div>`;
}

/**
 * Render luồng hoạt động hệ thống gần đây (tối đa 6 bản ghi mới nhất)
 */
function renderActivities() {
    const container = document.getElementById('recentActivityFeed');
    if (!container || !state.overview) return;

    const activities = Array.isArray(state.overview.recentActivities) ? state.overview.recentActivities : [];

    if (activities.length === 0) {
        container.innerHTML = `
            <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                Chưa có hoạt động mới nào được ghi nhận.
            </div>
        `;
        return;
    }

    container.innerHTML = activities.slice(0, 6).map(item => {
        const actor = item.actorName || 'Hệ thống';
        const action = item.action || 'Thao tác';
        const target = item.tableName ? `${item.tableName}${item.recordId ? ` #${item.recordId}` : ''}` : '';
        return `
            <div class="activity-mini-item">
                <div class="activity-mini-dot primary"></div>
                <div style="flex: 1;">
                    <div style="font-size: 13px; color: var(--text-primary); line-height: 1.4;">
                        <strong>${escapeHtml(actor)}</strong> — ${escapeHtml(action)}${target ? ` (${escapeHtml(target)})` : ''}
                    </div>
                    <div style="font-size: 11px; color: var(--text-muted); margin-top: 3px;">${escapeHtml(formatDateTimeVn(item.createdAt))}</div>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Hiển thị thông báo lỗi tại khu vực nhật ký hoạt động gần đây
 */
function renderActivitiesError(message) {
    const container = document.getElementById('recentActivityFeed');
    if (!container) return;
    container.innerHTML = `<div style="padding: 16px; color: var(--danger); font-size: 13px;">Lỗi tải nhật ký hoạt động: ${escapeHtml(message || '')}</div>`;
}

/**
 * Gắn toàn bộ sự kiện tìm kiếm (debounce), lọc trạng thái, phân trang và thao tác trên bảng lịch hẹn
 */
function setupEventListeners() {
    const searchInput = document.getElementById('appointmentSearchInput');
    if (searchInput) {
        let timer = null;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                state.searchQuery = e.target.value;
                state.currentPage = 1;
                loadAppointments();
            }, 300);
        });
    }

    const filterTabs = document.querySelectorAll('.filter-tab-btn');
    filterTabs.forEach(btn => {
        btn.addEventListener('click', () => {
            filterTabs.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.filterStatus = btn.dataset.status || 'all';
            state.currentPage = 1;
            loadAppointments();
        });
    });

    const paginationContainer = document.getElementById('tablePagination');
    if (paginationContainer) {
        paginationContainer.addEventListener('click', (e) => {
            const pageBtn = e.target.closest('.page-btn');
            if (!pageBtn || pageBtn.disabled) return;

            if (pageBtn.id === 'prevPageBtn') {
                if (state.currentPage > 1) {
                    state.currentPage--;
                    renderAppointmentsTable();
                }
            } else if (pageBtn.id === 'nextPageBtn') {
                const totalPages = Math.ceil(state.appointments.length / state.pageSize);
                if (state.currentPage < totalPages) {
                    state.currentPage++;
                    renderAppointmentsTable();
                }
            } else if (pageBtn.dataset.page) {
                state.currentPage = parseInt(pageBtn.dataset.page, 10);
                renderAppointmentsTable();
            }
        });
    }

    const tbody = document.getElementById('appointmentsTableBody');
    if (tbody) {
        tbody.addEventListener('click', (e) => {
            const viewBtn = e.target.closest('.view-appt-btn');
            if (viewBtn) {
                const id = parseInt(viewBtn.dataset.id, 10);
                const appt = state.appointments.find(a => a.id === id);
                if (appt) showAppointmentDetail(appt);
                return;
            }

            const confirmBtn = e.target.closest('.confirm-appt-btn');
            if (confirmBtn) {
                const id = parseInt(confirmBtn.dataset.id, 10);
                quickConfirmAppointment(id);
            }
        });
    }

    // Nút "Tạo lịch khám mới" điều hướng sang trang Quản lý lịch hẹn lễ tân (có kiểm tra slot & ngày nghỉ thật)
    const openCreateBtn = document.getElementById('openCreateApptModalBtn');
    if (openCreateBtn) {
        openCreateBtn.addEventListener('click', () => {
            window.location.href = '../reception/appointments.html';
        });
    }
}

/**
 * Mở modal xem thông tin chi tiết của một lịch hẹn được chọn
 */
function showAppointmentDetail(item) {
    const modalBody = document.getElementById('viewApptModalBody');
    if (!modalBody) return;

    const statusLabelMap = {
        pending: 'Chờ xác nhận',
        confirmed: 'Đã xác nhận',
        checked_in: 'Đã check-in',
        in_progress: 'Đang khám',
        completed: 'Hoàn thành',
        cancelled: 'Đã hủy',
        no_show: 'Vắng mặt'
    };

    const statusClass = item.status === 'completed'
        ? 'badge-success'
        : item.status === 'confirmed'
            ? 'badge-primary'
            : item.status === 'cancelled'
                ? 'badge-danger'
                : 'badge-warning';

    modalBody.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--border-light); padding-bottom: 16px; margin-bottom: 20px;">
            <div>
                <span style="font-size: 12px; color: var(--text-muted);">Mã lịch hẹn:</span>
                <div style="font-size: 18px; font-weight: 700; color: var(--primary);">${escapeHtml(`LK-${String(item.id).padStart(4, '0')}`)}</div>
            </div>
            <div>
                <span class="badge ${statusClass}" style="font-size: 13px; padding: 4px 12px;">
                    ${escapeHtml(statusLabelMap[item.status] || item.status || '—')}
                </span>
            </div>
        </div>

        <div class="form-grid-2" style="margin-bottom: 16px;">
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Họ tên bệnh nhân</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${escapeHtml(item.patientName || '—')}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Thời gian khám</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${escapeHtml(String(item.startTime || '').slice(0, 5))} - ${escapeHtml(item.appointmentDate ? formatDate(item.appointmentDate) : '—')}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Bác sĩ phụ trách</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${escapeHtml(item.doctorName || 'Chưa phân công')}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Chuyên khoa</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${escapeHtml(item.specialtyName || 'Nội tổng quát')}</div>
            </div>
        </div>

        <div style="margin-bottom: 16px;">
            <label style="font-size: 12px; color: var(--text-muted); display: block; margin-bottom: 4px;">Lý do khám / Triệu chứng ban đầu</label>
            <div style="background-color: var(--bg); border-radius: var(--radius-md); padding: 12px; font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                ${escapeHtml(item.reason || 'Bệnh nhân đăng ký khám theo yêu cầu.')}
            </div>
        </div>
    `;

    openModal('viewApptModal');
}

/**
 * Gọi API PATCH /api/appointments/:id/confirm để xác nhận nhanh lịch hẹn đang chờ và tải lại dữ liệu
 */
async function quickConfirmAppointment(id) {
    try {
        await api.patch(`/appointments/${id}/confirm`, {});
        if (Toast) {
            Toast.success('Đã xác nhận lịch hẹn thành công!', 'Thành công');
        }
        await Promise.all([loadAppointments(), loadOverview()]);
    } catch (err) {
        if (Toast) {
            Toast.error(err.message || 'Không thể xác nhận lịch hẹn.', 'Lỗi');
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initDashboard();
});
