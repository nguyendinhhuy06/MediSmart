/**
 * MediSmart - Admin Users & Roles Management (ES Module)
 * Quản lý tài khoản, phân quyền, khóa/mở khóa, đặt lại mật khẩu tạm 1 lần và xóa có điều kiện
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

const ROLE_OPTIONS = [
    { value: 'admin', label: 'Quản trị viên' },
    { value: 'doctor', label: 'Bác sĩ' },
    { value: 'receptionist', label: 'Lễ tân / Thu ngân' },
    { value: 'pharmacist', label: 'Dược sĩ' }
];

const FILTER_ROLE_OPTIONS = [
    ...ROLE_OPTIONS,
    { value: 'patient', label: 'Bệnh nhân' }
];

const ROLE_LABELS = Object.fromEntries(FILTER_ROLE_OPTIONS.map(r => [r.value, r.label]));

const USER_STATUS_MAP = {
    active: { label: 'Hoạt động', variant: 'success' },
    locked: { label: 'Đã khóa', variant: 'danger' }
};

const state = {
    users: [],
    table: null
};

/** Khởi tạo trang Quản lý Tài khoản & Vai trò cho Admin (DataTable + ma trận phân quyền). */
export async function initUsersPage() {
    if (!(await initAdminShell({ activePage: 'users' }))) return;

    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Tài khoản &amp; Vai trò</h2>
                <p class="admin-section-desc">Quản lý tài khoản người dùng, phân quyền vai trò, khóa tài khoản và cấp mật khẩu tạm một lần.</p>
            </div>
            <button type="button" class="btn btn-primary" id="btnAddUser">+ Tạo tài khoản</button>
        </div>
        <div id="usersTableContainer"></div>
        <section class="admin-datatable" style="margin-top: var(--space-6); padding: var(--space-5);" aria-labelledby="roleMatrixTitle">
            <h3 id="roleMatrixTitle" style="font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-1);">
                Ma trận Vai trò &amp; Quyền hạn (Chỉ đọc – v1.2)
            </h3>
            <p style="font-size: var(--font-size-xs); color: var(--text-muted); margin-bottom: var(--space-4);">
                Phân tách rõ quyền vận hành và quản trị: Quản trị viên cấu hình hệ thống &amp; danh mục, không xem nội dung bệnh án.
            </p>
            <div class="admin-table-desktop">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Nhóm chức năng</th>
                            <th>Quản trị viên</th>
                            <th>Bác sĩ</th>
                            <th>Lễ tân / Thu ngân</th>
                            <th>Dược sĩ</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr><td>Tổng quan &amp; Báo cáo vận hành</td><td>Xem</td><td>Cá nhân</td><td>Cá nhân</td><td>Cá nhân</td></tr>
                        <tr><td>Bác sĩ, Chuyên khoa, Bảng giá, Cấu hình</td><td>Toàn quyền</td><td>—</td><td>—</td><td>—</td></tr>
                        <tr><td>Tài khoản, Vai trò &amp; Nhật ký hệ thống</td><td>Toàn quyền</td><td>—</td><td>—</td><td>—</td></tr>
                        <tr><td>Tiếp nhận, Hàng đợi &amp; Lịch hẹn</td><td>—</td><td>Xem lịch</td><td>Toàn quyền</td><td>—</td></tr>
                        <tr><td>Khám bệnh, Hồ sơ bệnh án &amp; Kê đơn</td><td><strong>Không xem</strong></td><td>Toàn quyền</td><td>—</td><td>Xem đơn</td></tr>
                        <tr><td>Kho thuốc &amp; Cấp phát</td><td>—</td><td>—</td><td>—</td><td>Toàn quyền</td></tr>
                        <tr><td>Hóa đơn &amp; Thu phí</td><td>—</td><td>—</td><td>Toàn quyền</td><td>—</td></tr>
                    </tbody>
                </table>
            </div>
            <div class="admin-table-mobile">
                <div class="admin-mobile-card">
                    <div class="admin-mobile-card__row"><span class="admin-mobile-card__label">Quản trị viên</span><span class="admin-mobile-card__value">Danh mục, bảng giá, tài khoản, cấu hình, nhật ký (Không xem bệnh án)</span></div>
                    <div class="admin-mobile-card__row"><span class="admin-mobile-card__label">Bác sĩ</span><span class="admin-mobile-card__value">Khám bệnh, hồ sơ bệnh án, kê đơn</span></div>
                    <div class="admin-mobile-card__row"><span class="admin-mobile-card__label">Lễ tân / Thu ngân</span><span class="admin-mobile-card__value">Tiếp nhận, hàng đợi, lịch hẹn, hóa đơn &amp; thu phí</span></div>
                    <div class="admin-mobile-card__row"><span class="admin-mobile-card__label">Dược sĩ</span><span class="admin-mobile-card__value">Xem đơn thuốc, kho thuốc, cấp phát</span></div>
                </div>
            </div>
        </section>
    `;

    state.table = new DataTable({
        container: '#usersTableContainer',
        searchPlaceholder: 'Tìm theo họ tên, email, SĐT...',
        statusOptions: [
            { value: 'active', label: 'Hoạt động' },
            { value: 'locked', label: 'Đã khóa' }
        ],
        filters: [
            {
                key: 'role',
                label: 'Vai trò',
                options: FILTER_ROLE_OPTIONS
            }
        ],
        emptyTitle: 'Không có tài khoản phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc hoặc tạo tài khoản mới.',
        onRetry: loadUsers,
        columns: [
            {
                key: 'fullName',
                label: 'Tài khoản',
                sortable: true,
                render: (val, row) => `
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(val || '—')}</div>
                        <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(row.username ? `@${row.username}` : '')}${row.username && row.email ? ' • ' : ''}${escapeHtml(row.email || (row.username ? '' : '—'))}</div>
                    </div>
                `
            },
            {
                key: 'phone',
                label: 'Số điện thoại',
                render: (val) => escapeHtml(val || '—')
            },
            {
                key: 'role',
                label: 'Vai trò',
                sortable: true,
                render: (val) => `<span class="badge badge-primary">${escapeHtml(ROLE_LABELS[val] || val || '—')}</span>`
            },
            {
                key: 'status',
                label: 'Trạng thái',
                sortable: true,
                render: (val) => renderStatusBadge(val || 'active', { customMap: USER_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_val, row) => `
                    <div class="admin-row-actions">
                        <button type="button" class="btn btn-outline btn-sm" data-edit-user="${row.id}">Sửa</button>
                        <button
                            type="button"
                            class="btn btn-outline btn-sm"
                            data-more-user="${row.id}"
                            aria-haspopup="menu"
                            aria-expanded="false"
                            aria-label="Thao tác khác cho ${escapeHtml(row.fullName || 'tài khoản')}"
                        >⋯</button>
                    </div>
                `
            }
        ]
    });

    document.getElementById('btnAddUser')?.addEventListener('click', () => openUserDrawer(null));
    document.getElementById('usersTableContainer')?.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-user]');
        if (editBtn) {
            closeMoreMenu();
            const u = state.users.find(x => Number(x.id) === Number(editBtn.dataset.editUser));
            if (u) openUserDrawer(u);
            return;
        }
        const moreBtn = e.target.closest('[data-more-user]');
        if (moreBtn) {
            e.stopPropagation();
            const u = state.users.find(x => Number(x.id) === Number(moreBtn.dataset.moreUser));
            if (u) toggleMoreMenu(moreBtn, u);
        }
    });

    await loadUsers();
}

let activeMoreMenu = null;
let activeMoreTrigger = null;

/** Đóng menu thao tác mở rộng (`⋯`) của dòng tài khoản và gỡ các listener liên quan. */
function closeMoreMenu() {
    if (activeMoreMenu) {
        activeMoreMenu.remove();
        activeMoreMenu = null;
    }
    if (activeMoreTrigger) {
        activeMoreTrigger.setAttribute('aria-expanded', 'false');
        activeMoreTrigger = null;
    }
    document.removeEventListener('click', onDocClickCloseMenu);
    document.removeEventListener('keydown', onKeyCloseMenu);
}

/** Đóng menu thao tác khi người dùng click ra ngoài vùng menu. */
function onDocClickCloseMenu(e) {
    if (activeMoreMenu && !activeMoreMenu.contains(e.target) && e.target !== activeMoreTrigger) {
        closeMoreMenu();
    }
}

/** Đóng menu thao tác khi nhấn Escape và trả focus về nút mở menu. */
function onKeyCloseMenu(e) {
    if (e.key === 'Escape') {
        const trigger = activeMoreTrigger;
        closeMoreMenu();
        trigger?.focus();
    }
}

/**
 * Mở menu ngữ cảnh chứa các thao tác: đổi vai trò, đặt lại mật khẩu, khóa/mở khóa và xóa tài khoản.
 * @param {HTMLElement} triggerBtn - Nút `⋯` được bấm.
 * @param {Object} user - Thông tin tài khoản của dòng tương ứng.
 */
function toggleMoreMenu(triggerBtn, user) {
    if (activeMoreTrigger === triggerBtn) {
        closeMoreMenu();
        return;
    }
    closeMoreMenu();

    const isLocked = user.status === 'locked';
    const canDelete = Boolean(user.canDelete);
    const deleteReason = user.deleteBlockedReason || 'Tài khoản đã có hoạt động, chỉ được khóa.';

    const menu = document.createElement('div');
    menu.className = 'admin-more-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
        <button type="button" class="admin-more-item" role="menuitem" data-menu-action="role">Đổi vai trò</button>
        <button type="button" class="admin-more-item" role="menuitem" data-menu-action="reset">Đặt lại mật khẩu</button>
        <button type="button" class="admin-more-item" role="menuitem" data-menu-action="lock">
            ${isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
        </button>
        <button
            type="button"
            class="admin-more-item admin-more-item--danger"
            role="menuitem"
            data-menu-action="delete"
            ${canDelete ? '' : `disabled aria-disabled="true" title="${escapeHtml(deleteReason)}"`}
        >
            <span>Xóa tài khoản</span>
            ${canDelete ? '' : `<span class="admin-more-item__reason">${escapeHtml(deleteReason)}</span>`}
        </button>
    `;

    document.body.appendChild(menu);
    const rect = triggerBtn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const top = Math.min(window.innerHeight - menuRect.height - 8, rect.bottom + 4);
    const left = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, rect.right - menuRect.width));
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${left}px`;

    triggerBtn.setAttribute('aria-expanded', 'true');
    activeMoreMenu = menu;
    activeMoreTrigger = triggerBtn;

    menu.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-menu-action]');
        if (!btn || btn.disabled) return;
        const action = btn.dataset.menuAction;
        closeMoreMenu();
        if (action === 'role') openRoleChangeDrawer(user);
        else if (action === 'reset') handleResetPassword(user);
        else if (action === 'lock') handleToggleLock(user);
        else if (action === 'delete') handleDeleteUser(user);
    });

    setTimeout(() => {
        document.addEventListener('click', onDocClickCloseMenu);
        document.addEventListener('keydown', onKeyCloseMenu);
    }, 0);
}

/** Gọi GET /api/users để tải danh sách tài khoản vào DataTable. */
async function loadUsers() {
    state.table?.setLoading(true);
    try {
        const res = await api.get('/users');
        state.users = (res?.data || []).map(u => ({
            ...u,
            status: u.isActive ? 'active' : 'locked'
        }));
        state.table?.setData(state.users);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách tài khoản.');
    }
}

/**
 * Hiển thị modal mật khẩu tạm thời chỉ xem một lần sau khi tạo tài khoản hoặc đặt lại mật khẩu.
 * @param {Object} user - Thông tin người dùng.
 * @param {string} tempPassword - Mật khẩu tạm hệ thống vừa sinh.
 * @param {string} [title='Mật khẩu tạm thời'] - Tiêu đề modal.
 */
function showOneTimePasswordModal(user, tempPassword, title = 'Mật khẩu tạm thời') {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop modal-backdrop--confirm show';

    const modal = document.createElement('div');
    modal.className = 'modal modal-sm modal--confirm show';
    modal.setAttribute('role', 'alertdialog');
    modal.setAttribute('aria-modal', 'true');

    modal.innerHTML = `
        <div class="modal-header">
            <h3 class="modal-title">${escapeHtml(title)}</h3>
            <button type="button" class="modal-close" id="otpCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="modal-body">
            <p style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-bottom: var(--space-3);">
                Tài khoản: <strong>${escapeHtml(user.fullName || '')}</strong> (${escapeHtml(user.username || user.email || '')})
            </p>
            <div style="padding: var(--space-3); background: var(--warning-light); border: 1px solid var(--warning); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: var(--text-primary); margin-bottom: var(--space-4);">
                Mật khẩu tạm chỉ hiển thị <strong>duy nhất một lần</strong> và không được lưu lại. Vui lòng sao chép và gửi cho người dùng ngay.
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="text" class="form-input" id="otpValueInput" value="${escapeHtml(tempPassword)}" readonly style="font-family: monospace; font-weight: 700; letter-spacing: 0.05em;">
                <button type="button" class="btn btn-outline btn-sm" id="otpCopyBtn">Sao chép</button>
            </div>
        </div>
        <div class="modal-footer">
            <button type="button" class="btn btn-primary" id="otpDoneBtn">Tôi đã lưu mật khẩu</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const close = () => {
        document.removeEventListener('keydown', onKeyDown, true);
        backdrop.remove();
        modal.remove();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    };
    document.addEventListener('keydown', onKeyDown, true);

    modal.querySelector('#otpCopyBtn')?.addEventListener('click', async () => {
        try {
            await navigator.clipboard?.writeText(tempPassword);
            Toast.success('Đã sao chép mật khẩu tạm.');
        } catch (e) {
            modal.querySelector('#otpValueInput')?.select();
            Toast.info('Vui lòng nhấn Ctrl+C để sao chép.');
        }
    });
    modal.querySelector('#otpCloseBtn')?.addEventListener('click', close);
    modal.querySelector('#otpDoneBtn')?.addEventListener('click', close);
}

