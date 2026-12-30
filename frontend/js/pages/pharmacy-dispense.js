/**
 * MediSmart - Trang Cấp phát thuốc (Dược sĩ)
 * Nối BE thật: GET/POST /prescriptions, GET /medicines/:id/batches (FEFO),
 * POST /prescriptions/:id/dispensings, GET /prescriptions/:id/dispensings, POST /dispensings/:id/cancel.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate, formatCurrency } from '../utils/helpers.js';

const DISPENSE_STATUS_MAP = {
    issued: { label: 'Chờ cấp phát', variant: 'warning' },
    partially_dispensed: { label: 'Cấp phát một phần', variant: 'primary' },
    dispensed: { label: 'Đã cấp phát', variant: 'success' },
    cancelled: { label: 'Đã hủy', variant: 'danger' }
};

const DISPENSING_RECEIPT_STATUS_MAP = {
    completed: { label: 'Hoàn tất', variant: 'success' },
    cancelled: { label: 'Đã hủy hoàn kho', variant: 'danger' }
};

let dispensesState = [];
let dataTableInstance = null;
let activeTrigger = null;
let isSubmitting = false;

const filterState = {
    q: '',
    status: 'all'
};

/**
 * Định dạng mã đơn thuốc dạng DT-0001
 */
function formatRxCode(id) {
    return `DT-${String(id).padStart(4, '0')}`;
}

/**
 * Định dạng mốc thời gian ISO sang dd/mm/yyyy HH:mm theo múi giờ Việt Nam
 */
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

/**
 * Đóng drawer cấp phát thuốc và trả focus về nút kích hoạt trước đó
 */
