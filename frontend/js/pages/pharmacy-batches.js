/**
 * MediSmart - Trang Quản lý Lô thuốc & HSD (Dược sĩ)
 * Sắp xếp FEFO (First Expired, First Out), không cho sửa trực tiếp tồn kho.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';
import { toVnDateStr } from '../utils/reports.js';

const BATCH_STATUS_MAP = {
    expired: { label: 'Đã hết hạn', variant: 'danger' },
    expiring_30: { label: 'Sắp hết hạn ≤30n', variant: 'danger' },
    expiring_60: { label: 'Sắp hết hạn ≤60n', variant: 'warning' },
    low_stock: { label: 'Sắp hết tồn', variant: 'warning' },
    out_of_stock: { label: 'Hết tồn kho', variant: 'neutral' },
    active: { label: 'Bình thường', variant: 'success' }
};

let batchesState = [];
let summaryState = {};
let medicinesOptions = [];
let suppliersOptions = [];
let dataTableInstance = null;
let activeTrigger = null;
let isSubmitting = false;

const filterState = {
    q: '',
    medicineId: 'all',
    supplier: 'all',
    status: 'all'
};

function closeDrawer() {
    document.getElementById('batDrawerBackdrop')?.remove();
    document.getElementById('batDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

function openBatchDetailDrawer(batch, triggerEl) {
    closeDrawer();
    activeTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'batDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'batDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'batDetailTitle');

    const history = Array.isArray(batch.history) ? batch.history.slice().reverse() : [];

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="batDetailTitle">Chi tiết lô ${escapeHtml(batch.batchCode)}</h3>
                <p class="admin-drawer-subtitle">${escapeHtml(batch.medicineName)} • ${escapeHtml(batch.supplier)}</p>
            </div>
            <button type="button" class="btn-icon" id="batDrawerCloseBtn" aria-label="Đóng chi tiết lô">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="text-muted">Trạng thái lô</span>
                <span>${renderStatusBadge(batch.status, { customMap: BATCH_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:130px 1fr;gap:6px;">
                <span class="text-muted">Mã lô:</span><strong>${escapeHtml(batch.batchCode)}</strong>
                <span class="text-muted">Thuốc:</span><strong>${escapeHtml(batch.medicineName)}</strong>
                <span class="text-muted">Nhà cung cấp:</span><span>${escapeHtml(batch.supplier)}</span>
                <span class="text-muted">Ngày sản xuất:</span><span>${escapeHtml(formatDate(batch.manufacturedAt))}</span>
                <span class="text-muted">Ngày nhập kho:</span><span>${escapeHtml(formatDate(batch.importedAt))}</span>
                <span class="text-muted">Hạn sử dụng:</span><strong>${escapeHtml(formatDate(batch.expiryDate))} (${batch.daysLeft >= 0 ? `Còn ${batch.daysLeft} ngày` : `Quá ${Math.abs(batch.daysLeft)} ngày`})</strong>
                <span class="text-muted">Giá nhập:</span><strong>${escapeHtml(formatCurrency(batch.importPrice || 0))} / ${escapeHtml(batch.unit)}</strong>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
                <div style="background:var(--primary-50);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL đã nhập</div>
                    <strong style="font-size:16px;">${batch.initialQuantity}</strong>
                </div>
                <div style="background:var(--warning-light);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL đã xuất</div>
                    <strong style="font-size:16px;">${batch.exportedQuantity}</strong>
                </div>
                <div style="background:var(--success-light);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL còn lại</div>
                    <strong style="font-size:16px;">${batch.quantity}</strong>
                </div>
            </div>

            <div>
                <h4 style="margin:0 0 8px;font-size:var(--font-size-base);">Lịch sử nhập / xuất lô</h4>
                ${history.length ? `
                    <div style="display:flex;flex-direction:column;gap:6px;">
                        ${history.map(h => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;">
                                <div style="display:flex;justify-content:space-between;align-items:center;">
                                    <span class="badge ${h.type === 'in' ? 'badge-success' : 'badge-info'}">${h.type === 'in' ? 'Nhập kho' : 'Xuất kho'}</span>
                                    <strong>${h.type === 'in' ? '+' : '-'}${h.quantity} ${escapeHtml(batch.unit)}</strong>
                                </div>
                                <div class="text-muted" style="font-size:11px;margin-top:4px;">${escapeHtml(formatDate(h.date))} • ${escapeHtml(h.staffName || 'Dược sĩ')}</div>
                                ${h.note ? `<div style="font-size:12px;margin-top:2px;">${escapeHtml(h.note)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>
                ` : '<div class="text-muted">Chưa có lịch sử giao dịch.</div>'}
            </div>

            <div class="text-muted" style="font-size:12px;border-top:1px dashed var(--border);padding-top:8px;">
                Không cho phép sửa trực tiếp tồn kho để đảm bảo tính minh bạch giao dịch nhập/xuất.
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn-primary" id="batDetailCloseFooterBtn" style="min-height:44px;">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#batDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#batDetailCloseFooterBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#batDrawerCloseBtn')?.focus();
}

function openImportBatchDrawer(triggerEl) {
    closeDrawer();
    isSubmitting = false;
    activeTrigger = triggerEl || document.activeElement;

    const todayStr = toVnDateStr();
    const backdrop = document.createElement('div');
    backdrop.id = 'batDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'batDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'batImportTitle');

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="batImportTitle">Nhập lô thuốc mới</h3>
                <p class="admin-drawer-subtitle">Tự động cập nhật tồn kho thuốc và ghi nhận lịch sử nhập</p>
            </div>
            <button type="button" class="btn-icon" id="batImportCloseBtn" aria-label="Đóng nhập lô">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <form id="batImportForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div class="form-group">
                    <label for="batMedSelect" class="form-label">Thuốc <span class="required">*</span></label>
                    <select id="batMedSelect" class="form-select" required>
                        <option value="">-- Chọn thuốc --</option>
                        ${medicinesOptions.map(m => `<option value="${m.id}">${escapeHtml(m.code)} • ${escapeHtml(m.name)} (${escapeHtml(m.unit)})</option>`).join('')}
                    </select>
                </div>

                <div class="bat-two-col">
                    <div class="form-group">
                        <label for="batCodeInput" class="form-label">Mã lô <span class="required">*</span></label>
                        <input type="text" id="batCodeInput" class="form-input" placeholder="Ví dụ: LO-2026-09" required>
                    </div>
                    <div class="form-group">
                        <label for="batSupplierInput" class="form-label">Nhà cung cấp <span class="required">*</span></label>
                        <input type="text" id="batSupplierInput" class="form-input" value="Công ty Dược Hậu Giang" required>
                    </div>
                </div>

                <div class="bat-two-col">
                    <div class="form-group">
                        <label for="batMfgInput" class="form-label">Ngày sản xuất</label>
                        <input type="date" id="batMfgInput" class="form-input">
                    </div>
                    <div class="form-group">
                        <label for="batImportDateInput" class="form-label">Ngày nhập <span class="required">*</span></label>
                        <input type="date" id="batImportDateInput" class="form-input" value="${escapeHtml(todayStr)}" required>
                    </div>
                </div>

                <div class="form-group">
                    <label for="batExpiryInput" class="form-label">Hạn sử dụng <span class="required">*</span></label>
                    <input type="date" id="batExpiryInput" class="form-input" required>
                </div>

                <div class="bat-two-col">
                    <div class="form-group">
                        <label for="batQtyInput" class="form-label">Số lượng nhập <span class="required">*</span></label>
                        <input type="number" min="1" step="1" id="batQtyInput" class="form-input" placeholder="100" required>
                    </div>
                    <div class="form-group">
                        <label for="batPriceInput" class="form-label">Đơn giá nhập (VND)</label>
                        <input type="number" min="0" step="100" id="batPriceInput" class="form-input" value="3500">
                    </div>
                </div>

                <div id="batImportError" class="form-error" role="alert"></div>
            </div>
            <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
                <button type="button" class="btn btn-outline" id="batImportCancelBtn" style="min-height:44px;">Hủy</button>
                <button type="submit" class="btn btn-primary" id="batImportSubmitBtn" style="min-height:44px;">Xác nhận nhập lô</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#batImportCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#batImportCancelBtn')?.addEventListener('click', closeDrawer);

    const form = panel.querySelector('#batImportForm');
    const errEl = panel.querySelector('#batImportError');
    const submitBtn = panel.querySelector('#batImportSubmitBtn');

    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        const medicineId = Number(panel.querySelector('#batMedSelect')?.value);
        const batchCode = panel.querySelector('#batCodeInput')?.value.trim();
        const supplier = panel.querySelector('#batSupplierInput')?.value.trim();
        const manufacturedAt = panel.querySelector('#batMfgInput')?.value || '';
        const importedAt = panel.querySelector('#batImportDateInput')?.value || todayStr;
        const expiryDate = panel.querySelector('#batExpiryInput')?.value || '';
        const initialQuantity = Number(panel.querySelector('#batQtyInput')?.value);
        const importPrice = Number(panel.querySelector('#batPriceInput')?.value || 0);

        if (!medicineId || !batchCode || !supplier || !expiryDate) {
            if (errEl) errEl.textContent = 'Vui lòng nhập đầy đủ Thuốc, Mã lô, Nhà cung cấp và Hạn sử dụng.';
            return;
        }
        if (!Number.isInteger(initialQuantity) || initialQuantity <= 0) {
            if (errEl) errEl.textContent = 'Số lượng nhập phải là số nguyên lớn hơn 0.';
            return;
        }
        if (expiryDate <= importedAt) {
            if (errEl) errEl.textContent = 'Hạn sử dụng phải sau ngày nhập kho.';
            return;
        }
        if (expiryDate <= todayStr) {
            if (errEl) errEl.textContent = 'Không nhận lô thuốc đã hết hạn sử dụng.';
            return;
        }

        isSubmitting = true;
        if (submitBtn) submitBtn.disabled = true;
        if (errEl) errEl.textContent = '';

        try {
            const res = await api.post('/pharmacy/batches', {
                medicineId,
                batchCode,
                supplier,
                manufacturedAt,
                importedAt,
                expiryDate,
                initialQuantity,
                importPrice
            });
            Toast.success(res.message || 'Đã nhập lô thuốc mới.');
            isSubmitting = false;
            closeDrawer();
            await loadBatches();
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể nhập lô thuốc.';
            if (submitBtn) submitBtn.disabled = false;
        } finally {
            isSubmitting = false;
        }
    });

    panel.querySelector('#batMedSelect')?.focus();
}

function renderShellAndFilters() {
    const root = document.getElementById('pharmacyBatchesRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="bat-header">
            <div>
                <h2>Quản lý Lô thuốc & Hạn sử dụng (FEFO)</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Lô có hạn sử dụng gần nhất (còn hạn & còn tồn) được ưu tiên xếp trước theo nguyên tắc FEFO.</p>
            </div>
            <button type="button" class="btn btn-primary" id="batImportBtn" style="min-height:44px;">
                <i data-lucide="package-plus" style="width:16px;height:16px;"></i>
                <span>Nhập lô thuốc</span>
            </button>
        </section>

        <section class="bat-kpi-grid" aria-label="Cảnh báo lô thuốc và tồn kho">
            <button type="button" class="bat-kpi-card" data-quick-status="expiring_30">
                <div class="bat-kpi-label">Sắp hết hạn ≤ 30 ngày</div>
                <div class="bat-kpi-val" id="batSumExp30" style="color:var(--danger);">0</div>
            </button>
            <button type="button" class="bat-kpi-card" data-quick-status="expiring_60">
                <div class="bat-kpi-label">Sắp hết hạn ≤ 60 ngày</div>
                <div class="bat-kpi-val" id="batSumExp60" style="color:var(--warning);">0</div>
            </button>
            <button type="button" class="bat-kpi-card" data-quick-status="expired">
                <div class="bat-kpi-label">Đã hết hạn</div>
                <div class="bat-kpi-val" id="batSumExpired" style="color:var(--danger);">0</div>
            </button>
            <button type="button" class="bat-kpi-card" data-quick-status="low_stock">
                <div class="bat-kpi-label">Sắp hết tồn kho</div>
                <div class="bat-kpi-val" id="batSumLowStock" style="color:var(--warning);">0</div>
            </button>
            <button type="button" class="bat-kpi-card" data-quick-status="out_of_stock">
                <div class="bat-kpi-label">Hết tồn kho</div>
                <div class="bat-kpi-val" id="batSumOos">0</div>
            </button>
        </section>

        <section class="bat-card">
            <div class="bat-filters">
                <div class="form-group" style="margin:0;">
                    <label for="batSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="batSearchInput" class="form-input" placeholder="Mã lô, tên thuốc, nhà cung cấp...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="batMedicineFilter" class="form-label">Thuốc</label>
                    <select id="batMedicineFilter" class="form-select">
                        <option value="all">Tất cả thuốc</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="batSupplierFilter" class="form-label">Nhà cung cấp</label>
                    <select id="batSupplierFilter" class="form-select">
                        <option value="all">Tất cả nhà cung cấp</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="batStatusFilter" class="form-label">Trạng thái</label>
                    <select id="batStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="expiring_30">Sắp hết hạn ≤ 30 ngày</option>
                        <option value="expiring_60">Sắp hết hạn ≤ 60 ngày</option>
                        <option value="expired">Đã hết hạn</option>
                        <option value="low_stock">Sắp hết tồn kho</option>
                        <option value="out_of_stock">Hết tồn kho</option>
                        <option value="active">Bình thường</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="batClearFiltersBtn">Xóa lọc</button>
            </div>

            <div id="batTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('batTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không có lô thuốc phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc hoặc nhập lô thuốc mới.',
        columns: [
            {
                key: 'batchCode',
                label: 'Mã lô',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.batchCode)}</strong>
                    ${row.status !== 'expired' && row.quantity > 0 && batchesState[0]?.id === row.id ? '<div><span class="badge badge-info">Ưu tiên FEFO</span></div>' : ''}
                `
            },
            {
                key: 'medicineName',
                label: 'Tên thuốc & NCC',
                render: (_v, row) => `<strong>${escapeHtml(row.medicineName)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.supplier)}</div>`
            },
            {
                key: 'importedAt',
                label: 'NSX / Ngày nhập',
                render: (_v, row) => `<div>Nhập: ${escapeHtml(formatDate(row.importedAt))}</div><div class="text-muted" style="font-size:11px;">NSX: ${escapeHtml(formatDate(row.manufacturedAt))}</div>`
            },
            {
                key: 'expiryDate',
                label: 'Hạn sử dụng',
                render: (_v, row) => `<strong>${escapeHtml(formatDate(row.expiryDate))}</strong>`
            },
            {
                key: 'quantity',
                label: 'SL Nhập / Còn lại',
                render: (_v, row) => `<div>Nhập: ${row.initialQuantity} ${escapeHtml(row.unit)}</div><div>Còn: <strong>${row.quantity}</strong></div>`
            },
            {
                key: 'importPrice',
                label: 'Giá nhập',
                render: (_v, row) => escapeHtml(formatCurrency(row.importPrice || 0))
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: BATCH_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `<button type="button" class="btn btn-sm btn-outline bat-btn-detail" data-bat-id="${row.id}" style="white-space:nowrap;">Chi tiết</button>`
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.bat-btn-detail');
        if (!btn) return;
        const found = batchesState.find(b => String(b.id) === btn.getAttribute('data-bat-id'));
        if (found) openBatchDetailDrawer(found, btn);
    });

    root.querySelectorAll('[data-quick-status]').forEach(btn => {
        btn.addEventListener('click', () => {
            const st = btn.getAttribute('data-quick-status');
            filterState.status = st;
            const sel = document.getElementById('batStatusFilter');
            if (sel) sel.value = st;
            loadBatches();
        });
    });

    document.getElementById('batImportBtn')?.addEventListener('click', (e) => openImportBatchDrawer(e.currentTarget));
    document.getElementById('batSearchInput')?.addEventListener('input', (e) => { filterState.q = e.target.value; loadBatches(); });
    document.getElementById('batMedicineFilter')?.addEventListener('change', (e) => { filterState.medicineId = e.target.value; loadBatches(); });
    document.getElementById('batSupplierFilter')?.addEventListener('change', (e) => { filterState.supplier = e.target.value; loadBatches(); });
    document.getElementById('batStatusFilter')?.addEventListener('change', (e) => { filterState.status = e.target.value; loadBatches(); });
    document.getElementById('batClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.medicineId = 'all';
        filterState.supplier = 'all';
        filterState.status = 'all';
        document.getElementById('batSearchInput').value = '';
        document.getElementById('batMedicineFilter').value = 'all';
        document.getElementById('batSupplierFilter').value = 'all';
        document.getElementById('batStatusFilter').value = 'all';
        loadBatches();
    });

    if (window.lucide) window.lucide.createIcons();
}

function updateSummary() {
    const s = summaryState || {};
    document.getElementById('batSumExp30').textContent = String(s.expiring30Count ?? 0);
    document.getElementById('batSumExp60').textContent = String(s.expiring60Count ?? 0);
    document.getElementById('batSumExpired').textContent = String(s.expiredCount ?? 0);
    document.getElementById('batSumLowStock').textContent = String(s.lowStockCount ?? 0);
    document.getElementById('batSumOos').textContent = String(s.outOfStockCount ?? 0);
}

async function loadBatches() {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.medicineId !== 'all') params.set('medicineId', filterState.medicineId);
        if (filterState.supplier !== 'all') params.set('supplier', filterState.supplier);
        if (filterState.status !== 'all') params.set('status', filterState.status);

        const res = await api.get(`/pharmacy/batches?${params.toString()}`);
        batchesState = Array.isArray(res.data) ? res.data : [];
        summaryState = res.summary || {};

        if (Array.isArray(res.medicines) && !medicinesOptions.length) {
            medicinesOptions = res.medicines;
            const medSel = document.getElementById('batMedicineFilter');
            if (medSel) {
                medSel.innerHTML = [
                    '<option value="all">Tất cả thuốc</option>',
                    ...medicinesOptions.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`)
                ].join('');
            }
        }
        if (Array.isArray(res.suppliers)) {
            suppliersOptions = res.suppliers;
            const supSel = document.getElementById('batSupplierFilter');
            if (supSel && supSel.options.length <= 1) {
                supSel.innerHTML = [
                    '<option value="all">Tất cả nhà cung cấp</option>',
                    ...suppliersOptions.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
                ].join('');
            }
        }

        updateSummary();
        dataTableInstance?.setData(batchesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách lô thuốc.');
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('batDrawerPanel')) {
        closeDrawer();
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['pharmacist'], activePage: 'pharmacy-batches' });
    if (!shell) return;
    const root = document.getElementById('pharmacyBatchesRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await loadBatches();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Lô thuốc & HSD.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