/**
 * Mở drawer tạo tài khoản nhân viên mới (POST /users) hoặc cập nhật thông tin tài khoản (PATCH /users/:id).
 * @param {Object|null} user - Tài khoản cần sửa, null nếu tạo mới.
 */
function openUserDrawer(user) {
    const isEdit = Boolean(user);
    const fields = [
        ...(!isEdit
            ? [{
                name: 'username',
                label: 'Tên đăng nhập (Username)',
                type: 'text',
                required: true,
                minLength: 3,
                maxLength: 30,
                placeholder: 'VD: bs.nguyenvana',
                validate: (val) => (/^[a-zA-Z0-9._-]{3,30}$/.test(String(val || '').trim())
                    ? null
                    : 'Username chỉ gồm chữ, số, dấu chấm, gạch ngang/dưới (3-30 ký tự).')
            }]
            : []),
        { name: 'fullName', label: 'Họ và tên', type: 'text', required: true, minLength: 2, placeholder: 'VD: Nguyễn Văn A' },
        { name: 'email', label: 'Email', type: 'email', required: false, placeholder: 'ten@medismart.vn' },
        { name: 'phone', label: 'Số điện thoại', type: 'tel', inputMode: 'tel', placeholder: '09xxxxxxxx' },
        ...(!isEdit
            ? [{ name: 'role', label: 'Vai trò', type: 'select', required: true, options: ROLE_OPTIONS }]
            : [])
    ];

    openFormDrawer({
        title: isEdit ? 'Cập nhật tài khoản' : 'Tạo tài khoản mới',
        subtitle: isEdit ? 'Để thay đổi vai trò, sử dụng nút "Đổi vai trò" ngoài bảng.' : 'Hệ thống sẽ sinh mật khẩu tạm hiển thị một lần sau khi tạo.',
        submitText: isEdit ? 'Lưu thay đổi' : 'Tạo tài khoản',
        initialValues: isEdit
            ? { fullName: user.fullName || '', email: user.email || '', phone: user.phone || '' }
            : { username: '', fullName: '', email: '', phone: '', role: 'receptionist' },
        fields,
        onSubmit: async (values) => {
            if (isEdit) {
                await api.patch(`/users/${user.id}`, {
                    fullName: values.fullName,
                    email: values.email || null,
                    phone: values.phone || null
                });
                Toast.success('Đã cập nhật thông tin tài khoản.');
                await loadUsers();
            } else {
                const res = await api.post('/users', {
                    username: values.username.trim(),
                    fullName: values.fullName.trim(),
                    email: values.email?.trim() || null,
                    phone: values.phone?.trim() || null,
                    role: values.role
                });
                Toast.success('Đã tạo tài khoản mới.');
                await loadUsers();
                if (res?.tempPassword) {
                    showOneTimePasswordModal(res.data, res.tempPassword, 'Mật khẩu tạm cho tài khoản mới');
                }
            }
        }
    });
}

