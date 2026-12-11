/**
 * MediSmart - Trang Cấp phát thuốc (Dược sĩ)
 * Quy trình 7 bước, đề xuất lô theo FEFO, hỗ trợ cấp một phần, chống cấp trùng/quá liều/thuốc hết hạn/inactive.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const DISPENSE_STATUS_MAP = {
    pending: { label: 'Chờ cấp phát', variant: 'warning' },
    dispensing: { label: 'Đang cấp phát', variant: 'info' },
    partially_dispensed: { label: 'Cấp phát một phần', variant: 'primary' },
    dispensed: { label: 'Đã cấp phát', variant: 'success' },
    unavailable: { label: 'Không thể cấp phát', variant: 'danger' }
};

let dispensesState = [];
let dataTableInstance = null;
let activeTrigger = null;
let isSubmitting = false;

const filterState = {
    q: '',
    status: 'all'
};

function formatVnDateTime(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch (e) {
        return formatDate(isoStr);
    }
}

function closeDrawer() {
    document.getElementById('dispDrawerBackdrop')?.remove();
    document.getElementById('dispDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

function openDispenseDrawer(rx, triggerEl) {
    closeDrawer();
    isSubmitting = false;
    activeTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'dispDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'dispDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'dispDetailTitle');

    const canDispense = rx.dispenseStatus !== 'dispensed' && rx.dispenseStatus !== 'unavailable';
    const history = Array.isArray(rx.dispenseHistory) ? rx.dispenseHistory.slice().reverse() : [];
    const idempotencyKey = `disp_${rx.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="dispDetailTitle">Cấp phát đơn ${escapeHtml(rx.code)}</h3>
                <p class="admin-drawer-subtitle">Ngày kê: ${escapeHtml(formatVnDateTime(rx.createdAt || rx.date))} • ${escapeHtml(rx.doctorName)}</p>
            </div>
            <button type="button" class="btn-icon" id="dispDrawerCloseBtn" aria-label="Đóng chi tiết đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div class="disp-steps-bar" aria-label="Quy trình cấp phát">
                <strong>Quy trình:</strong>
                <span>1. Chọn đơn</span> → <span>2. Kiểm tra TT</span> → <span>3. Dị ứng</span> → <span>4. Tồn kho</span> → <span>5. Lô FEFO</span> → <span>6. Nhập SL</span> → <span>7. Xác nhận</span>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="text-muted">Trạng thái cấp phát</span>
                <span>${renderStatusBadge(rx.dispenseStatus, { customMap: DISPENSE_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:120px 1fr;gap:4px;">
                <span class="text-muted">Bệnh nhân:</span><strong>${escapeHtml(rx.patientName)} (${escapeHtml(rx.patientCode)})</strong>
                <span class="text-muted">Bác sĩ kê:</span><span>${escapeHtml(rx.doctorName)}</span>
                <span class="text-muted">Hướng dẫn:</span><span>${escapeHtml(rx.instructions || 'Theo đơn bác sĩ')}</span>
            </div>

            ${buildAllergyBannerHtml({ allergies: rx.allergies || [], chronicDiseases: rx.chronicDiseases || [], compact: true })}

            ${rx.bypassedWarnings ? `
                <div style="background:var(--warning-light);border:1px solid var(--warning);border-radius:var(--radius-md);padding:8px 12px;">
                    <strong>Lưu ý từ bác sĩ:</strong> Đơn đã bỏ qua cảnh báo (${escapeHtml(rx.bypassWarningReason || '—')})
                </div>
            ` : ''}

            <div>
                <h4 style="margin:0 0 8px;font-size:var(--font-size-base);">Danh sách thuốc trong đơn (${rx.items.length})</h4>
                <div style="display:flex;flex-direction:column;gap:8px;" id="dispItemsContainer">
                    ${rx.items.map((it) => {
                        const isInactive = it.medicineStatus === 'inactive';
                        const hasValidBatch = Array.isArray(it.fefoBatches) && it.fefoBatches.length > 0;
                        const fefoTop = hasValidBatch ? it.fefoBatches[0] : null;
                        const maxAllowed = fefoTop ? Math.min(it.remainingQty, fefoTop.quantity) : 0;
                        const blockedReason = isInactive
                            ? 'Thuốc đã ngừng sử dụng (inactive) — Không thể cấp'
                            : it.hasExpiredBatchOnly
                                ? 'Tất cả các lô hiện có đã hết hạn sử dụng'
                                : (!hasValidBatch && it.remainingQty > 0 ? 'Không còn tồn kho hợp lệ' : '');

                        return `
                            <div class="disp-med-box" data-disp-med-id="${it.medicineId}">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <strong>${escapeHtml(it.name)}</strong>
                                    <span class="badge ${it.remainingQty === 0 ? 'badge-success' : 'badge-neutral'}">
                                        Đã cấp: ${it.dispensedQty}/${it.prescribedQty} ${escapeHtml(it.unit || 'Viên')}
                                    </span>
                                </div>
                                <div class="text-muted" style="font-size:12px;">
                                    Liều: ${escapeHtml(it.dosage || '—')} • ${escapeHtml(it.frequency || '')} • ${escapeHtml(String(it.days || 1))} ngày • ${escapeHtml(it.route || 'Đường uống')}
                                    ${it.note ? ` • ${escapeHtml(it.note)}` : ''}
                                </div>

                                ${blockedReason ? `<div style="color:var(--danger);font-size:12px;font-weight:600;">⚠ ${escapeHtml(blockedReason)}</div>` : ''}

                                ${canDispense && it.remainingQty > 0 && !isInactive && hasValidBatch ? `
                                    <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;margin-top:4px;">
                                        <div>
                                            <label class="form-label" style="font-size:11px;margin-bottom:2px;">Lô xuất (FEFO)</label>
                                            <select class="form-select disp-batch-select" style="min-height:40px;">
                                                ${it.fefoBatches.map((b, bIdx) => `
                                                    <option value="${b.id}" data-qty="${b.quantity}">
                                                        ${escapeHtml(b.batchCode)} (HSD: ${escapeHtml(formatDate(b.expiryDate))} • Tồn: ${b.quantity})${bIdx === 0 ? ' [FEFO]' : ''}
                                                    </option>
                                                `).join('')}
                                            </select>
                                        </div>
                                        <div>
                                            <label class="form-label" style="font-size:11px;margin-bottom:2px;">SL thực tế cấp (tối đa ${it.remainingQty})</label>
                                            <input type="number" min="0" max="${it.remainingQty}" step="1" class="form-input disp-qty-input" value="${maxAllowed}" style="min-height:40px;">
                                        </div>
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            ${canDispense ? `
                <div class="form-group">
                    <label for="dispNoteInput" class="form-label">Ghi chú cấp phát</label>
                    <input type="text" id="dispNoteInput" class="form-input" placeholder="Ví dụ: Đã hướng dẫn bệnh nhân cách uống..." style="min-height:44px;">
                </div>
                <div id="dispDrawerError" class="form-error" role="alert"></div>
            ` : ''}

            <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                <div class="text-muted" style="font-size:11px;font-weight:600;margin-bottom:6px;">LỊCH SỬ CẤP PHÁT (${history.length} lần)</div>
                ${history.length ? `
                    <div style="display:flex;flex-direction:column;gap:6px;" id="dispHistoryList">
                        ${history.map(h => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;">
                                <div style="display:flex;justify-content:space-between;align-items:center;">
                                    <strong>${escapeHtml(h.staffName || 'Dược sĩ')}</strong>
                                    <span class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(h.dispensedAt))}</span>
                                </div>
                                ${Array.isArray(h.items) && h.items.length ? `
                                    <ul style="margin:4px 0 0 18px;font-size:12px;">
                                        ${h.items.map(x => `<li>${escapeHtml(x.medicineName)} — <strong>${x.quantity}</strong> (Lô ${escapeHtml(x.batchCode)})</li>`).join('')}
                                    </ul>
                                ` : ''}
                                ${h.note ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">${escapeHtml(h.note)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>
                ` : '<div class="text-muted" style="font-size:12px;">Chưa có lịch sử cấp phát.</div>'}
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            ${canDispense ? `
                <button type="button" class="btn btn-outline" id="dispUnavailableBtn" style="min-height:44px;color:var(--danger);">Không thể cấp phát</button>
                <button type="button" class="btn btn-primary" id="dispConfirmBtn" style="min-height:44px;">Xác nhận cấp phát</button>
            ` : `
                <button type="button" class="btn btn-primary" id="dispFooterCloseBtn" style="min-height:44px;margin-left:auto;">Đóng</button>
            `}
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#dispDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#dispFooterCloseBtn')?.addEventListener('click', closeDrawer);

    const errEl = panel.querySelector('#dispDrawerError');
    const confirmBtn = panel.querySelector('#dispConfirmBtn');

    confirmBtn?.addEventListener('click', async () => {
        if (isSubmitting) return;
        if (errEl) errEl.textContent = '';

        const itemsToDispense = [];
        panel.querySelectorAll('.disp-med-box').forEach(box => {
            const qtyInput = box.querySelector('.disp-qty-input');
            const batchSel = box.querySelector('.disp-batch-select');
            if (!qtyInput || !batchSel) return;
            const qty = Number(qtyInput.value || 0);
            if (qty > 0) {
                itemsToDispense.push({
                    medicineId: Number(box.getAttribute('data-disp-med-id')),
                    batchId: Number(batchSel.value),
                    quantity: qty
                });
            }
        });

        if (!itemsToDispense.length) {
            if (errEl) errEl.textContent = 'Không có thuốc nào có số lượng > 0 để cấp phát (hoặc các thuốc đang bị khóa/hết hạn).';
            return;
        }

        const ok = await confirmDialog({
            title: 'Xác nhận cấp phát thuốc',
            message: `Xác nhận xuất kho ${itemsToDispense.length} loại thuốc cho đơn ${rx.code}? Tồn kho lô FEFO sẽ tự động cập nhật.`,
            confirmText: 'Xác nhận cấp phát',
            type: 'primary'
        });
        if (!ok) return;

        isSubmitting = true;
        confirmBtn.disabled = true;

        try {
            const note = panel.querySelector('#dispNoteInput')?.value || '';
            const res = await api.post(`/pharmacy/dispenses/${rx.id}/dispense`, {
                items: itemsToDispense,
                note,
                idempotencyKey
            });
            Toast.success(res.message || 'Đã cấp phát thuốc thành công.');
            isSubmitting = false;
            await loadDispenses();
            if (res.data) openDispenseDrawer(res.data);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể cấp phát đơn thuốc.';
            confirmBtn.disabled = false;
        } finally {
            isSubmitting = false;
        }
    });

    panel.querySelector('#dispUnavailableBtn')?.addEventListener('click', async () => {
        const reason = await promptReason({
            title: `Đánh dấu không thể cấp phát ${rx.code}`,
            message: 'Nhập lý do không thể cấp phát đơn thuốc này:',
            placeholder: 'Ví dụ: Hết thuốc hoặc thuốc ngừng sử dụng...',
            confirmText: 'Xác nhận'
        });
        if (!reason) return;
        try {
            const res = await api.post(`/pharmacy/dispenses/${rx.id}/unavailable`, { reason });
            Toast.info(res.message || 'Đã cập nhật trạng thái.');
            await loadDispenses();
            if (res.data) openDispenseDrawer(res.data);
        } catch (err) {
            Toast.error(err?.message || 'Không thể cập nhật.');
        }
    });

    panel.querySelector('#dispDrawerCloseBtn')?.focus();
}

function renderShellAndFilters() {
    const root = document.getElementById('pharmacyDispenseRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="disp-header">
            <div>
                <h2>Cấp phát Thuốc theo Đơn</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Kiểm tra dị ứng, tồn kho và đề xuất xuất lô theo FEFO. Hỗ trợ cấp phát một phần có lịch sử.</p>
            </div>
        </section>

        <section class="disp-card">
            <div class="disp-filters">
                <div class="form-group" style="margin:0;">
                    <label for="dispSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="dispSearchInput" class="form-input" placeholder="Mã đơn, tên BN, mã BN, bác sĩ...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="dispStatusFilter" class="form-label">Trạng thái cấp phát</label>
                    <select id="dispStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="pending">Chờ cấp phát</option>
                        <option value="dispensing">Đang cấp phát</option>
                        <option value="partially_dispensed">Cấp phát một phần</option>
                        <option value="dispensed">Đã cấp phát</option>
                        <option value="unavailable">Không thể cấp phát</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="dispClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="dispTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('dispTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không có đơn thuốc phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm.',
        columns: [
            {
                key: 'code',
                label: 'Mã đơn & Ngày kê',
                render: (_v, row) => `<strong>${escapeHtml(row.code)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt || row.date))}</div>`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) => `<strong>${escapeHtml(row.patientName)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.patientCode)}</div>`
            },
            {
                key: 'doctorName',
                label: 'Bác sĩ kê đơn',
                render: (_v, row) => escapeHtml(row.doctorName || '—')
            },
            {
                key: 'itemsCount',
                label: 'Số loại thuốc',
                render: (_v, row) => `<strong>${row.itemsCount}</strong> loại`
            },
            {
                key: 'dispenseStatus',
                label: 'Trạng thái cấp phát',
                render: (_v, row) => renderStatusBadge(row.dispenseStatus, { customMap: DISPENSE_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `<button type="button" class="btn btn-sm ${row.dispenseStatus === 'dispensed' || row.dispenseStatus === 'unavailable' ? 'btn-outline' : 'btn-primary'} disp-btn-open" data-rx-id="${row.id}" style="white-space:nowrap;">${row.dispenseStatus === 'dispensed' || row.dispenseStatus === 'unavailable' ? 'Xem' : 'Cấp phát'}</button>`
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.disp-btn-open');
        if (!btn) return;
        const rx = dispensesState.find(x => String(x.id) === btn.getAttribute('data-rx-id'));
        if (rx) openDispenseDrawer(rx, btn);
    });

    document.getElementById('dispSearchInput')?.addEventListener('input', (e) => { filterState.q = e.target.value; loadDispenses(); });
    document.getElementById('dispStatusFilter')?.addEventListener('change', (e) => { filterState.status = e.target.value; loadDispenses(); });
    document.getElementById('dispClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.status = 'all';
        document.getElementById('dispSearchInput').value = '';
        document.getElementById('dispStatusFilter').value = 'all';
        loadDispenses();
    });

    if (window.lucide) window.lucide.createIcons();
}

async function loadDispenses() {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.status !== 'all') params.set('status', filterState.status);
        const res = await api.get(`/pharmacy/dispenses?${params.toString()}`);
        dispensesState = Array.isArray(res.data) ? res.data : [];
        dataTableInstance?.setData(dispensesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách đơn thuốc.');
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('dispDrawerPanel')) {
        closeDrawer();
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['pharmacist'], activePage: 'pharmacy-dispense' });
    if (!shell) return;
    const root = document.getElementById('pharmacyDispenseRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await loadDispenses();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Cấp phát thuốc.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
