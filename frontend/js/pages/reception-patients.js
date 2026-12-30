/**
 * MediSmart - Receptionist Patients Management (ES Module)
 * Nối BE thật: GET/POST /api/patients, GET /api/patients/duplicates,
 * GET/PATCH /api/patients/:id, POST/DELETE /api/patients/:id/allergies & /conditions.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { openFormDrawer } from '../components/form-drawer.js';
import { promptReason } from '../components/reason-dialog.js';
import { confirmDialog } from '../components/modal.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const GENDER_OPTIONS = [
    { value: 'male', label: 'Nam' },
    { value: 'female', label: 'Nữ' },
    { value: 'other', label: 'Khác' }
];

const GENDER_LABELS = {
    male: 'Nam',
    female: 'Nữ',
    other: 'Khác'
};

const SEVERITY_LABELS = {
    mild: { label: 'Nhẹ', cls: 'badge-info' },
    moderate: { label: 'Trung bình', cls: 'badge-warning' },
    severe: { label: 'Nặng', cls: 'badge-danger' }
};

const state = {
    patients: [],
    table: null,
    activeDetailDrawer: null
};

/**
 * Kiểm tra hợp lệ dữ liệu biểu mẫu tạo/sửa hồ sơ bệnh nhân.
 * @param {Object} values - Giá trị các trường từ form drawer.
 * @returns {Object} Đối tượng ánh xạ field -> thông báo lỗi.
 */
function validatePatientForm(values) {
    const errors = {};
    if (!String(values.fullName || '').trim() || String(values.fullName).trim().length < 2) {
        errors.fullName = 'Vui lòng nhập họ tên (ít nhất 2 ký tự).';
    }
    const phone = String(values.phone || '').replace(/[\s.-]/g, '');
    if (phone && !/^(0|\+84)\d{8,10}$/.test(phone)) {
        errors.phone = 'Số điện thoại Việt Nam không hợp lệ.';
    }
    if (!String(values.dateOfBirth || '').trim()) {
        errors.dateOfBirth = 'Vui lòng nhập ngày sinh.';
    }
    if (!['male', 'female', 'other'].includes(String(values.gender || ''))) {
        errors.gender = 'Vui lòng chọn giới tính.';
    }
    return errors;
}

/**
 * Hiển thị modal cảnh báo khi phát hiện hồ sơ bệnh nhân nghi trùng SĐT hoặc họ tên + ngày sinh.
 * @param {Array<Object>} duplicates - Danh sách hồ sơ nghi trùng từ API.
 * @param {Function} onUseExisting - Callback khi người dùng chọn dùng hồ sơ có sẵn.
 * @param {Function} onForceCreate - Callback khi người dùng xác nhận vẫn tạo mới.
 */