function closeDrawer() {
    document.getElementById('dispDrawerBackdrop')?.remove();
    document.getElementById('dispDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

/**
 * Tải chi tiết đơn thuốc, lịch sử phiếu cấp phát và danh sách lô tồn kho còn hạn theo thứ tự FEFO
 */
async function fetchPrescriptionDrawerData(rxId) {
    const [detailRes, histRes] = await Promise.all([
        api.get(`/prescriptions/${rxId}`),
        api.get(`/prescriptions/${rxId}/dispensings`)
    ]);

    const rx = detailRes?.data;
    if (!rx) throw new Error('Không tìm thấy chi tiết đơn thuốc.');
    const history = Array.isArray(histRes?.data) ? histRes.data : [];

    // Tải lô tồn kho FEFO cho từng thuốc còn cần cấp phát
    const uniqueMedIds = [
        ...new Set(
            (rx.items || [])
                .filter((it) => Number(it.remainingBase || 0) > 0)
                .map((it) => Number(it.medicineId))
        )
    ];

    const batchesByMed = new Map();
    await Promise.all(
        uniqueMedIds.map(async (medId) => {
            try {
                const bRes = await api.get(`/medicines/${medId}/batches?onlyInStock=1`);
                const rows = Array.isArray(bRes?.data) ? bRes.data : [];
                batchesByMed.set(medId, rows);
            } catch (e) {
                batchesByMed.set(medId, []);
            }
        })
    );

    const enrichedItems = (rx.items || []).map((it) => {
        const allInStockBatches = batchesByMed.get(Number(it.medicineId)) || [];
        const validFefoBatches = allInStockBatches
            .filter((b) => Number(b.qtyRemaining || 0) > 0 && Number(b.daysLeft) >= 0)
            .sort((a, b) => String(a.expiryDate || '').localeCompare(String(b.expiryDate || '')));
        const totalAvailable = validFefoBatches.reduce((sum, b) => sum + Number(b.qtyRemaining || 0), 0);
        const hasExpiredBatchOnly = allInStockBatches.length > 0 && validFefoBatches.length === 0;

        return {
            ...it,
            fefoBatches: validFefoBatches,
            totalAvailable,
            hasExpiredBatchOnly
        };
    });

    return {
        rx: { ...rx, items: enrichedItems },
        history
    };
}

/**
 * Mở drawer cấp phát cho một đơn thuốc cụ thể và tải dữ liệu chi tiết
 */
async function openDispenseDrawer(rxId, triggerEl) {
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

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="dispDetailTitle">Cấp phát đơn ${escapeHtml(formatRxCode(rxId))}</h3>
                <p class="admin-drawer-subtitle">Đang tải thông tin đơn thuốc và tồn kho lô FEFO...</p>
            </div>
            <button type="button" class="btn-icon" id="dispDrawerCloseBtn" aria-label="Đóng chi tiết đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <div class="admin-drawer-body" id="dispDrawerBody"></div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#dispDrawerCloseBtn')?.addEventListener('click', closeDrawer);

    const bodyEl = panel.querySelector('#dispDrawerBody');
    if (bodyEl) renderSkeleton(bodyEl, 4);

    let drawerData;
    try {
        drawerData = await fetchPrescriptionDrawerData(rxId);
    } catch (err) {
        if (bodyEl) {
            renderErrorState(bodyEl, {
                message: err?.message || 'Không thể tải chi tiết đơn thuốc.',
                onRetry: () => openDispenseDrawer(rxId, activeTrigger)
            });
        }
        return;
    }

    renderDispenseDrawerContent(panel, drawerData.rx, drawerData.history);
}

/**
 * Render nội dung drawer cấp phát: chọn lô FEFO/tự động phân bổ, nhập SL xuất, xác nhận cấp phát và hủy phiếu hoàn kho
 */
function renderDispenseDrawerContent(panel, rx, history) {
    const rxCode = formatRxCode(rx.id);
    const canDispense = rx.status === 'issued' || rx.status === 'partially_dispensed';

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="dispDetailTitle">Cấp phát đơn ${escapeHtml(rxCode)}</h3>
                <p class="admin-drawer-subtitle">Ngày kê: ${escapeHtml(formatVnDateTime(rx.createdAt))} • ${escapeHtml(rx.doctorName || '—')}</p>
            </div>
            <button type="button" class="btn-icon" id="dispDrawerCloseBtn" aria-label="Đóng chi tiết đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div class="disp-steps-bar" aria-label="Quy trình cấp phát">
                <strong>Quy trình FEFO:</strong>
                <span>1. Kiểm tra đơn</span> → <span>2. Đối chiếu cảnh báo</span> → <span>3. Chọn lô HSD gần nhất</span> → <span>4. Nhập SL cơ sở</span> → <span>5. Xác nhận xuất kho</span>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="text-muted">Trạng thái đơn thuốc</span>
                <span>${renderStatusBadge(rx.status, { customMap: DISPENSE_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:120px 1fr;gap:4px;">
                <span class="text-muted">Bệnh nhân:</span><strong>${escapeHtml(rx.patientName || '—')} (${escapeHtml(rx.patientCode || '—')})</strong>
                ${rx.patientPhone ? `<span class="text-muted">Số điện thoại:</span><span>${escapeHtml(rx.patientPhone)}</span>` : ''}
                <span class="text-muted">Bác sĩ kê:</span><span>${escapeHtml(rx.doctorName || '—')}${rx.specialtyName ? ` • ${escapeHtml(rx.specialtyName)}` : ''}</span>
                <span class="text-muted">Ghi chú đơn:</span><span>${escapeHtml(rx.note || 'Theo đơn bác sĩ')}</span>
                <span class="text-muted">Ước tính đơn:</span><strong>${escapeHtml(formatCurrency(rx.estimatedTotal || 0))}</strong>
            </div>

            ${rx.allergyOverrideReason ? `
                <div style="background:var(--warning-light);border:1px solid var(--warning);border-radius:var(--radius-md);padding:8px 12px;">
                    <strong>⚠ Lưu ý dị ứng từ bác sĩ:</strong> Bác sĩ đã xác nhận vượt cảnh báo dị ứng (${escapeHtml(rx.allergyOverrideReason)}). Vui lòng tư vấn kỹ cho bệnh nhân trước khi cấp phát.
                </div>
            ` : ''}

            <div>
                <h4 style="margin:0 0 8px;font-size:var(--font-size-base);">Danh sách thuốc trong đơn (${rx.items.length})</h4>
                <div style="display:flex;flex-direction:column;gap:8px;" id="dispItemsContainer">
                    ${rx.items.map((it) => {
                        const hasValidBatch = Array.isArray(it.fefoBatches) && it.fefoBatches.length > 0;
                        const fefoTop = hasValidBatch ? it.fefoBatches[0] : null;
                        const needMultiBatch = hasValidBatch && it.remainingBase > fefoTop.qtyRemaining && it.totalAvailable >= it.remainingBase;
                        const defaultQty = hasValidBatch
                            ? (needMultiBatch ? it.remainingBase : Math.min(it.remainingBase, fefoTop.qtyRemaining))
                            : 0;

                        const blockedReason = it.remainingBase > 0
                            ? (it.hasExpiredBatchOnly
                                ? 'Tất cả các lô tồn kho hiện có đã hết hạn sử dụng'
                                : (!hasValidBatch ? 'Không còn tồn kho hợp lệ để cấp phát' : ''))
                            : '';

                        const unitHint = Number(it.conversionFactor || 1) > 1
                            ? ` (${it.quantity} ${it.unitName || ''} = ${it.quantityBase} đv cơ sở)`
                            : ` (${it.quantityBase} ${it.unitName || 'đv cơ sở'})`;

                        return `
                            <div class="disp-med-box" data-presc-item-id="${it.id}" data-remaining-base="${it.remainingBase}" data-total-avail="${it.totalAvailable}">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <strong>${escapeHtml(it.medicineName)}${it.strength ? ` ${escapeHtml(it.strength)}` : ''}</strong>
                                    <span class="badge ${it.remainingBase === 0 ? 'badge-success' : 'badge-neutral'}">
                                        Đã cấp: ${it.dispensedBase}/${it.quantityBase} đv cơ sở
                                    </span>
                                </div>
                                <div class="text-muted" style="font-size:12px;">
                                    Kê đơn:${escapeHtml(unitHint)} • Liều: ${escapeHtml(it.dosage || '—')}${it.days ? ` • ${escapeHtml(String(it.days))} ngày` : ''} • Giá: ${escapeHtml(formatCurrency(it.unitPrice || 0))}/đv
                                </div>

                                ${blockedReason ? `<div style="color:var(--danger);font-size:12px;font-weight:600;margin-top:4px;">⚠ ${escapeHtml(blockedReason)}</div>` : ''}

                                ${canDispense && it.remainingBase > 0 && hasValidBatch ? `
                                    <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:8px;margin-top:6px;">
                                        <div>
                                            <label class="form-label" style="font-size:11px;margin-bottom:2px;">Lô xuất (ưu tiên FEFO • Tổng tồn: ${it.totalAvailable})</label>
                                            <select class="form-select disp-batch-select" style="min-height:40px;">
                                                <option value="" ${needMultiBatch ? 'selected' : ''} data-qty="${it.totalAvailable}">
                                                    Tự động phân bổ FEFO (${it.fefoBatches.length} lô • Tổng tồn: ${it.totalAvailable})
                                                </option>
                                                ${it.fefoBatches.map((b, bIdx) => `
                                                    <option value="${b.id}" ${!needMultiBatch && bIdx === 0 ? 'selected' : ''} data-qty="${b.qtyRemaining}">
                                                        ${escapeHtml(b.batchNo)} (HSD: ${escapeHtml(formatDate(b.expiryDate))} • Còn ${b.daysLeft}d • Tồn: ${b.qtyRemaining})${bIdx === 0 ? ' [FEFO]' : ''}
                                                    </option>
                                                `).join('')}
                                            </select>
                                        </div>
                                        <div>
                                            <label class="form-label" style="font-size:11px;margin-bottom:2px;">SL cơ sở xuất (tối đa ${it.remainingBase})</label>
                                            <input type="number" min="0" max="${it.remainingBase}" step="1" class="form-input disp-qty-input" value="${defaultQty}" style="min-height:40px;">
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
                <div class="text-muted" style="font-size:11px;font-weight:600;margin-bottom:6px;">LỊCH SỬ PHIẾU CẤP PHÁT (${history.length} phiếu)</div>
                ${history.length ? `
                    <div style="display:flex;flex-direction:column;gap:8px;" id="dispHistoryList">
                        ${history.map((h) => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <div>
                                        <strong>Phiếu #${h.id}</strong> • ${escapeHtml(h.dispensedByName || 'Dược sĩ')}
                                        <span style="margin-left:6px;">${renderStatusBadge(h.status, { customMap: DISPENSING_RECEIPT_STATUS_MAP })}</span>
                                    </div>
                                    <span class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(h.dispensedAt))}</span>
                                </div>
                                ${Array.isArray(h.items) && h.items.length ? `
                                    <ul style="margin:6px 0 0 18px;font-size:12px;">
                                        ${h.items.map((x) => `<li>${escapeHtml(x.medicineName)} — <strong>${x.quantityBase}</strong> đv (Lô ${escapeHtml(x.batchNo || '—')} • HSD ${escapeHtml(formatDate(x.expiryDate))})</li>`).join('')}
                                    </ul>
                                ` : ''}
                                ${h.note ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">Ghi chú: ${escapeHtml(h.note)}</div>` : ''}
                                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
                                    <span class="text-muted" style="font-size:12px;">Thành tiền: <strong>${escapeHtml(formatCurrency(h.totalAmount || 0))}</strong></span>
                                    ${h.status === 'completed' ? `
                                        <button type="button" class="btn btn-sm btn-outline disp-cancel-receipt-btn" data-dispensing-id="${h.id}" style="color:var(--danger);border-color:var(--danger);">
                                            Hủy phiếu &amp; hoàn kho
                                        </button>
                                    ` : ''}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                ` : '<div class="text-muted" style="font-size:12px;">Chưa có phiếu cấp phát nào.</div>'}
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            ${canDispense ? `
                <button type="button" class="btn btn-outline" id="dispFooterCloseBtn" style="min-height:44px;">Đóng</button>
                <button type="button" class="btn btn-primary" id="dispConfirmBtn" style="min-height:44px;">Xác nhận cấp phát</button>
            ` : `
                <button type="button" class="btn btn-primary" id="dispFooterCloseBtn" style="min-height:44px;">Đóng</button>
            `}
        </div>
    `;

    refreshIcons();
    panel.querySelector('#dispDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#dispFooterCloseBtn')?.addEventListener('click', closeDrawer);

    // Tự điều chỉnh SL gợi ý khi đổi lô xuất
    panel.querySelectorAll('.disp-med-box').forEach((box) => {
        const batchSel = box.querySelector('.disp-batch-select');
        const qtyInput = box.querySelector('.disp-qty-input');
        const remaining = Number(box.getAttribute('data-remaining-base') || 0);
        if (!batchSel || !qtyInput) return;

        batchSel.addEventListener('change', () => {
            const opt = batchSel.selectedOptions[0];
            const avail = Number(opt?.getAttribute('data-qty') || 0);
            const cur = Number(qtyInput.value || 0);
            if (cur > avail || cur === 0) {
                qtyInput.value = String(Math.min(remaining, avail));
            }
        });
    });

    const errEl = panel.querySelector('#dispDrawerError');
    const confirmBtn = panel.querySelector('#dispConfirmBtn');

    confirmBtn?.addEventListener('click', async () => {
        if (isSubmitting) return;
        if (errEl) errEl.textContent = '';

        const itemsToDispense = [];
        let validationError = '';

        panel.querySelectorAll('.disp-med-box').forEach((box) => {
            if (validationError) return;
            const qtyInput = box.querySelector('.disp-qty-input');
            const batchSel = box.querySelector('.disp-batch-select');
            if (!qtyInput || !batchSel) return;

            const qty = Number(qtyInput.value || 0);
            if (qty <= 0) return;

            const remaining = Number(box.getAttribute('data-remaining-base') || 0);
            if (!Number.isInteger(qty) || qty > remaining) {
                validationError = `Số lượng xuất phải là số nguyên từ 1 đến ${remaining}.`;
                return;
            }

            const opt = batchSel.selectedOptions[0];
            const avail = Number(opt?.getAttribute('data-qty') || 0);
            if (qty > avail) {
                validationError = `Số lượng xuất (${qty}) vượt quá tồn kho khả dụng của lựa chọn (${avail}).`;
                return;
            }

            const itemPayload = {
                prescriptionItemId: Number(box.getAttribute('data-presc-item-id')),
                quantityBase: qty
            };
            if (batchSel.value) {
                itemPayload.batchId = Number(batchSel.value);
            }
            itemsToDispense.push(itemPayload);
        });

        if (validationError) {
            if (errEl) errEl.textContent = validationError;
            return;
        }

        if (!itemsToDispense.length) {
            if (errEl) errEl.textContent = 'Không có thuốc nào có số lượng > 0 để cấp phát (hoặc các thuốc đang hết tồn kho/hết hạn).';
            return;
        }

        const ok = await confirmDialog({
            title: 'Xác nhận cấp phát thuốc',
            message: `Xác nhận xuất kho ${itemsToDispense.length} dòng thuốc cho đơn ${rxCode}? Tồn kho lô FEFO sẽ tự động trừ qua sổ kho.`,
            confirmText: 'Xác nhận cấp phát',
            type: 'primary'
        });
        if (!ok) return;

        isSubmitting = true;
        confirmBtn.disabled = true;

        try {
            const note = panel.querySelector('#dispNoteInput')?.value?.trim() || '';
            const res = await api.post(`/prescriptions/${rx.id}/dispensings`, {
                items: itemsToDispense,
                note: note || undefined
            });
            Toast.success(res.message || 'Đã cấp phát thuốc thành công.');
            isSubmitting = false;
            await loadDispenses();
            await openDispenseDrawer(rx.id, activeTrigger);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể cấp phát đơn thuốc.';
            confirmBtn.disabled = false;
        } finally {
            isSubmitting = false;
        }
    });

    // Hủy phiếu cấp phát & hoàn tồn kho
    panel.querySelectorAll('.disp-cancel-receipt-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const dispId = Number(btn.getAttribute('data-dispensing-id'));
            if (!dispId) return;

            const reason = await promptReason({
                title: `Hủy phiếu cấp phát #${dispId}`,
                message: 'Hệ thống sẽ ghi bút toán hoàn tồn kho cho các lô đã xuất và cập nhật lại trạng thái đơn thuốc. Vui lòng nhập lý do hủy:',
                placeholder: 'Ví dụ: Bệnh nhân đổi ý / nhầm số lượng...',
                confirmText: 'Xác nhận hủy & hoàn kho'
            });
            if (!reason) return;

            btn.disabled = true;
            try {
                const res = await api.post(`/dispensings/${dispId}/cancel`, { reason });
                Toast.success(res.message || `Đã hủy phiếu #${dispId} và hoàn tồn kho.`);
                await loadDispenses();
                await openDispenseDrawer(rx.id, activeTrigger);
            } catch (err) {
                Toast.error(err?.message || 'Không thể hủy phiếu cấp phát.');
                btn.disabled = false;
            }
        });
    });

    panel.querySelector('#dispDrawerCloseBtn')?.focus();
}

/**
 * Render khung giao diện trang Cấp phát thuốc, bộ lọc tìm kiếm/trạng thái và bảng DataTable
 */
function renderShellAndFilters() {
    const root = document.getElementById('pharmacyDispenseRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="disp-header">
            <div>
                <h2>Cấp phát Thuốc theo Đơn</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Xuất lô theo FEFO (hết hạn trước xuất trước), hỗ trợ cấp phát nhiều lần và hủy phiếu hoàn kho qua sổ kho.</p>
            </div>
        </section>

        <section class="disp-card">
            <div class="disp-filters">
                <div class="form-group" style="margin:0;">
                    <label for="dispSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="dispSearchInput" class="form-input" placeholder="Tên BN, mã BN, số điện thoại...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="dispStatusFilter" class="form-label">Trạng thái đơn</label>
                    <select id="dispStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="issued">Chờ cấp phát</option>
                        <option value="partially_dispensed">Cấp phát một phần</option>
                        <option value="dispensed">Đã cấp phát</option>
                        <option value="cancelled">Đã hủy</option>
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
                key: 'id',
                label: 'Mã đơn & Ngày kê',
                render: (_v, row) => `<strong>${escapeHtml(formatRxCode(row.id))}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt))}</div>`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) => `<strong>${escapeHtml(row.patientName || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.patientCode || '—')}${row.patientPhone ? ` • ${escapeHtml(row.patientPhone)}` : ''}</div>`
            },
            {
                key: 'doctorName',
                label: 'Bác sĩ kê đơn',
                render: (_v, row) => `<div>${escapeHtml(row.doctorName || '—')}</div>${row.specialtyName ? `<div class="text-muted" style="font-size:11px;">${escapeHtml(row.specialtyName)}</div>` : ''}`
            },
            {
                key: 'itemCount',
                label: 'Số loại thuốc',
                render: (_v, row) => `<strong>${Number(row.itemCount || 0)}</strong> loại`
            },
            {
                key: 'status',
                label: 'Trạng thái cấp phát',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: DISPENSE_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => {
                    const isReadOnly = row.status === 'dispensed' || row.status === 'cancelled';
                    return `<button type="button" class="btn btn-sm ${isReadOnly ? 'btn-outline' : 'btn-primary'} disp-btn-open" data-rx-id="${row.id}" style="white-space:nowrap;">${isReadOnly ? 'Xem' : 'Cấp phát'}</button>`;
                }
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.disp-btn-open');
        if (!btn) return;
        const rxId = Number(btn.getAttribute('data-rx-id'));
        if (rxId) openDispenseDrawer(rxId, btn);
    });

    let searchTimer = null;
    document.getElementById('dispSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadDispenses(), 250);
    });
    document.getElementById('dispStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadDispenses();
    });
    document.getElementById('dispClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.status = 'all';
        document.getElementById('dispSearchInput').value = '';
        document.getElementById('dispStatusFilter').value = 'all';
        loadDispenses();
    });

    refreshIcons();
}

/**
 * Gọi API GET /api/prescriptions theo từ khóa và trạng thái lọc để cập nhật danh sách đơn thuốc
 */
async function loadDispenses() {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.status !== 'all') params.set('status', filterState.status);
        const qs = params.toString();
        const res = await api.get(`/prescriptions${qs ? `?${qs}` : ''}`);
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
    const shell = await initStaffShell({ allowedRoles: ['pharmacist', 'admin'], activePage: 'pharmacy-dispense' });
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
