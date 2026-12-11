/**
 * MediSmart - Admin Dashboard Page (ES Module)
 * Quản lý toàn bộ giao diện và logic Dashboard:
 * - Dữ liệu lấy từ API/Mock API (/dashboard/overview, /dashboard/revenue, /dashboard/visits, /dashboard/appointments, /dashboard/activities, /dashboard/alerts)
 * - Quản lý đầy đủ Loading State, Empty State, Error State
 * - Không hardcode số liệu thống kê hoặc mảng giá trị trong file này
 * - Phân quyền và thông tin người dùng lấy trực tiếp từ Auth Module
 */

import { api } from '../api.js';
import { auth, getUserDisplay, requireAuth } from '../auth.js';
import { formatCurrency, formatNumber, formatDate, getGreeting } from '../utils/helpers.js';
import { initApp, refreshIcons } from '../app.js';
import { openModal, closeModal } from '../components/modal.js';
import { Toast } from '../components/toast.js';

// State lưu trữ dữ liệu Dashboard nhận từ API
const state = {
    overview: null,
    revenueData: null,
    visitsData: null,
    appointments: [],
    activities: [],
    alerts: [],
    filterStatus: 'all',
    searchQuery: '',
    revenuePeriod: '6m',
    currentPage: 1,
    pageSize: 6,
    loading: {
        overview: true,
        charts: true,
        appointments: true,
        activities: true
    },
    error: {
        overview: null,
        charts: null,
        appointments: null,
        activities: null
    },
    charts: {
        revenue: null,
        visits: null
    }
};

/**
 * Khởi tạo toàn bộ trang Dashboard
 */
export async function initDashboard() {
    // 1. Kiểm tra quyền truy cập (Chỉ Admin được truy cập Admin Dashboard)
    // Nếu vai trò khác (Bác sĩ, Lễ tân...) hàm requireAuth sẽ chuyển hướng về Dashboard phù hợp
    if (!requireAuth(['admin'])) {
        return;
    }

    // 2. Khởi tạo Layout Core (Sidebar, Header, Modal)
    initApp();

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

    // 3. Render thông tin chào mừng cá nhân hóa
    renderWelcomeSection();

    // 4. Đăng ký sự kiện giao diện
    setupEventListeners();

    // 5. Tải dữ liệu song song từ API
    await Promise.all([
        loadOverviewKpi(),
        loadChartsData(),
        loadAppointments(),
        loadActivitiesAndAlerts()
    ]);
}

/**
 * Hiển thị Header chào mừng cá nhân hóa theo phiên đăng nhập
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
        const dayName = days[now.getDay()];
        dateEl.textContent = `Hôm nay là ${dayName}, ngày ${formatDate(now)}`;
    }
}

/**
 * API Call: Tải dữ liệu KPI Cards từ GET /api/dashboard/overview
 */
async function loadOverviewKpi() {
    const container = document.getElementById('kpiContainer');
    state.loading.overview = true;

    try {
        const response = await api.get('/dashboard/overview');
        if (!response.success || !response.data) {
            throw new Error(response.message || 'Không thể tải số liệu tổng quan.');
        }

        state.overview = response.data;
        state.error.overview = null;
        renderKpiCards();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải KPI overview:', err);
        state.error.overview = err.message;
        renderKpiError(err.message);
    } finally {
        state.loading.overview = false;
    }
}

/**
 * Render 4 thẻ KPI dựa trên dữ liệu API thực tế
 */