function showDuplicateWarningModal(duplicates, onUseExisting, onForceCreate) {
    document.getElementById('patientDuplicateModal')?.remove();
    document.getElementById('patientDuplicateBackdrop')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'patientDuplicateBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'calc(var(--z-modal) - 1)';

    const modal = document.createElement('div');
    modal.className = 'modal show';
    modal.id = 'patientDuplicateModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = 'var(--z-modal)';

    modal.innerHTML = `
        <div class="modal-dialog" style="max-width: 560px; margin: 40px auto; background: var(--surface); border-radius: var(--radius-lg); border: 1px solid var(--border); box-shadow: var(--shadow-lg); overflow: hidden;">
            <div class="modal-header" style="padding: var(--space-4) var(--space-5); border-bottom: 1px solid var(--border-light); display: flex; justify-content: space-between; align-items: center;">
                <h3 style="margin: 0; font-size: var(--font-size-lg); color: var(--warning);">Cảnh báo hồ sơ nghi trùng</h3>
                <button type="button" class="modal-close" id="dupModalCloseBtn" aria-label="Đóng">&times;</button>
            </div>
            <div class="modal-body" style="padding: var(--space-5);">
                <p style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-bottom: var(--space-3);">
                    Hệ thống phát hiện hồ sơ trùng số điện thoại hoặc trùng họ tên + ngày sinh:
                </p>
                <div style="display: flex; flex-direction: column; gap: var(--space-2); margin-bottom: var(--space-4);">
                    ${duplicates.map((d) => `
                        <div style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3); display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                            <div>
                                <strong>${escapeHtml(d.patientCode || '')} – ${escapeHtml(d.fullName || '')}</strong>
                                <div style="font-size: 12px; color: var(--text-secondary);">
                                    SĐT: ${escapeHtml(d.phone || '—')} • Ngày sinh: ${escapeHtml(d.dateOfBirth ? formatDate(d.dateOfBirth) : 'Chưa cập nhật')} • ${escapeHtml(GENDER_LABELS[d.gender] || '—')}
                                </div>
                            </div>
                            <button type="button" class="btn btn-primary btn-sm" data-use-existing="${escapeHtml(String(d.id))}">Dùng hồ sơ có sẵn</button>
                        </div>
                    `).join('')}
                </div>
            </div>
            <div class="modal-footer" style="padding: var(--space-4) var(--space-5); border-top: 1px solid var(--border-light); display: flex; justify-content: flex-end; gap: var(--space-2);">
                <button type="button" class="btn btn-outline" id="dupModalCancelBtn">Quay lại chỉnh sửa</button>
                <button type="button" class="btn btn-warning" id="dupForceCreateBtn">Vẫn tạo mới</button>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const cleanup = () => {
        backdrop.remove();
        modal.remove();
    };

    document.getElementById('dupModalCloseBtn')?.addEventListener('click', cleanup);
    document.getElementById('dupModalCancelBtn')?.addEventListener('click', cleanup);
    backdrop.addEventListener('click', cleanup);

    modal.querySelectorAll('[data-use-existing]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const pid = Number(btn.dataset.useExisting);
            cleanup();
            onUseExisting?.(pid);
        });
    });

    document.getElementById('dupForceCreateBtn')?.addEventListener('click', async () => {
        cleanup();
        await onForceCreate?.();
    });
}

/** Trả về cấu hình danh sách trường dữ liệu cho form tạo mới hoặc cập nhật bệnh nhân. */
function getPatientFormFields(isEdit = false) {
    return [
        { name: 'fullName', label: 'Họ và tên', type: 'text', required: true, minLength: 2, maxLength: 120 },
        { name: 'dateOfBirth', label: 'Ngày sinh', type: 'date', required: true },
        {
            name: 'gender',
            label: 'Giới tính',
            type: 'select',
            required: true,
            options: GENDER_OPTIONS
        },
        { name: 'phone', label: 'Số điện thoại', type: 'tel', placeholder: '09xxxxxxxx' },
        ...(isEdit ? [{ name: 'email', label: 'Email (nếu đã gắn tài khoản)', type: 'email' }] : []),
        { name: 'address', label: 'Địa chỉ', type: 'text', maxLength: 255 },
        { name: 'emergencyContactName', label: 'Người liên hệ khẩn cấp', type: 'text', maxLength: 120 },
        { name: 'emergencyContactPhone', label: 'SĐT liên hệ khẩn cấp', type: 'tel' },
        { name: 'note', label: 'Ghi chú hành chính', type: 'textarea', rows: 2, maxLength: 500 }
    ];
}

/** Mở drawer tạo mới hồ sơ bệnh nhân (tự động kiểm tra trùng qua GET /patients/duplicates trước khi POST /patients). */
function openCreatePatientDrawer() {
    const drawer = openFormDrawer({
        title: 'Tạo hồ sơ bệnh nhân mới',
        subtitle: 'Hệ thống tự động kiểm tra trùng SĐT hoặc họ tên + ngày sinh trước khi lưu',
        submitText: 'Tạo hồ sơ',
        fields: getPatientFormFields(false),
        initialValues: { gender: 'female' },
        onSubmit: async (values) => {
            const errors = validatePatientForm(values);
            if (Object.keys(errors).length > 0) {
                drawer.setFieldErrors(errors);
                return false;
            }

            const payload = {
                fullName: values.fullName.trim(),
                dateOfBirth: values.dateOfBirth,
                gender: values.gender,
                phone: values.phone?.trim() || null,
                address: values.address?.trim() || null,
                emergencyContactName: values.emergencyContactName?.trim() || null,
                emergencyContactPhone: values.emergencyContactPhone?.trim() || null,
                note: values.note?.trim() || null
            };

            const doCreate = async (forceCreate = false) => {
                const res = await api.post('/patients', { ...payload, forceCreate });
                Toast.success(res?.message || 'Đã tạo hồ sơ bệnh nhân mới.');
                await loadPatients();
                if (res?.data?.id) {
                    await openPatientDetailDrawer(res.data.id);
                }
            };

            try {
                // Kiểm tra cảnh báo trùng trước khi tạo
                const params = new URLSearchParams({
                    fullName: payload.fullName,
                    dateOfBirth: payload.dateOfBirth
                });
                if (payload.phone) params.set('phone', payload.phone);

                const dupRes = await api.get(`/patients/duplicates?${params.toString()}`);
                const duplicates = Array.isArray(dupRes?.data) ? dupRes.data : [];

                if (duplicates.length > 0) {
                    showDuplicateWarningModal(
                        duplicates,
                        async (existingId) => {
                            drawer.close(true);
                            await openPatientDetailDrawer(existingId);
                        },
                        async () => {
                            try {
                                await doCreate(true);
                                drawer.close(true);
                            } catch (err2) {
                                Toast.error(err2?.message || 'Không thể tạo hồ sơ.');
                            }
                        }
                    );
                    return false;
                }

                await doCreate(false);
                return true;
            } catch (err) {
                Toast.error(err?.message || 'Không thể tạo hồ sơ bệnh nhân.');
                return false;
            }
        }
    });
}

/**
 * Mở drawer chỉnh sửa thông tin hồ sơ bệnh nhân (yêu cầu lý do khi thay đổi thông tin định danh).
 * @param {Object} patientSummary - Thông tin tóm tắt bệnh nhân từ bảng.
 */
async function openEditPatientDrawer(patientSummary) {
    let patient = patientSummary;
    try {
        const res = await api.get(`/patients/${patientSummary.id}`);
        if (res?.data) patient = res.data;
    } catch (err) {
        Toast.error(err?.message || 'Không thể tải thông tin hồ sơ bệnh nhân.');
        return;
    }

    const drawer = openFormDrawer({
        title: `Cập nhật hồ sơ ${patient.patientCode || ''}`,
        subtitle: 'Thay đổi họ tên, ngày sinh hoặc giới tính sẽ yêu cầu nhập lý do ghi nhật ký',
        submitText: 'Lưu thay đổi',
        fields: getPatientFormFields(true),
        initialValues: {
            fullName: patient.fullName || '',
            dateOfBirth: patient.dateOfBirth || '',
            gender: patient.gender || 'other',
            phone: patient.phone || '',
            email: patient.email || '',
            address: patient.address || '',
            emergencyContactName: patient.emergencyContactName || '',
            emergencyContactPhone: patient.emergencyContactPhone || '',
            note: patient.note || ''
        },
        onSubmit: async (values) => {
            const errors = validatePatientForm(values);
            if (Object.keys(errors).length > 0) {
                drawer.setFieldErrors(errors);
                return false;
            }

            const identityChanged =
                values.fullName.trim() !== (patient.fullName || '') ||
                values.dateOfBirth !== (patient.dateOfBirth || '') ||
                values.gender !== (patient.gender || '');

            let reason = 'Cập nhật thông tin hồ sơ bệnh nhân';
            if (identityChanged) {
                reason = await promptReason({
                    title: 'Lý do sửa thông tin định danh',
                    message: 'Thay đổi họ tên, ngày sinh hoặc giới tính cần ghi nhận lý do vào nhật ký:',
                    placeholder: 'Ví dụ: Bổ sung thông tin theo CCCD khi check-in...',
                    confirmText: 'Xác nhận lưu'
                });
                if (!reason) return false;
            }

            try {
                const payload = {
                    fullName: values.fullName.trim(),
                    dateOfBirth: values.dateOfBirth,
                    gender: values.gender,
                    phone: values.phone?.trim() || null,
                    address: values.address?.trim() || null,
                    emergencyContactName: values.emergencyContactName?.trim() || null,
                    emergencyContactPhone: values.emergencyContactPhone?.trim() || null,
                    note: values.note?.trim() || null,
                    reason
                };
                if (patient.userId && values.email !== undefined) {
                    payload.email = values.email?.trim() || null;
                }

                await api.patch(`/patients/${patient.id}`, payload);
                Toast.success(`Đã cập nhật hồ sơ ${patient.patientCode || ''}.`);
                await loadPatients();
                return true;
            } catch (err) {
                Toast.error(err?.message || 'Không thể cập nhật hồ sơ.');
                return false;
            }
        }
    });
}

/** Đóng drawer chi tiết hồ sơ bệnh nhân đang mở. */
function closeDetailDrawer() {
    if (!state.activeDetailDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDetailDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDetailDrawer = null;
}

/**
 * Mở drawer xem chi tiết bệnh nhân và quản lý trực tiếp dị ứng, bệnh nền, thẻ BHYT, cấp tài khoản.
 * @param {number} patientId - ID hồ sơ bệnh nhân.
 */
async function openPatientDetailDrawer(patientId) {
    closeDetailDrawer();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.className = 'admin-form-drawer show';
    drawer.id = 'patientDetailDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h2 class="admin-drawer-title">Đang tải hồ sơ...</h2>
            </div>
            <button type="button" class="modal-close" id="patDetailCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="admin-drawer-body">
            <div class="text-muted">Đang tải thông tin bệnh nhân, dị ứng và bệnh nền...</div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
        if (e.key === 'Escape') closeDetailDrawer();
    };
    document.addEventListener('keydown', onKeyDown);
    state.activeDetailDrawer = { backdrop, drawer, onKeyDown };
    backdrop.addEventListener('click', closeDetailDrawer);
    drawer.querySelector('#patDetailCloseBtn')?.addEventListener('click', closeDetailDrawer);

    // Tải chi tiết bệnh nhân cùng danh sách thẻ BHYT và render toàn bộ nội dung drawer
    const renderDetailContent = async () => {
        let patient;
        let insuranceCards = [];
        try {
            const [res, cardsRes] = await Promise.all([
                api.get(`/patients/${patientId}`),
                api.get(`/patients/${patientId}/insurance-cards`).catch(() => ({ data: [] }))
            ]);
            patient = res?.data;
            insuranceCards = Array.isArray(cardsRes?.data) ? cardsRes.data : [];
        } catch (err) {
            drawer.querySelector('.admin-drawer-body').innerHTML =
                `<div class="form-error" role="alert">${escapeHtml(err?.message || 'Không thể tải chi tiết bệnh nhân.')}</div>`;
            return;
        }

        const allergies = Array.isArray(patient.allergies) ? patient.allergies : [];
        const conditions = Array.isArray(patient.conditions) ? patient.conditions : [];

        const bannerAllergies = allergies.map((a) => ({
            name: a.allergen,
            severity: a.severity || 'moderate'
        }));
        const bannerConditions = conditions.map((c) => ({
            name: c.conditionName
        }));

        drawer.innerHTML = `
            <div class="admin-drawer-header">
                <div>
                    <h2 class="admin-drawer-title">${escapeHtml(patient.patientCode || '')} – ${escapeHtml(patient.fullName || '')}</h2>
                    <p class="admin-drawer-subtitle">
                        SĐT: ${escapeHtml(patient.phone || '—')} • Ngày sinh: ${escapeHtml(patient.dateOfBirth ? formatDate(patient.dateOfBirth) : 'Chưa cập nhật')} • ${escapeHtml(GENDER_LABELS[patient.gender] || 'Chưa cập nhật')}
                    </p>
                </div>
                <button type="button" class="modal-close" id="patDetailCloseBtn" aria-label="Đóng">&times;</button>
            </div>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-4);">
                <div>
                    ${buildAllergyBannerHtml({ allergies: bannerAllergies, chronicDiseases: bannerConditions })}
                </div>

                <div style="background: var(--bg); border: 1px solid var(--border-light); border-radius: var(--radius-md); padding: var(--space-3); font-size: var(--font-size-sm); display:flex; flex-direction:column; gap:4px;">
                    <div><strong>Địa chỉ:</strong> ${escapeHtml(patient.address || '—')}</div>
                    <div><strong>Email tài khoản:</strong> ${escapeHtml(patient.email || '—')}</div>
                    <div><strong>Liên hệ khẩn cấp:</strong> ${escapeHtml(patient.emergencyContactName || '—')}${patient.emergencyContactPhone ? ` – ${escapeHtml(patient.emergencyContactPhone)}` : ''}</div>
                    <div><strong>Ghi chú:</strong> ${escapeHtml(patient.note || '—')}</div>
                    <div style="margin-top: 6px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                        <div>
                            <strong>Cổng bệnh nhân:</strong>
                            ${patient.userId
                                ? `<span class="badge badge-success">Đã liên kết tài khoản (#${escapeHtml(String(patient.userId))})</span>`
                                : `<span class="badge badge-neutral">Chưa liên kết tài khoản</span>`
                            }
                        </div>
                        ${!patient.userId ? `
                            <button type="button" class="btn btn-primary btn-sm" id="patProvisionAccountBtn">
                                Cấp / Liên kết tài khoản
                            </button>
                        ` : ''}
                    </div>
                </div>

                <!-- Quản lý Dị ứng -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3);">
                    <h3 style="font-size: var(--font-size-base); font-weight: 600; margin: 0 0 var(--space-2);">
                        Dị ứng (${allergies.length})
                    </h3>
                    ${allergies.length === 0
                        ? `<p style="font-size: 13px; color: var(--text-secondary); margin: 0 0 var(--space-3);">Chưa ghi nhận dị ứng nào.</p>`
                        : `<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:var(--space-3);">
                            ${allergies.map((a) => {
                                const sev = SEVERITY_LABELS[a.severity] || { label: 'Chưa rõ', cls: 'badge-neutral' };
                                return `
                                    <div style="border:1px solid var(--border-light);border-radius:var(--radius-sm);padding:8px 10px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                        <div>
                                            <strong>${escapeHtml(a.allergen)}</strong>
                                            <span class="badge ${sev.cls}" style="margin-left:6px;">${escapeHtml(sev.label)}</span>
                                            ${a.reaction ? `<div style="font-size:12px;color:var(--text-secondary);">Phản ứng: ${escapeHtml(a.reaction)}</div>` : ''}
                                        </div>
                                        <button type="button" class="btn btn-outline btn-sm" data-del-allergy="${a.id}">Xóa</button>
                                    </div>
                                `;
                            }).join('')}
                        </div>`
                    }
                    <form id="patAddAllergyForm" style="display:flex;flex-direction:column;gap:8px;" novalidate>
                        <div style="display:grid;grid-template-columns:1fr 120px;gap:8px;">
                            <input type="text" id="patAllergenInput" class="form-input" placeholder="Tác nhân dị ứng (VD: Penicillin, Hải sản)..." maxlength="120" required>
                            <select id="patAllergySevSelect" class="form-select">
                                <option value="mild">Nhẹ</option>
                                <option value="moderate" selected>Trung bình</option>
                                <option value="severe">Nặng</option>
                            </select>
                        </div>
                        <div style="display:flex;gap:8px;">
                            <input type="text" id="patAllergyReactionInput" class="form-input" placeholder="Biểu hiện phản ứng (tùy chọn)..." maxlength="255" style="flex:1;">
                            <button type="submit" class="btn btn-primary btn-sm" id="patAddAllergyBtn">+ Thêm dị ứng</button>
                        </div>
                    </form>
                </div>

                <!-- Quản lý Bệnh nền -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3);">
                    <h3 style="font-size: var(--font-size-base); font-weight: 600; margin: 0 0 var(--space-2);">
                        Bệnh nền (${conditions.length})
                    </h3>
                    ${conditions.length === 0
                        ? `<p style="font-size: 13px; color: var(--text-secondary); margin: 0 0 var(--space-3);">Chưa ghi nhận bệnh nền nào.</p>`
                        : `<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:var(--space-3);">
                            ${conditions.map((c) => `
                                <div style="border:1px solid var(--border-light);border-radius:var(--radius-sm);padding:8px 10px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                    <div>
                                        <strong>${escapeHtml(c.conditionName)}</strong>
                                        ${c.note ? `<div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(c.note)}</div>` : ''}
                                    </div>
                                    <button type="button" class="btn btn-outline btn-sm" data-del-condition="${c.id}">Xóa</button>
                                </div>
                            `).join('')}
                        </div>`
                    }
                    <form id="patAddConditionForm" style="display:flex;flex-direction:column;gap:8px;" novalidate>
                        <input type="text" id="patConditionNameInput" class="form-input" placeholder="Tên bệnh nền (VD: Tăng huyết áp, Đái tháo đường)..." maxlength="160" required>
                        <div style="display:flex;gap:8px;">
                            <input type="text" id="patConditionNoteInput" class="form-input" placeholder="Ghi chú thêm (tùy chọn)..." maxlength="255" style="flex:1;">
                            <button type="submit" class="btn btn-secondary btn-sm" id="patAddConditionBtn">+ Thêm bệnh nền</button>
                        </div>
                    </form>
                </div>

                <!-- Quản lý Thẻ BHYT -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3);">
                    <h3 style="font-size: var(--font-size-base); font-weight: 600; margin: 0 0 var(--space-2);">
                        Thẻ BHYT (${insuranceCards.length})
                    </h3>
                    ${insuranceCards.length === 0
                        ? `<p style="font-size: 13px; color: var(--text-secondary); margin: 0 0 var(--space-3);">Chưa có thẻ BHYT nào.</p>`
                        : `<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:var(--space-3);">
                            ${insuranceCards.map((c) => {
                                const stMap = {
                                    verified: { label: 'Đã xác nhận', cls: 'badge-success' },
                                    pending: { label: 'Chờ xác minh', cls: 'badge-warning' },
                                    rejected: { label: 'Từ chối', cls: 'badge-danger' }
                                };
                                const st = stMap[c.verificationStatus] || stMap.pending;
                                return `
                                    <div style="border:1px solid var(--border-light);border-radius:var(--radius-sm);padding:8px 10px;font-size:13px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                                        <div>
                                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                                <strong>${escapeHtml(c.cardNumber)}</strong>
                                                <span class="badge badge-info">Mức ${escapeHtml(String(c.benefitCode))}</span>
                                                <span class="badge ${st.cls}">${escapeHtml(st.label)}</span>
                                            </div>
                                            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                                                ${escapeHtml(formatDate(c.validFrom))} → ${escapeHtml(formatDate(c.validTo))} • ${escapeHtml(c.initialFacilityName || '—')}
                                            </div>
                                            ${c.verifiedByName ? `<div style="font-size:11px;color:var(--text-muted);">Xác nhận bởi: ${escapeHtml(c.verifiedByName)}</div>` : ''}
                                        </div>
                                        ${c.verificationStatus === 'pending' ? `
                                            <div style="display:flex;gap:4px;">
                                                <button type="button" class="btn btn-primary btn-sm" data-verify-card="${c.id}" data-verify-status="verified">Xác nhận</button>
                                                <button type="button" class="btn btn-outline btn-sm" data-verify-card="${c.id}" data-verify-status="rejected" style="color:var(--danger);">Từ chối</button>
                                            </div>
                                        ` : ''}
                                    </div>
                                `;
                            }).join('')}
                        </div>`
                    }
                    <form id="patAddBhytCardForm" style="display:flex;flex-direction:column;gap:8px;" novalidate>
                        <div style="display:grid;grid-template-columns:1fr 110px;gap:8px;">
                            <input type="text" id="patBhytCardNoInput" class="form-input" placeholder="Mã thẻ 15 ký tự hoặc 10 số..." maxlength="20" required>
                            <select id="patBhytBenefitSelect" class="form-select">
                                <option value="1">Mức 1 (100%)</option>
                                <option value="2">Mức 2 (100%)</option>
                                <option value="3">Mức 3 (95%)</option>
                                <option value="4" selected>Mức 4 (80%)</option>
                                <option value="5">Mức 5 (100%)</option>
                            </select>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                            <input type="date" id="patBhytFromInput" class="form-input" title="Từ ngày" required>
                            <input type="date" id="patBhytToInput" class="form-input" title="Đến ngày" required>
                        </div>
                        <input type="text" id="patBhytFacilityInput" class="form-input" placeholder="Nơi đăng ký KCB ban đầu..." maxlength="200" required>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;">
                                <input type="checkbox" id="patBhytVerifyNowChk" checked>
                                <span>Xác nhận ngay sau khi đối chiếu</span>
                            </label>
                            <button type="submit" class="btn btn-primary btn-sm" id="patAddBhytCardBtn">+ Thêm thẻ BHYT</button>
                        </div>
                    </form>
                </div>
            </div>
            <div class="admin-drawer-footer" style="display:flex;justify-content:space-between;gap:8px;">
                <button type="button" class="btn btn-secondary" id="patDetailEditBtn">Sửa hồ sơ</button>
                <button type="button" class="btn btn-outline" id="patDetailFooterCloseBtn">Đóng</button>
            </div>
        `;

        drawer.querySelector('#patDetailCloseBtn')?.addEventListener('click', closeDetailDrawer);
        drawer.querySelector('#patDetailFooterCloseBtn')?.addEventListener('click', closeDetailDrawer);
        drawer.querySelector('#patDetailEditBtn')?.addEventListener('click', () => {
            closeDetailDrawer();
            openEditPatientDrawer(patient);
        });

        drawer.querySelector('#patAddAllergyForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const allergen = drawer.querySelector('#patAllergenInput')?.value.trim();
            const severity = drawer.querySelector('#patAllergySevSelect')?.value || 'moderate';
            const reaction = drawer.querySelector('#patAllergyReactionInput')?.value.trim() || null;
            if (!allergen) {
                Toast.warning('Vui lòng nhập tác nhân dị ứng.');
                return;
            }
            const btn = drawer.querySelector('#patAddAllergyBtn');
            if (btn) btn.disabled = true;
            try {
                await api.post(`/patients/${patientId}/allergies`, { allergen, severity, reaction });
                Toast.success('Đã thêm thông tin dị ứng.');
                await Promise.all([renderDetailContent(), loadPatients()]);
            } catch (err) {
                Toast.error(err?.message || 'Không thể thêm dị ứng.');
                if (btn) btn.disabled = false;
            }
        });

        drawer.querySelectorAll('[data-del-allergy]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const ok = await confirmDialog({
                    title: 'Xóa thông tin dị ứng',
                    message: 'Xác nhận xóa dòng dị ứng này khỏi hồ sơ bệnh nhân?',
                    confirmText: 'Xóa',
                    type: 'danger'
                });
                if (!ok) return;
                try {
                    await api.delete(`/patients/${patientId}/allergies/${btn.dataset.delAllergy}`);
                    Toast.success('Đã xóa dị ứng.');
                    await Promise.all([renderDetailContent(), loadPatients()]);
                } catch (err) {
                    Toast.error(err?.message || 'Không thể xóa dị ứng.');
                }
            });
        });

        drawer.querySelector('#patAddConditionForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const conditionName = drawer.querySelector('#patConditionNameInput')?.value.trim();
            const note = drawer.querySelector('#patConditionNoteInput')?.value.trim() || null;
            if (!conditionName) {
                Toast.warning('Vui lòng nhập tên bệnh nền.');
                return;
            }
            const btn = drawer.querySelector('#patAddConditionBtn');
            if (btn) btn.disabled = true;
            try {
                await api.post(`/patients/${patientId}/conditions`, { conditionName, note });
                Toast.success('Đã thêm thông tin bệnh nền.');
                await renderDetailContent();
            } catch (err) {
                Toast.error(err?.message || 'Không thể thêm bệnh nền.');
                if (btn) btn.disabled = false;
            }
        });

        drawer.querySelector('#patProvisionAccountBtn')?.addEventListener('click', () => {
            openProvisionAccountModal(patient, async () => {
                await Promise.all([renderDetailContent(), loadPatients()]);
            });
        });

        drawer.querySelectorAll('[data-del-condition]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const ok = await confirmDialog({
                    title: 'Xóa thông tin bệnh nền',
                    message: 'Xác nhận xóa bệnh nền này khỏi hồ sơ bệnh nhân?',
                    confirmText: 'Xóa',
                    type: 'danger'
                });
                if (!ok) return;
                try {
                    await api.delete(`/patients/${patientId}/conditions/${btn.dataset.delCondition}`);
                    Toast.success('Đã xóa bệnh nền.');
                    await renderDetailContent();
                } catch (err) {
                    Toast.error(err?.message || 'Không thể xóa bệnh nền.');
                }
            });
        });

        drawer.querySelector('#patAddBhytCardForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = drawer.querySelector('#patAddBhytCardBtn');
            const payload = {
                cardNumber: drawer.querySelector('#patBhytCardNoInput')?.value.trim() || '',
                benefitCode: Number(drawer.querySelector('#patBhytBenefitSelect')?.value || 4),
                validFrom: drawer.querySelector('#patBhytFromInput')?.value || '',
                validTo: drawer.querySelector('#patBhytToInput')?.value || '',
                initialFacilityName: drawer.querySelector('#patBhytFacilityInput')?.value.trim() || '',
                verifyNow: Boolean(drawer.querySelector('#patBhytVerifyNowChk')?.checked)
            };
            if (btn) btn.disabled = true;
            try {
                await api.post(`/patients/${patientId}/insurance-cards`, payload);
                Toast.success('Đã thêm thẻ BHYT cho bệnh nhân.');
                await renderDetailContent();
            } catch (err) {
                Toast.error(err?.message || 'Không thể thêm thẻ BHYT.');
                if (btn) btn.disabled = false;
            }
        });

        drawer.querySelectorAll('[data-verify-card]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const cardId = btn.dataset.verifyCard;
                const status = btn.dataset.verifyStatus;
                let note = null;
                if (status === 'rejected') {
                    note = window.prompt('Nhập lý do từ chối thẻ BHYT (tùy chọn):') || null;
                }
                btn.disabled = true;
                try {
                    const res = await api.patch(`/patients/${patientId}/insurance-cards/${cardId}/verify`, {
                        status,
                        ...(note ? { note } : {})
                    });
                    Toast.success(res.message || 'Đã cập nhật trạng thái thẻ BHYT.');
                    await renderDetailContent();
                } catch (err) {
                    Toast.error(err?.message || 'Không thể xác minh thẻ BHYT.');
                    btn.disabled = false;
                }
            });
        });
    };

    await renderDetailContent();
}

/** Gọi GET /api/patients để tải danh sách hồ sơ bệnh nhân và cập nhật bảng DataTable. */
async function loadPatients() {
    state.table?.setLoading(true);
    try {
        const res = await api.get('/patients?limit=200');
        state.patients = (res?.data || []).map((p) => ({
            ...p,
            code: p.patientCode,
            dob: p.dateOfBirth,
            genderLabel: GENDER_LABELS[p.gender] || 'Chưa cập nhật'
        }));
        state.table?.setData(state.patients);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách bệnh nhân.');
    }
}

/** Khởi tạo trang Quản lý Hồ sơ Bệnh nhân cho Lễ tân / Admin. */
async function initReceptionPatientsPage() {
    if (!(await initStaffShell({ allowedRoles: ['receptionist', 'admin'], activePage: 'patients' }))) return;

    const root = document.getElementById('staffPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Quản lý Hồ sơ Bệnh nhân</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Tra cứu, tiếp nhận hồ sơ hành chính, kiểm tra trùng lặp và cập nhật dị ứng / bệnh nền.</p>
            </div>
            <div style="display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap;">
                <button type="button" class="btn btn-primary" id="btnAddPatient">+ Tạo hồ sơ</button>
            </div>
        </div>
        <div id="patientsTableContainer"></div>
    `;

    state.table = new DataTable({
        container: '#patientsTableContainer',
        searchPlaceholder: 'Tìm mã BN, SĐT hoặc họ tên...',
        pageSize: 10,
        onRetry: loadPatients,
        columns: [
            {
                key: 'patientCode',
                label: 'Mã BN',
                render: (v) => `<strong>${escapeHtml(v || '—')}</strong>`
            },
            {
                key: 'fullName',
                label: 'Họ và tên',
                render: (_v, row) => `
                    <div>
                        <strong>${escapeHtml(row.fullName || '—')}</strong>
                        ${row.isIncompleteProfile ? `<span class="badge badge-warning" style="margin-left: 6px;">Thiếu NS/GT</span>` : ''}
                        ${Number(row.allergyCount || 0) > 0 ? `<span class="badge badge-danger" style="margin-left: 6px;">${row.allergyCount} dị ứng</span>` : ''}
                    </div>
                `
            },
            {
                key: 'phone',
                label: 'Số điện thoại',
                render: (v) => escapeHtml(v || '—')
            },
            {
                key: 'dateOfBirth',
                label: 'Ngày sinh / Giới tính',
                render: (_v, row) => `${escapeHtml(row.dateOfBirth ? formatDate(row.dateOfBirth) : 'Chưa có')} • ${escapeHtml(row.genderLabel)}`
            },
            {
                key: 'hasAccount',
                label: 'Cổng bệnh nhân',
                render: (v) => v
                    ? renderStatusBadge('active', { customMap: { active: { label: 'Đã liên kết', variant: 'success' } } })
                    : `<span class="badge badge-neutral">Chưa có</span>`
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_v, row) => `
                    <div class="admin-row-actions">
                        <button type="button" class="btn btn-outline btn-sm" data-pat-detail="${escapeHtml(String(row.id))}">Chi tiết / Dị ứng</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-pat-edit="${escapeHtml(String(row.id))}">Sửa</button>
                    </div>
                `
            }
        ]
    });

    document.getElementById('btnAddPatient')?.addEventListener('click', openCreatePatientDrawer);

    document.getElementById('patientsTableContainer')?.addEventListener('click', (e) => {
        const detailBtn = e.target.closest('[data-pat-detail]');
        if (detailBtn) {
            openPatientDetailDrawer(Number(detailBtn.dataset.patDetail));
            return;
        }
        const editBtn = e.target.closest('[data-pat-edit]');
        if (editBtn) {
            const p = state.patients.find((x) => Number(x.id) === Number(editBtn.dataset.patEdit));
            if (p) openEditPatientDrawer(p);
        }
    });

    await loadPatients();
}