/**
 * Mở drawer đổi vai trò tài khoản (yêu cầu nhập lý do và xác nhận hai bước trước khi PATCH /users/:id).
 * @param {Object} user - Tài khoản cần đổi vai trò.
 */
function openRoleChangeDrawer(user) {
    openFormDrawer({
        title: `Đổi vai trò: ${user.fullName}`,
        subtitle: `Vai trò hiện tại: ${ROLE_LABELS[user.role] || user.role}. Thao tác này yêu cầu lý do và được ghi nhật ký.`,
        submitText: 'Tiếp tục đổi vai trò',
        initialValues: { role: user.role },
        fields: [
            {
                name: 'role',
                label: 'Vai trò mới',
                type: 'select',
                required: true,
                options: ROLE_OPTIONS,
                validate: (val) => (val === user.role ? 'Vui lòng chọn vai trò khác với hiện tại.' : null)
            }
        ],
        onSubmit: async (values) => {
            const reason = await promptReason({
                title: 'Nhập lý do đổi vai trò',
                message: `Đổi vai trò của "${user.fullName}" từ ${ROLE_LABELS[user.role] || user.role} sang ${ROLE_LABELS[values.role] || values.role}.`,
                placeholder: 'VD: Điều chuyển vị trí công tác...',
                confirmText: 'Tiếp tục',
                type: 'warning'
            });
            if (!reason) {
                throw new Error('Đã hủy đổi vai trò.');
            }

            const ok = await confirmDialog({
                title: 'Xác nhận đổi vai trò',
                message: `Áp dụng vai trò mới "${ROLE_LABELS[values.role] || values.role}" cho tài khoản "${user.fullName}"?`,
                confirmText: 'Xác nhận',
                cancelText: 'Hủy',
                type: 'warning'
            });
            if (!ok) {
                throw new Error('Đã hủy xác nhận đổi vai trò.');
            }

            await api.patch(`/users/${user.id}`, { role: values.role, reason });
            Toast.success('Đã cập nhật vai trò người dùng.');
            await loadUsers();
        }
    });
}

