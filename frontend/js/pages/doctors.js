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
    on_leave: { label: 'Đang nghỉ', variant: 'warning' },
    inactive: { label: 'Ngừng hoạt động', variant: 'neutral' }
};

const WEEKDAYS = [
    { key: 1, label: 'Thứ 2' },
    { key: 2, label: 'Thứ 3' },
    { key: 3, label: 'Thứ 4' },
    { key: 4, label: 'Thứ 5' },
    { key: 5, label: 'Thứ 6' },
    { key: 6, label: 'Thứ 7' },
    { key: 0, label: 'Chủ nhật' }
];

const state = {
    doctors: [],
    specialties: [],
    doctorUsers: [],
    table: null
};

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

function getTodayIso() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

export async function initDoctorsPage() {
    if (!initAdminShell({ activePage: 'doctors' })) return;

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
        searchPlaceholder: 'Tìm theo tên, mã bác sĩ...',
        statusOptions: [
            { value: 'active', label: 'Hoạt động' },
            { value: 'on_leave', label: 'Đang nghỉ' },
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
                key: 'experience',
                label: 'Kinh nghiệm',
                sortable: true,
                render: (val) => `${Number(val || 0)} năm`
            },
            {
                key: 'room',
                label: 'Phòng khám',
                render: (val) => escapeHtml(val || '—')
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

async function loadDoctors() {
    state.table?.setLoading(true);
    try {
        const res = await api.get('/doctors');
        state.doctors = res?.data || [];
        state.table?.setData(state.doctors);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách bác sĩ.');
    }
}

function openDoctorFormDrawer(doc) {
    const isEdit = Boolean(doc);
    const specOptions = state.specialties.map(s => ({ value: String(s.id), label: s.name }));
    const userOptions = [
        { value: '', label: '-- Chưa liên kết --' },
        ...state.doctorUsers.map(u => ({ value: String(u.id), label: `${u.fullName} (${u.email})` }))
    ];

    openFormDrawer({
        title: isEdit ? 'Cập nhật thông tin bác sĩ' : 'Thêm bác sĩ mới',
        subtitle: isEdit ? `${doc.code || ''} • ${doc.name}` : 'Thông tin hiển thị khi bệnh nhân đặt lịch khám.',
        submitText: isEdit ? 'Lưu thông tin' : 'Tạo bác sĩ',
        initialValues: isEdit
            ? {
                name: doc.name || '',
                degree: doc.degree || doc.education || '',
                specialtyId: String(doc.specialtyId || ''),
                experience: doc.experience ?? 0,
                room: doc.room || '',
                userAccountId: doc.userAccountId ? String(doc.userAccountId) : '',
                status: doc.status || 'active',
                leaveNote: doc.leaveNote || ''
            }
            : {
                name: '',
                degree: '',
                specialtyId: String(state.specialties[0]?.id || ''),
                experience: 1,
                room: '',
                userAccountId: '',
                status: 'active',
                leaveNote: ''
            },
        fields: [
            { name: 'name', label: 'Họ và tên', type: 'text', required: true, minLength: 3, placeholder: 'VD: BS.CKI Nguyễn Văn A' },
            { name: 'degree', label: 'Học vị / Bằng cấp', type: 'text', placeholder: 'VD: ThS.BS / ĐH Y Dược TP.HCM' },
            { name: 'specialtyId', label: 'Chuyên khoa', type: 'select', required: true, options: specOptions },
            { name: 'experience', label: 'Số năm kinh nghiệm', type: 'number', min: 0, max: 60 },
            { name: 'room', label: 'Phòng khám', type: 'text', placeholder: 'VD: Phòng 204 - Tầng 2' },
            { name: 'userAccountId', label: 'Liên kết tài khoản người dùng', type: 'select', options: userOptions },
            {
                name: 'status',
                label: 'Trạng thái làm việc',
                type: 'select',
                required: true,
                options: [
                    { value: 'active', label: 'Hoạt động' },
                    { value: 'on_leave', label: 'Đang nghỉ' },
                    { value: 'inactive', label: 'Ngừng hoạt động' }
                ]
            },
            { name: 'leaveNote', label: 'Ghi chú trạng thái / nghỉ phép', type: 'text', placeholder: 'VD: Nghỉ phép đến hết tuần' }
        ],
        onSubmit: async (values) => {
            let auditReason = '';
            if (isEdit && values.status !== doc.status && values.status !== 'active') {
                const reason = await promptReason({
                    title: `Đặt trạng thái bác sĩ "${doc.name}"`,
                    message: 'Bác sĩ sẽ không nhận lịch mới trên cổng đặt lịch. Vui lòng nhập lý do.',
                    confirmText: 'Xác nhận',
                    type: 'warning'
                });
                if (!reason) return;
                auditReason = reason;
            }

            const payload = {
                name: values.name,
                degree: values.degree,
                specialtyId: Number(values.specialtyId),
                experience: Number(values.experience) || 0,
                room: values.room,
                userAccountId: values.userAccountId ? Number(values.userAccountId) : null,
                status: values.status,
                leaveNote: values.leaveNote,
                auditReason
            };

            if (isEdit) {
                await api.patch(`/doctors/${doc.id}`, payload);
                Toast.success('Đã cập nhật thông tin bác sĩ.');
                if (values.status !== 'active') {
                    await checkAndShowAffectedModal(doc.id, auditReason || values.leaveNote || 'Bác sĩ tạm nghỉ');
                }
            } else {
                await api.post('/doctors', payload);
                Toast.success('Đã thêm bác sĩ mới.');
            }
            await loadDoctors();
        }
    });
}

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

function openDoctorDetailModal(doc, initialTab = 'schedule', preloadedAffected = null, defaultReason = '') {
    const existing = document.getElementById('doctorDetailModalBackdrop');
    existing?.remove();
    document.getElementById('doctorDetailModal')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'doctorDetailModalBackdrop';
    backdrop.className = 'modal-backdrop show';

    const modal = document.createElement('div');
    modal.id = 'doctorDetailModal';
    modal.className = 'modal modal-lg show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const schedule = doc.schedule || { weekdays: {}, durationMinutes: 30, maxPerSlot: 1 };
    const todayIso = getTodayIso();

    modal.innerHTML = `
        <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 12px;">
                <span class="admin-doc-avatar">${escapeHtml(getDoctorInitials(doc.name))}</span>
                <div>
                    <h3 class="modal-title">${escapeHtml(doc.name)}</h3>
                    <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(doc.specialty || '')} • ${escapeHtml(doc.room || 'Chưa xếp phòng')}</div>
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
                    <div><strong>Mã bác sĩ:</strong> ${escapeHtml(doc.code || '—')}</div>
                    <div><strong>Học vị:</strong> ${escapeHtml(doc.degree || doc.education || '—')}</div>
                    <div><strong>Kinh nghiệm:</strong> ${Number(doc.experience || 0)} năm</div>
                    <div><strong>Phòng khám:</strong> ${escapeHtml(doc.room || '—')}</div>
                    <div><strong>Email:</strong> ${escapeHtml(doc.email || '—')}</div>
                    <div><strong>Trạng thái:</strong> ${renderStatusBadge(doc.status || 'active', { customMap: DOCTOR_STATUS_MAP })}</div>
                </div>
            </div>

            <div id="docTabSchedule" style="display: ${initialTab === 'schedule' ? 'block' : 'none'};">
                <h4 style="font-size: 14px; margin-bottom: 8px;">1. Ca làm việc theo thứ trong tuần</h4>
                <table class="admin-weekday-table">
                    <thead>
                        <tr>
                            <th>Thứ</th>
                            <th>Ca sáng (08:00–11:30)</th>
                            <th>Ca chiều (13:30–17:00)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${WEEKDAYS.map(wd => {
                            const cfg = schedule.weekdays?.[wd.key] || schedule.weekdays?.[String(wd.key)] || { morning: wd.key !== 0, afternoon: wd.key !== 0 };
                            return `
                                <tr>
                                    <td><strong>${wd.label}</strong></td>
                                    <td><label class="admin-checkbox-label"><input type="checkbox" data-wd-morning="${wd.key}" ${cfg.morning ? 'checked' : ''}> Làm ca sáng</label></td>
                                    <td><label class="admin-checkbox-label"><input type="checkbox" data-wd-afternoon="${wd.key}" ${cfg.afternoon ? 'checked' : ''}> Làm ca chiều</label></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>

                <div class="admin-schedule-grid-2">
                    <div class="form-group">
                        <label class="form-label" for="schedDuration">Thời lượng mỗi lượt khám</label>
                        <select id="schedDuration" class="form-select">
                            ${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${Number(schedule.durationMinutes || 30) === m ? 'selected' : ''}>${m} phút / lượt</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="schedMaxPerSlot">Số lịch tối đa mỗi khung giờ</label>
                        <input type="number" id="schedMaxPerSlot" class="form-input" min="1" max="5" value="${Number(schedule.maxPerSlot || 1)}">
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

                <h4 style="font-size: 14px; margin-bottom: 8px;">2. Đăng ký ngày nghỉ phép</h4>
                <form id="leaveAddForm" class="admin-schedule-grid-2" style="align-items: end;">
                    <div class="form-group" style="margin-bottom: 0;">
                        <label class="form-label" for="leaveStartDate">Từ ngày</label>
                        <input type="date" id="leaveStartDate" class="form-input" min="${todayIso}" value="${todayIso}" required>
                    </div>
                    <div class="form-group" style="margin-bottom: 0;">
                        <label class="form-label" for="leaveEndDate">Đến ngày</label>
                        <input type="date" id="leaveEndDate" class="form-input" min="${todayIso}" value="${todayIso}" required>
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
        backdrop.remove();
        modal.remove();
    };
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

    const renderLeavesList = (leaves = []) => {
        const box = modal.querySelector('#docLeavesList');
        if (!leaves.length) {
            box.innerHTML = `<div style="font-size: 12px; color: var(--text-muted);">Chưa có ngày nghỉ phép nào được đăng ký.</div>`;
            return;
        }
        box.innerHTML = leaves.map(lv => `
            <div class="admin-leave-item">
                <div>
                    <strong>${formatDate(lv.startDate)} – ${formatDate(lv.endDate)}</strong>
                    <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(lv.reason || '')}</div>
                </div>
                <button type="button" class="btn btn-outline btn-sm" data-del-leave="${lv.id}">Xóa</button>
            </div>
        `).join('');

        box.querySelectorAll('[data-del-leave]').forEach(btn => {
            btn.addEventListener('click', async () => {
                try {
                    const res = await api.delete(`/doctors/${doc.id}/leaves/${btn.dataset.delLeave}`);
                    doc = res.data;
                    renderLeavesList(doc.leaves || []);
                    await loadPreviewSlots();
                    await loadDoctors();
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
                    Hệ thống KHÔNG tự hủy lịch hẹn của bệnh nhân. Bạn có thể đánh dấu "Cần đổi giờ" để gửi thông báo qua chuông trên Patient Portal.
                </p>
                <div class="admin-affected-list">
                    ${affected.map(a => `
                        <div class="admin-affected-row">
                            <span><strong>${escapeHtml(a.code || `#${a.id}`)}</strong> • ${escapeHtml(a.patientName || 'Bệnh nhân')}</span>
                            <span>${formatDate(a.date)} ${escapeHtml(a.time || '')}</span>
                        </div>
                    `).join('')}
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="btnNotifyReschedule">Đánh dấu cần đổi giờ &amp; Gửi thông báo</button>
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

    const loadPreviewSlots = async () => {
        const date = modal.querySelector('#previewSlotDate').value;
        const out = modal.querySelector('#previewSlotOutput');
        if (!date) return;
        out.innerHTML = `<span style="font-size: 12px; color: var(--text-muted);">Đang tải khung giờ...</span>`;
        try {
            const res = await api.get(`/doctors/${doc.id}/slots?date=${encodeURIComponent(date)}`);
            const data = res?.data;
            if (!data?.isAvailable) {
                out.innerHTML = `<span style="font-size: 12px; color: var(--warning);">${escapeHtml(data?.reason || 'Không có lịch khám')}</span>`;
                return;
            }
            out.innerHTML = (data.slots || []).map(s => `
                <span class="admin-slot-chip ${s.available ? '' : 'is-booked'}">${escapeHtml(s.time)}</span>
            `).join('');
        } catch (err) {
            out.innerHTML = `<span style="font-size: 12px; color: var(--danger);">${escapeHtml(err?.message || 'Lỗi tải khung giờ')}</span>`;
        }
    };

    modal.querySelector('#previewSlotDate')?.addEventListener('change', loadPreviewSlots);

    modal.querySelector('#btnSaveSchedule')?.addEventListener('click', async () => {
        const weekdays = {};
        WEEKDAYS.forEach(wd => {
            weekdays[wd.key] = {
                morning: Boolean(modal.querySelector(`[data-wd-morning="${wd.key}"]`)?.checked),
                afternoon: Boolean(modal.querySelector(`[data-wd-afternoon="${wd.key}"]`)?.checked)
            };
        });
        const durationMinutes = Number(modal.querySelector('#schedDuration').value) || 30;
        const maxPerSlot = Math.max(1, Number(modal.querySelector('#schedMaxPerSlot').value) || 1);

        try {
            const res = await api.patch(`/doctors/${doc.id}/schedule`, {
                weekdays,
                durationMinutes,
                maxPerSlot
            });
            doc = res.data;
            Toast.success('Đã lưu lịch làm việc.');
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
        const startDate = modal.querySelector('#leaveStartDate').value;
        const endDate = modal.querySelector('#leaveEndDate').value;
        const reason = modal.querySelector('#leaveReason').value.trim();
        try {
            const res = await api.post(`/doctors/${doc.id}/leaves`, { startDate, endDate, reason });
            doc = res.data;
            modal.querySelector('#leaveReason').value = '';
            renderLeavesList(doc.leaves || []);
            await loadPreviewSlots();
            await loadDoctors();
            Toast.success('Đã thêm lịch nghỉ phép.');
            const affRes = await api.get(`/doctors/${doc.id}/affected-appointments?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`);
            renderAffectedAppointments(affRes?.data || [], reason);
        } catch (err) {
            Toast.error(err?.message || 'Không thể thêm lịch nghỉ.');
        }
    });

    renderLeavesList(doc.leaves || []);
    loadPreviewSlots();
    if (Array.isArray(preloadedAffected) && preloadedAffected.length > 0) {
        renderAffectedAppointments(preloadedAffected, defaultReason);
    }
}

initDoctorsPage();
