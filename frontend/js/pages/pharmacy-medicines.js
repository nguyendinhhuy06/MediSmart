/**
 * MediSmart - Trang Danh mục thuốc (Dược sĩ)
 * Nối BE thật: GET/POST/PATCH /api/medicines, GET /api/medicines/:id, GET/POST /api/active-ingredients.
 * Cho phép tra cứu, lọc thuốc kê đơn/không kê đơn, xem chi tiết lô tồn & lịch sử giá, thêm/sửa thuốc và bật/tắt trạng thái sử dụng.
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
import { escapeHtml, formatCurrency, formatDate, formatDateTime } from '../utils/helpers.js';

const MED_STATUS_MAP = {
    active: { label: 'Đang hoạt động', variant: 'success' },
    inactive: { label: 'Ngừng sử dụng', variant: 'neutral' }
};

let medicinesState = [];
let activeIngredientsState = [];
let dataTableInstance = null;
let activeTrigger = null;
let isSubmitting = false;

const filterState = {
    q: '',
    rx: 'all',
    status: 'all'
};

/** Đóng drawer chi tiết hoặc biểu mẫu thuốc và trả focus về phần tử kích hoạt trước đó. */
function closeDrawer() {
    document.getElementById('medDrawerBackdrop')?.remove();
    document.getElementById('medDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

/**
 * Mở drawer xem chi tiết thuốc: đơn vị quy đổi, hoạt chất, lô còn tồn và lịch sử thay đổi giá.
 * @param {Object} medSummary - Dữ liệu tóm tắt thuốc từ bảng.
 * @param {HTMLElement} [triggerEl] - Phần tử nút kích hoạt để khôi phục focus khi đóng.
 */
async function openMedicineDetailDrawer(medSummary, triggerEl) {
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
                <h3 class="admin-drawer-title" id="medDetailTitle">${escapeHtml(medSummary.name)}</h3>
                <p class="admin-drawer-subtitle">Mã thuốc: ${escapeHtml(medSummary.code)}</p>
            </div>
            <button type="button" class="btn-icon" id="medDrawerCloseBtn" aria-label="Đóng chi tiết thuốc">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <div class="admin-drawer-body" id="medDetailBody" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div class="text-muted">Đang tải chi tiết thuốc, đơn vị quy đổi và lịch sử giá...</div>
        </div>
        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
            <button type="button" class="btn btn-outline" id="medDetailEditBtn" style="min-height:44px;">Chỉnh sửa</button>
            <button type="button" class="btn btn-primary" id="medDetailCloseFooterBtn" style="min-height:44px;">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#medDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medDetailCloseFooterBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medDrawerCloseBtn')?.focus();

    // Tải chi tiết đầy đủ của thuốc từ API để lấy đơn vị, hoạt chất, lô tồn và lịch sử giá
    let detail = medSummary;
    try {
        const res = await api.get(`/medicines/${medSummary.id}`);
        if (res?.data) detail = res.data;
    } catch (err) {
        const body = panel.querySelector('#medDetailBody');
        if (body) {
            body.innerHTML = `<div class="form-error" role="alert">${escapeHtml(err?.message || 'Không thể tải chi tiết thuốc.')}</div>`;
        }
        return;
    }

    panel.querySelector('#medDetailEditBtn')?.addEventListener('click', () => openMedicineFormDrawer(detail));

    const units = Array.isArray(detail.units) ? detail.units : [];
    const ingredients = Array.isArray(detail.ingredients) ? detail.ingredients : [];
    const priceHistory = Array.isArray(detail.priceHistory) ? detail.priceHistory : [];
    const batches = Array.isArray(detail.batches) ? detail.batches : [];
    const statusKey = detail.isActive ? 'active' : 'inactive';
    const baseUnit = detail.baseUnitName || 'Viên';

    const body = panel.querySelector('#medDetailBody');
    if (!body) return;
    body.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span>${renderStatusBadge(statusKey, { customMap: MED_STATUS_MAP })}</span>
            <span class="badge ${detail.requiresPrescription ? 'badge-warning' : 'badge-info'}">
                ${detail.requiresPrescription ? 'Thuốc kê đơn (ETC)' : 'Không kê đơn (OTC)'}
            </span>
        </div>

        <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:140px 1fr;gap:6px;">
            <span class="text-muted">Mã thuốc:</span><strong>${escapeHtml(detail.code)}</strong>
            <span class="text-muted">Hàm lượng:</span><strong>${escapeHtml(detail.strength || '—')}</strong>
            <span class="text-muted">Dạng bào chế:</span><span>${escapeHtml(detail.dosageForm || '—')}</span>
            <span class="text-muted">Đơn vị cơ sở:</span><strong>${escapeHtml(baseUnit)}</strong>
            <span class="text-muted">Giá bán / ${escapeHtml(baseUnit)}:</span><strong style="color:var(--primary);">${escapeHtml(formatCurrency(detail.salePrice || 0))}</strong>
            <span class="text-muted">Tồn khả dụng:</span><strong>${Number(detail.usableStock || 0)} ${escapeHtml(baseUnit)}</strong>
            <span class="text-muted">Ngưỡng tồn tối thiểu:</span><span>${Number(detail.minStock || 0)} ${escapeHtml(baseUnit)}</span>
            ${Number(detail.expiredStock || 0) > 0 ? `<span class="text-muted">Tồn đã hết hạn:</span><strong style="color:var(--danger);">${Number(detail.expiredStock)} ${escapeHtml(baseUnit)}</strong>` : ''}
        </div>

        <div>
            <h4 style="margin:0 0 6px;font-size:var(--font-size-sm);">Đơn vị tính &amp; Hệ số quy đổi (${units.length})</h4>
            ${units.length ? `
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${units.map(u => `
                        <span class="badge ${u.isBaseUnit ? 'badge-primary' : 'badge-info'}">
                            ${escapeHtml(u.unitName)} (×${u.conversionFactor}${u.isBaseUnit ? ' • cơ sở' : ` ${escapeHtml(baseUnit)}`})
                        </span>
                    `).join('')}
                </div>
            ` : '<div class="text-muted">Chưa cấu hình đơn vị tính.</div>'}
        </div>

        <div>
            <h4 style="margin:0 0 6px;font-size:var(--font-size-sm);">Hoạt chất (${ingredients.length})</h4>
            ${ingredients.length ? `
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${ingredients.map(i => `
                        <span class="badge badge-neutral">
                            ${escapeHtml(i.ingredientName)}${i.strength !== null ? ` (${i.strength}${escapeHtml(i.strengthUnit || '')})` : ''}
                        </span>
                    `).join('')}
                </div>
            ` : '<div class="text-muted">Chưa gắn hoạt chất.</div>'}
        </div>

        <div>
            <h4 style="margin:0 0 6px;font-size:var(--font-size-sm);">Lô còn tồn (${batches.length})</h4>
            ${batches.length ? `
                <div style="display:flex;flex-direction:column;gap:6px;">
                    ${batches.map(b => `
                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:6px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                            <div>
                                <strong>${escapeHtml(b.batchNo)}</strong>
                                <div class="text-muted" style="font-size:11px;">HSD: ${escapeHtml(formatDate(b.expiryDate))} • ${escapeHtml(b.supplierName || 'Chưa rõ NCC')}</div>
                            </div>
                            <strong>${Number(b.qtyRemaining || 0)} ${escapeHtml(baseUnit)}</strong>
                        </div>
                    `).join('')}
                </div>
            ` : '<div class="text-muted">Hiện chưa có lô còn tồn trong kho.</div>'}
        </div>

        <div>
            <h4 style="margin:0 0 6px;font-size:var(--font-size-sm);">Lịch sử thay đổi giá (${priceHistory.length})</h4>
            ${priceHistory.length ? `
                <div style="display:flex;flex-direction:column;gap:6px;">
                    ${priceHistory.slice(0, 8).map(p => `
                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:6px 10px;">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                <span>${p.oldPrice !== null ? `${formatCurrency(p.oldPrice)} → ` : 'Khởi tạo: '}<strong>${formatCurrency(p.newPrice)}</strong></span>
                                <span class="text-muted" style="font-size:11px;">${escapeHtml(formatDateTime(p.changedAt))}</span>
                            </div>
                            <div class="text-muted" style="font-size:11px;">${escapeHtml(p.changedByName || 'Dược sĩ')}${p.reason ? ` • ${escapeHtml(p.reason)}` : ''}</div>
                        </div>
                    `).join('')}
                </div>
            ` : '<div class="text-muted">Chưa có lịch sử điều chỉnh giá.</div>'}
        </div>
    `;
}

/**
 * Mở drawer thêm mới hoặc chỉnh sửa thông tin thuốc, đơn vị quy đổi phụ, hoạt chất và cấu hình BHYT (chỉ Admin).
 * @param {Object|null} [medSummary=null] - Dữ liệu thuốc khi chỉnh sửa, null nếu tạo mới.
 * @param {HTMLElement|null} [triggerEl=null] - Phần tử kích hoạt để khôi phục focus.
 */
async function openMedicineFormDrawer(medSummary = null, triggerEl = null) {
    closeDrawer();
    isSubmitting = false;
    activeTrigger = triggerEl || document.activeElement;
    const isEdit = Boolean(medSummary);

    // Nếu đang sửa mà dữ liệu chưa có danh sách đơn vị/hoạt chất thì gọi API lấy chi tiết
    let med = medSummary;
    if (isEdit && (!Array.isArray(med?.units) || !Array.isArray(med?.ingredients))) {
        try {
            const res = await api.get(`/medicines/${medSummary.id}`);
            if (res?.data) med = res.data;
        } catch (err) {
            Toast.error(err?.message || 'Không thể tải chi tiết thuốc để sửa.');
            return;
        }
    }

    const baseUnitObj = Array.isArray(med?.units)
        ? med.units.find(u => u.isBaseUnit)
        : null;
    const extraUnits = Array.isArray(med?.units)
        ? med.units.filter(u => !u.isBaseUnit)
        : [];
    const selectedIngredientIds = new Set(
        Array.isArray(med?.ingredients) ? med.ingredients.map(i => Number(i.ingredientId)) : []
    );

    const backdrop = document.createElement('div');
    backdrop.id = 'medDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'medDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'medFormTitle');

    const renderExtraUnitRow = (u = { unitName: '', conversionFactor: 10 }) => `
        <div class="med-extra-unit-row" style="display:grid;grid-template-columns:1fr 110px auto;gap:8px;align-items:center;">
            <input type="text" class="form-input med-eu-name" value="${escapeHtml(u.unitName || '')}" placeholder="VD: Vỉ, Hộp">
            <input type="number" min="2" step="1" class="form-input med-eu-factor" value="${escapeHtml(String(u.conversionFactor || 10))}" placeholder="Hệ số">
            <button type="button" class="btn btn-outline btn-sm med-eu-remove" aria-label="Xóa đơn vị">×</button>
        </div>
    `;

    const renderIngredientOptions = () =>
        activeIngredientsState.map(ing => `
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;">
                <input type="checkbox" class="med-ing-checkbox" value="${ing.id}" ${selectedIngredientIds.has(Number(ing.id)) ? 'checked' : ''}>
                <span>${escapeHtml(ing.name)}</span>
            </label>
        `).join('');

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="medFormTitle">${isEdit ? `Chỉnh sửa thuốc ${escapeHtml(med.code)}` : 'Thêm thuốc mới'}</h3>
                <p class="admin-drawer-subtitle">Giá bán và tồn kho luôn tính theo đơn vị cơ sở</p>
            </div>
            <button type="button" class="btn-icon" id="medFormCloseBtn" aria-label="Đóng biểu mẫu">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <form id="medForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medCodeInput" class="form-label">Mã thuốc <span class="required">*</span></label>
                        <input type="text" id="medCodeInput" class="form-input" value="${escapeHtml(med?.code || '')}" placeholder="VD: MED-PARA500" maxlength="30" required>
                    </div>
                    <div class="form-group">
                        <label for="medStrengthInput" class="form-label">Hàm lượng</label>
                        <input type="text" id="medStrengthInput" class="form-input" value="${escapeHtml(med?.strength || '')}" placeholder="VD: 500mg" maxlength="60">
                    </div>
                </div>

                <div class="form-group">
                    <label for="medNameInput" class="form-label">Tên thuốc <span class="required">*</span></label>
                    <input type="text" id="medNameInput" class="form-input" value="${escapeHtml(med?.name || '')}" placeholder="VD: Paracetamol 500mg" maxlength="160" required>
                </div>

                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medDosageFormInput" class="form-label">Dạng bào chế</label>
                        <input type="text" id="medDosageFormInput" class="form-input" value="${escapeHtml(med?.dosageForm || 'Viên nén')}" placeholder="Viên nén, Chai, Ống..." maxlength="60">
                    </div>
                    <div class="form-group">
                        <label for="medBaseUnitInput" class="form-label">Đơn vị cơ sở (×1) <span class="required">*</span></label>
                        <input type="text" id="medBaseUnitInput" class="form-input" value="${escapeHtml(baseUnitObj?.unitName || med?.baseUnitName || 'Viên')}" placeholder="VD: Viên" maxlength="30" ${isEdit ? 'readonly' : ''} required>
                    </div>
                </div>

                <div class="med-two-col">
                    <div class="form-group">
                        <label for="medPriceInput" class="form-label">Giá bán / ĐV cơ sở (VND) <span class="required">*</span></label>
                        <input type="number" min="0" step="100" id="medPriceInput" class="form-input" value="${escapeHtml(String(med?.salePrice ?? 0))}" required>
                    </div>
                    <div class="form-group">
                        <label for="medMinStockInput" class="form-label">Ngưỡng tồn tối thiểu</label>
                        <input type="number" min="0" step="1" id="medMinStockInput" class="form-input" value="${escapeHtml(String(med?.minStock ?? 10))}">
                    </div>
                </div>

                ${isEdit ? `
                    <div class="form-group">
                        <label for="medPriceReasonInput" class="form-label">Lý do đổi giá (nếu thay đổi giá bán)</label>
                        <input type="text" id="medPriceReasonInput" class="form-input" placeholder="VD: Cập nhật giá nhập lô mới..." maxlength="255">
                    </div>
                ` : ''}

                <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                    <input type="checkbox" id="medRequiresRxInput" ${(med?.requiresPrescription ?? true) ? 'checked' : ''}>
                    <span>Thuốc kê đơn (cần đơn bác sĩ)</span>
                </label>

                ${(() => {
                    let isAdminUser = false;
                    try { isAdminUser = JSON.parse(localStorage.getItem('medismart_user') || '{}')?.role === 'admin'; } catch (e) {}
                    return `
                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);background:var(--bg);display:flex;flex-direction:column;gap:8px;">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                <strong style="font-size:13px;">Cấu hình BHYT (Chỉ Admin được sửa)</strong>
                                <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:${isAdminUser ? 'pointer' : 'not-allowed'};">
                                    <input type="checkbox" id="medBhytCoveredInput" ${med?.bhytCovered ? 'checked' : ''} ${isAdminUser ? '' : 'disabled'}>
                                    <span>Thuộc danh mục BHYT</span>
                                </label>
                            </div>
                            <div class="med-two-col">
                                <div class="form-group" style="margin:0;">
                                    <label for="medBhytPriceInput" class="form-label">Giá BHYT / ĐV cơ sở (VND)</label>
                                    <input type="number" min="0" step="100" id="medBhytPriceInput" class="form-input" value="${escapeHtml(med?.bhytPrice != null ? String(med.bhytPrice) : '')}" placeholder="Không vượt giá bán" ${isAdminUser ? '' : 'disabled'}>
                                </div>
                                <div class="form-group" style="margin:0;">
                                    <label for="medBhytPayRateInput" class="form-label">Tỷ lệ thanh toán (%)</label>
                                    <input type="number" min="1" max="100" step="1" id="medBhytPayRateInput" class="form-input" value="${escapeHtml(String(med?.bhytPayRate ?? 100))}" ${isAdminUser ? '' : 'disabled'}>
                                </div>
                            </div>
                        </div>
                    `;
                })()}

                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                        <strong style="font-size:13px;">Đơn vị quy đổi phụ (tùy chọn)</strong>
                        <button type="button" class="btn btn-outline btn-sm" id="medAddUnitBtn">+ Thêm đơn vị</button>
                    </div>
                    <div id="medExtraUnitsWrap" style="display:flex;flex-direction:column;gap:8px;">
                        ${extraUnits.map(renderExtraUnitRow).join('')}
                    </div>
                </div>

                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                        <strong style="font-size:13px;">Hoạt chất (đối chiếu dị ứng)</strong>
                    </div>
                    <div style="display:flex;gap:8px;margin-bottom:8px;">
                        <input type="text" id="medNewIngInput" class="form-input" placeholder="Thêm hoạt chất mới (nếu chưa có)..." style="flex:1;">
                        <button type="button" class="btn btn-outline btn-sm" id="medAddIngBtn">Thêm</button>
                    </div>
                    <div id="medIngredientsWrap" style="max-height:140px;overflow-y:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
                        ${renderIngredientOptions() || '<span class="text-muted" style="font-size:12px;">Chưa có hoạt chất nào.</span>'}
                    </div>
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
    refreshIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#medFormCloseBtn')?.addEventListener('click', closeDrawer);
    panel.querySelector('#medFormCancelBtn')?.addEventListener('click', closeDrawer);

    // Gắn sự kiện thêm/xóa dòng đơn vị quy đổi phụ
    const extraWrap = panel.querySelector('#medExtraUnitsWrap');
    panel.querySelector('#medAddUnitBtn')?.addEventListener('click', () => {
        extraWrap?.insertAdjacentHTML('beforeend', renderExtraUnitRow());
    });
    extraWrap?.addEventListener('click', (e) => {
        const rm = e.target.closest('.med-eu-remove');
        if (rm) rm.closest('.med-extra-unit-row')?.remove();
    });

    // Gắn sự kiện thêm nhanh hoạt chất mới qua API /active-ingredients
    panel.querySelector('#medAddIngBtn')?.addEventListener('click', async () => {
        const input = panel.querySelector('#medNewIngInput');
        const name = input?.value.trim();
        if (!name) return;
        try {
            const res = await api.post('/active-ingredients', { name });
            if (res?.data) {
                activeIngredientsState.push(res.data);
                activeIngredientsState.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
                selectedIngredientIds.add(Number(res.data.id));
                const wrap = panel.querySelector('#medIngredientsWrap');
                if (wrap) wrap.innerHTML = renderIngredientOptions();
                input.value = '';
                Toast.success(`Đã thêm hoạt chất "${res.data.name}".`);
            }
        } catch (err) {
            Toast.error(err?.message || 'Không thể thêm hoạt chất.');
        }
    });

    const form = panel.querySelector('#medForm');
    const submitBtn = panel.querySelector('#medFormSubmitBtn');
    const errEl = panel.querySelector('#medFormError');

    // Xử lý submit biểu mẫu tạo mới / cập nhật thuốc (POST /medicines hoặc PATCH /medicines/:id)
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        const code = panel.querySelector('#medCodeInput')?.value.trim().toUpperCase();
        const name = panel.querySelector('#medNameInput')?.value.trim();
        const strength = panel.querySelector('#medStrengthInput')?.value.trim() || null;
        const dosageForm = panel.querySelector('#medDosageFormInput')?.value.trim() || null;
        const baseUnitName = panel.querySelector('#medBaseUnitInput')?.value.trim();
        const salePrice = Number(panel.querySelector('#medPriceInput')?.value);
        const minStock = Number(panel.querySelector('#medMinStockInput')?.value || 0);
        const requiresPrescription = Boolean(panel.querySelector('#medRequiresRxInput')?.checked);
        const priceChangeReason = panel.querySelector('#medPriceReasonInput')?.value.trim() || undefined;

        if (!code || !name || !baseUnitName) {
            if (errEl) errEl.textContent = 'Vui lòng nhập đầy đủ Mã thuốc, Tên thuốc và Đơn vị cơ sở.';
            return;
        }
        if (!Number.isFinite(salePrice) || salePrice < 0) {
            if (errEl) errEl.textContent = 'Giá bán không được âm.';
            return;
        }
        if (!Number.isInteger(minStock) || minStock < 0) {
            if (errEl) errEl.textContent = 'Ngưỡng tồn tối thiểu phải là số nguyên không âm.';
            return;
        }

        const units = [{ unitName: baseUnitName, conversionFactor: 1, isBaseUnit: true }];
        const rows = panel.querySelectorAll('.med-extra-unit-row');
        for (const row of rows) {
            const uName = row.querySelector('.med-eu-name')?.value.trim();
            const factor = Number(row.querySelector('.med-eu-factor')?.value);
            if (!uName) continue;
            if (!Number.isInteger(factor) || factor < 2) {
                if (errEl) errEl.textContent = `Đơn vị quy đổi "${uName}" cần hệ số là số nguyên >= 2.`;
                return;
            }
            units.push({ unitName: uName, conversionFactor: factor, isBaseUnit: false });
        }

        const ingredients = Array.from(panel.querySelectorAll('.med-ing-checkbox:checked')).map(cb => ({
            ingredientId: Number(cb.value)
        }));

        let isAdminUser = false;
        try { isAdminUser = JSON.parse(localStorage.getItem('medismart_user') || '{}')?.role === 'admin'; } catch (e) {}

        const payload = {
            code,
            name,
            strength,
            dosageForm,
            salePrice,
            minStock,
            requiresPrescription,
            units,
            ingredients,
            ...(isEdit && priceChangeReason ? { priceChangeReason } : {})
        };

        if (isAdminUser) {
            const bhytCovered = Boolean(panel.querySelector('#medBhytCoveredInput')?.checked);
            const rawBp = panel.querySelector('#medBhytPriceInput')?.value.trim();
            const bhytPrice = rawBp !== '' && rawBp !== undefined ? Number(rawBp) : null;
            const bhytPayRate = Number(panel.querySelector('#medBhytPayRateInput')?.value || 100);
            payload.bhytCovered = bhytCovered;
            payload.bhytPrice = bhytPrice;
            payload.bhytPayRate = bhytPayRate;
        }

        if (isEdit) {
            const ok = await confirmDialog({
                title: 'Xác nhận cập nhật thuốc',
                message: `Xác nhận lưu thay đổi thông tin thuốc ${code} (${name})?`,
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

    panel.querySelector('#medCodeInput')?.focus();
}

/**
 * Chuyển đổi trạng thái hoạt động / ngừng sử dụng của thuốc (yêu cầu nhập lý do).
 * @param {Object} med - Thông tin thuốc cần đổi trạng thái.
 */
async function handleToggleStatus(med) {
    const nextActive = !Boolean(med.isActive);
    const reason = await promptReason({
        title: nextActive ? `Kích hoạt lại ${med.code}` : `Ngừng sử dụng ${med.code}`,
        message: nextActive
            ? 'Nhập lý do kích hoạt lại thuốc trong danh mục:'
            : 'Thuốc ngừng sử dụng sẽ không xuất hiện trong danh sách kê đơn mới; đơn cũ vẫn giữ nguyên. Nhập lý do:',
        placeholder: 'Ví dụ: Ngừng lưu hành / Tạm hết nguồn cung...',
        confirmText: nextActive ? 'Kích hoạt' : 'Ngừng sử dụng'
    });
    if (!reason) return;

    try {
        const res = await api.patch(`/medicines/${med.id}`, { isActive: nextActive, reason });
        Toast.success(res.message || 'Đã cập nhật trạng thái thuốc.');
        await loadMedicines();
    } catch (err) {
        Toast.error(err?.message || 'Không thể đổi trạng thái thuốc.');
    }
}

/** Khởi tạo giao diện khung bộ lọc, bảng DataTable và gắn sự kiện thao tác danh mục thuốc. */
function renderShellAndFilters() {
    const root = document.getElementById('pharmacyMedicinesRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="med-header">
            <div>
                <h2>Danh mục Thuốc</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Quản lý thuốc, đơn vị quy đổi, hoạt chất, giá bán và ngưỡng cảnh báo tồn kho.</p>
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
                    <input type="text" id="medSearchInput" class="form-input" placeholder="Tên thuốc, mã thuốc, hoạt chất...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="medRxFilter" class="form-label">Phân loại kê đơn</label>
                    <select id="medRxFilter" class="form-select">
                        <option value="all">Tất cả</option>
                        <option value="true">Thuốc kê đơn (ETC)</option>
                        <option value="false">Không kê đơn (OTC)</option>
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
                label: 'Tên thuốc & Bào chế',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.name)}</strong>
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(row.strength || '—')} • ${escapeHtml(row.dosageForm || '—')}</div>
                    <span class="badge ${row.requiresPrescription ? 'badge-warning' : 'badge-info'}" style="margin-top:2px;">
                        ${row.requiresPrescription ? 'Kê đơn' : 'Không kê đơn'}
                    </span>
                `
            },
            {
                key: 'baseUnitName',
                label: 'ĐV cơ sở',
                render: (val) => escapeHtml(val || 'Viên')
            },
            {
                key: 'salePrice',
                label: 'Giá bán',
                render: (val) => `<strong style="color:var(--primary);">${escapeHtml(formatCurrency(Number(val || 0)))}</strong>`
            },
            {
                key: 'usableStock',
                label: 'Tồn khả dụng',
                render: (_v, row) => `
                    <div><strong>${Number(row.usableStock || 0)}</strong> ${escapeHtml(row.baseUnitName || 'Viên')}</div>
                    <div class="text-muted" style="font-size:11px;">Tối thiểu: ${Number(row.minStock || 0)}${row.isLowStock ? ' • <span style="color:var(--danger);font-weight:600;">Tồn thấp</span>' : ''}</div>
                `
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.isActive ? 'active' : 'inactive', { customMap: MED_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `
                    <div class="med-actions-cell">
                        <button type="button" class="btn btn-sm btn-outline med-btn-detail" data-med-id="${row.id}">Chi tiết</button>
                        <button type="button" class="btn btn-sm btn-outline med-btn-edit" data-med-id="${row.id}">Sửa</button>
                        <button type="button" class="btn btn-sm ${row.isActive ? 'btn-danger' : 'btn-primary'} med-btn-toggle" data-med-id="${row.id}">
                            ${row.isActive ? 'Ngừng dùng' : 'Kích hoạt'}
                        </button>
                    </div>
                `
            }
        ]
    });

    // Xử lý sự kiện click các nút Chi tiết / Sửa / Ngừng dùng trong bảng thuốc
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

    // Gắn sự kiện cho nút tạo thuốc mới và các bộ lọc tìm kiếm
    document.getElementById('medCreateBtn')?.addEventListener('click', (e) => {
        openMedicineFormDrawer(null, e.currentTarget);
    });
    document.getElementById('medSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        loadMedicines();
    });
    document.getElementById('medRxFilter')?.addEventListener('change', (e) => {
        filterState.rx = e.target.value;
        loadMedicines();
    });
    document.getElementById('medStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadMedicines();
    });
    document.getElementById('medClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.rx = 'all';
        filterState.status = 'all';
        document.getElementById('medSearchInput').value = '';
        document.getElementById('medRxFilter').value = 'all';
        document.getElementById('medStatusFilter').value = 'all';
        loadMedicines();
    });

    refreshIcons();
}

