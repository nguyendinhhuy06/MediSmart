/**
 * MediSmart - Trang Quản lý Lô thuốc, HSD & Sổ kho (Dược sĩ)
 * Nối BE thật: GET/POST /api/medicine-batches, GET/POST /api/stock-transactions, GET/POST /api/suppliers.
 * Sắp xếp FEFO (First Expired, First Out), tồn kho chỉ thay đổi qua stock_transactions.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency, formatDate, formatDateTime } from '../utils/helpers.js';
import { toVnDateStr } from '../utils/reports.js';

const BATCH_STATUS_MAP = {
    expired: { label: 'Đã hết hạn', variant: 'danger' },
    expiring_30: { label: 'Sắp hết hạn ≤30n', variant: 'danger' },
    expiring_60: { label: 'Sắp hết hạn ≤60n', variant: 'warning' },
    low_stock: { label: 'Sắp hết tồn', variant: 'warning' },
    out_of_stock: { label: 'Hết tồn kho', variant: 'neutral' },
    active: { label: 'Bình thường', variant: 'success' }
};

const TXN_TYPE_LABELS = {
    import: { label: 'Nhập kho', cls: 'badge-success' },
    dispense: { label: 'Cấp phát', cls: 'badge-info' },
    adjust: { label: 'Điều chỉnh kiểm kê', cls: 'badge-warning' },
    dispose: { label: 'Hủy lô', cls: 'badge-danger' }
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
    supplierId: 'all',
    status: 'all'
};

/**
 * Đóng drawer chi tiết lô / nhập lô và trả focus về phần tử kích hoạt trước đó
 */
