/**
 * MediSmart - Trang Cảnh báo Kho Dược (Dược sĩ / Admin)
 * Nối BE thật: tổng hợp cảnh báo từ GET /api/pharmacist/dashboard.
 * Lô đã hết hạn còn tồn -> nút "Xuất hủy lô hết hạn" (xác nhận + bắt buộc lý do -> POST /api/stock-transactions txnType='dispose').
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate, formatNumber } from '../utils/helpers.js';

const SEVERITY_MAP = {
    critical: { label: 'Nguy hiểm', variant: 'danger' },
    warning: { label: 'Cần chú ý', variant: 'warning' },
    info: { label: 'Thông tin', variant: 'info' }
};

let allAlerts = [];
let dataTableInstance = null;
const filterState = { q: '', type: 'all', severity: 'all' };

/**
 * Chuyển đổi dữ liệu lô sắp/đã hết hạn và thuốc tồn kho thấp từ dashboard thành danh sách cảnh báo thống nhất
 */
function buildAlertsFromDashboard(data) {
    const list = [];

    for (const b of data?.expiringOrExpiredBatches || []) {
        const isExpired = Number(b.daysLeft) < 0;
        list.push({
            id: `batch_${b.id}`,
            type: isExpired ? 'expired' : 'expiring',
            typeLabel: isExpired ? 'Lô đã hết hạn' : 'Lô sắp hết hạn',
            severity: isExpired ? 'critical' : Number(b.daysLeft) <= 30 ? 'warning' : 'info',
            medicineName: `${b.medicineName} (${b.medicineCode})`,
            batchId: b.id,
            batchNo: b.batchNo,
            qtyRemaining: Number(b.qtyRemaining || 0),
            daysLeft: Number(b.daysLeft),
            expiryDate: b.expiryDate,
            message: isExpired
                ? `Lô ${b.batchNo} đã hết hạn ${Math.abs(Number(b.daysLeft))} ngày (HSD ${formatDate(b.expiryDate)}), còn tồn ${formatNumber(b.qtyRemaining)}. BE đã tự chặn xuất cấp phát — cần xuất hủy qua sổ kho.`
                : `Lô ${b.batchNo} còn ${b.daysLeft} ngày hết hạn (HSD ${formatDate(b.expiryDate)}), tồn ${formatNumber(b.qtyRemaining)}. Ưu tiên xuất theo FEFO.`
        });
    }

    for (const m of data?.lowStockMedicines || []) {
        const isZero = Number(m.usableStock) <= 0;
        list.push({
            id: `med_${m.id}`,
            type: 'low_stock',
            typeLabel: isZero ? 'Hết hàng khả dụng' : 'Tồn kho dưới định mức',
            severity: isZero ? 'critical' : 'warning',
            medicineName: `${m.name} (${m.code})`,
            batchId: null,
            batchNo: '—',
            qtyRemaining: Number(m.usableStock || 0),
            daysLeft: null,
            expiryDate: null,
            message: `Tồn khả dụng hiện còn ${formatNumber(m.usableStock)} (định mức tối thiểu: ${formatNumber(m.minStock)}). Cần lập phiếu nhập lô mới.`
        });
    }

    return list;
}

/**
 * Xác nhận, yêu cầu nhập lý do và gọi API POST /api/stock-transactions để xuất hủy toàn bộ tồn kho lô hết hạn
 */
async function handleDisposeExpiredBatch(item, btn) {
    const ok = await confirmDialog({
        title: `Xác nhận xuất hủy lô hết hạn ${item.batchNo}`,
        message: `Bạn chuẩn bị xuất hủy toàn bộ ${formatNumber(item.qtyRemaining)} đơn vị tồn kho của lô hết hạn ${item.batchNo} (${item.medicineName}). Giao dịch sẽ ghi vào sổ kho stock_transactions (không thể xóa).`,
        confirmText: 'Tiếp tục nhập lý do',
        type: 'danger'
    });
    if (!ok) return;

    const reason = await promptReason({
        title: `Lý do xuất hủy lô ${item.batchNo}`,
        message: 'Bắt buộc nhập lý do xuất hủy lô thuốc hết hạn:',
        placeholder: 'Ví dụ: Hủy lô hết hạn theo biên bản kiểm kê tháng...',
        confirmText: 'Xác nhận xuất hủy'
    });
    if (!reason) return;

    if (btn) btn.disabled = true;
    try {
        await api.post('/stock-transactions', {
            batchId: Number(item.batchId),
            txnType: 'dispose',
            qtyDelta: -Number(item.qtyRemaining),
            reason
        });
        Toast.success(`Đã xuất hủy thành công lô hết hạn ${item.batchNo}.`);
        await loadAlerts();
    } catch (err) {
        Toast.error(err?.message || 'Không thể xuất hủy lô thuốc.');
        if (btn) btn.disabled = false;
    }
}

/**
 * Lọc danh sách cảnh báo theo từ khóa, loại cảnh báo và mức độ nghiêm trọng rồi cập nhật bảng
 */
function applyFilters() {
    const q = filterState.q.trim().toLowerCase();
    const filtered = allAlerts.filter((a) => {
        if (filterState.type !== 'all' && a.type !== filterState.type) return false;
        if (filterState.severity !== 'all' && a.severity !== filterState.severity) return false;
        if (q) {
            return (
                String(a.medicineName).toLowerCase().includes(q) ||
                String(a.batchNo).toLowerCase().includes(q) ||
                String(a.message).toLowerCase().includes(q)
            );
        }
        return true;
    });
    dataTableInstance?.setData(filtered);
}