/** Tải danh sách hoạt chất từ GET /api/active-ingredients để hiển thị trong form thuốc. */
async function loadActiveIngredients() {
    try {
        const res = await api.get('/active-ingredients');
        activeIngredientsState = Array.isArray(res?.data) ? res.data : [];
    } catch {
        activeIngredientsState = [];
    }
}

/** Tải danh sách thuốc theo filterState từ GET /api/medicines và cập nhật bảng dữ liệu. */
async function loadMedicines() {
    dataTableInstance?.setLoading?.(true);
    try {
        const params = new URLSearchParams({ limit: '200' });
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.rx !== 'all') params.set('requiresPrescription', filterState.rx);
        if (filterState.status === 'active') params.set('isActive', 'true');
        else if (filterState.status === 'inactive') params.set('isActive', 'false');

        const res = await api.get(`/medicines?${params.toString()}`);
        medicinesState = (Array.isArray(res?.data) ? res.data : []).map(m => ({
            ...m,
            status: m.isActive ? 'active' : 'inactive'
        }));
        dataTableInstance?.setData(medicinesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh mục thuốc.');
    }
}

// Đóng drawer khi nhấn phím Escape
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('medDrawerPanel')) {
        closeDrawer();
    }
});

// Khởi tạo trang Danh mục thuốc sau khi xác thực quyền Dược sĩ hoặc Admin
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['pharmacist', 'admin'], activePage: 'pharmacy-medicines' });
    if (!shell) return;
    const root = document.getElementById('pharmacyMedicinesRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await Promise.all([loadActiveIngredients(), loadMedicines()]);
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Danh mục thuốc.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