function renderKpiCards() {
    const container = document.getElementById('kpiContainer');
    if (!container || !state.overview) return;

    const { totalPatients, todayAppointments, completedVisits, todayRevenue } = state.overview;

    container.innerHTML = `
        <!-- Card 1: Tổng số bệnh nhân -->
        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Tổng số bệnh nhân</div>
                <div class="kpi-icon primary">
                    <i data-lucide="users"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(totalPatients.value)}</div>
            <div class="kpi-bottom">
                ${totalPatients.growthRate != null ? `
                    <span class="kpi-trend up">
                        <i data-lucide="trending-up" style="width: 12px; height: 12px;"></i>
                        +${totalPatients.growthRate}%
                    </span>
                    <span class="kpi-subtext">${totalPatients.compareLabel}</span>
                ` : `
                    <span class="kpi-subtext">Hồ sơ bệnh nhân lưu trữ</span>
                `}
            </div>
        </div>

        <!-- Card 2: Lịch hẹn hôm nay -->
        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Lịch hẹn hôm nay</div>
                <div class="kpi-icon warning">
                    <i data-lucide="calendar"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(todayAppointments.value)}</div>
            <div class="kpi-bottom">
                <span class="kpi-trend neutral">
                    <i data-lucide="clock" style="width: 12px; height: 12px;"></i>
                    ${todayAppointments.pendingCount} chờ duyệt
                </span>
                <span class="kpi-subtext">${todayAppointments.compareLabel}</span>
            </div>
        </div>

        <!-- Card 3: Số lượt khám hoàn thành -->
        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Lượt khám đã hoàn thành</div>
                <div class="kpi-icon success">
                    <i data-lucide="check-circle"></i>
                </div>
            </div>
            <div class="kpi-value">${formatNumber(completedVisits.value)}</div>
            <div class="kpi-bottom">
                ${completedVisits.growthRate != null ? `
                    <span class="kpi-trend up">
                        <i data-lucide="trending-up" style="width: 12px; height: 12px;"></i>
                        +${completedVisits.growthRate}%
                    </span>
                    <span class="kpi-subtext">${completedVisits.compareLabel}</span>
                ` : `
                    <span class="kpi-subtext">Hôm nay</span>
                `}
            </div>
        </div>

        <!-- Card 4: Doanh thu hôm nay -->
        <div class="kpi-card">
            <div class="kpi-card-top">
                <div class="kpi-label">Doanh thu hôm nay</div>
                <div class="kpi-icon secondary">
                    <i data-lucide="wallet"></i>
                </div>
            </div>
            <div class="kpi-value">${formatCurrency(todayRevenue.value)}</div>
            <div class="kpi-bottom">
                <span class="kpi-trend up">
                    <i data-lucide="trending-up" style="width: 12px; height: 12px;"></i>
                    +${todayRevenue.growthRate}%
                </span>
                <span class="kpi-subtext">Tháng này: ${formatCurrency(todayRevenue.monthRevenue)}</span>
            </div>
        </div>
    `;

    refreshIcons(container);
}

/**
 * Hiển thị trạng thái lỗi cho KPI Cards
 */
function renderKpiError(message) {
    const container = document.getElementById('kpiContainer');
    if (!container) return;
    container.innerHTML = `
        <div style="grid-column: 1 / -1; padding: 24px; background: var(--surface); border: 1px dashed var(--danger); border-radius: var(--radius-xl); text-align: center;">
            <p style="color: var(--danger); font-size: 14px; margin-bottom: 8px;">Không thể tải dữ liệu chỉ số tổng quan: ${message}</p>
            <button type="button" class="btn btn-outline btn-sm" id="retryKpiBtn">
                <i data-lucide="rotate-cw" style="width: 14px; height: 14px;"></i> Thử lại
            </button>
        </div>
    `;
    refreshIcons(container);
    document.getElementById('retryKpiBtn')?.addEventListener('click', loadOverviewKpi);
}

/**
 * API Call: Tải dữ liệu biểu đồ từ GET /api/dashboard/revenue & GET /api/dashboard/visits
 */
async function loadChartsData() {
    state.loading.charts = true;

    try {
        const [revenueRes, visitsRes] = await Promise.all([
            api.get(`/dashboard/revenue?period=${state.revenuePeriod}`),
            api.get('/dashboard/visits')
        ]);

        if (revenueRes.success) state.revenueData = revenueRes.data;
        if (visitsRes.success) state.visitsData = visitsRes.data;

        renderCharts();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải dữ liệu biểu đồ:', err);
        state.error.charts = err.message;
    } finally {
        state.loading.charts = false;
    }
}

/**
 * Vẽ 2 biểu đồ Analytics từ dữ liệu API
 */
