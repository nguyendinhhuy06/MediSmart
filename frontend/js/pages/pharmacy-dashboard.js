/**
 * MediSmart - Tổng quan Nhà thuốc / Dược sĩ (ES Module)
 * Nối BE thật: GET /api/pharmacist/dashboard.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { escapeHtml, formatCurrency, formatDate, formatNumber } from '../utils/helpers.js';

/**
 * Render giao diện Tổng quan Nhà thuốc & Kho Dược gồm KPI, đơn chờ cấp phát và cảnh báo tồn/hạn dùng
 */
function renderDashboard(data) {
    const root = document.getElementById('pharmacyDashboardRoot');
    if (!root) return;

    const k = data?.kpis || {};
    const lowStock = Array.isArray(data?.lowStockMedicines) ? data.lowStockMedicines : [];
    const expBatches = Array.isArray(data?.expiringOrExpiredBatches) ? data.expiringOrExpiredBatches : [];
    const pendingRx = Array.isArray(data?.pendingPrescriptions) ? data.pendingPrescriptions : [];

    root.innerHTML = `
        <section style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-4);">
            <div>
                <h2 style="margin:0;">Tổng quan Nhà thuốc &amp; Kho Dược</h2>
                <p class="text-muted" style="margin:4px 0 0;font-size:13px;">Số liệu trực tiếp ngày ${escapeHtml(formatDate(data?.date || ''))}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a href="dispense.html" class="btn btn-primary btn-sm">Cấp phát thuốc</a>
                <a href="alerts.html" class="btn btn-outline btn-sm">Cảnh báo kho</a>
                <a href="batches.html" class="btn btn-outline btn-sm">Lô &amp; Tồn kho</a>
                <button type="button" class="btn btn-outline btn-sm" id="phRefreshBtn">Làm mới</button>
            </div>
        </section>

        <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--space-3);margin-bottom:var(--space-4);">
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Đơn chờ cấp phát</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--primary);">${Number(k.pendingPrescriptionsCount || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Phiếu xuất hôm nay: ${Number(k.todayDispensingsCount || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Thuốc dưới định mức</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--warning);">${Number(k.lowStockCount || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Hết hàng: ${Number(k.outOfStockCount || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Lô hết hạn / Sắp hết hạn</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--danger);">${Number(k.expiredWithStockCount || 0)} / ${Number(k.expiring30DaysCount || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Giá trị tồn kho khả dụng</div>
                <div style="font-size:var(--font-size-xl);font-weight:700;color:var(--success);">${escapeHtml(formatCurrency(k.usableStockValue || 0))}</div>
            </div>
        </section>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4);">
            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Đơn thuốc chờ cấp phát (${pendingRx.length})</h3>
                    <a href="dispense.html" style="font-size:13px;color:var(--primary);">Cấp phát →</a>
                </div>
                ${
                    pendingRx.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Không có đơn thuốc chờ cấp phát.</div>'
                        : `<div style="display:flex;flex-direction:column;gap:8px;">
                            ${pendingRx
                                .map(
                                    (r) => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;">
                                    <div>
                                        <strong>DT-${escapeHtml(String(r.id).padStart(4, '0'))} — ${escapeHtml(r.patientName || '')}</strong>
                                        <div class="text-muted" style="font-size:12px;">${escapeHtml(r.patientCode || '')} • ${escapeHtml(r.doctorName || '')}</div>
                                    </div>
                                    <a href="dispense.html" class="btn btn-sm btn-primary">Xử lý</a>
                                </div>
                            `
                                )
                                .join('')}
                        </div>`
                }
            </section>

            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Cảnh báo tồn thấp &amp; Hạn dùng (${lowStock.length + expBatches.length})</h3>
                    <a href="alerts.html" style="font-size:13px;color:var(--primary);">Chi tiết →</a>
                </div>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    ${expBatches
                        .slice(0, 5)
                        .map(
                            (b) => `
                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 12px;display:flex;justify-content:space-between;align-items:center;">
                            <div>
                                <strong>Lô ${escapeHtml(b.batchNo)}</strong> — ${escapeHtml(b.medicineName)}
                                <div class="text-muted" style="font-size:12px;">HSD: ${escapeHtml(formatDate(b.expiryDate))} • Tồn: ${formatNumber(b.qtyRemaining)}</div>
                            </div>
                            <span class="badge ${Number(b.daysLeft) < 0 ? 'badge-danger' : 'badge-warning'}">${Number(b.daysLeft) < 0 ? 'Đã hết hạn' : `Còn ${b.daysLeft}d`}</span>
                        </div>
                    `
                        )
                        .join('')}
                    ${lowStock
                        .slice(0, 5)
                        .map(
                            (m) => `
                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 12px;display:flex;justify-content:space-between;align-items:center;">
                            <div>
                                <strong>${escapeHtml(m.name)}</strong> (${escapeHtml(m.code)})
                                <div class="text-muted" style="font-size:12px;">Tồn khả dụng: ${formatNumber(m.usableStock)} / Định mức: ${formatNumber(m.minStock)}</div>
                            </div>
                            <span class="badge badge-warning">Sắp hết</span>
                        </div>
                    `
                        )
                        .join('')}
                    ${lowStock.length === 0 && expBatches.length === 0 ? '<div class="text-muted" style="font-size:13px;">Kho thuốc ổn định, chưa có cảnh báo.</div>' : ''}
                </div>
            </section>
        </div>
    `;

    document.getElementById('phRefreshBtn')?.addEventListener('click', loadDashboard);
    refreshIcons();
}

/**
 * Gọi API GET /api/pharmacist/dashboard để tải số liệu tổng quan nhà thuốc
 */
async function loadDashboard() {
    const root = document.getElementById('pharmacyDashboardRoot');
    if (root) renderSkeleton(root, 4);
    try {
        const res = await api.get('/pharmacist/dashboard');
        renderDashboard(res?.data || {});
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải Tổng quan Nhà thuốc.',
                onRetry: loadDashboard
            });
        }
    }
}

// Khởi tạo shell nhân viên (pharmacist/admin) và nạp dữ liệu dashboard khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['pharmacist', 'admin'], activePage: 'pharmacy-dashboard' });
    if (!shell) return;
    await loadDashboard();
});
