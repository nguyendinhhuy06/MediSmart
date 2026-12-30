/**
 * MediSmart - Admin Specialties Management (ES Module)
 * Quản lý danh sách chuyên khoa, gán dịch vụ khám mặc định, bật/tắt hoạt động
 */

import { api } from '../api.js';
import { initAdminShell } from './admin-shell.js';
import { DataTable } from '../components/data-table.js';
import { openFormDrawer } from '../components/form-drawer.js';
import { promptReason } from '../components/reason-dialog.js';
import { confirmDialog } from '../components/modal.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';

const state = {
    specialties: [],
    table: null
};

/** Khởi tạo trang Quản lý Chuyên khoa cho Admin (DataTable + nút thêm/sửa/ngừng chuyên khoa). */
export async function initSpecialtiesPage() {
    if (!(await initAdminShell({ activePage: 'specialties' }))) return;

    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Danh sách chuyên khoa</h2>
                <p class="admin-section-desc">Quản lý chuyên khoa, mô tả phạm vi khám và trạng thái hiển thị trên cổng đặt lịch.</p>
            </div>
            <button type="button" class="btn btn-primary" id="btnAddSpecialty">+ Thêm chuyên khoa</button>
        </div>
        <div id="specialtiesTableContainer"></div>
    `;

    state.table = new DataTable({
        container: '#specialtiesTableContainer',
        searchPlaceholder: 'Tìm theo tên chuyên khoa, mô tả...',
        statusOptions: [
            { value: 'active', label: 'Hoạt động' },
            { value: 'inactive', label: 'Ngừng hoạt động' }
        ],
        emptyTitle: 'Chưa có chuyên khoa nào',
        emptyDescription: 'Nhấn "Thêm chuyên khoa" để tạo chuyên khoa mới.',
        onRetry: loadData,
        columns: [
            {
                key: 'name',
                label: 'Chuyên khoa',
                sortable: true,
                render: (val, row) => `
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(val)}</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(row.description || '—')}</div>
                    </div>
                `
            },
            {
                key: 'activeDoctorCount',
                label: 'Bác sĩ hoạt động',
                sortable: true,
                align: 'center',
                render: (val, row) => `<span><strong>${Number(val || 0)}</strong> / ${Number(row.doctorCount || 0)}</span>`
            },
            {
                key: 'status',
                label: 'Trạng thái',
                sortable: true,
                render: (val) => renderStatusBadge(val || 'active')
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_val, row) => {
                    const isActive = (row.status || 'active') === 'active';
                    return `
                        <div class="admin-row-actions">
                            <button type="button" class="btn btn-secondary btn-sm" data-edit-spec="${row.id}">Sửa</button>
                            <button type="button" class="btn ${isActive ? 'btn-outline' : 'btn-primary'} btn-sm" data-toggle-spec="${row.id}">
                                ${isActive ? 'Ngừng' : 'Kích hoạt'}
                            </button>
                        </div>
                    `;
                }
            }
        ]
    });

    document.getElementById('btnAddSpecialty')?.addEventListener('click', () => openSpecialtyDrawer(null));
    document.getElementById('specialtiesTableContainer')?.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-spec]');
        if (editBtn) {
            const spec = state.specialties.find(s => Number(s.id) === Number(editBtn.dataset.editSpec));
            if (spec) openSpecialtyDrawer(spec);
            return;
        }
        const toggleBtn = e.target.closest('[data-toggle-spec]');
        if (toggleBtn) {
            const spec = state.specialties.find(s => Number(s.id) === Number(toggleBtn.dataset.toggleSpec));
            if (spec) handleToggleSpecialty(spec);
        }
    });

    await loadData();
}

/** Gọi GET /api/specialties?includeInactive=1 để tải danh sách chuyên khoa. */
async function loadData() {
    state.table.setLoading(true);
    try {
        const specRes = await api.get('/specialties?includeInactive=1');
        state.specialties = (specRes?.data || []).map(s => ({
            ...s,
            status: s.isActive ? 'active' : 'inactive'
        }));
        state.table.setData(state.specialties);
    } catch (err) {
        state.table.setError(err?.message || 'Không thể tải danh sách chuyên khoa.');
    }
}

/**
 * Mở drawer thêm mới hoặc chỉnh sửa thông tin chuyên khoa.
 * @param {Object|null} spec - Đối tượng chuyên khoa khi sửa, null khi tạo mới.
 */
function openSpecialtyDrawer(spec) {
    const isEdit = Boolean(spec);

    openFormDrawer({
        title: isEdit ? 'Chỉnh sửa chuyên khoa' : 'Thêm chuyên khoa mới',
        subtitle: isEdit ? spec.name : 'Thông tin hiển thị ở bước chọn chuyên khoa khi đặt lịch.',
        submitText: isEdit ? 'Lưu thay đổi' : 'Tạo chuyên khoa',
        initialValues: isEdit
            ? {
                name: spec.name || '',
                description: spec.description || ''
            }
            : {
                name: '',
                description: ''
            },
        fields: [
            {
                name: 'name',
                label: 'Tên chuyên khoa',
                type: 'text',
                required: true,
                minLength: 2,
                maxLength: 100,
                placeholder: 'VD: Nội tổng quát'
            },
            {
                name: 'description',
                label: 'Mô tả ngắn',
                type: 'textarea',
                rows: 3,
                maxLength: 255,
                placeholder: 'Mô tả phạm vi khám bệnh của chuyên khoa...'
            }
        ],
        onSubmit: async (values) => {
            if (isEdit) {
                await api.patch(`/specialties/${spec.id}`, {
                    name: values.name.trim(),
                    description: values.description?.trim() || null
                });
                Toast.success('Đã cập nhật chuyên khoa.');
            } else {
                await api.post('/specialties', {
                    name: values.name.trim(),
                    description: values.description?.trim() || null
                });
                Toast.success('Đã thêm chuyên khoa mới.');
            }
            await loadData();
        }
    });
}

/**
 * Ngừng hoạt động hoặc kích hoạt lại chuyên khoa (chặn ngừng nếu vẫn còn bác sĩ đang hoạt động thuộc khoa).
 * @param {Object} spec - Chuyên khoa cần đổi trạng thái.
 */
async function handleToggleSpecialty(spec) {
    const isActive = Boolean(spec.isActive);
    if (isActive) {
        if (Number(spec.activeDoctorCount || 0) > 0) {
            Toast.error(`Không thể ngừng chuyên khoa "${spec.name}" vì vẫn còn ${spec.activeDoctorCount} bác sĩ đang hoạt động thuộc khoa này.`);
            return;
        }
        const reason = await promptReason({
            title: `Ngừng chuyên khoa "${spec.name}"`,
            message: 'Chuyên khoa sẽ không còn hiển thị ở bước 1 trên cổng đặt lịch bệnh nhân. Vui lòng nhập lý do.',
            placeholder: 'VD: Tạm ngưng tiếp nhận khám chuyên khoa...',
            confirmText: 'Xác nhận ngừng',
            type: 'danger'
        });
        if (!reason) return;

        try {
            await api.patch(`/specialties/${spec.id}`, { isActive: false, reason });
            Toast.success(`Đã ngừng chuyên khoa "${spec.name}".`);
            await loadData();
        } catch (err) {
            Toast.error(err?.message || 'Không thể ngừng chuyên khoa.');
        }
        return;
    }

    const ok = await confirmDialog({
        title: `Kích hoạt lại "${spec.name}"`,
        message: 'Chuyên khoa sẽ hiển thị lại cho bệnh nhân đặt lịch.',
        confirmText: 'Kích hoạt',
        type: 'primary'
    });
    if (!ok) return;

    try {
        await api.patch(`/specialties/${spec.id}`, { isActive: true, reason: 'Kích hoạt lại chuyên khoa' });
        Toast.success(`Đã kích hoạt chuyên khoa "${spec.name}".`);
        await loadData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể kích hoạt chuyên khoa.');
    }
}

initSpecialtiesPage();
