/**
 * MediSmart - Trang Danh mục thuốc (Dược sĩ)
 * Dùng Mock Data Frontend (/medicines?includeInactive=1, POST /medicines, PATCH /medicines/:id, PATCH /medicines/:id/status).
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency } from '../utils/helpers.js';

const MED_STATUS_MAP = {
    active: { label: 'Đang hoạt động', variant: 'success' },
    inactive: { label: 'Ngừng sử dụng', variant: 'neutral' }
};

let medicinesState = [];
let allCategories = [];
let dataTableInstance = null;
let activeTrigger = null;
let isSubmitting = false;

const filterState = {
    q: '',
    category: 'all',
    status: 'all'
};

function closeDrawer() {
    document.getElementById('medDrawerBackdrop')?.remove();
    document.getElementById('medDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

function openMedicineDetailDrawer(med, triggerEl) {
    closeDrawer();
    activeTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'medDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'medDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'medDetailTitle');

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="medDetailTitle">${escapeHtml(med.name)}</h3>
                <p class="admin-drawer-subtitle">Mã thuốc: ${escapeHtml(med.code)} • Nhóm: ${escapeHtml(med.category)}</p>
            </div>
            <button type="button" class="btn-icon" id="medDrawerCloseBtn" aria-label="Đóng chi tiết thuốc">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="text-muted">Trạng thái</span>
                <span>${renderStatusBadge(med.status, { customMap: MED_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:130px 1fr;gap:6px;">
                <span class="text-muted">Mã định danh:</span><strong>${escapeHtml(med.code)}</strong>
                <span class="text-muted">Hoạt chất:</span><strong>${escapeHtml(med.activeIngredient)}</strong>
                <span class="text-muted">Hàm lượng:</span><strong>${escapeHtml(med.strength)}</strong>
                <span class="text-muted">Dạng bào chế:</span><span>${escapeHtml(med.dosageForm)}</span>
                <span class="text-muted">Đơn vị tính:</span><span>${escapeHtml(med.unit)}</span>
                <span class="text-muted">Đường dùng:</span><span>${escapeHtml(med.route)}</span>
                <span class="text-muted">Đơn giá niêm yết:</span><strong>${escapeHtml(formatCurrency(med.price || 0))}</strong>
                <span class="text-muted">Tồn kho hiện tại:</span><strong>${med.stock} ${escapeHtml(med.unit)}</strong>
            </div>

            ${med.allergyWarning ? `
                <div style="background:var(--danger-light);border:1px solid var(--danger);border-radius:var(--radius-md);padding:var(--space-3);">
                    <strong style="color:var(--danger);">Cảnh báo dị ứng:</strong>
                    <div>${escapeHtml(med.allergyWarning)}</div>
                </div>
            ` : ''}

            <div><strong>Chống chỉ định:</strong> ${escapeHtml(med.contraindications || 'Chưa ghi nhận')}</div>
            <div><strong>Mô tả:</strong> ${escapeHtml(med.description || '—')}</div>
            <div class="text-muted" style="font-size:12px;border-top:1px dashed var(--border);padding-top:8px;">
                Thông tin danh mục chỉ phục vụ quản lý kho và cấp phát, không thay thế khuyến nghị điều trị lâm sàng.
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
            <button type="button" class="btn btn-outline" id="medDetailEditBtn" style="min-height:44px;">Chỉnh sửa</button>
            <button type="button" class="btn btn-primary" id="medDetailCloseFooterBtn" style="min-height:44px;">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#medDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medDetailCloseFooterBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medDetailEditBtn')?.addEventListener('click', () => openMedicineFormDrawer(med));
    panel.querySelector('#medDrawerCloseBtn')?.focus();
}

function openMedicineFormDrawer(med = null, triggerEl = null) {
    closeDrawer();
    isSubmitting = false;
    activeTrigger = triggerEl || document.activeElement;
    const isEdit = Boolean(med);

    const backdrop = document.createElement('div');
    backdrop.id = 'medDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'medDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'medFormTitle');

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="medFormTitle">${isEdit ? `Chỉnh sửa thuốc ${escapeHtml(med.code)}` : 'Thêm thuốc mới'}</h3>
                <p class="admin-drawer-subtitle">${isEdit ? 'Mã thuốc định danh không thể thay đổi' : 'Mã thuốc sẽ được tự động sinh khi lưu'}</p>
            </div>
            <button type="button" class="btn-icon" id="medFormCloseBtn" aria-label="Đóng biểu mẫu">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <form id="medForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medCodeInput" class="form-label">Mã thuốc</label>
                        <input type="text" id="medCodeInput" class="form-input" value="${escapeHtml(isEdit ? med.code : 'Tự sinh (TH-xxx)')}" disabled readonly>
                    </div>
                    <div class="form-group">
                        <label for="medCategoryInput" class="form-label">Nhóm thuốc <span class="required">*</span></label>
                        <input type="text" id="medCategoryInput" class="form-input" value="${escapeHtml(med?.category || 'Kháng sinh')}" required>
                    </div>
                </div>

                <div class="form-group">
                    <label for="medNameInput" class="form-label">Tên thuốc <span class="required">*</span></label>
                    <input type="text" id="medNameInput" class="form-input" value="${escapeHtml(med?.name || '')}" placeholder="Ví dụ: Amoxicillin 500mg" required>
                </div>

                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medIngredientInput" class="form-label">Hoạt chất <span class="required">*</span></label>
                        <input type="text" id="medIngredientInput" class="form-input" value="${escapeHtml(med?.activeIngredient || '')}" placeholder="Ví dụ: Amoxicillin" required>
                    </div>
                    <div class="form-group">
                        <label for="medStrengthInput" class="form-label">Hàm lượng <span class="required">*</span></label>
                        <input type="text" id="medStrengthInput" class="form-input" value="${escapeHtml(med?.strength || '')}" placeholder="Ví dụ: 500mg" required>
                    </div>
                </div>

                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medDosageFormInput" class="form-label">Dạng bào chế <span class="required">*</span></label>
                        <input type="text" id="medDosageFormInput" class="form-input" value="${escapeHtml(med?.dosageForm || 'Viên nén')}" required>
                    </div>
                    <div class="form-group">
                        <label for="medUnitInput" class="form-label">Đơn vị tính <span class="required">*</span></label>
                        <input type="text" id="medUnitInput" class="form-input" value="${escapeHtml(med?.unit || 'Viên')}" required>
                    </div>
                </div>

                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medRouteInput" class="form-label">Đường dùng <span class="required">*</span></label>
                        <input type="text" id="medRouteInput" class="form-input" value="${escapeHtml(med?.route || 'Đường uống')}" required>
                    </div>
                    <div class="form-group">
                        <label for="medPriceInput" class="form-label">Đơn giá (VND)</label>
                        <input type="number" min="0" step="100" id="medPriceInput" class="form-input" value="${escapeHtml(String(med?.price ?? 0))}">
                    </div>
                </div>

                <div class="form-group">
                    <label for="medContraInput" class="form-label">Chống chỉ định</label>
                    <textarea id="medContraInput" class="form-textarea" rows="2">${escapeHtml(med?.contraindications || '')}</textarea>
                </div>

                <div class="form-group">
                    <label for="medAllergyWarnInput" class="form-label">Cảnh báo dị ứng</label>
                    <input type="text" id="medAllergyWarnInput" class="form-input" value="${escapeHtml(med?.allergyWarning || '')}" placeholder="Ví dụ: Cảnh báo dị ứng Penicillin">
                </div>

                <div class="form-group">
                    <label for="medDescInput" class="form-label">Mô tả</label>
                    <textarea id="medDescInput" class="form-textarea" rows="2">${escapeHtml(med?.description || '')}</textarea>
                </div>

                <div id="medFormError" class="form-error" role="alert"></div>
            </div>
            <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
                <button type="button" class="btn btn-outline" id="medFormCancelBtn" style="min-height:44px;">Hủy</button>
                <button type="submit" class="btn btn-primary" id="medFormSubmitBtn" style="min-height:44px;">${isEdit ? 'Lưu thay đổi' : 'Thêm thuốc'}</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#medFormCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medFormCancelBtn')?.addEventListener('click', closeDrawer);

    const form = panel.querySelector('#medForm');
    const submitBtn = panel.querySelector('#medFormSubmitBtn');
    const errEl = panel.querySelector('#medFormError');

    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        const payload = {
            name: panel.querySelector('#medNameInput')?.value.trim(),
            activeIngredient: panel.querySelector('#medIngredientInput')?.value.trim(),
            strength: panel.querySelector('#medStrengthInput')?.value.trim(),
            dosageForm: panel.querySelector('#medDosageFormInput')?.value.trim(),
            unit: panel.querySelector('#medUnitInput')?.value.trim(),
            route: panel.querySelector('#medRouteInput')?.value.trim(),
            category: panel.querySelector('#medCategoryInput')?.value.trim(),
            price: Number(panel.querySelector('#medPriceInput')?.value || 0),
            contraindications: panel.querySelector('#medContraInput')?.value.trim(),
            allergyWarning: panel.querySelector('#medAllergyWarnInput')?.value.trim(),
            description: panel.querySelector('#medDescInput')?.value.trim()
        };

        if (!payload.name || !payload.activeIngredient || !payload.strength) {
            if (errEl) errEl.textContent = 'Vui lòng nhập đầy đủ Tên thuốc, Hoạt chất và Hàm lượng.';
            return;
        }
        if (!Number.isFinite(payload.price) || payload.price < 0) {
            if (errEl) errEl.textContent = 'Đơn giá không được âm.';
            return;
        }

        if (isEdit) {
            const ok = await confirmDialog({
                title: 'Xác nhận cập nhật thuốc',
                message: `Xác nhận lưu thay đổi thông tin thuốc ${med.code} (${payload.name})?`,
                confirmText: 'Lưu thay đổi',
                type: 'primary'
            });
            if (!ok) return;
        }

        isSubmitting = true;
        if (submitBtn) submitBtn.disabled = true;
        if (errEl) errEl.textContent = '';

        try {
            const res = isEdit
                ? await api.patch(`/medicines/${med.id}`, payload)
                : await api.post('/medicines', payload);
            Toast.success(res.message || 'Đã lưu danh mục thuốc.');
            isSubmitting = false;
            closeDrawer();
            await loadMedicines();
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể lưu thuốc.';
            if (submitBtn) submitBtn.disabled = false;
        } finally {
            isSubmitting = false;
        }
    });

    panel.querySelector('#medNameInput')?.focus();
}

async function handleToggleStatus(med) {
    const nextStatus = med.status === 'inactive' ? 'active' : 'inactive';
    const reason = await promptReason({
        title: nextStatus === 'inactive' ? `Ngừng sử dụng ${med.code}` : `Kích hoạt lại ${med.code}`,
        message: nextStatus === 'inactive'
            ? 'Thuốc ngừng sử dụng sẽ không xuất hiện trong danh sách kê đơn mới; đơn cũ vẫn giữ nguyên. Nhập lý do:'
            : 'Nhập lý do kích hoạt lại thuốc trong danh mục:',
        placeholder: 'Ví dụ: Ngừng lưu hành / Tạm hết nguồn cung...',
        confirmText: nextStatus === 'inactive' ? 'Ngừng sử dụng' : 'Kích hoạt'
    });
    if (!reason) return;

    try {
        const res = await api.patch(`/medicines/${med.id}/status`, { status: nextStatus, reason });
        Toast.success(res.message || 'Đã cập nhật trạng thái thuốc.');
        await loadMedicines();
    } catch (err) {
        Toast.error(err?.message || 'Không thể đổi trạng thái thuốc.');
    }
}

function renderShellAndFilters() {
    const root = document.getElementById('pharmacyMedicinesRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="med-header">
            <div>
                <h2>Danh mục Thuốc</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Quản lý thông tin dược phẩm, hàm lượng, hoạt chất, đường dùng và trạng thái kê đơn.</p>
            </div>
            <button type="button" class="btn btn-primary" id="medCreateBtn" style="min-height:44px;">
                <i data-lucide="plus" style="width:16px;height:16px;"></i>
                <span>Thêm thuốc mới</span>
            </button>
        </section>

        <section class="med-card">
            <div class="med-filters">
                <div class="form-group" style="margin:0;">
                    <label for="medSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="medSearchInput" class="form-input" placeholder="Tên thuốc, mã thuốc, hoạt chất, nhóm...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="medCategoryFilter" class="form-label">Nhóm thuốc</label>
                    <select id="medCategoryFilter" class="form-select">
                        <option value="all">Tất cả nhóm thuốc</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="medStatusFilter" class="form-label">Trạng thái</label>
                    <select id="medStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="active">Đang hoạt động</option>
                        <option value="inactive">Ngừng sử dụng</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="medClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="medTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('medTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không tìm thấy thuốc phù hợp',
        emptyDescription: 'Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc.',
        columns: [
            {
                key: 'code',
                label: 'Mã thuốc',
                render: (_v, row) => `<strong>${escapeHtml(row.code)}</strong>`
            },
            {
                key: 'name',
                label: 'Tên thuốc & Hoạt chất',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.name)}</strong>
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(row.activeIngredient)} • ${escapeHtml(row.strength)}</div>
                    ${row.allergyWarning ? `<span class="badge badge-danger" style="margin-top:2px;">⚠ Cảnh báo dị ứng</span>` : ''}
                `
            },
            {
                key: 'dosageForm',
                label: 'Bào chế & ĐVT',
                render: (_v, row) => `<div>${escapeHtml(row.dosageForm)}</div><div class="text-muted" style="font-size:11px;">ĐVT: ${escapeHtml(row.unit)} • ${escapeHtml(row.route)}</div>`
            },
            {
                key: 'category',
                label: 'Nhóm thuốc',
                render: (_v, row) => escapeHtml(row.category)
            },
            {
                key: 'stock',
                label: 'Tồn kho',
                render: (_v, row) => `<strong>${row.stock}</strong> ${escapeHtml(row.unit)}`
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: MED_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `
                    <div class="med-actions-cell">
                        <button type="button" class="btn btn-sm btn-outline med-btn-detail" data-med-id="${row.id}">Chi tiết</button>
                        <button type="button" class="btn btn-sm btn-outline med-btn-edit" data-med-id="${row.id}">Sửa</button>
                        <button type="button" class="btn btn-sm ${row.status === 'inactive' ? 'btn-primary' : 'btn-danger'} med-btn-toggle" data-med-id="${row.id}">
                            ${row.status === 'inactive' ? 'Kích hoạt' : 'Ngừng dùng'}
                        </button>
                    </div>
                `
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const detailBtn = e.target.closest('.med-btn-detail');
        if (detailBtn) {
            const m = medicinesState.find(x => String(x.id) === detailBtn.getAttribute('data-med-id'));
            if (m) openMedicineDetailDrawer(m, detailBtn);
            return;
        }
        const editBtn = e.target.closest('.med-btn-edit');
        if (editBtn) {
            const m = medicinesState.find(x => String(x.id) === editBtn.getAttribute('data-med-id'));
            if (m) openMedicineFormDrawer(m, editBtn);
            return;
        }
        const toggleBtn = e.target.closest('.med-btn-toggle');
        if (toggleBtn) {
            const m = medicinesState.find(x => String(x.id) === toggleBtn.getAttribute('data-med-id'));
            if (m) handleToggleStatus(m);
        }
    });

    document.getElementById('medCreateBtn')?.addEventListener('click', (e) => {
        openMedicineFormDrawer(null, e.currentTarget);
    });
    document.getElementById('medSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        loadMedicines();
    });
    document.getElementById('medCategoryFilter')?.addEventListener('change', (e) => {
        filterState.category = e.target.value;
        loadMedicines();
    });
    document.getElementById('medStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadMedicines();
    });
    document.getElementById('medClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.category = 'all';
        filterState.status = 'all';
        document.getElementById('medSearchInput').value = '';
        document.getElementById('medCategoryFilter').value = 'all';
        document.getElementById('medStatusFilter').value = 'all';
        loadMedicines();
    });

    if (window.lucide) window.lucide.createIcons();
}

async function loadMedicines() {
    try {
        const params = new URLSearchParams({ includeInactive: '1' });
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.category !== 'all') params.set('category', filterState.category);
        if (filterState.status !== 'all') params.set('status', filterState.status);

        const res = await api.get(`/medicines?${params.toString()}`);
        medicinesState = Array.isArray(res.data) ? res.data : [];

        if (!allCategories.length && medicinesState.length) {
            allCategories = Array.from(new Set(medicinesState.map(m => m.category).filter(Boolean))).sort();
            const catSel = document.getElementById('medCategoryFilter');
            if (catSel) {
                catSel.innerHTML = [
                    '<option value="all">Tất cả nhóm thuốc</option>',
                    ...allCategories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
                ].join('');
            }
        }
        dataTableInstance?.setData(medicinesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh mục thuốc.');
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('medDrawerPanel')) {
        closeDrawer();
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['pharmacist'], activePage: 'pharmacy-medicines' });
    if (!shell) return;
    const root = document.getElementById('pharmacyMedicinesRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await loadMedicines();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Danh mục thuốc.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
