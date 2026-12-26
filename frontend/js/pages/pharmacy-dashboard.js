/**
 * MediSmart - Trang Tổng quan Nhà thuốc (Dược sĩ)
 * Toàn bộ số liệu tính động từ Mock Data (GET /pharmacy/dashboard).
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { buildStaffWelcomeBannerHtml } from '../components/header.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 8000;

let pollTimer = null;
let lastData = null;
let isLoading = false;
let monthlyChart = null;
let topCategoryChart = null;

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

function renderCharts(charts) {
    if (typeof window.Chart === 'undefined') return;

    const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#2563EB';
    const successColor = getComputedStyle(document.documentElement).getPropertyValue('--success').trim() || '#16A34A';
    const warningColor = getComputedStyle(document.documentElement).getPropertyValue('--warning').trim() || '#F59E0B';
    const infoColor = getComputedStyle(document.documentElement).getPropertyValue('--info').trim() || '#0EA5E9';
    const secondaryColor = getComputedStyle(document.documentElement).getPropertyValue('--secondary').trim() || '#0D9488';

    const monthlyCanvas = document.getElementById('phMonthlyIoChart');
    if (monthlyCanvas) {
        if (monthlyChart) { monthlyChart.destroy(); monthlyChart = null; }
        const series = Array.isArray(charts?.monthlyImportExport) ? charts.monthlyImportExport : [];
        monthlyChart = new window.Chart(monthlyCanvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: series.map(s => s.label),
                datasets: [
                    {
                        label: 'Nhập thuốc',
                        data: series.map(s => s.importQty),
                        backgroundColor: primaryColor,
                        borderRadius: 6
                    },
                    {
                        label: 'Xuất thuốc',
                        data: series.map(s => s.exportQty),
                        backgroundColor: secondaryColor,
                        borderRadius: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: true }
                }
            }
        });
    }

    const catCanvas = document.getElementById('phTopCategoriesChart');
    if (catCanvas) {
        if (topCategoryChart) { topCategoryChart.destroy(); topCategoryChart = null; }
        const cats = Array.isArray(charts?.topExportedCategories) ? charts.topExportedCategories : [];
        const hasData = cats.length > 0;
        topCategoryChart = new window.Chart(catCanvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: hasData ? cats.map(c => c.category) : ['Chưa có dữ liệu'],
                datasets: [{
                    label: 'Số lượng xuất',
                    data: hasData ? cats.map(c => c.quantity) : [0],
                    backgroundColor: [primaryColor, secondaryColor, infoColor, warningColor, successColor, '#64748B'],
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { x: { beginAtZero: true } }
            }
        });
    }
}

function renderDashboard(data) {
    const root = document.getElementById('pharmacyDashboardRoot');
    if (!root) return;

    const s = data.stats || {};
    const att = data.attention || {};
    const lowStockList = Array.isArray(att.lowStockList) ? att.lowStockList : [];
    const expiringBatchesList = Array.isArray(att.expiringBatchesList) ? att.expiringBatchesList : [];
    const pendingList = Array.isArray(att.pendingPrescriptionsList) ? att.pendingPrescriptionsList : [];
    const problematicList = Array.isArray(att.problematicPrescriptionsList) ? att.problematicPrescriptionsList : [];

    root.innerHTML = `
        ${buildStaffWelcomeBannerHtml({
            roleLabel: 'Dược sĩ',
            pills: [
                `Ngày làm việc: ${formatDate(data.today)}`,
                `Đơn chờ cấp phát: ${s.pendingPrescriptionsCount ?? 0}`,
                `Lô sắp hết hạn: ${s.expiringSoonCount ?? 0}`
            ],
            description: 'Kiểm soát danh mục thuốc, quản lý lô & hạn sử dụng theo nguyên tắc FEFO, cấp phát đơn thuốc an toàn và xử lý cảnh báo kho.'
        })}
        <section class="ph-dash-header">
            <div>
                <h2>Tổng quan Nhà thuốc</h2>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:var(--font-size-sm);color:var(--text-secondary);">
                    <span>Ngày làm việc: <strong>${escapeHtml(formatDate(data.today))}</strong></span>
                    <span>•</span>
                    <span id="phDashUpdatedAt">Cập nhật lúc ${escapeHtml(formatVnTimeNow())}</span>
                </div>
            </div>
            <div class="ph-quick-actions">
                <button type="button" class="btn btn-outline" id="phRefreshBtn">
                    <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                    <span>Làm mới</span>
                </button>
                <a href="medicines.html" class="btn btn-outline">Thuốc</a>
                <a href="batches.html" class="btn btn-outline">Lô & HSD</a>
                <a href="alerts.html" class="btn btn-outline">Cảnh báo</a>
                <a href="dispense.html" class="btn btn-primary">Cấp phát đơn</a>
            </div>
        </section>

        <!-- 9 chỉ số thống kê kho & cấp phát -->
        <section class="ph-kpi-grid" aria-label="Thống kê Nhà thuốc">
            <div class="ph-kpi-card">
                <div class="ph-kpi-label">Tổng loại thuốc</div>
                <div class="ph-kpi-val" data-metric="totalMedicineTypes">${s.totalMedicineTypes ?? 0}</div>
                <div class="ph-kpi-sub"><span>Tổng số lô: <strong data-metric="totalBatches">${s.totalBatches ?? 0}</strong></span></div>
            </div>

            <div class="ph-kpi-card">
                <div class="ph-kpi-label">Tổng lượng tồn kho</div>
                <div class="ph-kpi-val" data-metric="totalStockQuantity">${(s.totalStockQuantity ?? 0).toLocaleString('vi-VN')}</div>
                <div class="ph-kpi-sub"><span>Đơn vị tính theo lô</span></div>
            </div>

            <div class="ph-kpi-card">
                <div class="ph-kpi-label">Lô sắp hết hạn</div>
                <div class="ph-kpi-val" data-metric="expiringSoonCount" style="color:var(--warning);">${s.expiringSoonCount ?? 0}</div>
                <div class="ph-kpi-sub"><span>Đã hết hạn: <strong data-metric="expiredCount" style="color:var(--danger);">${s.expiredCount ?? 0}</strong></span></div>
            </div>

            <div class="ph-kpi-card">
                <div class="ph-kpi-label">Thuốc sắp hết hàng</div>
                <div class="ph-kpi-val" data-metric="lowStockCount" style="color:var(--warning);">${s.lowStockCount ?? 0}</div>
                <div class="ph-kpi-sub"><span>Hết hàng: <strong data-metric="outOfStockCount" style="color:var(--danger);">${s.outOfStockCount ?? 0}</strong></span></div>
            </div>

            <div class="ph-kpi-card">
                <div class="ph-kpi-label">Đơn chờ cấp phát</div>
                <div class="ph-kpi-val" data-metric="pendingPrescriptionsCount" style="color:var(--primary);">${s.pendingPrescriptionsCount ?? 0}</div>
                <div class="ph-kpi-sub"><span>Cấp hôm nay: <strong data-metric="dispensedTodayCount" style="color:var(--success);">${s.dispensedTodayCount ?? 0}</strong></span></div>
            </div>
        </section>

        <!-- 4 danh sách cần chú ý -->
        <section class="ph-attention-grid" aria-label="Danh sách cần chú ý">
            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="package-minus" style="width:18px;height:18px;color:var(--warning);"></i>
                        <span>Thuốc sắp hết / Hết hàng (${lowStockList.length})</span>
                    </h3>
                    <a href="medicines.html" class="ph-card-link">Xem thuốc →</a>
                </div>
                <div class="ph-list-stack" id="phLowStockList">
                    ${lowStockList.length ? lowStockList.slice(0, 5).map(m => `
                        <div class="ph-list-item">
                            <div class="ph-list-item-top">
                                <strong>${escapeHtml(m.name)} (${escapeHtml(m.code)})</strong>
                                <span class="badge ${m.isOutOfStock ? 'badge-danger' : 'badge-warning'}">${m.isOutOfStock ? 'Hết hàng' : 'Sắp hết'}</span>
                            </div>
                            <div class="text-muted" style="font-size:12px;">Tồn: <strong>${m.stock}</strong> / Tối thiểu: ${m.minStock} ${escapeHtml(m.unit)}</div>
                        </div>
                    `).join('') : '<div class="text-muted" style="font-size:13px;">Tồn kho các thuốc đều đạt ngưỡng an toàn.</div>'}
                </div>
            </div>

            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="calendar-x" style="width:18px;height:18px;color:var(--danger);"></i>
                        <span>Lô gần hết hạn / Đã hết hạn (${expiringBatchesList.length})</span>
                    </h3>
                    <a href="batches.html" class="ph-card-link">Xem lô thuốc →</a>
                </div>
                <div class="ph-list-stack" id="phExpiringBatchesList">
                    ${expiringBatchesList.length ? expiringBatchesList.slice(0, 5).map(b => `
                        <div class="ph-list-item">
                            <div class="ph-list-item-top">
                                <strong>${escapeHtml(b.batchCode)} • ${escapeHtml(b.medicineName)}</strong>
                                <span class="badge ${b.isExpired ? 'badge-danger' : 'badge-warning'}">${b.isExpired ? 'Đã hết hạn' : `Còn ${b.daysLeft} ngày`}</span>
                            </div>
                            <div class="text-muted" style="font-size:12px;">HSD: ${escapeHtml(formatDate(b.expiryDate))} • SL: ${b.quantity} ${escapeHtml(b.unit)}</div>
                        </div>
                    `).join('') : '<div class="text-muted" style="font-size:13px;">Không có lô thuốc sắp hết hạn trong 90 ngày tới.</div>'}
                </div>
            </div>

            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="clipboard-list" style="width:18px;height:18px;color:var(--primary);"></i>
                        <span>Đơn thuốc chờ cấp (${pendingList.length})</span>
                    </h3>
                    <a href="dispense.html" class="ph-card-link">Cấp phát →</a>
                </div>
                <div class="ph-list-stack" id="phPendingRxList">
                    ${pendingList.length ? pendingList.slice(0, 5).map(rx => `
                        <div class="ph-list-item">
                            <div class="ph-list-item-top">
                                <strong>${escapeHtml(rx.code)} • ${escapeHtml(rx.patientName)}</strong>
                                <span class="badge badge-warning">Chờ cấp phát</span>
                            </div>
                            <div class="text-muted" style="font-size:12px;">${escapeHtml(rx.doctorName)} • ${rx.itemsCount} loại thuốc</div>
                        </div>
                    `).join('') : '<div class="text-muted" style="font-size:13px;">Hiện không có đơn thuốc chờ cấp phát.</div>'}
                </div>
            </div>

            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="alert-triangle" style="width:18px;height:18px;color:var(--danger);"></i>
                        <span>Đơn thuốc có vấn đề (${problematicList.length})</span>
                    </h3>
                    <a href="alerts.html" class="ph-card-link">Xem cảnh báo →</a>
                </div>
                <div class="ph-list-stack" id="phProblematicRxList">
                    ${problematicList.length ? problematicList.slice(0, 5).map(rx => `
                        <div class="ph-list-item" style="border-left:3px solid var(--danger);">
                            <div class="ph-list-item-top">
                                <strong>${escapeHtml(rx.code)} • ${escapeHtml(rx.patientName)}</strong>
                                <span class="badge badge-danger">Cần kiểm tra</span>
                            </div>
                            <div style="font-size:12px;color:var(--danger);">${escapeHtml(rx.issueSummary)}</div>
                        </div>
                    `).join('') : '<div class="text-muted" style="font-size:13px;">Không có đơn thuốc gặp cảnh báo hoặc thiếu tồn kho.</div>'}
                </div>
            </div>
        </section>

        <!-- 3 biểu đồ: Nhập/Xuất theo tháng & Nhóm thuốc xuất nhiều -->
        <section class="ph-charts-grid" aria-label="Biểu đồ nhập xuất thuốc">
            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="bar-chart-3" style="width:18px;height:18px;color:var(--primary);"></i>
                        <span>Nhập & Xuất thuốc theo tháng (6 tháng gần nhất)</span>
                    </h3>
                </div>
                <div class="report-chart-scroll">
                    <div class="report-chart-canvas-wrap" style="height:250px;">
                        <canvas id="phMonthlyIoChart" aria-label="Biểu đồ nhập thuốc và xuất thuốc theo tháng"></canvas>
                    </div>
                </div>
            </div>

            <div class="ph-card">
                <div class="ph-card-header">
                    <h3 class="ph-card-title">
                        <i data-lucide="trending-up" style="width:18px;height:18px;color:var(--secondary);"></i>
                        <span>Nhóm thuốc xuất nhiều</span>
                    </h3>
                </div>
                <div class="report-chart-scroll">
                    <div class="report-chart-canvas-wrap" style="height:250px;">
                        <canvas id="phTopCategoriesChart" aria-label="Biểu đồ nhóm thuốc có số lượng xuất nhiều"></canvas>
                    </div>
                </div>
            </div>
        </section>
    `;

    document.getElementById('phRefreshBtn')?.addEventListener('click', () => {
        loadPharmacyDashboard({ showToast: true });
    });

    renderCharts(data.charts);
    refreshIcons();
}

async function loadPharmacyDashboard({ initial = false, showToast = false } = {}) {
    if (isLoading) return;
    isLoading = true;
    const root = document.getElementById('pharmacyDashboardRoot');
    if (initial && root && !lastData) {
        renderSkeleton(root, 4);
    }
    try {
        const res = await api.get('/pharmacy/dashboard');
        lastData = res.data;
        renderDashboard(res.data);
        if (showToast) Toast.success('Đã cập nhật số liệu Nhà thuốc.');
    } catch (err) {
        if (!lastData && root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải tổng quan Nhà thuốc.',
                onRetry: () => loadPharmacyDashboard({ initial: true })
            });
        }
    } finally {
        isLoading = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const shell = initStaffShell({ allowedRoles: ['pharmacist'], activePage: 'dashboard' });
    if (!shell) return;

    loadPharmacyDashboard({ initial: true });

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        if (!document.hidden) loadPharmacyDashboard();
    }, POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) loadPharmacyDashboard();
    });

    window.addEventListener('storage', (e) => {
        if (e.key && e.key.startsWith('medismart_mock_')) {
            loadPharmacyDashboard();
        }
    });
});