function renderCharts() {
    if (typeof Chart === 'undefined') {
        console.warn('[Dashboard] Chart.js chưa được nạp.');
        return;
    }

    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.color = '#64748B';

    // 1. Biểu đồ Doanh thu (Line chart)
    const ctxRev = document.getElementById('chartRevenue');
    if (ctxRev && state.revenueData) {
        if (state.charts.revenue) state.charts.revenue.destroy();

        const { labels, values, unit } = state.revenueData;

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
                        titleFont: { size: 12, weight: '600' },
                        bodyFont: { size: 13 },
                        callbacks: {
                            label: (ctx) => ` Doanh thu: ${ctx.parsed.y} ${unit}`
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { font: { size: 12 } }
                    },
                    y: {
                        border: { dash: [4, 4] },
                        grid: { color: '#E2E8F0' },
                        ticks: {
                            font: { size: 12 },
                            callback: (v) => `${v} tr`
                        }
                    }
                }
            }
        });
    }

    // 2. Biểu đồ Lượt khám (Bar chart)
    const ctxVis = document.getElementById('chartVisits');
    if (ctxVis && state.visitsData) {
        if (state.charts.visits) state.charts.visits.destroy();

        const { labels, values } = state.visitsData;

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
                            label: (ctx) => ` Tiếp nhận: ${ctx.parsed.y} bệnh nhân`
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { font: { size: 12 } }
                    },
                    y: {
                        border: { dash: [4, 4] },
                        grid: { color: '#E2E8F0' },
                        ticks: {
                            stepSize: 10,
                            font: { size: 12 }
                        }
                    }
                }
            }
        });
    }
}

/**
 * API Call: Tải danh sách lịch hẹn từ GET /api/dashboard/appointments
 */
async function loadAppointments() {
    const tbody = document.getElementById('appointmentsTableBody');
    state.loading.appointments = true;

    try {
        let endpoint = `/dashboard/appointments?limit=20`;
        if (state.filterStatus !== 'all') {
            endpoint += `&status=${encodeURIComponent(state.filterStatus)}`;
        }
        if (state.searchQuery) {
            endpoint += `&q=${encodeURIComponent(state.searchQuery)}`;
        }

        const response = await api.get(endpoint);
        if (response.success && Array.isArray(response.data)) {
            state.appointments = response.data;
            state.error.appointments = null;
            renderAppointmentsTable();
        } else {
            throw new Error(response.message || 'Không thể tải danh sách lịch khám.');
        }
    } catch (err) {
        console.error('[Dashboard] Lỗi tải lịch hẹn:', err);
        state.error.appointments = err.message;
        renderAppointmentsError(err.message);
    } finally {
        state.loading.appointments = false;
    }
}

/**
 * Render Bảng lịch hẹn gần đây (Hỗ trợ Empty State & Phân trang)
 */