/**
 * Hiển thị modal mật khẩu tạm thời duy nhất một lần sau khi cấp tài khoản cổng bệnh nhân.
 * @param {Object} info - Thông tin tài khoản vừa tạo gồm patientCode, fullName, username, tempPassword.
 */
function showOneTimeCredentialsModal({ patientCode, fullName, username, tempPassword }) {
    document.getElementById('patCredModal')?.remove();
    document.getElementById('patCredBackdrop')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'patCredBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'calc(var(--z-modal) + 10)';

    const modal = document.createElement('div');
    modal.id = 'patCredModal';
    modal.className = 'modal show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = 'calc(var(--z-modal) + 11)';

    modal.innerHTML = `
        <div class="modal-dialog" style="max-width:480px;margin:48px auto;background:var(--surface);border-radius:var(--radius-lg);border:1px solid var(--border);box-shadow:var(--shadow-lg);overflow:hidden;">
            <div class="modal-header" style="padding:var(--space-4) var(--space-5);border-bottom:1px solid var(--border-light);display:flex;justify-content:space-between;align-items:center;">
                <h3 style="margin:0;font-size:var(--font-size-lg);color:var(--success);">Cấp tài khoản thành công</h3>
                <button type="button" class="modal-close" id="patCredCloseBtn" aria-label="Đóng">&times;</button>
            </div>
            <div class="modal-body" style="padding:var(--space-5);display:flex;flex-direction:column;gap:12px;font-size:var(--font-size-sm);">
                <div style="background:var(--warning-light);border:1px solid var(--warning);border-radius:var(--radius-md);padding:10px 12px;">
                    <strong>Lưu ý bảo mật:</strong> Mật khẩu tạm dưới đây <strong>chỉ hiển thị duy nhất một lần</strong>. Bệnh nhân sẽ bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.
                </div>
                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:12px;display:grid;grid-template-columns:120px 1fr;gap:6px;">
                    <span class="text-muted">Hồ sơ:</span><strong>${escapeHtml(patientCode)} – ${escapeHtml(fullName)}</strong>
                    <span class="text-muted">Tên đăng nhập:</span><code style="font-size:14px;font-weight:700;">${escapeHtml(username)}</code>
                    <span class="text-muted">Mật khẩu tạm:</span><code id="patTempPwCode" style="font-size:15px;font-weight:700;color:var(--primary);">${escapeHtml(tempPassword)}</code>
                </div>
            </div>
            <div class="modal-footer" style="padding:var(--space-4) var(--space-5);border-top:1px solid var(--border-light);display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" class="btn btn-outline" id="patCredCopyBtn">Sao chép thông tin</button>
                <button type="button" class="btn btn-primary" id="patCredDoneBtn">Đã giao cho bệnh nhân</button>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const cleanup = () => {
        backdrop.remove();
        modal.remove();
    };
    modal.querySelector('#patCredCloseBtn')?.addEventListener('click', cleanup);
    modal.querySelector('#patCredDoneBtn')?.addEventListener('click', cleanup);
    modal.querySelector('#patCredCopyBtn')?.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(
                `Tài khoản MediSmart (${patientCode})\nTên đăng nhập: ${username}\nMật khẩu tạm: ${tempPassword}\n(Vui lòng đổi mật khẩu khi đăng nhập lần đầu)`
            );
            Toast.success('Đã sao chép thông tin đăng nhập tạm.');
        } catch {
            Toast.info('Vui lòng chọn và sao chép trực tiếp mật khẩu tạm trên màn hình.');
        }
    });
}

/**
 * Mở modal cấp mới hoặc liên kết tài khoản cổng bệnh nhân (tạo mới, chuyển liên kết hoặc gắn người thân).
 * @param {Object} patient - Dữ liệu hồ sơ bệnh nhân.
 * @param {Function} onSuccess - Callback làm mới dữ liệu sau khi thao tác thành công.
 */
function openProvisionAccountModal(patient, onSuccess) {
    document.getElementById('patProvModal')?.remove();
    document.getElementById('patProvBackdrop')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'patProvBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'calc(var(--z-modal) + 5)';

    const modal = document.createElement('div');
    modal.id = 'patProvModal';
    modal.className = 'modal show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = 'calc(var(--z-modal) + 6)';

    const defaultUsername = (patient.phone || patient.patientCode || '').replace(/[\s.-]/g, '').toLowerCase();

    modal.innerHTML = `
        <div class="modal-dialog" style="max-width:560px;margin:32px auto;background:var(--surface);border-radius:var(--radius-lg);border:1px solid var(--border);box-shadow:var(--shadow-lg);overflow:hidden;">
            <div class="modal-header" style="padding:var(--space-4) var(--space-5);border-bottom:1px solid var(--border-light);display:flex;justify-content:space-between;align-items:center;">
                <div>
                    <h3 style="margin:0;font-size:var(--font-size-lg);">Cấp / Liên kết tài khoản Bệnh nhân</h3>
                    <div class="text-muted" style="font-size:12px;">${escapeHtml(patient.patientCode || '')} – ${escapeHtml(patient.fullName || '')} • SĐT: ${escapeHtml(patient.phone || '—')}</div>
                </div>
                <button type="button" class="modal-close" id="patProvCloseBtn" aria-label="Đóng">&times;</button>
            </div>
            <form id="patProvForm" novalidate>
                <div class="modal-body" style="padding:var(--space-5);display:flex;flex-direction:column;gap:14px;font-size:var(--font-size-sm);">
                    <div class="form-group" style="margin:0;">
                        <label for="patProvMode" class="form-label">Chế độ xử lý</label>
                        <select id="patProvMode" class="form-select">
                            <option value="create">1. Tạo tài khoản mới &amp; sinh mật khẩu tạm</option>
                            <option value="link_existing">2. Chuyển liên kết từ tài khoản khách đã lỡ tự đăng ký</option>
                            <option value="link_relation">3. Gắn người thân vào tài khoản người nhà (dùng chung SĐT)</option>
                        </select>
                    </div>

                    <!-- Mode: create -->
                    <div id="patProvCreateFields" style="display:flex;flex-direction:column;gap:10px;">
                        <div class="form-group" style="margin:0;">
                            <label for="patProvUsername" class="form-label">Tên đăng nhập (Username)</label>
                            <input type="text" id="patProvUsername" class="form-input" value="${escapeHtml(defaultUsername)}" placeholder="4–50 ký tự, không dấu">
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div class="form-group" style="margin:0;">
                                <label for="patProvPhone" class="form-label">Số điện thoại</label>
                                <input type="tel" id="patProvPhone" class="form-input" value="${escapeHtml(patient.phone || '')}" placeholder="09xxxxxxxx">
                            </div>
                            <div class="form-group" style="margin:0;">
                                <label for="patProvEmail" class="form-label">Email (tùy chọn)</label>
                                <input type="email" id="patProvEmail" class="form-input" placeholder="ten@email.com">
                            </div>
                        </div>
                    </div>

                    <!-- Mode: link_existing -->
                    <div id="patProvLinkExistingFields" style="display:none;flex-direction:column;gap:10px;">
                        <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;font-size:12px;">
                            Chỉ chuyển liên kết được khi <strong>SĐT và ngày sinh</strong> của hai hồ sơ khớp nhau và hồ sơ mới chưa phát sinh lịch hẹn, bệnh án hay hóa đơn.
                        </div>
                        <div class="form-group" style="margin:0;">
                            <label for="patProvExistingAccount" class="form-label">Username / Email / SĐT của tài khoản khách đã đăng ký <span class="required">*</span></label>
                            <input type="text" id="patProvExistingAccount" class="form-input" placeholder="Nhập chính xác username, email hoặc SĐT...">
                        </div>
                    </div>

                    <!-- Mode: link_relation -->
                    <div id="patProvLinkRelationFields" style="display:none;flex-direction:column;gap:10px;">
                        <div class="form-group" style="margin:0;">
                            <label for="patProvOwnerAccount" class="form-label">Username / Email / SĐT của chủ tài khoản người nhà <span class="required">*</span></label>
                            <input type="text" id="patProvOwnerAccount" class="form-input" placeholder="Ví dụ: SĐT hoặc username của bố/mẹ...">
                        </div>
                        <div class="form-group" style="margin:0;">
                            <label for="patProvRelationship" class="form-label">Mối quan hệ <span class="required">*</span></label>
                            <input type="text" id="patProvRelationship" class="form-input" placeholder="Ví dụ: Con, Cha, Mẹ, Vợ/Chồng..." maxlength="40">
                        </div>
                        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;">
                            <input type="checkbox" id="patProvOwnerConsent" style="margin-top:3px;">
                            <span>Tôi xác nhận <strong>chủ tài khoản đang có mặt tại quầy và đồng ý</strong> liên kết hồ sơ người thân này.</span>
                        </label>
                    </div>

                    <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;padding-top:6px;border-top:1px solid var(--border-light);">
                        <input type="checkbox" id="patProvIdVerified" style="margin-top:3px;">
                        <span>Tôi xác nhận đã <strong>đối chiếu giấy tờ tùy thân</strong> với người đứng tại quầy. <span class="required">*</span></span>
                    </label>

                    <div id="patProvError" class="form-error" role="alert"></div>
                </div>
                <div class="modal-footer" style="padding:var(--space-4) var(--space-5);border-top:1px solid var(--border-light);display:flex;justify-content:flex-end;gap:8px;">
                    <button type="button" class="btn btn-outline" id="patProvCancelBtn">Hủy</button>
                    <button type="submit" class="btn btn-primary" id="patProvSubmitBtn">Xác nhận thực hiện</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const cleanup = () => {
        backdrop.remove();
        modal.remove();
    };
    backdrop.addEventListener('click', cleanup);
    modal.querySelector('#patProvCloseBtn')?.addEventListener('click', cleanup);
    modal.querySelector('#patProvCancelBtn')?.addEventListener('click', cleanup);

    const modeSel = modal.querySelector('#patProvMode');
    const createBox = modal.querySelector('#patProvCreateFields');
    const linkExistingBox = modal.querySelector('#patProvLinkExistingFields');
    const linkRelBox = modal.querySelector('#patProvLinkRelationFields');
    const errEl = modal.querySelector('#patProvError');

    const syncModeUi = () => {
        const m = modeSel.value;
        createBox.style.display = m === 'create' ? 'flex' : 'none';
        linkExistingBox.style.display = m === 'link_existing' ? 'flex' : 'none';
        linkRelBox.style.display = m === 'link_relation' ? 'flex' : 'none';
        if (errEl) errEl.textContent = '';
    };
    modeSel?.addEventListener('change', syncModeUi);

    modal.querySelector('#patProvForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errEl) errEl.textContent = '';

        const mode = modeSel.value;
        const identityVerified = Boolean(modal.querySelector('#patProvIdVerified')?.checked);
        if (!identityVerified) {
            if (errEl) errEl.textContent = 'Vui lòng tích xác nhận đã đối chiếu giấy tờ tùy thân tại quầy.';
            return;
        }

        const payload = { mode, identityVerified };
        if (mode === 'create') {
            payload.username = modal.querySelector('#patProvUsername')?.value.trim() || null;
            payload.phone = modal.querySelector('#patProvPhone')?.value.trim() || null;
            payload.email = modal.querySelector('#patProvEmail')?.value.trim() || null;
        } else if (mode === 'link_existing') {
            payload.existingAccount = modal.querySelector('#patProvExistingAccount')?.value.trim() || '';
            if (!payload.existingAccount) {
                if (errEl) errEl.textContent = 'Vui lòng nhập tài khoản cần chuyển liên kết.';
                return;
            }
        } else if (mode === 'link_relation') {
            payload.accountIdentifier = modal.querySelector('#patProvOwnerAccount')?.value.trim() || '';
            payload.relationship = modal.querySelector('#patProvRelationship')?.value.trim() || '';
            payload.accountOwnerConsent = Boolean(modal.querySelector('#patProvOwnerConsent')?.checked);
            if (!payload.accountIdentifier || !payload.relationship) {
                if (errEl) errEl.textContent = 'Vui lòng nhập tài khoản chủ và mối quan hệ.';
                return;
            }
            if (!payload.accountOwnerConsent) {
                if (errEl) errEl.textContent = 'Chủ tài khoản phải có mặt tại quầy và xác nhận đồng ý.';
                return;
            }
        }

        const submitBtn = modal.querySelector('#patProvSubmitBtn');
        if (submitBtn) submitBtn.disabled = true;

        try {
            const res = await api.post(`/patients/${patient.id}/account`, payload);
            cleanup();
            Toast.success(res.message || 'Thao tác thành công.');
            if (res.data?.mode === 'create' && res.data?.tempPassword) {
                showOneTimeCredentialsModal({
                    patientCode: res.data.patientCode || patient.patientCode,
                    fullName: patient.fullName,
                    username: res.data.username,
                    tempPassword: res.data.tempPassword
                });
            }
            await onSuccess?.();
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể thực hiện thao tác.';
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

// Tự động khởi tạo trang khi DOM sẵn sàng
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReceptionPatientsPage);
}