function closeDrawer() {
    document.getElementById('batDrawerBackdrop')?.remove();
    document.getElementById('batDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

/**
 * Mở drawer xem chi tiết lô thuốc, lịch sử sổ kho và form ghi nhận giao dịch điều chỉnh/hủy/nhập bổ sung
 */
async function openBatchDetailDrawer(batch, triggerEl) {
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

    const unit = batch.baseUnitName || 'Viên';

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="batDetailTitle">Chi tiết lô ${escapeHtml(batch.batchNo)}</h3>
                <p class="admin-drawer-subtitle">${escapeHtml(batch.medicineName || '')} • ${escapeHtml(batch.supplierName || 'Chưa rõ NCC')}</p>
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
                <span class="text-muted">Số lô:</span><strong>${escapeHtml(batch.batchNo)}</strong>
                <span class="text-muted">Thuốc:</span><strong>${escapeHtml(batch.medicineName || '—')} (${escapeHtml(batch.medicineCode || '')})</strong>
                <span class="text-muted">Nhà cung cấp:</span><span>${escapeHtml(batch.supplierName || '—')}</span>
                <span class="text-muted">Ngày nhập kho:</span><span>${escapeHtml(formatDateTime(batch.receivedAt))}</span>
                <span class="text-muted">Hạn sử dụng:</span><strong>${escapeHtml(formatDate(batch.expiryDate))} (${batch.daysLeft >= 0 ? `Còn ${batch.daysLeft} ngày` : `Quá ${Math.abs(batch.daysLeft)} ngày`})</strong>
                <span class="text-muted">Giá nhập:</span><strong>${escapeHtml(formatCurrency(batch.importPrice || 0))} / ${escapeHtml(unit)}</strong>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
                <div style="background:var(--primary-50);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL đã nhập</div>
                    <strong style="font-size:16px;" id="batDetReceived">${batch.qtyReceived}</strong>
                </div>
                <div style="background:var(--warning-light);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL đã xuất/hủy</div>
                    <strong style="font-size:16px;" id="batDetExported">${batch.exportedQty}</strong>
                </div>
                <div style="background:var(--success-light);border-radius:var(--radius-md);padding:10px;text-align:center;">
                    <div class="text-muted" style="font-size:11px;">SL còn lại</div>
                    <strong style="font-size:16px;" id="batDetRemaining">${batch.qtyRemaining}</strong>
                </div>
            </div>

            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                <h4 style="margin:0 0 8px;font-size:var(--font-size-sm);">Ghi giao dịch sổ kho (Điều chỉnh / Hủy lô / Nhập bổ sung)</h4>
                <form id="batTxnForm" style="display:flex;flex-direction:column;gap:8px;" novalidate>
                    <div class="bat-two-col">
                        <div class="form-group" style="margin:0;">
                            <label for="batTxnType" class="form-label">Loại giao dịch</label>
                            <select id="batTxnType" class="form-select">
                                <option value="adjust">Điều chỉnh kiểm kê (adjust)</option>
                                <option value="dispose">Hủy lô hết hạn / hỏng (dispose)</option>
                                <option value="import">Nhập bổ sung (import)</option>
                            </select>
                        </div>
                        <div class="form-group" style="margin:0;">
                            <label for="batTxnDelta" class="form-label">Số lượng thay đổi (${escapeHtml(unit)})</label>
                            <input type="number" step="1" id="batTxnDelta" class="form-input" placeholder="VD: -10 hoặc +5" required>
                        </div>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="batTxnReason" class="form-label">Lý do giao dịch <span class="required">*</span></label>
                        <input type="text" id="batTxnReason" class="form-input" placeholder="VD: Kiểm kê định kỳ / Hủy thuốc quá hạn..." required>
                    </div>
                    <div id="batTxnError" class="form-error" role="alert"></div>
                    <div style="display:flex;justify-content:flex-end;">
                        <button type="submit" class="btn btn-secondary btn-sm" id="batTxnSubmitBtn">Ghi sổ kho</button>
                    </div>
                </form>
            </div>

            <div>
                <h4 style="margin:0 0 8px;font-size:var(--font-size-base);">Lịch sử sổ kho (stock_transactions)</h4>
                <div id="batTxnHistoryWrap" class="text-muted" style="font-size:12px;">Đang tải lịch sử giao dịch...</div>
            </div>

            <div class="text-muted" style="font-size:12px;border-top:1px dashed var(--border);padding-top:8px;">
                Tồn kho lô chỉ thay đổi thông qua sổ kho (stock_transactions) để đảm bảo đối soát minh bạch.
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn-primary" id="batDetailCloseFooterBtn" style="min-height:44px;">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#batDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#batDetailCloseFooterBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#batDrawerCloseBtn')?.focus();

    const loadBatchTxns = async () => {
        const wrap = panel.querySelector('#batTxnHistoryWrap');
        if (!wrap) return;
        try {
            const res = await api.get(`/stock-transactions?batchId=${batch.id}&limit=50`);
            const txns = Array.isArray(res?.data) ? res.data : [];
            if (!txns.length) {
                wrap.innerHTML = '<div class="text-muted">Chưa có giao dịch kho nào.</div>';
                return;
            }
            wrap.innerHTML = `
                <div style="display:flex;flex-direction:column;gap:6px;">
                    ${txns.map(t => {
                        const meta = TXN_TYPE_LABELS[t.txnType] || { label: t.txnType, cls: 'badge-neutral' };
                        const sign = t.qtyDelta > 0 ? '+' : '';
                        return `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;">
                                <div style="display:flex;justify-content:space-between;align-items:center;">
                                    <span class="badge ${meta.cls}">${escapeHtml(meta.label)}</span>
                                    <strong style="color:${t.qtyDelta > 0 ? 'var(--success)' : 'var(--danger)'};">${sign}${t.qtyDelta} ${escapeHtml(unit)}</strong>
                                </div>
                                <div class="text-muted" style="font-size:11px;margin-top:4px;">${escapeHtml(formatDateTime(t.createdAt))} • ${escapeHtml(t.createdByName || 'Dược sĩ')}</div>
                                ${t.reason ? `<div style="font-size:12px;margin-top:2px;">${escapeHtml(t.reason)}</div>` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        } catch (err) {
            wrap.innerHTML = `<div class="form-error" role="alert">${escapeHtml(err?.message || 'Không thể tải lịch sử sổ kho.')}</div>`;
        }
    };

    const txnTypeSel = panel.querySelector('#batTxnType');
    const txnDeltaInput = panel.querySelector('#batTxnDelta');
    txnTypeSel?.addEventListener('change', () => {
        if (txnTypeSel.value === 'dispose' && batch.qtyRemaining > 0) {
            txnDeltaInput.value = String(-batch.qtyRemaining);
        }
    });

    panel.querySelector('#batTxnForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = panel.querySelector('#batTxnError');
        const btn = panel.querySelector('#batTxnSubmitBtn');
        const txnType = txnTypeSel?.value;
        let qtyDelta = Number(txnDeltaInput?.value);
        const reason = panel.querySelector('#batTxnReason')?.value.trim();

        if (!Number.isInteger(qtyDelta) || qtyDelta === 0) {
            if (errEl) errEl.textContent = 'Số lượng thay đổi phải là số nguyên khác 0.';
            return;
        }
        if (txnType === 'dispose' && qtyDelta > 0) {
            qtyDelta = -qtyDelta;
        }
        if (txnType === 'import' && qtyDelta < 0) {
            if (errEl) errEl.textContent = 'Giao dịch nhập bổ sung phải có số lượng dương.';
            return;
        }
        if (!reason) {
            if (errEl) errEl.textContent = 'Vui lòng nhập lý do giao dịch kho.';
            return;
        }

        if (btn) btn.disabled = true;
        if (errEl) errEl.textContent = '';

        try {
            const res = await api.post('/stock-transactions', {
                batchId: batch.id,
                txnType,
                qtyDelta,
                reason
            });
            Toast.success(res.message || 'Đã ghi giao dịch sổ kho.');
            if (res?.data?.batch) {
                batch.qtyRemaining = res.data.batch.qtyRemaining;
                batch.exportedQty = Math.max(0, batch.qtyReceived - batch.qtyRemaining);
                panel.querySelector('#batDetRemaining').textContent = String(batch.qtyRemaining);
                panel.querySelector('#batDetExported').textContent = String(batch.exportedQty);
            }
            txnDeltaInput.value = '';
            panel.querySelector('#batTxnReason').value = '';
            await Promise.all([loadBatchTxns(), loadBatches()]);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể ghi giao dịch kho.';
        } finally {
            if (btn) btn.disabled = false;
        }
    });

    await loadBatchTxns();
}

/**
 * Mở drawer nhập lô thuốc mới (POST /api/medicine-batches) với kiểm tra số lượng và hạn sử dụng
 */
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
                <p class="admin-drawer-subtitle">Tự động ghi giao dịch nhập vào sổ kho và cập nhật tồn kho theo đơn vị cơ sở</p>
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
                        ${medicinesOptions.map(m => `<option value="${m.id}">${escapeHtml(m.code)} • ${escapeHtml(m.name)} (${escapeHtml(m.baseUnitName || 'Viên')})</option>`).join('')}
                    </select>
                </div>

                <div class="bat-two-col">
                    <div class="form-group">
                        <label for="batCodeInput" class="form-label">Số lô (Batch No) <span class="required">*</span></label>
                        <input type="text" id="batCodeInput" class="form-input" placeholder="VD: LO-2026-09" maxlength="60" required>
                    </div>
                    <div class="form-group">
                        <label for="batSupplierSelect" class="form-label">Nhà cung cấp</label>
                        <select id="batSupplierSelect" class="form-select">
                            <option value="">-- Không chọn --</option>
                            ${suppliersOptions.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div class="form-group">
                    <label for="batExpiryInput" class="form-label">Hạn sử dụng <span class="required">*</span></label>
                    <input type="date" id="batExpiryInput" class="form-input" min="${escapeHtml(todayStr)}" required>
                </div>

                <div class="bat-two-col">
                    <div class="form-group">
                        <label for="batQtyInput" class="form-label">Số lượng nhập (ĐV cơ sở) <span class="required">*</span></label>
                        <input type="number" min="1" step="1" id="batQtyInput" class="form-input" placeholder="100" required>
                    </div>
                    <div class="form-group">
                        <label for="batPriceInput" class="form-label">Đơn giá nhập (VND)</label>
                        <input type="number" min="0" step="100" id="batPriceInput" class="form-input" value="0">
                    </div>
                </div>

                <div class="form-group">
                    <label for="batReasonInput" class="form-label">Ghi chú nhập kho</label>
                    <input type="text" id="batReasonInput" class="form-input" placeholder="VD: Nhập theo hóa đơn NCC tháng này..." maxlength="255">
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
    refreshIcons();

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
        const batchNo = panel.querySelector('#batCodeInput')?.value.trim().toUpperCase();
        const rawSup = panel.querySelector('#batSupplierSelect')?.value;
        const supplierId = rawSup ? Number(rawSup) : null;
        const expiryDate = panel.querySelector('#batExpiryInput')?.value || '';
        const qtyReceived = Number(panel.querySelector('#batQtyInput')?.value);
        const importPrice = Number(panel.querySelector('#batPriceInput')?.value || 0);
        const reason = panel.querySelector('#batReasonInput')?.value.trim() || undefined;

        if (!medicineId || !batchNo || !expiryDate) {
            if (errEl) errEl.textContent = 'Vui lòng nhập đầy đủ Thuốc, Số lô và Hạn sử dụng.';
            return;
        }
        if (!Number.isInteger(qtyReceived) || qtyReceived <= 0) {
            if (errEl) errEl.textContent = 'Số lượng nhập phải là số nguyên lớn hơn 0.';
            return;
        }
        if (expiryDate < todayStr) {
            if (errEl) errEl.textContent = 'Không nhận lô thuốc đã hết hạn sử dụng.';
            return;
        }

        isSubmitting = true;
        if (submitBtn) submitBtn.disabled = true;
        if (errEl) errEl.textContent = '';

        try {
            const res = await api.post('/medicine-batches', {
                medicineId,
                supplierId,
                batchNo,
                expiryDate,
                qtyReceived,
                importPrice,
                reason
            });
            Toast.success(res.message || 'Đã nhập lô thuốc mới vào kho.');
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

/**
 * Render phần đầu trang, các thẻ KPI cảnh báo nhanh, thanh lọc và bảng danh sách lô thuốc FEFO
 */
function renderShellAndFilters() {
    const root = document.getElementById('pharmacyBatchesRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="bat-header">
            <div>
                <h2>Quản lý Lô thuốc &amp; Hạn sử dụng (FEFO)</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Lô có hạn sử dụng gần nhất (còn hạn &amp; còn tồn) được ưu tiên xếp trước theo nguyên tắc FEFO.</p>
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
                    <input type="text" id="batSearchInput" class="form-input" placeholder="Số lô, tên thuốc, nhà cung cấp...">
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
                key: 'batchNo',
                label: 'Số lô',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.batchNo)}</strong>
                    ${row.status !== 'expired' && row.qtyRemaining > 0 && batchesState[0]?.id === row.id ? '<div><span class="badge badge-info">Ưu tiên FEFO</span></div>' : ''}
                `
            },
            {
                key: 'medicineName',
                label: 'Tên thuốc & NCC',
                render: (_v, row) => `<strong>${escapeHtml(row.medicineName || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.supplierName || 'Chưa rõ NCC')}</div>`
            },
            {
                key: 'receivedAt',
                label: 'Ngày nhập kho',
                render: (val) => escapeHtml(formatDate(val))
            },
            {
                key: 'expiryDate',
                label: 'Hạn sử dụng',
                render: (_v, row) => `
                    <strong>${escapeHtml(formatDate(row.expiryDate))}</strong>
                    <div class="text-muted" style="font-size:11px;">${row.daysLeft >= 0 ? `Còn ${row.daysLeft} ngày` : `Quá ${Math.abs(row.daysLeft)} ngày`}</div>
                `
            },
            {
                key: 'qtyRemaining',
                label: 'SL Nhập / Còn lại',
                render: (_v, row) => `<div>Nhập: ${row.qtyReceived} ${escapeHtml(row.baseUnitName || 'Viên')}</div><div>Còn: <strong>${row.qtyRemaining}</strong></div>`
            },
            {
                key: 'importPrice',
                label: 'Giá nhập',
                render: (val) => escapeHtml(formatCurrency(Number(val || 0)))
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (val) => renderStatusBadge(val, { customMap: BATCH_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `<button type="button" class="btn btn-sm btn-outline bat-btn-detail" data-bat-id="${row.id}" style="white-space:nowrap;">Chi tiết / Sổ kho</button>`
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
    document.getElementById('batSupplierFilter')?.addEventListener('change', (e) => { filterState.supplierId = e.target.value; loadBatches(); });
    document.getElementById('batStatusFilter')?.addEventListener('change', (e) => { filterState.status = e.target.value; loadBatches(); });
    document.getElementById('batClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.medicineId = 'all';
        filterState.supplierId = 'all';
        filterState.status = 'all';
        document.getElementById('batSearchInput').value = '';
        document.getElementById('batMedicineFilter').value = 'all';
        document.getElementById('batSupplierFilter').value = 'all';
        document.getElementById('batStatusFilter').value = 'all';
        loadBatches();
    });

    refreshIcons();
}

/**
 * Cập nhật số liệu tổng hợp lên 5 thẻ KPI cảnh báo lô thuốc ở đầu trang
 */
function updateSummary() {
    const s = summaryState || {};
    document.getElementById('batSumExp30').textContent = String(s.expiring30Count ?? 0);
    document.getElementById('batSumExp60').textContent = String(s.expiring60Count ?? 0);
    document.getElementById('batSumExpired').textContent = String(s.expiredCount ?? 0);
    document.getElementById('batSumLowStock').textContent = String(s.lowStockCount ?? 0);
    document.getElementById('batSumOos').textContent = String(s.outOfStockCount ?? 0);
}

/**
 * Tải danh sách thuốc và nhà cung cấp từ API để nạp vào các ô select lọc và form nhập lô
 */
async function loadRefs() {
    const [medRes, supRes] = await Promise.all([
        api.get('/medicines?limit=200').catch(() => ({ data: [] })),
        api.get('/suppliers').catch(() => ({ data: [] }))
    ]);
    medicinesOptions = Array.isArray(medRes?.data) ? medRes.data : [];
    suppliersOptions = Array.isArray(supRes?.data) ? supRes.data : [];

    const medSel = document.getElementById('batMedicineFilter');
    if (medSel) {
        medSel.innerHTML = [
            '<option value="all">Tất cả thuốc</option>',
            ...medicinesOptions.map(m => `<option value="${m.id}">${escapeHtml(m.code)} • ${escapeHtml(m.name)}</option>`)
        ].join('');
    }
    const supSel = document.getElementById('batSupplierFilter');
    if (supSel) {
        supSel.innerHTML = [
            '<option value="all">Tất cả nhà cung cấp</option>',
            ...suppliersOptions.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
        ].join('');
    }
}

/**
 * Gọi API GET /api/medicine-batches theo bộ lọc hiện tại để tải danh sách lô thuốc FEFO
 */
async function loadBatches() {
    dataTableInstance?.setLoading?.(true);
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.medicineId !== 'all') params.set('medicineId', filterState.medicineId);
        if (filterState.supplierId !== 'all') params.set('supplierId', filterState.supplierId);
        if (filterState.status !== 'all') params.set('status', filterState.status);

        const res = await api.get(`/medicine-batches?${params.toString()}`);
        batchesState = Array.isArray(res?.data) ? res.data : [];
        summaryState = res?.summary || {};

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
    const shell = await initStaffShell({ allowedRoles: ['pharmacist', 'admin'], activePage: 'pharmacy-batches' });
    if (!shell) return;
    const root = document.getElementById('pharmacyBatchesRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await Promise.all([loadRefs(), loadBatches()]);
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Lô thuốc & HSD.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
