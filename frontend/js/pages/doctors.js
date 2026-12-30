/**
 * MediSmart - Admin Doctors & Schedule Management (ES Module)
 * Quản lý bác sĩ, ca làm việc theo thứ, ngày nghỉ phép, thời lượng lượt khám & lịch hẹn bị ảnh hưởng
 */

import { api } from '../api.js';
import { initAdminShell } from './admin-shell.js';
import { DataTable } from '../components/data-table.js';
import { openFormDrawer } from '../components/form-drawer.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const DOCTOR_STATUS_MAP = {
    active: { label: 'Hoạt động', variant: 'success' },
    inactive: { label: 'Ngừng hoạt động', variant: 'neutral' }
};

// Chuẩn ISO-8601 khớp với cột doctor_schedules.weekday (1=Thứ 2 .. 7=Chủ nhật)
const WEEKDAYS = [
    { key: 1, label: 'Thứ 2' },
    { key: 2, label: 'Thứ 3' },
    { key: 3, label: 'Thứ 4' },
    { key: 4, label: 'Thứ 5' },
    { key: 5, label: 'Thứ 6' },
    { key: 6, label: 'Thứ 7' },
    { key: 7, label: 'Chủ nhật' }
];

const MORNING_SHIFT = { startTime: '08:00', endTime: '12:00' };
const AFTERNOON_SHIFT = { startTime: '13:30', endTime: '17:30' };

const state = {
    doctors: [],
    specialties: [],
    doctorUsers: [],
    table: null
};

/**
 * Lấy 2 chữ cái viết tắt tên bác sĩ (bỏ qua học hàm/học vị) để hiển thị avatar
 */
function getDoctorInitials(name = '') {
    const cleaned = String(name)
        .replace(/^(PGS\.TS|TS\.BS|ThS\.BS|BS\.CKII|BS\.CKI|BS\.)\s*/i, '')
        .trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return (cleaned.slice(0, 2) || 'BS').toUpperCase();
}

/**
 * Lấy ngày hiện tại YYYY-MM-DD theo múi giờ Việt Nam
 */
function getTodayIso() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

/**
 * Chuẩn hóa bản ghi bác sĩ từ Backend thành cấu trúc hiển thị cho bảng DataTable
 */
function mapDoctorRow(d) {
    return {
        ...d,
        name: d.displayName || d.fullName || d.name || '',
        specialty: d.specialtyName || '',
        code: d.licenseNo || `BS-${d.id}`,
        degree: d.title || '',
        status: d.isActive ? 'active' : 'inactive'
    };
}

/**
 * Khởi tạo trang Quản lý Bác sĩ & Lịch làm việc: kiểm tra quyền admin, dựng bảng và tải dữ liệu
 */