/**
 * Khóa hoặc mở khóa tài khoản người dùng; nếu khóa tài khoản bác sĩ đang có lịch hẹn thì cảnh báo và đánh dấu cần đổi giờ.
 * @param {Object} user - Tài khoản cần khóa/mở khóa.
 */
async function handleToggleLock(user) {
    const isLocked = user.status === 'locked';
    if (!isLocked) {
        const reason = await promptReason({
            title: `Khóa tài khoản "${user.fullName}"`,
            message: 'Người dùng sẽ không thể đăng nhập sau khi bị khóa. Dữ liệu lịch sử vẫn giữ nguyên tên kèm nhãn "(đã khóa)".',
            placeholder: 'VD: Nhân sự nghỉ việc...',
            confirmText: 'Tiếp tục khóa',
            type: 'danger'
        });
        if (!reason) return;

        let affectedAppts = [];
        const linkedDocId = user.linkedDoctorId ? Number(user.linkedDoctorId) : null;
        if (user.role === 'doctor' && linkedDocId) {
            try {
                const affRes = await api.get(`/doctors/${linkedDocId}/affected-appointments`);
                affectedAppts = affRes?.data || [];
            } catch (e) {}
        }

        const warningExtra = affectedAppts.length > 0
            ? ` Bác sĩ này còn ${affectedAppts.length} lịch hẹn đang chờ/đã xác nhận (hệ thống KHÔNG tự hủy).`
            : '';

        const ok = await confirmDialog({
            title: 'Xác nhận khóa tài khoản',
            message: `Bạn chắc chắn muốn khóa tài khoản "${user.fullName}"?${warningExtra}`,
            confirmText: affectedAppts.length > 0 ? 'Khóa & Đánh dấu cần đổi giờ' : 'Khóa tài khoản',
            cancelText: 'Hủy',
            type: 'danger'
        });
        if (!ok) return;

        try {
            await api.patch(`/users/${user.id}/status`, { isActive: false, reason });
            if (affectedAppts.length > 0 && linkedDocId) {
                await api.post(`/doctors/${linkedDocId}/notify-reschedule`, {
                    appointmentIds: affectedAppts.map(a => a.id),
                    reason: `Tài khoản bác sĩ tạm khóa: ${reason}`
                });
                Toast.success(`Đã khóa tài khoản và đánh dấu cần đổi giờ cho ${affectedAppts.length} lịch hẹn.`);
            } else {
                Toast.success(`Đã khóa tài khoản "${user.fullName}".`);
            }
            await loadUsers();
        } catch (err) {
            Toast.error(err?.message || 'Không thể khóa tài khoản.');
        }
        return;
    }

    const ok = await confirmDialog({
        title: `Mở khóa "${user.fullName}"`,
        message: 'Tài khoản sẽ có thể đăng nhập trở lại.',
        confirmText: 'Mở khóa',
        cancelText: 'Hủy',
        type: 'primary'
    });
    if (!ok) return;

    try {
        await api.patch(`/users/${user.id}/status`, { isActive: true, reason: 'Mở khóa tài khoản' });
        Toast.success(`Đã mở khóa tài khoản "${user.fullName}".`);
        await loadUsers();
    } catch (err) {
        Toast.error(err?.message || 'Không thể mở khóa tài khoản.');
    }
}

