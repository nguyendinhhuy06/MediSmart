/**
 * MediSmart - Receptionist Patients Management (ES Module)
 * Vai trò: receptionist (Lễ tân / Thu ngân). Admin KHÔNG được truy cập.
 * - Tra cứu theo mã BN-xxx, SĐT (ưu tiên khớp chính xác), họ tên
 * - Tạo hồ sơ kèm kiểm tra trùng (cùng SĐT hoặc cùng họ tên + ngày sinh)
 * - Sửa thông tin liên hệ / dị ứng (nguồn "lễ tân nhập"); sửa định danh cần ReasonDialog
 * - Đánh dấu trùng / ngừng sử dụng (không xóa cứng)
 * - Drawer chi tiết: AllergyBanner, lịch hẹn (không bệnh án), hóa đơn, cấp tài khoản cổng BN 1 lần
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
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';

const state = {
    patients: [],
    includeInactive: false,
    table: null,
    activeDetailDrawer: null
};

function parseCsvTags(str) {
    return String(str || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

function formatTagsCsv(list = []) {
    return (Array.isArray(list) ? list : [])
        .map((x) => (typeof x === 'string' ? x : x?.name || ''))
        .filter(Boolean)
        .join(', ');
}

function validatePatientForm(values) {
    const errors = {};
    if (!String(values.fullName || '').trim()) errors.fullName = 'Vui lòng nhập họ tên.';
    const phone = String(values.phone || '').replace(/\s+/g, '');
    if (!/^(0|\+84)\d{8,10}$/.test(phone)) errors.phone = 'Số điện thoại Việt Nam không hợp lệ.';
    if (!String(values.dob || '').trim()) errors.dob = 'Vui lòng nhập ngày sinh.';
    if (!String(values.gender || '').trim()) errors.gender = 'Vui lòng chọn giới tính.';
    return errors;
}

function showDuplicateWarningModal(duplicates, onUseExisting, onForceCreate) {
    const modal = document.createElement('div');
    modal.className = 'modal show';
    modal.id = 'patientDuplicateModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = 'var(--z-modal)';

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'calc(var(--z-modal) - 1)';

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
                                <strong>${escapeHtml(d.code)} – ${escapeHtml(d.fullName || d.name)}</strong>
                                <div style="font-size: 12px; color: var(--text-secondary);">SĐT: ${escapeHtml(d.phone)} • Ngày sinh: ${escapeHtml(formatDate(d.dob))}</div>
                            </div>
                            <button type="button" class="btn btn-primary btn-sm" data-use-existing="${escapeHtml(String(d.id))}">Dùng hồ sơ có sẵn</button>
                        </div>
                    `).join('')}
                </div>
            </div>
            <div class="modal-footer" style="padding: var(--space-4) var(--space-5); border-top: 1px solid var(--border-light); display: flex; justify-content: flex-end; gap: var(--space-2);">
                <button type="button" class="btn btn-outline" id="dupModalCancelBtn">Quay lại chỉnh sửa</button>
                <button type="button" class="btn btn-warning" id="dupForceCreateBtn">Vẫn tạo mới (nhập lý do)</button>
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

function showPortalTempPasswordModal(email, tempPassword) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'calc(var(--z-modal) - 1)';

    const modal = document.createElement('div');
    modal.className = 'modal show';
    modal.id = 'patientOtpModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = 'var(--z-modal)';

    modal.innerHTML = `
        <div class="modal-dialog" style="max-width: 460px; margin: 60px auto; background: var(--surface); border-radius: var(--radius-lg); border: 1px solid var(--border); box-shadow: var(--shadow-lg); overflow: hidden;">
            <div class="modal-header" style="padding: var(--space-4) var(--space-5); border-bottom: 1px solid var(--border-light);">
                <h3 style="margin: 0; font-size: var(--font-size-lg);">Tài khoản Cổng Bệnh Nhân đã tạo</h3>
            </div>
            <div class="modal-body" style="padding: var(--space-5);">
                <p style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-bottom: var(--space-3);">
                    Mật khẩu tạm chỉ hiển thị <strong>một lần duy nhất</strong>. Bệnh nhân sẽ bị buộc đổi mật khẩu ở lần đăng nhập đầu tiên.
                </p>
                <div class="form-group">
                    <label for="patOtpEmail" class="form-label">Tài khoản đăng nhập</label>
                    <input type="text" id="patOtpEmail" class="form-input" value="${escapeHtml(email)}" readonly>
                </div>
                <div class="form-group">
                    <label for="patOtpValue" class="form-label">Mật khẩu tạm</label>
                    <input type="text" id="patOtpValue" class="form-input" value="${escapeHtml(tempPassword)}" readonly style="font-weight: 700;">
                </div>
            </div>
            <div class="modal-footer" style="padding: var(--space-4) var(--space-5); border-top: 1px solid var(--border-light); display: flex; justify-content: flex-end;">
                <button type="button" class="btn btn-primary" id="patOtpDoneBtn">Đã ghi nhận &amp; Đóng</button>
            </div>
        </div>
    `;
    document.body.appendChild(backdrop);
    document.body.appendChild(modal);
    document.getElementById('patOtpDoneBtn')?.addEventListener('click', () => {
        backdrop.remove();
        modal.remove();
    });
}

function getPatientFormFields(isEdit = false) {
    return [
        { name: 'fullName', label: 'Họ và tên', type: 'text', required: true },
        { name: 'dob', label: 'Ngày sinh', type: 'date', required: true },
        {
            name: 'gender',
            label: 'Giới tính',
            type: 'select',
            required: true,
            options: [
                { value: 'Nam', label: 'Nam' },
                { value: 'Nữ', label: 'Nữ' },
                { value: 'Khác', label: 'Khác' }
            ]
        },
        { name: 'phone', label: 'Số điện thoại', type: 'tel', required: true },
        { name: 'email', label: 'Email (tùy chọn)', type: 'email' },
        { name: 'address', label: 'Địa chỉ', type: 'text' },
        { name: 'ecName', label: 'Người liên hệ khẩn cấp', type: 'text' },
        { name: 'ecPhone', label: 'SĐT liên hệ khẩn cấp', type: 'tel' },
        { name: 'ecRelationship', label: 'Mối quan hệ', type: 'text', placeholder: 'VD: Vợ, Chồng, Con...' },
        { name: 'allergies', label: 'Dị ứng (phân cách bằng dấu phẩy)', type: 'text', placeholder: 'VD: Penicillin, Hải sản' },
        { name: 'chronicDiseases', label: 'Bệnh nền (phân cách bằng dấu phẩy)', type: 'text', placeholder: 'VD: Tăng huyết áp, Tiểu đường' }
    ];
}

function openCreatePatientDrawer() {
    const drawer = openFormDrawer({
        title: 'Tạo hồ sơ bệnh nhân mới',
        subtitle: 'Hệ thống tự động kiểm tra trùng SĐT hoặc họ tên + ngày sinh',
        submitText: 'Tạo hồ sơ',
        fields: getPatientFormFields(false),
        initialValues: { gender: 'Nữ' },
        onSubmit: async (values) => {
            const errors = validatePatientForm(values);
            if (Object.keys(errors).length > 0) {
                drawer.setFieldErrors(errors);
                return false;
            }

            const payload = {
                fullName: values.fullName.trim(),
                dob: values.dob,
                gender: values.gender,
                phone: values.phone.trim(),
                email: (values.email || '').trim(),
                address: (values.address || '').trim(),
                emergencyContact: {
                    name: (values.ecName || '').trim(),
                    phone: (values.ecPhone || '').trim(),
                    relationship: (values.ecRelationship || '').trim()
                },
                allergies: parseCsvTags(values.allergies),
                chronicDiseases: parseCsvTags(values.chronicDiseases)
            };

            try {
                const res = await api.post('/patients', payload);
                Toast.success(res?.message || 'Đã tạo hồ sơ bệnh nhân mới.');
                await loadPatients();
                return true;
            } catch (err) {
                if (err?.statusCode === 409 && Array.isArray(err.duplicates)) {
                    showDuplicateWarningModal(
                        err.duplicates,
                        async (existingId) => {
                            drawer.close(true);
                            await openPatientDetailDrawer(existingId);
                        },
                        async () => {
                            const reason = await promptReason({
                                title: 'Xác nhận vẫn tạo hồ sơ mới',
                                message: 'Nhập lý do tạo hồ sơ mới dù phát hiện nghi trùng:',
                                placeholder: 'Ví dụ: Bệnh nhân dùng chung SĐT gia đình...',
                                confirmText: 'Tạo hồ sơ mới'
                            });
                            if (!reason) return;
                            await api.post('/patients', { ...payload, forceCreate: true, reason });
                            Toast.success('Đã tạo hồ sơ bệnh nhân mới.');
                            drawer.close(true);
                            await loadPatients();
                        }
                    );
                    return false;
                }
                if (err?.field) drawer.setFieldErrors({ [err.field]: err.message });
                else Toast.error(err?.message || 'Không thể tạo hồ sơ.');
                return false;
            }
        }
    });
}

function openEditPatientDrawer(patient) {
    const drawer = openFormDrawer({
        title: `Cập nhật hồ sơ ${patient.code}`,
        subtitle: 'Sửa họ tên, ngày sinh hoặc giới tính sẽ yêu cầu nhập lý do',
        submitText: 'Lưu thay đổi',
        fields: getPatientFormFields(true),
        initialValues: {
            fullName: patient.fullName || patient.name || '',
            dob: patient.dob || '',
            gender: patient.gender || 'Khác',
            phone: patient.phone || '',
            email: patient.email || '',
            address: patient.address || '',
            ecName: patient.emergencyContact?.name || '',
            ecPhone: patient.emergencyContact?.phone || '',
            ecRelationship: patient.emergencyContact?.relationship || '',
            allergies: formatTagsCsv(patient.allergies),
            chronicDiseases: formatTagsCsv(patient.chronicDiseases)
        },
        onSubmit: async (values) => {
            const errors = validatePatientForm(values);
            if (Object.keys(errors).length > 0) {
                drawer.setFieldErrors(errors);
                return false;
            }

            const identityChanged =
                values.fullName.trim() !== (patient.fullName || patient.name || '') ||
                values.dob !== (patient.dob || '') ||
                values.gender !== (patient.gender || '');

            let reason = 'Cập nhật thông tin liên hệ / dị ứng bệnh nhân';
            if (identityChanged) {
                reason = await promptReason({
                    title: 'Lý do sửa thông tin định danh',
                    message: 'Thay đổi họ tên, ngày sinh hoặc giới tính bắt buộc ghi nhận lý do vào nhật ký:',
                    placeholder: 'Ví dụ: Hiệu chỉnh sai chính tả theo CCCD...',
                    confirmText: 'Xác nhận lưu'
                });
                if (!reason) return false;
            }

            await api.patch(`/patients/${patient.id}`, {
                fullName: values.fullName.trim(),
                dob: values.dob,
                gender: values.gender,
                phone: values.phone.trim(),
                email: (values.email || '').trim(),
                address: (values.address || '').trim(),
                emergencyContact: {
                    name: (values.ecName || '').trim(),
                    phone: (values.ecPhone || '').trim(),
                    relationship: (values.ecRelationship || '').trim()
                },
                allergies: parseCsvTags(values.allergies),
                chronicDiseases: parseCsvTags(values.chronicDiseases),
                reason
            });

            Toast.success(`Đã cập nhật hồ sơ ${patient.code}.`);
            await loadPatients();
            return true;
        }
    });
}

async function handleDeactivatePatient(patient) {
    const reason = await promptReason({
        title: `Ngừng sử dụng hồ sơ ${patient.code}`,
        message: 'Hồ sơ không bị xóa cứng để giữ lịch sử. Nhập lý do đánh dấu trùng / ngừng sử dụng:',
        placeholder: 'Ví dụ: Trùng hồ sơ với BN-001...',
        confirmText: 'Tiếp tục'
    });
    if (!reason) return;

    const ok = await confirmDialog({
        title: 'Xác nhận ngừng sử dụng hồ sơ',
        message: `Đánh dấu ngừng sử dụng hồ sơ ${patient.code} (${patient.fullName})?`,
        confirmText: 'Ngừng sử dụng',
        type: 'danger'
    });
    if (!ok) return;

    await api.patch(`/patients/${patient.id}`, { status: 'inactive', reason });
    Toast.success(`Đã đánh dấu ngừng sử dụng ${patient.code}.`);
    await loadPatients();
}

function closeDetailDrawer() {
    if (!state.activeDetailDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDetailDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDetailDrawer = null;
}

async function openPatientDetailDrawer(patientId) {
    closeDetailDrawer();
    try {
        const res = await api.get(`/patients/${patientId}/detail`);
        const { patient, appointments, invoices } = res.data;

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

        const drawer = document.createElement('aside');
        drawer.className = 'admin-form-drawer show';
        drawer.id = 'patientDetailDrawer';
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-modal', 'true');

        const sourceNotes = [
            ...(patient.allergies || []).map((a) => `${a.name} (${a.source || 'lễ tân nhập'})`),
            ...(patient.chronicDiseases || []).map((c) => `${c.name} (${c.source || 'lễ tân nhập'})`)
        ];

        drawer.innerHTML = `
            <div class="admin-drawer-header">
                <div>
                    <h2 class="admin-drawer-title">${escapeHtml(patient.code)} – ${escapeHtml(patient.fullName || patient.name)}</h2>
                    <p class="admin-drawer-subtitle">SĐT: ${escapeHtml(patient.phone)} • Ngày sinh: ${escapeHtml(formatDate(patient.dob))} • ${escapeHtml(patient.gender)}</p>
                </div>
                <button type="button" class="modal-close" id="patDetailCloseBtn" aria-label="Đóng">&times;</button>
            </div>
            <div class="admin-drawer-body">
                <div style="margin-bottom: var(--space-4);">
                    ${buildAllergyBannerHtml({ allergies: patient.allergies, chronicDiseases: patient.chronicDiseases })}
                    ${sourceNotes.length ? `<div style="font-size: 12px; color: var(--text-secondary); margin-top: 6px;">Nguồn ghi nhận: ${escapeHtml(sourceNotes.join(' • '))}</div>` : ''}
                </div>

                <div style="background: var(--bg); border: 1px solid var(--border-light); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-4); font-size: var(--font-size-sm);">
                    <div><strong>Địa chỉ:</strong> ${escapeHtml(patient.address || '—')}</div>
                    <div><strong>Email:</strong> ${escapeHtml(patient.email || '—')}</div>
                    <div><strong>Liên hệ khẩn cấp:</strong> ${escapeHtml(patient.emergencyContact?.name || '—')} (${escapeHtml(patient.emergencyContact?.relationship || '—')}) – ${escapeHtml(patient.emergencyContact?.phone || '—')}</div>
                    <div style="margin-top: var(--space-2);">
                        <strong>Tài khoản cổng bệnh nhân:</strong>
                        ${patient.portalUserId
                            ? `<span class="badge badge-success">Đã liên kết (#${escapeHtml(String(patient.portalUserId))})</span>`
                            : `<span class="badge badge-neutral">Chưa có</span>`
                        }
                    </div>
                    ${!patient.portalUserId && patient.status !== 'inactive' ? `
                        <div style="margin-top: var(--space-3);">
                            <button type="button" class="btn btn-primary btn-sm" id="btnCreatePortalAccount">Tạo tài khoản cổng bệnh nhân</button>
                        </div>
                    ` : ''}
                </div>

                <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-2);">Lịch hẹn gần đây (Không hiển thị bệnh án)</h3>
                ${appointments.length === 0
                    ? `<p style="font-size: 13px; color: var(--text-secondary); margin-bottom: var(--space-4);">Chưa có lịch hẹn nào.</p>`
                    : `<div style="display: flex; flex-direction: column; gap: 6px; margin-bottom: var(--space-4);">
                        ${appointments.map((a) => `
                            <div style="border: 1px solid var(--border-light); border-radius: var(--radius-sm); padding: 8px 10px; font-size: 13px; display: flex; justify-content: space-between; gap: 8px;">
                                <div><strong>${escapeHtml(a.code || '')}</strong> ${escapeHtml(formatDate(a.date))} ${escapeHtml(a.time)} • ${escapeHtml(a.specialty)} (${escapeHtml(a.doctorName)})</div>
                                <span>${escapeHtml(a.status)}</span>
                            </div>
                        `).join('')}
                    </div>`
                }

                <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-2);">Hóa đơn của bệnh nhân</h3>
                ${invoices.length === 0
                    ? `<p style="font-size: 13px; color: var(--text-secondary);">Chưa có hóa đơn nào.</p>`
                    : `<div style="display: flex; flex-direction: column; gap: 6px;">
                        ${invoices.map((inv) => `
                            <div style="border: 1px solid var(--border-light); border-radius: var(--radius-sm); padding: 8px 10px; font-size: 13px; display: flex; justify-content: space-between; gap: 8px;">
                                <div><strong>${escapeHtml(inv.code)}</strong> • ${escapeHtml(formatCurrency(inv.total))}</div>
                                <span>${escapeHtml(inv.status)}</span>
                            </div>
                        `).join('')}
                    </div>`
                }
            </div>
            <div class="admin-drawer-footer">
                <button type="button" class="btn btn-outline" id="patDetailFooterCloseBtn">Đóng</button>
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
        document.getElementById('patDetailCloseBtn')?.addEventListener('click', closeDetailDrawer);
        document.getElementById('patDetailFooterCloseBtn')?.addEventListener('click', closeDetailDrawer);
        document.getElementById('btnCreatePortalAccount')?.addEventListener('click', async () => {
            try {
                const resAcc = await api.post(`/patients/${patient.id}/portal-account`, {});
                closeDetailDrawer();
                showPortalTempPasswordModal(resAcc.data.email, resAcc.tempPassword);
                await loadPatients();
            } catch (err) {
                Toast.error(err?.message || 'Không thể tạo tài khoản cổng bệnh nhân.');
            }
        });
    } catch (err) {
        Toast.error(err?.message || 'Không thể tải chi tiết bệnh nhân.');
    }
}

async function loadPatients() {
    state.table?.setLoading(true);
    try {
        const res = await api.get(`/patients?includeInactive=${state.includeInactive ? '1' : '0'}`);
        state.patients = res?.data || [];
        state.table?.setData(state.patients);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách bệnh nhân.');
    }
}

async function initReceptionPatientsPage() {
    if (!initStaffShell({ allowedRoles: ['receptionist'], activePage: 'patients' })) return;

    const root = document.getElementById('staffPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Quản lý Hồ sơ Bệnh nhân</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Tra cứu, tiếp nhận hồ sơ hành chính, kiểm tra trùng lặp và cấp tài khoản cổng bệnh nhân.</p>
            </div>
            <div style="display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap;">
                <label class="admin-checkbox-label">
                    <input type="checkbox" id="chkIncludeInactivePatients">
                    <span>Hiện hồ sơ đã ngừng</span>
                </label>
                <button type="button" class="btn btn-primary" id="btnAddPatient">+ Tạo hồ sơ</button>
            </div>
        </div>
        <div id="patientsTableContainer"></div>
    `;

    state.table = new DataTable({
        container: '#patientsTableContainer',
        searchPlaceholder: 'Tìm mã BN-xxx, SĐT chính xác hoặc họ tên...',
        pageSize: 10,
        onRetry: loadPatients,
        columns: [
            {
                key: 'code',
                label: 'Mã BN',
                render: (v) => `<strong>${escapeHtml(v || '—')}</strong>`
            },
            {
                key: 'fullName',
                label: 'Họ và tên',
                render: (_v, row) => `
                    <div>
                        <strong>${escapeHtml(row.fullName || row.name)}</strong>
                        ${row.status === 'inactive' ? `<span class="badge badge-danger" style="margin-left: 6px;">Đã ngừng</span>` : ''}
                    </div>
                `
            },
            { key: 'phone', label: 'Số điện thoại' },
            {
                key: 'dob',
                label: 'Ngày sinh / Giới tính',
                render: (_v, row) => `${escapeHtml(formatDate(row.dob))} • ${escapeHtml(row.gender || '—')}`
            },
            {
                key: 'portalUserId',
                label: 'Cổng bệnh nhân',
                render: (v) => v
                    ? renderStatusBadge('active', { active: { label: 'Đã liên kết', variant: 'success' } })
                    : `<span class="badge badge-neutral">Chưa có</span>`
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_v, row) => `
                    <div class="admin-row-actions">
                        <button type="button" class="btn btn-outline btn-sm" data-pat-detail="${escapeHtml(String(row.id))}">Chi tiết</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-pat-edit="${escapeHtml(String(row.id))}">Sửa</button>
                        ${row.status !== 'inactive' ? `<button type="button" class="btn btn-outline btn-sm" data-pat-deactivate="${escapeHtml(String(row.id))}">Ngừng</button>` : ''}
                    </div>
                `
            }
        ]
    });

    document.getElementById('btnAddPatient')?.addEventListener('click', openCreatePatientDrawer);
    document.getElementById('chkIncludeInactivePatients')?.addEventListener('change', (e) => {
        state.includeInactive = e.target.checked;
        loadPatients();
    });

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
            return;
        }
        const deactBtn = e.target.closest('[data-pat-deactivate]');
        if (deactBtn) {
            const p = state.patients.find((x) => Number(x.id) === Number(deactBtn.dataset.patDeactivate));
            if (p) handleDeactivatePatient(p);
        }
    });

    await loadPatients();
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReceptionPatientsPage);
}