/**
 * Render khung giao diện trang Cảnh báo Kho Dược gồm bộ lọc, bảng DataTable và gắn sự kiện
 */
function renderShell() {
    const root = document.getElementById('pharmacyAlertsRoot');
    if (!root) return;

    root.innerHTML = `
        <section style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-4);">
            <div>
                <h2 style="margin:0;">Cảnh báo Kho Dược</h2>
                <p class="text-muted" style="margin:4px 0 0;font-size:13px;">Tổng hợp trực tiếp lô hết hạn, lô sắp hết hạn và thuốc dưới định mức tồn kho.</p>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="alRefreshBtn">Làm mới</button>
        </section>

        <section class="admin-datatable" style="padding:var(--space-4);">
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:var(--space-4);">
                <div class="form-group" style="margin:0;flex:1;min-width:200px;">
                    <label for="alSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="alSearchInput" class="form-input" placeholder="Tên thuốc, mã lô...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="alTypeFilter" class="form-label">Loại cảnh báo</label>
                    <select id="alTypeFilter" class="form-select">
                        <option value="all">Tất cả loại</option>
                        <option value="expired">Lô đã hết hạn</option>
                        <option value="expiring">Lô sắp hết hạn</option>
                        <option value="low_stock">Tồn kho thấp</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="alSeverityFilter" class="form-label">Mức độ</label>
                    <select id="alSeverityFilter" class="form-select">
                        <option value="all">Tất cả mức độ</option>
                        <option value="critical">Nguy hiểm</option>
                        <option value="warning">Cần chú ý</option>
                        <option value="info">Thông tin</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="alClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="alTableWrap"></div>
        </section>
    `;

    const wrap = document.getElementById('alTableWrap');
    dataTableInstance = new DataTable({
        container: wrap,
        searchable: false,
        pageSize: 12,
        emptyTitle: 'Không có cảnh báo kho nào',
        emptyDescription: 'Tồn kho và hạn sử dụng các lô thuốc hiện đang an toàn.',
        columns: [
            {
                key: 'severity',
                label: 'Mức độ',
                render: (v) => renderStatusBadge(v, { customMap: SEVERITY_MAP })
            },
            {
                key: 'typeLabel',
                label: 'Loại cảnh báo',
                render: (v) => `<strong>${escapeHtml(v)}</strong>`
            },
            {
                key: 'medicineName',
                label: 'Thuốc & Lô',
                render: (_v, r) => `<div><strong>${escapeHtml(r.medicineName)}</strong></div><div class="text-muted" style="font-size:12px;">Lô: ${escapeHtml(r.batchNo)}</div>`
            },
            {
                key: 'message',
                label: 'Nội dung',
                render: (v) => `<span style="font-size:13px;">${escapeHtml(v)}</span>`
            },
            {
                key: 'id',
                label: 'Thao tác',
                render: (_v, r) => {
                    if (r.type === 'expired' && r.batchId && r.qtyRemaining > 0) {
                        return `<button type="button" class="btn btn-sm btn-danger al-btn-dispose" data-alert-id="${escapeHtml(r.id)}" style="white-space:nowrap;">Xuất hủy lô</button>`;
                    }
                    if (r.type === 'low_stock') {
                        return `<a href="batches.html" class="btn btn-sm btn-outline" style="white-space:nowrap;">Nhập lô mới</a>`;
                    }
                    return `<a href="batches.html" class="btn btn-sm btn-outline" style="white-space:nowrap;">Xem lô</a>`;
                }
            }
        ]
    });

    wrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.al-btn-dispose');
        if (!btn) return;
        const item = allAlerts.find((a) => a.id === btn.dataset.alertId);
        if (item) handleDisposeExpiredBatch(item, btn);
    });

    document.getElementById('alRefreshBtn')?.addEventListener('click', loadAlerts);
    document.getElementById('alSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        applyFilters();
    });
    document.getElementById('alTypeFilter')?.addEventListener('change', (e) => {
        filterState.type = e.target.value;
        applyFilters();
    });
    document.getElementById('alSeverityFilter')?.addEventListener('change', (e) => {
        filterState.severity = e.target.value;
        applyFilters();
    });
    document.getElementById('alClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.type = 'all';
        filterState.severity = 'all';
        document.getElementById('alSearchInput').value = '';
        document.getElementById('alTypeFilter').value = 'all';
        document.getElementById('alSeverityFilter').value = 'all';
        applyFilters();
    });
    refreshIcons();
}

/**
 * Gọi API GET /api/pharmacist/dashboard để tải dữ liệu cảnh báo kho mới nhất
 */
async function loadAlerts() {
    try {
        const res = await api.get('/pharmacist/dashboard');
        allAlerts = buildAlertsFromDashboard(res?.data || {});
        applyFilters();
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách cảnh báo kho.');
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['pharmacist', 'admin'], activePage: 'pharmacy-alerts' });
    if (!shell) return;
    const root = document.getElementById('pharmacyAlertsRoot');
    if (root) renderSkeleton(root, 4);
    try {
        renderShell();
        await loadAlerts();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Cảnh báo Kho.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