/**
 * Đặt lại mật khẩu cho tài khoản (POST /users/:id/reset-password) và hiển thị mật khẩu tạm một lần.
 * @param {Object} user - Tài khoản cần đặt lại mật khẩu.
 */
async function handleResetPassword(user) {
    const ok = await confirmDialog({
        title: `Đặt lại mật khẩu cho "${user.fullName}"`,
        message: 'Hệ thống sẽ tạo mật khẩu tạm mới và hiển thị một lần.',
        confirmText: 'Đặt lại mật khẩu',
        cancelText: 'Hủy',
        type: 'warning'
    });
    if (!ok) return;

    try {
        const res = await api.post(`/users/${user.id}/reset-password`, {});
        Toast.success('Đã tạo mật khẩu tạm mới.');
        if (res?.tempPassword) {
            showOneTimePasswordModal(user, res.tempPassword, 'Mật khẩu tạm sau khi đặt lại');
        }
    } catch (err) {
        Toast.error(err?.message || 'Không thể đặt lại mật khẩu.');
    }
}

/**
 * Xóa tài khoản chưa phát sinh dữ liệu hoạt động (DELETE /users/:id).
 * @param {Object} user - Tài khoản cần xóa.
 */
async function handleDeleteUser(user) {
    if (!user.canDelete) {
        Toast.warning(user.deleteBlockedReason || 'Tài khoản đã có hoạt động, chỉ được khóa.');
        return;
    }
    const ok = await confirmDialog({
        title: `Xóa tài khoản "${user.fullName}"`,
        message: 'Tài khoản này chưa phát sinh hoạt động nào nên có thể xóa. Thao tác không thể hoàn tác.',
        confirmText: 'Xóa tài khoản',
        cancelText: 'Hủy',
        type: 'danger'
    });
    if (!ok) return;

    try {
        await api.delete(`/users/${user.id}`);
        Toast.success(`Đã xóa tài khoản "${user.fullName}".`);
        await loadUsers();
    } catch (err) {
        Toast.error(err?.message || 'Không thể xóa tài khoản.');
    }
}

initUsersPage();