export async function initDoctorsPage() {
    if (!(await initAdminShell({ activePage: 'doctors' }))) return;

    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Bác sĩ &amp; Lịch làm việc</h2>
                <p class="admin-section-desc">Quản lý hồ sơ bác sĩ, ca làm việc theo tuần, ngày nghỉ và thời lượng mỗi lượt khám.</p>
            </div>
            <button type="button" class="btn btn-primary" id="btnAddDoctor">+ Thêm bác sĩ</button>
        </div>
        <div id="doctorsTableContainer"></div>
    `;

    await loadInitialRefs();

    state.table = new DataTable({
        container: '#doctorsTableContainer',
        searchPlaceholder: 'Tìm theo tên, số CCHN, chuyên khoa...',
        statusOptions: [
            { value: 'active', label: 'Hoạt động' },
            { value: 'inactive', label: 'Ngừng hoạt động' }
        ],
        filters: [
            {
                key: 'specialtyId',
                label: 'Chuyên khoa',
                options: state.specialties.map(s => ({ value: String(s.id), label: s.name }))
            }
        ],
        emptyTitle: 'Chưa có bác sĩ phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc hoặc thêm bác sĩ mới.',
        onRetry: loadDoctors,
        columns: [
            {
                key: 'name',
                label: 'Bác sĩ',
                sortable: true,
                render: (_val, row) => `
                    <div class="admin-doc-cell">
                        <span class="admin-doc-avatar" aria-hidden="true">${escapeHtml(getDoctorInitials(row.name))}</span>
                        <div>
                            <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(row.name)}</div>
                            <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(row.code || '')}${row.degree ? ` • ${escapeHtml(row.degree)}` : ''}</div>
                        </div>
                    </div>
                `
            },
            {
                key: 'specialty',
                label: 'Chuyên khoa',
                sortable: true,
                render: (val) => escapeHtml(val || '—')
            },
            {
                key: 'defaultSlotMinutes',
                label: 'Thời lượng / lượt',
                sortable: true,
                align: 'center',
                render: (val) => `${Number(val || 20)} phút`
            },
            {
                key: 'phone',
                label: 'Liên hệ',
                render: (val, row) => `
                    <div>
                        <div>${escapeHtml(val || '—')}</div>
                        <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(row.email || '')}</div>
                    </div>
                `
            },
            {
                key: 'status',
                label: 'Trạng thái',
                sortable: true,
                render: (val) => renderStatusBadge(val || 'active', { customMap: DOCTOR_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_val, row) => `
                    <div class="admin-row-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-doc="${row.id}">Sửa</button>
                        <button type="button" class="btn btn-primary btn-sm" data-schedule-doc="${row.id}">Lịch làm việc</button>
                    </div>
                `
            }
        ]
    });

    document.getElementById('btnAddDoctor')?.addEventListener('click', () => openDoctorFormDrawer(null));
    document.getElementById('doctorsTableContainer')?.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-doc]');
        if (editBtn) {
            const doc = state.doctors.find(d => Number(d.id) === Number(editBtn.dataset.editDoc));
            if (doc) openDoctorFormDrawer(doc);
            return;
        }
        const schedBtn = e.target.closest('[data-schedule-doc]');
        if (schedBtn) {
            const doc = state.doctors.find(d => Number(d.id) === Number(schedBtn.dataset.scheduleDoc));
            if (doc) openDoctorDetailModal(doc, 'schedule');
        }
    });

    await loadDoctors();
}

/**
 * Tải danh sách chuyên khoa và danh sách tài khoản bác sĩ làm dữ liệu tham chiếu cho bộ lọc & form
 */
async function loadInitialRefs() {
    try {
        const [specRes, usersRes] = await Promise.all([
            api.get('/specialties?includeInactive=1'),
            api.get('/users?role=doctor')
        ]);
        state.specialties = specRes?.data || [];
        state.doctorUsers = usersRes?.data || [];
    } catch (e) {
        state.specialties = [];
        state.doctorUsers = [];
    }
}

/**
 * Gọi API GET /api/doctors?includeInactive=1 để nạp toàn bộ danh sách bác sĩ vào bảng
 */
async function loadDoctors() {
    state.table?.setLoading(true);
    try {
        const [docRes, usersRes] = await Promise.all([
            api.get('/doctors?includeInactive=1'),
            api.get('/users?role=doctor').catch(() => ({ data: state.doctorUsers }))
        ]);
        state.doctorUsers = usersRes?.data || state.doctorUsers;
        state.doctors = (docRes?.data || []).map(mapDoctorRow);
        state.table?.setData(state.doctors);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách bác sĩ.');
    }
}

/**
 * Mở FormDrawer thêm mới hồ sơ bác sĩ hoặc cập nhật thông tin bác sĩ hiện có
 */
function openDoctorFormDrawer(doc) {
    const isEdit = Boolean(doc);
    const specOptions = state.specialties.map(s => ({ value: String(s.id), label: s.name }));

    const availableDoctorUsers = state.doctorUsers.filter(
        u => !u.linkedDoctorId || (isEdit && Number(u.id) === Number(doc.userId))
    );

    if (!isEdit && availableDoctorUsers.length === 0) {
        Toast.warning('Chưa có tài khoản vai trò Bác sĩ nào chưa gắn hồ sơ. Vui lòng tạo tài khoản Bác sĩ ở mục Tài khoản & Vai trò trước.');
        return;
    }

    const userOptions = availableDoctorUsers.map(u => ({
        value: String(u.id),
        label: `${u.fullName} (@${u.username})`
    }));

    const fields = isEdit
        ? [
            { name: 'fullName', label: 'Họ và tên', type: 'text', required: true, minLength: 2, placeholder: 'VD: Nguyễn Văn Minh' },
            { name: 'title', label: 'Học hàm / Học vị', type: 'text', maxLength: 60, placeholder: 'VD: BS.CKI, ThS.BS' },
            { name: 'specialtyId', label: 'Chuyên khoa', type: 'select', required: true, options: specOptions },
            { name: 'licenseNo', label: 'Số chứng chỉ hành nghề', type: 'text', maxLength: 40, placeholder: 'VD: CCHN-001234' },
            { name: 'phone', label: 'Số điện thoại', type: 'tel', inputMode: 'tel', placeholder: '09xxxxxxxx' },
            { name: 'email', label: 'Email', type: 'email', placeholder: 'bacsi@medismart.vn' },
            {
                name: 'defaultSlotMinutes',
                label: 'Thời lượng khám mặc định',
                type: 'select',
                required: true,
                options: [15, 20, 30, 45, 60].map(m => ({ value: String(m), label: `${m} phút / lượt` }))
            },
            { name: 'bio', label: 'Giới thiệu chuyên môn', type: 'textarea', rows: 3, maxLength: 500 },
            {
                name: 'status',
                label: 'Trạng thái làm việc',
                type: 'select',
                required: true,
                options: [
                    { value: 'active', label: 'Hoạt động' },
                    { value: 'inactive', label: 'Ngừng hoạt động' }
                ]
            }
        ]
        : [
            { name: 'userId', label: 'Tài khoản bác sĩ', type: 'select', required: true, options: userOptions },
            { name: 'specialtyId', label: 'Chuyên khoa', type: 'select', required: true, options: specOptions },
            { name: 'title', label: 'Học hàm / Học vị', type: 'text', maxLength: 60, placeholder: 'VD: BS.CKI, ThS.BS' },
            { name: 'licenseNo', label: 'Số chứng chỉ hành nghề', type: 'text', maxLength: 40, placeholder: 'VD: CCHN-001234' },
            {
                name: 'defaultSlotMinutes',
                label: 'Thời lượng khám mặc định',
                type: 'select',
                required: true,
                options: [15, 20, 30, 45, 60].map(m => ({ value: String(m), label: `${m} phút / lượt` }))
            },
            { name: 'bio', label: 'Giới thiệu chuyên môn', type: 'textarea', rows: 3, maxLength: 500 }
        ];

    openFormDrawer({
        title: isEdit ? 'Cập nhật thông tin bác sĩ' : 'Thêm hồ sơ bác sĩ',
        subtitle: isEdit ? `${doc.code || ''} • ${doc.name}` : 'Gắn hồ sơ chuyên môn cho tài khoản bác sĩ.',
        submitText: isEdit ? 'Lưu thông tin' : 'Tạo hồ sơ bác sĩ',
        initialValues: isEdit
            ? {
                fullName: doc.fullName || '',
                title: doc.title || '',
                specialtyId: String(doc.specialtyId || ''),
                licenseNo: doc.licenseNo || '',
                phone: doc.phone || '',
                email: doc.email || '',
                defaultSlotMinutes: String(doc.defaultSlotMinutes || 20),
                bio: doc.bio || '',
                status: doc.status || 'active'
            }
            : {
                userId: String(availableDoctorUsers[0]?.id || ''),
                specialtyId: String(state.specialties[0]?.id || ''),
                title: '',
                licenseNo: '',
                defaultSlotMinutes: '20',
                bio: ''
            },
        fields,
        onSubmit: async (values) => {
            if (isEdit) {
                let auditReason = '';
                const nextActive = values.status === 'active';
                if (Boolean(doc.isActive) && !nextActive) {
                    const reason = await promptReason({
                        title: `Ngừng hoạt động bác sĩ "${doc.name}"`,
                        message: 'Bác sĩ sẽ không nhận lịch mới trên cổng đặt lịch. Vui lòng nhập lý do.',
                        confirmText: 'Xác nhận',
                        type: 'warning'
                    });
                    if (!reason) {
                        throw new Error('Đã hủy thao tác.');
                    }
                    auditReason = reason;
                }

                await api.patch(`/doctors/${doc.id}`, {
                    fullName: values.fullName.trim(),
                    title: values.title?.trim() || null,
                    specialtyId: Number(values.specialtyId),
                    licenseNo: values.licenseNo?.trim() || null,
                    phone: values.phone?.trim() || null,
                    email: values.email?.trim() || null,
                    defaultSlotMinutes: Number(values.defaultSlotMinutes) || 20,
                    bio: values.bio?.trim() || null,
                    isActive: nextActive
                });
                Toast.success('Đã cập nhật thông tin bác sĩ.');
                await loadDoctors();
                if (!nextActive) {
                    await checkAndShowAffectedModal(doc.id, auditReason || 'Bác sĩ ngừng hoạt động');
                }
            } else {
                await api.post('/doctors', {
                    userId: Number(values.userId),
                    specialtyId: Number(values.specialtyId),
                    title: values.title?.trim() || null,
                    licenseNo: values.licenseNo?.trim() || null,
                    defaultSlotMinutes: Number(values.defaultSlotMinutes) || 20,
                    bio: values.bio?.trim() || null,
                    isActive: true
                });
                Toast.success('Đã thêm hồ sơ bác sĩ mới.');
                await loadDoctors();
            }
        }
    });
}

/**
 * Kiểm tra các lịch hẹn bị ảnh hưởng khi bác sĩ ngừng hoạt động và mở modal thông báo nếu có
 */
async function checkAndShowAffectedModal(doctorId, reason) {
    try {
        const res = await api.get(`/doctors/${doctorId}/affected-appointments`);
        const affected = res?.data || [];
        if (affected.length > 0) {
            const doc = state.doctors.find(d => Number(d.id) === Number(doctorId)) || { id: doctorId, name: 'Bác sĩ' };
            openDoctorDetailModal(doc, 'schedule', affected, reason);
        }
    } catch (e) {}
}

/**
 * Chuyển danh sách ca làm việc theo thứ từ Backend thành bản đồ cờ sáng/chiều cho 7 ngày trong tuần
 */
function buildWeekdayFlagsFromSchedules(schedules = []) {
    const map = {};
    WEEKDAYS.forEach(wd => {
        map[wd.key] = { morning: false, afternoon: false };
    });
    for (const s of schedules) {
        if (!s.isActive) continue;
        const wd = Number(s.weekday);
        if (!map[wd]) continue;
        const startHour = Number(String(s.startTime || '08:00').split(':')[0]);
        if (startHour < 12) map[wd].morning = true;
        else map[wd].afternoon = true;
    }
    return map;
}

/**
 * Mở modal chi tiết bác sĩ gồm tab Thông tin chung và tab Lịch làm việc, xem trước slot, ngày nghỉ phép
 */
async function openDoctorDetailModal(doc, initialTab = 'schedule', preloadedAffected = null, defaultReason = '') {
    document.getElementById('doctorDetailModalBackdrop')?.remove();
    document.getElementById('doctorDetailModal')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'doctorDetailModalBackdrop';
    backdrop.className = 'modal-backdrop show';

    const modal = document.createElement('div');
    modal.id = 'doctorDetailModal';
    modal.className = 'modal modal-lg show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const todayIso = getTodayIso();

    modal.innerHTML = `
        <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 12px;">
                <span class="admin-doc-avatar">${escapeHtml(getDoctorInitials(doc.name))}</span>
                <div>
                    <h3 class="modal-title">${escapeHtml(doc.name)}</h3>
                    <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(doc.specialty || '')}${doc.code ? ` • ${escapeHtml(doc.code)}` : ''}</div>
                </div>
            </div>
            <button type="button" class="modal-close" id="docModalCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="modal-body" style="max-height: 75vh; overflow-y: auto;">
            <div class="admin-tabs" role="tablist">
                <button type="button" class="admin-tab-btn ${initialTab === 'info' ? 'is-active' : ''}" data-doc-tab="info" role="tab">Thông tin chung</button>
                <button type="button" class="admin-tab-btn ${initialTab === 'schedule' ? 'is-active' : ''}" data-doc-tab="schedule" role="tab">Lịch làm việc &amp; Ngày nghỉ</button>
            </div>

            <div id="docTabInfo" style="display: ${initialTab === 'info' ? 'block' : 'none'};">
                <div class="admin-schedule-grid-2">
                    <div><strong>Số CCHN / Mã:</strong> ${escapeHtml(doc.code || '—')}</div>
                    <div><strong>Học hàm / Học vị:</strong> ${escapeHtml(doc.title || '—')}</div>
                    <div><strong>Chuyên khoa:</strong> ${escapeHtml(doc.specialty || '—')}</div>
                    <div><strong>Thời lượng mặc định:</strong> ${Number(doc.defaultSlotMinutes || 20)} phút</div>
                    <div><strong>Email:</strong> ${escapeHtml(doc.email || '—')}</div>
                    <div><strong>Số điện thoại:</strong> ${escapeHtml(doc.phone || '—')}</div>
                    <div><strong>Trạng thái:</strong> ${renderStatusBadge(doc.status || 'active', { customMap: DOCTOR_STATUS_MAP })}</div>
                    <div style="grid-column: 1 / -1;"><strong>Giới thiệu:</strong> ${escapeHtml(doc.bio || '—')}</div>
                </div>
            </div>

            <div id="docTabSchedule" style="display: ${initialTab === 'schedule' ? 'block' : 'none'};">
                <h4 style="font-size: 14px; margin-bottom: 8px;">1. Ca làm việc theo thứ trong tuần</h4>
                <table class="admin-weekday-table">
                    <thead>
                        <tr>
                            <th>Thứ</th>
                            <th>Ca sáng (${MORNING_SHIFT.startTime}–${MORNING_SHIFT.endTime})</th>
                            <th>Ca chiều (${AFTERNOON_SHIFT.startTime}–${AFTERNOON_SHIFT.endTime})</th>
                        </tr>
                    </thead>
                    <tbody id="docWeekdayTbody">
                        <tr><td colspan="3" style="color: var(--text-muted); font-size: 12px;">Đang tải lịch làm việc...</td></tr>
                    </tbody>
                </table>

                <div class="admin-schedule-grid-2">
                    <div class="form-group">
                        <label class="form-label" for="schedDuration">Thời lượng mỗi lượt khám</label>
                        <select id="schedDuration" class="form-select">
                            ${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${Number(doc.defaultSlotMinutes || 20) === m ? 'selected' : ''}>${m} phút / lượt</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div style="display: flex; justify-content: flex-end; margin-bottom: 16px;">
                    <button type="button" class="btn btn-primary btn-sm" id="btnSaveSchedule">Lưu ca làm việc &amp; thời lượng</button>
                </div>

                <div style="padding: 12px; border: 1px solid var(--border-light); border-radius: var(--radius-md); margin-bottom: 16px;">
                    <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;">
                        <label for="previewSlotDate" style="font-size: 13px; font-weight: 600;">Xem trước lưới khung giờ theo ngày:</label>
                        <input type="date" id="previewSlotDate" class="form-input" style="width: auto;" value="${todayIso}">
                    </div>
                    <div id="previewSlotOutput" class="admin-slot-preview-chips"></div>
                </div>

                <h4 style="font-size: 14px; margin-bottom: 8px;">2. Đăng ký ngày nghỉ / ngoại lệ</h4>
                <form id="leaveAddForm" class="admin-schedule-grid-2" style="align-items: end;">
                    <div class="form-group" style="margin-bottom: 0;">
                        <label class="form-label" for="leaveDate">Ngày nghỉ</label>
                        <input type="date" id="leaveDate" class="form-input" min="${todayIso}" value="${todayIso}" required>
                    </div>
                    <div class="form-group" style="margin-bottom: 0;">
                        <label class="form-label" for="leaveShift">Phạm vi nghỉ</label>
                        <select id="leaveShift" class="form-select">
                            <option value="full">Cả ngày</option>
                            <option value="morning">Ca sáng (${MORNING_SHIFT.startTime}–${MORNING_SHIFT.endTime})</option>
                            <option value="afternoon">Ca chiều (${AFTERNOON_SHIFT.startTime}–${AFTERNOON_SHIFT.endTime})</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin-bottom: 0; grid-column: 1 / -1;">
                        <label class="form-label" for="leaveReason">Lý do nghỉ phép</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" id="leaveReason" class="form-input" placeholder="VD: Tham dự hội nghị chuyên khoa..." required>
                            <button type="submit" class="btn btn-secondary">Thêm ngày nghỉ</button>
                        </div>
                    </div>
                </form>

                <div id="docLeavesList" class="admin-leave-list"></div>
                <div id="docAffectedArea"></div>
            </div>
        </div>
        <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="docModalFooterClose">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const close = () => {
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
        modal.remove();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
        }
    };
    document.addEventListener('keydown', onKeyDown);
    modal.querySelector('#docModalCloseBtn')?.addEventListener('click', close);
    modal.querySelector('#docModalFooterClose')?.addEventListener('click', close);
    backdrop.addEventListener('click', close);

    modal.querySelectorAll('[data-doc-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.docTab;
            modal.querySelectorAll('[data-doc-tab]').forEach(b => b.classList.toggle('is-active', b === btn));
            modal.querySelector('#docTabInfo').style.display = tab === 'info' ? 'block' : 'none';
            modal.querySelector('#docTabSchedule').style.display = tab === 'schedule' ? 'block' : 'none';
        });
    });

    const renderWeekdayCheckboxes = (schedules = []) => {
        const tbody = modal.querySelector('#docWeekdayTbody');
        const flags = buildWeekdayFlagsFromSchedules(schedules);
        tbody.innerHTML = WEEKDAYS.map(wd => `
            <tr>
                <td><strong>${wd.label}</strong></td>
                <td><label class="admin-checkbox-label"><input type="checkbox" data-wd-morning="${wd.key}" ${flags[wd.key].morning ? 'checked' : ''}> Làm ca sáng</label></td>
                <td><label class="admin-checkbox-label"><input type="checkbox" data-wd-afternoon="${wd.key}" ${flags[wd.key].afternoon ? 'checked' : ''}> Làm ca chiều</label></td>
            </tr>
        `).join('');
    };

    const renderExceptionsList = (exceptions = []) => {
        const box = modal.querySelector('#docLeavesList');
        if (!exceptions.length) {
            box.innerHTML = `<div style="font-size: 12px; color: var(--text-muted);">Chưa có ngày nghỉ phép nào được đăng ký.</div>`;
            return;
        }
        box.innerHTML = exceptions.map(ex => {
            const timeLabel = ex.startTime && ex.endTime ? `${ex.startTime}–${ex.endTime}` : 'Cả ngày';
            return `
                <div class="admin-leave-item">
                    <div>
                        <strong>${formatDate(ex.exceptionDate)}</strong> <span style="font-size: 12px; color: var(--primary);">(${escapeHtml(timeLabel)})</span>
                        <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(ex.reason || '—')}</div>
                    </div>
                    <button type="button" class="btn btn-outline btn-sm" data-del-leave="${ex.id}">Xóa</button>
                </div>
            `;
        }).join('');

        box.querySelectorAll('[data-del-leave]').forEach(btn => {
            btn.addEventListener('click', async () => {
                try {
                    await api.delete(`/doctors/${doc.id}/exceptions/${btn.dataset.delLeave}`);
                    await loadDoctorScheduleAndExceptions();
                    await loadPreviewSlots();
                    Toast.success('Đã xóa ngày nghỉ.');
                } catch (err) {
                    Toast.error(err?.message || 'Không thể xóa ngày nghỉ.');
                }
            });
        });
    };

    const renderAffectedAppointments = (affected = [], reasonText = '') => {
        const area = modal.querySelector('#docAffectedArea');
        if (!affected.length) {
            area.innerHTML = '';
            return;
        }
        area.innerHTML = `
            <div class="admin-affected-box" role="alert">
                <div style="font-weight: 600; color: var(--text-primary);">Cảnh báo: Có ${affected.length} lịch hẹn bị ảnh hưởng (pending/confirmed)</div>
                <p style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                    Hệ thống KHÔNG tự hủy lịch hẹn của bệnh nhân. Bạn có thể gửi thông báo "Cần đổi giờ" tới tài khoản bệnh nhân.
                </p>
                <div class="admin-affected-list">
                    ${affected.map(a => `
                        <div class="admin-affected-row">
                            <span><strong>${escapeHtml(a.code || `#${a.id}`)}</strong> • ${escapeHtml(a.patientName || 'Bệnh nhân')}</span>
                            <span>${formatDate(a.date)} ${escapeHtml(a.time || '')}</span>
                        </div>
                    `).join('')}
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="btnNotifyReschedule">Gửi thông báo cần đổi giờ</button>
            </div>
        `;
        area.querySelector('#btnNotifyReschedule')?.addEventListener('click', async () => {
            try {
                const ids = affected.map(a => a.id);
                const res = await api.post(`/doctors/${doc.id}/notify-reschedule`, {
                    appointmentIds: ids,
                    reason: reasonText || 'Bác sĩ điều chỉnh lịch làm việc'
                });
                Toast.success(res.message || 'Đã gửi thông báo cần đổi giờ cho bệnh nhân.');
                area.innerHTML = '';
            } catch (err) {
                Toast.error(err?.message || 'Không thể gửi thông báo.');
            }
        });
    };

    const loadDoctorScheduleAndExceptions = async () => {
        try {
            const [schedRes, exRes] = await Promise.all([
                api.get(`/doctors/${doc.id}/schedules?includeInactive=1`),
                api.get(`/doctors/${doc.id}/exceptions`)
            ]);
            renderWeekdayCheckboxes(schedRes?.data || []);
            renderExceptionsList(exRes?.data || []);
        } catch (err) {
            modal.querySelector('#docWeekdayTbody').innerHTML =
                `<tr><td colspan="3" style="color: var(--danger); font-size: 12px;">${escapeHtml(err?.message || 'Lỗi tải lịch làm việc')}</td></tr>`;
        }
    };

    const loadPreviewSlots = async () => {
        const date = modal.querySelector('#previewSlotDate').value;
        const out = modal.querySelector('#previewSlotOutput');
        if (!date) return;
        out.innerHTML = `<span style="font-size: 12px; color: var(--text-muted);">Đang tải khung giờ...</span>`;
        try {
            const res = await api.get(`/slots?doctorId=${doc.id}&date=${encodeURIComponent(date)}`);
            const slots = Array.isArray(res?.data) ? res.data : [];
            if (slots.length === 0) {
                out.innerHTML = `<span style="font-size: 12px; color: var(--warning);">Không có khung giờ khám khả dụng trong ngày này.</span>`;
                return;
            }
            out.innerHTML = slots.map(s => `
                <span class="admin-slot-chip ${s.available ? '' : 'is-booked'}">${escapeHtml(s.time || s.label || '')}</span>
            `).join('');
        } catch (err) {
            out.innerHTML = `<span style="font-size: 12px; color: var(--danger);">${escapeHtml(err?.message || 'Lỗi tải khung giờ')}</span>`;
        }
    };

    modal.querySelector('#previewSlotDate')?.addEventListener('change', loadPreviewSlots);

    modal.querySelector('#btnSaveSchedule')?.addEventListener('click', async () => {
        const defaultSlotMinutes = Number(modal.querySelector('#schedDuration').value) || 20;
        const schedules = [];
        WEEKDAYS.forEach(wd => {
            if (modal.querySelector(`[data-wd-morning="${wd.key}"]`)?.checked) {
                schedules.push({
                    weekday: wd.key,
                    startTime: MORNING_SHIFT.startTime,
                    endTime: MORNING_SHIFT.endTime,
                    slotMinutes: defaultSlotMinutes,
                    isActive: true
                });
            }
            if (modal.querySelector(`[data-wd-afternoon="${wd.key}"]`)?.checked) {
                schedules.push({
                    weekday: wd.key,
                    startTime: AFTERNOON_SHIFT.startTime,
                    endTime: AFTERNOON_SHIFT.endTime,
                    slotMinutes: defaultSlotMinutes,
                    isActive: true
                });
            }
        });

        try {
            await api.put(`/doctors/${doc.id}/schedules`, {
                defaultSlotMinutes,
                schedules
            });
            Toast.success('Đã lưu lịch làm việc.');
            await loadDoctorScheduleAndExceptions();
            await loadPreviewSlots();
            await loadDoctors();
            const affRes = await api.get(`/doctors/${doc.id}/affected-appointments?checkSchedule=1`);
            renderAffectedAppointments(affRes?.data || [], 'Thay đổi ca làm việc bác sĩ');
        } catch (err) {
            Toast.error(err?.message || 'Không thể lưu lịch làm việc.');
        }
    });

    modal.querySelector('#leaveAddForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const exceptionDate = modal.querySelector('#leaveDate').value;
        const shift = modal.querySelector('#leaveShift').value;
        const reason = modal.querySelector('#leaveReason').value.trim();

        const payload = { exceptionDate, reason };
        if (shift === 'morning') {
            payload.startTime = MORNING_SHIFT.startTime;
            payload.endTime = MORNING_SHIFT.endTime;
        } else if (shift === 'afternoon') {
            payload.startTime = AFTERNOON_SHIFT.startTime;
            payload.endTime = AFTERNOON_SHIFT.endTime;
        }

        try {
            await api.post(`/doctors/${doc.id}/exceptions`, payload);
            modal.querySelector('#leaveReason').value = '';
            await loadDoctorScheduleAndExceptions();
            await loadPreviewSlots();
            Toast.success('Đã thêm lịch nghỉ phép.');
            const affRes = await api.get(
                `/doctors/${doc.id}/affected-appointments?startDate=${encodeURIComponent(exceptionDate)}&endDate=${encodeURIComponent(exceptionDate)}`
            );
            renderAffectedAppointments(affRes?.data || [], reason);
        } catch (err) {
            Toast.error(err?.message || 'Không thể thêm lịch nghỉ.');
        }
    });

    await loadDoctorScheduleAndExceptions();
    await loadPreviewSlots();
    if (Array.isArray(preloadedAffected) && preloadedAffected.length > 0) {
        renderAffectedAppointments(preloadedAffected, defaultReason);
    }
}

initDoctorsPage();