function renderAppointmentsTable() {
    const tbody = document.getElementById('appointmentsTableBody');
    const paginationEl = document.getElementById('tablePagination');
    const countBadge = document.getElementById('appointmentsCountBadge');

    if (!tbody) return;

    if (countBadge) {
        countBadge.textContent = `${state.appointments.length} lịch hẹn`;
    }

    // Xử lý Empty State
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

    // Phân trang
    const totalPages = Math.ceil(state.appointments.length / state.pageSize) || 1;
    if (state.currentPage > totalPages) state.currentPage = totalPages;

    const startIndex = (state.currentPage - 1) * state.pageSize;
    const pagedItems = state.appointments.slice(startIndex, startIndex + state.pageSize);

    const statusBadgeMap = {
        'pending': { label: 'Chờ xác nhận', badgeClass: 'badge-warning' },
        'confirmed': { label: 'Đã xác nhận', badgeClass: 'badge-primary' },
        'checked-in': { label: 'Đã check-in', badgeClass: 'badge-info' },
        'in-progress': { label: 'Đang khám', badgeClass: 'badge-secondary' },
        'completed': { label: 'Hoàn thành', badgeClass: 'badge-success' },
        'cancelled': { label: 'Đã hủy', badgeClass: 'badge-danger' },
        'no-show': { label: 'Vắng mặt', badgeClass: 'badge-secondary' }
    };

    const avatarColors = [
        { bg: '#DBEAFE', text: '#2563EB' },
        { bg: '#CCFBF1', text: '#0D9488' },
        { bg: '#EDE9FE', text: '#7C3AED' },
        { bg: '#DCFCE7', text: '#16A34A' },
        { bg: '#FEF3C7', text: '#D97706' }
    ];

    tbody.innerHTML = pagedItems.map((item, idx) => {
        const st = statusBadgeMap[item.status] || { label: item.status, badgeClass: 'badge-secondary' };
        const color = avatarColors[idx % avatarColors.length];
        const initials = item.patientName ? item.patientName.split(/\s+/).map(w => w[0]).slice(-2).join('').toUpperCase() : 'BN';

        return `
            <tr data-id="${item.id}">
                <td style="font-weight: 600; color: var(--primary); font-size: 13px;">${item.code || `LK-00${item.id}`}</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div class="user-avatar-mini" style="background-color: ${color.bg}; color: ${color.text};">
                            ${initials}
                        </div>
                        <div>
                            <div style="font-weight: 500; color: var(--text-primary); font-size: 14px;">${item.patientName}</div>
                            <div style="font-size: 12px; color: var(--text-muted);">${item.date || 'Hôm nay'}</div>
                        </div>
                    </div>
                </td>
                <td style="font-size: 13px; color: var(--text-secondary);">${item.doctorName || 'Chưa phân công'}</td>
                <td><span class="badge badge-secondary" style="font-size: 11px;">${item.specialty || 'Tổng quát'}</span></td>
                <td style="font-weight: 600; font-size: 13px;">${item.time || '08:00'}</td>
                <td><span class="badge ${st.badgeClass}">${st.label}</span></td>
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

    // Render phân trang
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
 * Hiển thị lỗi tải bảng lịch hẹn
 */
function renderAppointmentsError(message) {
    const tbody = document.getElementById('appointmentsTableBody');
    if (!tbody) return;
    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="text-center" style="padding: 32px 16px;">
                <p style="color: var(--danger); font-size: 14px; margin-bottom: 8px;">Lỗi tải dữ liệu lịch hẹn: ${message}</p>
                <button type="button" class="btn btn-outline btn-sm" id="retryApptsBtn">Thử lại</button>
            </td>
        </tr>
    `;
    document.getElementById('retryApptsBtn')?.addEventListener('click', loadAppointments);
}

/**
 * API Call: Tải hoạt động gần đây & Cảnh báo từ GET /api/dashboard/activities & /alerts
 */
async function loadActivitiesAndAlerts() {
    state.loading.activities = true;

    try {
        const [actRes, alertRes] = await Promise.all([
            api.get('/dashboard/activities'),
            api.get('/dashboard/alerts')
        ]);

        if (actRes.success) state.activities = actRes.data;
        if (alertRes.success) state.alerts = alertRes.data;

        renderActivities();
        renderAlerts();
    } catch (err) {
        console.error('[Dashboard] Lỗi tải hoạt động/cảnh báo:', err);
    } finally {
        state.loading.activities = false;
    }
}

/**
 * Render Hoạt động gần đây từ API
 */
function renderActivities() {
    const container = document.getElementById('recentActivityFeed');
    if (!container) return;

    if (!state.activities || state.activities.length === 0) {
        container.innerHTML = `
            <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                Chưa có hoạt động mới nào được ghi nhận.
            </div>
        `;
        return;
    }

    const dotMap = {
        appointment: 'primary',
        payment: 'success',
        patient: 'info',
        medicine: 'warning',
        system: 'secondary'
    };

    container.innerHTML = state.activities.slice(0, 5).map(item => {
        const dot = dotMap[item.type] || 'primary';
        return `
            <div class="activity-mini-item">
                <div class="activity-mini-dot ${dot}"></div>
                <div style="flex: 1;">
                    <div style="font-size: 13px; color: var(--text-primary); line-height: 1.4;">${item.message}</div>
                    <div style="font-size: 11px; color: var(--text-muted); margin-top: 3px;">${item.time}</div>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Render Cảnh báo quan trọng từ API
 */
function renderAlerts() {
    const container = document.getElementById('alertsContainer');
    if (!container) return;

    if (!state.alerts || state.alerts.length === 0) {
        container.innerHTML = `
            <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                Hệ thống ổn định, không có cảnh báo cần xử lý.
            </div>
        `;
        return;
    }

    container.innerHTML = state.alerts.map(a => `
        <div class="alert-card-item ${a.type}">
            <div class="alert-item-icon">
                <i data-lucide="${a.icon}"></i>
            </div>
            <div class="alert-item-content">
                <div class="alert-item-title">${a.title}</div>
                <div class="alert-item-desc">${a.desc}</div>
                <div class="alert-item-time">${a.time}</div>
            </div>
        </div>
    `).join('');

    refreshIcons(container);
}

/**
 * Thiết lập các Event Listener (Tìm kiếm, Filter, Pagination, Modal)
 */
function setupEventListeners() {
    // 1. Tìm kiếm lịch hẹn (Debounce input)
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

    // 2. Lọc trạng thái lịch hẹn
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

    // 3. Phân trang click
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

    // 4. Delegation: Xem chi tiết & Xác nhận nhanh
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

    // 5. Nút mở Modal Tạo Lịch Khám Mới
    const openCreateBtn = document.getElementById('openCreateApptModalBtn');
    if (openCreateBtn) {
        openCreateBtn.addEventListener('click', () => {
            openModal('createApptModal');
        });
    }

    // 6. Form Tạo Lịch Khám Mới Submit
    const createApptForm = document.getElementById('createApptForm');
    if (createApptForm) {
        createApptForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const patientName = document.getElementById('newPatientName').value.trim();
            const doctorName = document.getElementById('newDoctorSelect').value;
            const specialty = document.getElementById('newSpecialtySelect').value;
            const date = document.getElementById('newApptDate').value;
            const time = document.getElementById('newApptTime').value;
            const reason = document.getElementById('newApptReason').value.trim();

            if (!patientName || !doctorName || !date || !time) {
                alert('Vui lòng điền đầy đủ các thông tin bắt buộc (*)');
                return;
            }

            try {
                // Gửi request tạo mới tới API
                const res = await api.post('/appointments', {
                    patientName,
                    doctorName,
                    specialty,
                    date,
                    time,
                    reason: reason || 'Khám bệnh theo lịch',
                    status: 'confirmed'
                });

                closeModal('createApptModal');
                createApptForm.reset();

                if (Toast) {
                    Toast.success(`Lịch khám cho ${patientName} đã được ghi nhận thành công!`, 'Thành công');
                }

                // Tải lại danh sách lịch hẹn & KPI
                await Promise.all([loadAppointments(), loadOverviewKpi()]);
            } catch (err) {
                alert('Lỗi tạo lịch hẹn: ' + err.message);
            }
        });
    }
}

/**
 * Hiển thị Modal chi tiết lịch hẹn
 */
function showAppointmentDetail(item) {
    const modalBody = document.getElementById('viewApptModalBody');
    if (!modalBody) return;

    modalBody.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--border-light); padding-bottom: 16px; margin-bottom: 20px;">
            <div>
                <span style="font-size: 12px; color: var(--text-muted);">Mã lịch hẹn:</span>
                <div style="font-size: 18px; font-weight: 700; color: var(--primary);">${item.code || `LK-00${item.id}`}</div>
            </div>
            <div>
                <span class="badge ${item.status === 'completed' ? 'badge-success' : item.status === 'confirmed' ? 'badge-primary' : 'badge-warning'}" style="font-size: 13px; padding: 4px 12px;">
                    ${item.status === 'completed' ? 'Hoàn thành' : item.status === 'confirmed' ? 'Đã xác nhận' : 'Chờ xác nhận'}
                </span>
            </div>
        </div>

        <div class="form-grid-2" style="margin-bottom: 16px;">
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Họ tên bệnh nhân</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${item.patientName}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Thời gian khám</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${item.time} - ${item.date || 'Hôm nay'}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Bác sĩ phụ trách</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${item.doctorName || 'Chưa phân công'}</div>
            </div>
            <div>
                <label style="font-size: 12px; color: var(--text-muted); display: block;">Chuyên khoa</label>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${item.specialty || 'Nội tổng quát'}</div>
            </div>
        </div>

        <div style="margin-bottom: 16px;">
            <label style="font-size: 12px; color: var(--text-muted); display: block; margin-bottom: 4px;">Lý do khám / Triệu chứng ban đầu</label>
            <div style="background-color: var(--bg); border-radius: var(--radius-md); padding: 12px; font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                ${item.reason || 'Bệnh nhân đăng ký khám theo yêu cầu.'}
            </div>
        </div>
    `;

    openModal('viewApptModal');
}

/**
 * Xác nhận nhanh lịch hẹn qua API PATCH
 */
async function quickConfirmAppointment(id) {
    try {
        await api.patch(`/appointments/${id}`, { status: 'confirmed' });

        // Cập nhật state nội bộ
        const appt = state.appointments.find(a => a.id === id);
        if (appt) appt.status = 'confirmed';

        renderAppointmentsTable();
        if (Toast) {
            Toast.success('Đã xác nhận lịch hẹn thành công!', 'Thành công');
        }
    } catch (err) {
        alert('Lỗi cập nhật lịch hẹn: ' + err.message);
    }
}

// Khởi chạy khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', () => {
    initDashboard();
});
