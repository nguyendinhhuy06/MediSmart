/**
 * MediSmart - Receptionist Appointments & Walk-in Controller (ES Module)
 * Vai trò: receptionist (Lễ tân / Thu ngân)
 * - Danh sách lịch hẹn (mặc định hôm nay VN), lọc & tìm theo mã BN / SĐT / mã APT
 * - Xác nhận nhanh & Từ chối lịch pending (ReasonDialog + thông báo bệnh nhân)
 * - Đặt lịch thay bệnh nhân (PatientPicker -> khoa -> bác sĩ -> ngày -> slots -> confirmed)
 * - Khách đến trực tiếp (walk-in) vào hàng chờ ngay
 * - Đổi lịch (không tạo mới), hủy do phòng khám (không chặn minCancelHours), xử lý needsReschedule, đánh dấu no_show
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { PatientPicker } from '../components/patient-picker.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { Toast } from '../components/toast.js';
import { APPOINTMENT_STATUSES } from '../utils/constants.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';
import { toVnDateStr } from '../utils/reports.js';

/**
 * Tải thông tin dị ứng/bệnh nền của bệnh nhân được chọn và render banner cảnh báo tương ứng.
 * @param {HTMLElement} box - Vùng chứa hiển thị banner bệnh nhân.
 * @param {Object} patient - Đối tượng bệnh nhân vừa chọn từ PatientPicker.
 * @param {Function} getCurrentId - Hàm trả về patientId đang chọn để tránh race condition.
 */
async function renderSelectedPatientBanner(box, patient, getCurrentId) {
    if (!box || !patient) return;
    const renderHeader = (bannerHtml) => {
        box.innerHTML = `
            <div style="font-size: 13px; margin-bottom: 6px;">Đã chọn: <strong>${escapeHtml(patient.patientCode || patient.code || '')} – ${escapeHtml(patient.fullName || patient.name)}</strong></div>
            ${bannerHtml}
        `;
    };

    const hasSummaryAlert = Number(patient.allergyCount || 0) > 0 || Number(patient.conditionCount || 0) > 0;
    if (!hasSummaryAlert && Array.isArray(patient.allergies)) {
        renderHeader(buildAllergyBannerHtml({
            allergies: patient.allergies,
            chronicDiseases: patient.chronicDiseases,
            compact: true
        }));
        return;
    }

    if (hasSummaryAlert) {
        renderHeader('<div style="font-size: 12px; color: var(--text-secondary);">Đang tải thông tin dị ứng / bệnh nền...</div>');
    } else {
        renderHeader(buildAllergyBannerHtml({ allergies: [], chronicDiseases: [], compact: true }));
    }

    try {
        const res = await api.get(`/patients/${patient.id}`);
        if (Number(getCurrentId()) !== Number(patient.id)) return;
        const detail = res?.data || {};
        const allergies = (detail.allergies || []).map((a) => ({
            name: a.allergen || a.name,
            severity: a.severity || 'moderate'
        }));
        const chronicDiseases = (detail.conditions || detail.chronicDiseases || []).map((c) => ({
            name: c.conditionName || c.name
        }));
        renderHeader(buildAllergyBannerHtml({ allergies, chronicDiseases, compact: true }));
    } catch {
        if (Number(getCurrentId()) !== Number(patient.id)) return;
        if (hasSummaryAlert) {
            renderHeader('<div class="allergy-banner allergy-banner--warning">Bệnh nhân có ghi nhận dị ứng / bệnh nền (không tải được chi tiết).</div>');
        }
    }
}

const state = {
    appointments: [],
    specialties: [],
    doctors: [],
    patients: [],
    dateFilter: toVnDateStr(),
    allDates: false,
    specialtyId: 'all',
    doctorId: 'all',
    statusFilter: 'all',
    table: null,
    activeDrawer: null
};

/** Đóng drawer đặt lịch / đổi lịch / walk-in đang mở và gỡ listener phím Escape. */
function closeActiveDrawer() {
    if (!state.activeDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDrawer = null;
}

/** Lọc danh sách lịch hẹn theo ngày, chuyên khoa, bác sĩ và trạng thái hiện tại. */
function getFilteredAppointments() {
    return state.appointments.filter((a) => {
        if (!state.allDates && state.dateFilter && a.date !== state.dateFilter) return false;
        if (state.specialtyId !== 'all' && String(a.specialtyId || '') !== String(state.specialtyId)) return false;
        if (state.doctorId !== 'all' && String(a.doctorId || '') !== String(state.doctorId)) return false;
        if (state.statusFilter !== 'all' && a.status !== state.statusFilter) return false;
        return true;
    });
}

/** Render các thẻ KPI tổng hợp lịch hẹn và banner cảnh báo các lịch cần đổi giờ do bác sĩ nghỉ. */
function renderSummaryAndRescheduleBanner() {
    const filtered = getFilteredAppointments();
    const countPending = state.appointments.filter((a) => a.status === 'pending').length;
    const countConfirmed = filtered.filter((a) => a.status === 'confirmed').length;
    const countActive = filtered.filter((a) => ['checked_in', 'checked-in', 'in_progress', 'in-progress'].includes(a.status)).length;
    const countDoneOrCancel = filtered.filter((a) => ['completed', 'cancelled', 'no_show'].includes(a.status)).length;

    const kpiRoot = document.getElementById('recApptKpiGrid');
    if (kpiRoot) {
        kpiRoot.innerHTML = `
            <div class="report-kpi-card" style="${countPending > 0 ? 'border-color: var(--warning); background: var(--warning-light);' : ''}">
                <div class="report-kpi-card__label">Chờ xác nhận (Toàn hệ thống)</div>
                <div class="report-kpi-card__value">${countPending}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Đã xác nhận (Đang lọc)</div>
                <div class="report-kpi-card__value">${countConfirmed}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Đã check-in / Đang khám</div>
                <div class="report-kpi-card__value">${countActive}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Hoàn thành / Hủy / Vắng</div>
                <div class="report-kpi-card__value">${countDoneOrCancel}</div>
            </div>
        `;
    }

    const needResched = state.appointments.filter((a) => a.needsReschedule && ['pending', 'confirmed'].includes(a.status));
    const banner = document.getElementById('recNeedsRescheduleSection');
    if (banner) {
        if (!needResched.length) {
            banner.style.display = 'none';
            banner.innerHTML = '';
        } else {
            banner.style.display = 'block';
            banner.innerHTML = `
                <div style="background: var(--warning-light); border: 1px solid var(--warning); border-radius: var(--radius-lg); padding: var(--space-4); margin-bottom: var(--space-4);">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2);">
                        <strong>Cần đổi giờ (${needResched.length} lịch hẹn bị ảnh hưởng do bác sĩ nghỉ)</strong>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${needResched.slice(0, 5).map((a) => `
                            <div style="background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px;">
                                <div><strong>${escapeHtml(a.code)}</strong> • ${escapeHtml(a.patientName)} • ${escapeHtml(formatDate(a.date))} ${escapeHtml(a.time)} (${escapeHtml(a.doctorName)})</div>
                                <div style="display: flex; gap: 6px;">
                                    <button type="button" class="btn btn-outline btn-sm" data-appt-reschedule="${a.id}">Đổi giờ</button>
                                    <button type="button" class="btn btn-danger btn-sm" data-appt-cancel="${a.id}">Hủy do PK</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
    }
}

/** Cập nhật lại banner tóm tắt và đổ dữ liệu lịch hẹn đã lọc vào DataTable. */
function refreshTable() {
    renderSummaryAndRescheduleBanner();
    const rows = getFilteredAppointments().map((a) => {
        const pat = state.patients.find((p) => Number(p.id) === Number(a.patientId));
        return {
            ...a,
            patientCode: pat?.code || `BN-${a.patientId || 1}`,
            patientPhone: pat?.phone || ''
        };
    });
    state.table?.setData(rows);
}

/** Tải đồng thời lịch hẹn, chuyên khoa, bác sĩ và bệnh nhân từ Backend API. */
async function loadData() {
    state.table?.setLoading(true);
    try {
        const [apptRes, specRes, docRes, patRes] = await Promise.all([
            api.get('/appointments?limit=200'),
            api.get('/specialties?includeInactive=1'),
            api.get('/doctors?includeInactive=1'),
            api.get('/patients?limit=200')
        ]);
        state.appointments = (apptRes?.data || []).map((a) => ({
            ...a,
            code: a.code || a.appointmentCode || '',
            specialty: a.specialtyName || a.specialty || '',
            time: a.slotStart || a.time || '',
            isWalkIn: a.source === 'walk_in'
        }));
        state.specialties = (specRes?.data || []).map((s) => ({
            ...s,
            status: s.isActive ? 'active' : 'inactive'
        }));
        state.doctors = (docRes?.data || []).map((d) => ({
            ...d,
            name: d.displayName || d.fullName || d.name || '',
            specialty: d.specialtyName || d.specialty || '',
            status: d.isActive ? 'active' : 'inactive'
        }));
        state.patients = (patRes?.data || []).map((p) => ({
            ...p,
            code: p.patientCode || p.code || ''
        }));

        const specSel = document.getElementById('recApptSpecialty');
        if (specSel && specSel.options.length <= 1) {
            specSel.innerHTML = [
                '<option value="all">Tất cả chuyên khoa</option>',
                ...state.specialties.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
            ].join('');
        }
        const docSel = document.getElementById('recApptDoctor');
        if (docSel && docSel.options.length <= 1) {
            docSel.innerHTML = [
                '<option value="all">Tất cả bác sĩ</option>',
                ...state.doctors.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`)
            ].join('');
        }

        refreshTable();
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách lịch hẹn.');
    }
}

/** Xác nhận lịch hẹn đang chờ (chuyển trạng thái sang confirmed qua PATCH /appointments/:id/status). */
async function handleConfirmAppt(apptId) {
    try {
        const res = await api.patch(`/appointments/${apptId}/status`, { status: 'confirmed' });
        Toast.success(res?.message || 'Đã xác nhận lịch hẹn.');
        await loadData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể xác nhận lịch hẹn.');
    }
}

/** Từ chối lịch hẹn đang chờ kèm lý do bắt buộc qua POST /appointments/:id/cancel. */
async function handleRejectAppt(apptId) {
    const reason = await promptReason({
        title: 'Từ chối lịch hẹn chờ xác nhận',
        message: 'Nhập lý do từ chối (hệ thống sẽ ghi nhận hủy và thông báo cho bệnh nhân):',
        placeholder: 'Ví dụ: Khung giờ bác sĩ vừa có lịch đột xuất...',
        confirmText: 'Từ chối lịch'
    });
    if (!reason) return;
    try {
        await api.post(`/appointments/${apptId}/cancel`, { reason });
        Toast.success('Đã từ chối lịch hẹn và gửi thông báo cho bệnh nhân.');
        await loadData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể từ chối lịch hẹn.');
    }
}

/** Hủy lịch hẹn do phòng khám thực hiện kèm lý do qua POST /appointments/:id/cancel. */
async function handleCancelByClinic(apptId) {
    const reason = await promptReason({
        title: 'Hủy lịch hẹn (Phòng khám thực hiện)',
        message: 'Nhập lý do hủy lịch:',
        placeholder: 'Ví dụ: Bệnh nhân liên hệ hotline xin hủy / Bác sĩ nghỉ...',
        confirmText: 'Xác nhận hủy'
    });
    if (!reason) return;
    try {
        await api.post(`/appointments/${apptId}/cancel`, { reason });
        Toast.success('Đã hủy lịch hẹn.');
        await loadData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể hủy lịch hẹn.');
    }
}

/** Đánh dấu bệnh nhân vắng mặt (no_show) kèm lý do qua PATCH /appointments/:id/status. */
async function handleNoShow(apptId) {
    const reason = await promptReason({
        title: 'Đánh dấu vắng mặt (No-show)',
        message: 'Nhập lý do ghi nhận bệnh nhân vắng mặt sau giờ khám:',
        placeholder: 'Ví dụ: Quá giờ hẹn 20 phút, đã gọi 2 lần không nghe máy...',
        confirmText: 'Xác nhận vắng mặt'
    });
    if (!reason) return;
    try {
        await api.patch(`/appointments/${apptId}/status`, { status: 'no_show', reason });
        Toast.success('Đã đánh dấu vắng mặt.');
        await loadData();
    } catch (err) {
        Toast.error(err?.message || 'Không thể đánh dấu vắng mặt.');
    }
}

/**
 * Mở drawer đặt lịch hẹn thay bệnh nhân hoặc đổi giờ/bác sĩ cho một lịch hẹn hiện có.
 * @param {Object} [options]
 * @param {'book'|'reschedule'} [options.mode='book'] - Chế độ đặt mới hoặc đổi lịch.
 * @param {Object|null} [options.appt=null] - Lịch hẹn cần đổi giờ khi mode='reschedule'.
 */
function openBookingOrRescheduleDrawer({ mode = 'book', appt = null } = {}) {
    closeActiveDrawer();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.className = 'admin-form-drawer show';
    drawer.id = mode === 'reschedule' ? 'recRescheduleDrawer' : 'recBookingDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');

    const activeSpecs = state.specialties.filter((s) => s.status !== 'inactive');
    const todayStr = toVnDateStr();

    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h2 class="admin-drawer-title">${mode === 'reschedule' ? `Đổi lịch ${escapeHtml(appt.code)}` : 'Đặt lịch hẹn thay bệnh nhân'}</h2>
                <p class="admin-drawer-subtitle">${mode === 'reschedule' ? 'Cập nhật trên chính lịch hẹn hiện có (không tạo lịch mới)' : 'Lịch tạo bởi lễ tân sẽ ở trạng thái Đã xác nhận'}</p>
            </div>
            <button type="button" class="modal-close" id="recDrawerCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <form id="recBookingForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body">
                ${mode === 'book' ? `
                    <div id="recBookPatientPicker" style="margin-bottom: var(--space-3);"></div>
                    <div id="recBookSelectedPatient" style="margin-bottom: var(--space-3);"></div>
                ` : `
                    <div style="background: var(--bg); padding: 10px 12px; border-radius: var(--radius-md); margin-bottom: var(--space-3); font-size: 13px;">
                        <strong>Bệnh nhân:</strong> ${escapeHtml(appt.patientName)}
                    </div>
                `}
                <div class="form-group">
                    <label for="recBookSpecialty" class="form-label">Chuyên khoa</label>
                    <select id="recBookSpecialty" class="form-select">
                        ${activeSpecs.map((s) => `<option value="${s.id}" ${appt && Number(appt.specialtyId) === Number(s.id) ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="recBookDoctor" class="form-label">Bác sĩ</label>
                    <select id="recBookDoctor" class="form-select"></select>
                </div>
                <div class="form-group">
                    <label for="recBookDate" class="form-label">Ngày khám</label>
                    <input type="date" id="recBookDate" class="form-input" value="${escapeHtml(appt?.date || todayStr)}" min="${todayStr}">
                </div>
                <div class="form-group">
                    <label for="recBookSlot" class="form-label">Khung giờ trống</label>
                    <select id="recBookSlot" class="form-select"></select>
                    <span class="form-error" id="recBookSlotErr"></span>
                </div>
                <div class="form-group">
                    <label for="recBookReason" class="form-label">Lý do khám / Đổi lịch <span class="required">*</span></label>
                    <textarea id="recBookReason" class="form-textarea" rows="2" required>${escapeHtml(appt?.reason || 'Khám theo hẹn')}</textarea>
                </div>
            </div>
            <div class="admin-drawer-footer">
                <button type="button" class="btn btn-outline" id="recDrawerCancelBtn">Hủy</button>
                <button type="submit" class="btn btn-primary" id="recBookSubmitBtn">${mode === 'reschedule' ? 'Xác nhận đổi giờ' : 'Đặt lịch (Confirmed)'}</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => { if (e.key === 'Escape') closeActiveDrawer(); };
    document.addEventListener('keydown', onKeyDown);
    state.activeDrawer = { backdrop, drawer, onKeyDown };
    backdrop.addEventListener('click', closeActiveDrawer);
    document.getElementById('recDrawerCloseBtn')?.addEventListener('click', closeActiveDrawer);
    document.getElementById('recDrawerCancelBtn')?.addEventListener('click', closeActiveDrawer);

    let selectedPatient = mode === 'reschedule' ? { id: appt.patientId, fullName: appt.patientName } : null;
    if (mode === 'book') {
        new PatientPicker({
            container: '#recBookPatientPicker',
            id: 'recApptPicker',
            onSelect: (p) => {
                selectedPatient = p;
                const box = document.getElementById('recBookSelectedPatient');
                renderSelectedPatientBanner(box, p, () => selectedPatient?.id);
            }
        });
    }

    const specSel = document.getElementById('recBookSpecialty');
    const docSel = document.getElementById('recBookDoctor');
    const dateInput = document.getElementById('recBookDate');
    const slotSel = document.getElementById('recBookSlot');
    const slotErr = document.getElementById('recBookSlotErr');

    const populateDoctors = () => {
        const sid = Number(specSel?.value);
        const docs = state.doctors.filter((d) => d.status !== 'inactive' && (!sid || Number(d.specialtyId) === sid));
        if (docSel) {
            docSel.innerHTML = docs.map((d) => `<option value="${d.id}" ${appt && Number(appt.doctorId) === Number(d.id) ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('');
        }
    };

    // Tải danh sách khung giờ trống theo bác sĩ & ngày (loại trừ chính lịch hiện tại nếu đang đổi lịch)
    const loadSlots = async () => {
        const did = Number(docSel?.value);
        const date = dateInput?.value;
        if (!did || !date || !slotSel) return;
        try {
            const excludeParam = mode === 'reschedule' && appt?.id
                ? `&excludeAppointmentId=${encodeURIComponent(appt.id)}`
                : '';
            const res = await api.get(`/slots?doctorId=${did}&date=${encodeURIComponent(date)}${excludeParam}`);
            const rawSlots = Array.isArray(res?.data) ? res.data : (res?.data?.slots || []);
            const slots = rawSlots.filter((s) => s.available);
            if (!slots.length) {
                slotSel.innerHTML = '<option value="">Không còn khung giờ trống</option>';
                if (slotErr) slotErr.textContent = 'Ngày này đã hết khung giờ trống hoặc bác sĩ nghỉ.';
            } else {
                if (slotErr) slotErr.textContent = '';
                slotSel.innerHTML = slots.map((s) => `<option value="${escapeHtml(s.time)}">${escapeHtml(s.time)}</option>`).join('');
            }
        } catch (err) {
            slotSel.innerHTML = '<option value="">Không tải được khung giờ</option>';
        }
    };

    populateDoctors();
    loadSlots();
    specSel?.addEventListener('change', () => { populateDoctors(); loadSlots(); });
    docSel?.addEventListener('change', loadSlots);
    dateInput?.addEventListener('change', loadSlots);

    // Gửi POST /appointments (đặt hộ) hoặc PATCH /appointments/:id (đổi lịch)
    document.getElementById('recBookingForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedPatient) {
            Toast.error('Vui lòng chọn bệnh nhân.');
            return;
        }
        const time = slotSel?.value;
        const reason = document.getElementById('recBookReason')?.value?.trim();
        if (!time) {
            Toast.error('Vui lòng chọn khung giờ còn trống.');
            return;
        }
        if (!reason) {
            Toast.error('Vui lòng nhập lý do.');
            return;
        }

        try {
            if (mode === 'reschedule') {
                await api.patch(`/appointments/${appt.id}`, {
                    doctorId: Number(docSel.value),
                    startTime: `${dateInput.value} ${time}`,
                    reason,
                    rescheduleReason: reason
                });
                Toast.success(`Đã đổi lịch ${appt.code}.`);
            } else {
                const createdRes = await api.post('/appointments', {
                    patientId: selectedPatient.id,
                    doctorId: Number(docSel.value),
                    date: dateInput.value,
                    slotStart: time,
                    reason,
                    source: 'receptionist'
                });
                const createdId = createdRes?.data?.id;
                if (createdId && createdRes?.data?.status === 'pending') {
                    await api.patch(`/appointments/${createdId}/status`, { status: 'confirmed' }).catch(() => {});
                }
                Toast.success('Đã đặt lịch hẹn (Đã xác nhận) cho bệnh nhân.');
            }
            closeActiveDrawer();
            await loadData();
        } catch (err) {
            Toast.error(err?.message || 'Không thể lưu lịch hẹn.');
        }
    });
}

/** Mở drawer tiếp nhận khách đến trực tiếp (Walk-in) và cấp số hàng chờ qua POST /queues. */
function openWalkInDrawer() {
    closeActiveDrawer();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.className = 'admin-form-drawer show';
    drawer.id = 'recWalkInDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');

    const activeDocs = state.doctors.filter((d) => d.status === 'active');

    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h2 class="admin-drawer-title">Tiếp nhận khách trực tiếp (Walk-in)</h2>
                <p class="admin-drawer-subtitle">Tạo lượt khám trong ngày hôm nay và cấp số hàng chờ</p>
            </div>
            <button type="button" class="modal-close" id="recWalkInCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <form id="recWalkInForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body">
                <div id="recWalkInPatientPicker" style="margin-bottom: var(--space-3);"></div>
                <div id="recWalkInSelectedPatient" style="margin-bottom: var(--space-3);"></div>
                <div class="form-group">
                    <label for="recWalkInDoctor" class="form-label">Bác sĩ trực hôm nay</label>
                    <select id="recWalkInDoctor" class="form-select">
                        ${activeDocs.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.specialty)})</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="recWalkInReason" class="form-label">Lý do khám <span class="required">*</span></label>
                    <textarea id="recWalkInReason" class="form-textarea" rows="2" required>Khám trực tiếp</textarea>
                </div>
                <label class="admin-checkbox-label">
                    <input type="checkbox" id="recWalkInCheckIn" checked>
                    <span>Check-in vào hàng chờ ngay</span>
                </label>
            </div>
            <div class="admin-drawer-footer">
                <button type="button" class="btn btn-outline" id="recWalkInCancelBtn">Hủy</button>
                <button type="submit" class="btn btn-primary" id="recWalkInSubmitBtn">Tiếp nhận ngay</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => { if (e.key === 'Escape') closeActiveDrawer(); };
    document.addEventListener('keydown', onKeyDown);
    state.activeDrawer = { backdrop, drawer, onKeyDown };
    backdrop.addEventListener('click', closeActiveDrawer);
    document.getElementById('recWalkInCloseBtn')?.addEventListener('click', closeActiveDrawer);
    document.getElementById('recWalkInCancelBtn')?.addEventListener('click', closeActiveDrawer);

    let selectedPatient = null;
    new PatientPicker({
        container: '#recWalkInPatientPicker',
        id: 'recWalkInPicker',
        onSelect: (p) => {
            selectedPatient = p;
            const box = document.getElementById('recWalkInSelectedPatient');
            renderSelectedPatientBanner(box, p, () => selectedPatient?.id);
        }
    });

    document.getElementById('recWalkInForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedPatient) {
            Toast.error('Vui lòng chọn bệnh nhân.');
            return;
        }
        const doctorId = Number(document.getElementById('recWalkInDoctor')?.value);
        const reason = document.getElementById('recWalkInReason')?.value?.trim();
        const checkInNow = Boolean(document.getElementById('recWalkInCheckIn')?.checked);
        if (!reason) {
            Toast.error('Vui lòng nhập lý do khám.');
            return;
        }
        try {
            const res = await api.post('/queues', {
                patientId: selectedPatient.id,
                doctorId,
                priority: 0
            });
            const ticketNo = res?.data?.ticketNumber;
            Toast.success(ticketNo ? `Đã cấp số STT #${ticketNo} — Xem tại mục Hàng chờ.` : 'Đã tiếp nhận khách trực tiếp vào Hàng chờ.');
            closeActiveDrawer();
            await loadData();
        } catch (err) {
            Toast.error(err?.message || 'Không thể tiếp nhận khách trực tiếp.');
        }
    });
}

/** Khởi tạo trang Điều phối Lịch hẹn & Tiếp nhận cho Lễ tân / Admin. */
async function initReceptionAppointmentsPage() {
    if (!(await initStaffShell({ allowedRoles: ['receptionist', 'admin'], activePage: 'appointments' }))) return;

    const root = document.getElementById('staffPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Điều phối Lịch hẹn &amp; Tiếp nhận</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Xác nhận lịch đặt trước, đặt lịch thay bệnh nhân, tiếp nhận walk-in và xử lý đổi/hủy lịch.</p>
            </div>
            <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
                <button type="button" class="btn btn-outline" id="btnRecWalkIn">+ Khách trực tiếp</button>
                <button type="button" class="btn btn-primary" id="btnRecBookForPatient">+ Đặt lịch hộ</button>
            </div>
        </div>

        <div class="report-kpi-grid" id="recApptKpiGrid"></div>
        <div id="recNeedsRescheduleSection" style="display: none;"></div>

        <section class="audit-filter-card" aria-label="Bộ lọc lịch hẹn">
            <div class="report-filter-grid">
                <div class="form-group" style="margin: 0;">
                    <label for="recApptDate" class="form-label">Ngày khám</label>
                    <input type="date" id="recApptDate" class="form-input" value="${escapeHtml(state.dateFilter)}">
                </div>
                <div class="form-group" style="margin: 0;">
                    <label for="recApptSpecialty" class="form-label">Chuyên khoa</label>
                    <select id="recApptSpecialty" class="form-select"><option value="all">Tất cả chuyên khoa</option></select>
                </div>
                <div class="form-group" style="margin: 0;">
                    <label for="recApptDoctor" class="form-label">Bác sĩ</label>
                    <select id="recApptDoctor" class="form-select"><option value="all">Tất cả bác sĩ</option></select>
                </div>
                <div class="form-group" style="margin: 0;">
                    <label for="recApptStatus" class="form-label">Trạng thái</label>
                    <select id="recApptStatus" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="pending">Chờ xác nhận</option>
                        <option value="confirmed">Đã xác nhận</option>
                        <option value="checked_in">Đã check-in</option>
                        <option value="in_progress">Đang khám</option>
                        <option value="completed">Hoàn thành</option>
                        <option value="cancelled">Đã hủy</option>
                        <option value="no_show">Vắng mặt</option>
                    </select>
                </div>
                <div class="form-group" style="margin: 0; display: flex; align-items: flex-end;">
                    <label class="admin-checkbox-label" style="min-height: 40px;">
                        <input type="checkbox" id="recApptAllDates">
                        <span>Xem mọi ngày</span>
                    </label>
                </div>
            </div>
        </section>

        <div id="recApptTableContainer"></div>
    `;

    state.table = new DataTable({
        container: '#recApptTableContainer',
        searchPlaceholder: 'Tìm mã APT, mã BN, SĐT hoặc tên bệnh nhân...',
        pageSize: 10,
        onRetry: loadData,
        columns: [
            {
                key: 'code',
                label: 'Mã lịch',
                render: (_v, row) => `<strong>${escapeHtml(row.code || '')}</strong>${row.isWalkIn ? ' <span class="badge badge-info">Walk-in</span>' : ''}`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) => `<div><strong>${escapeHtml(row.patientName || '')}</strong><div style="font-size: 11px; color: var(--text-secondary);">${escapeHtml(row.patientCode)} ${row.patientPhone ? `• ${escapeHtml(row.patientPhone)}` : ''}</div></div>`
            },
            {
                key: 'doctorName',
                label: 'Bác sĩ / Khoa',
                render: (_v, row) => `<div>${escapeHtml(row.doctorName || '')}<div style="font-size: 11px; color: var(--text-secondary);">${escapeHtml(row.specialty || '')}</div></div>`
            },
            {
                key: 'date',
                label: 'Thời gian',
                render: (_v, row) => `${escapeHtml(formatDate(row.date))} • <strong>${escapeHtml(row.time || '')}</strong>`
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (v) => renderStatusBadge(v, APPOINTMENT_STATUSES)
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_v, row) => {
                    const btns = [];
                    if (row.status === 'pending') {
                        btns.push(`<button type="button" class="btn btn-primary btn-sm" data-appt-confirm="${row.id}">Xác nhận</button>`);
                        btns.push(`<button type="button" class="btn btn-danger btn-sm" data-appt-reject="${row.id}">Từ chối</button>`);
                    }
                    if (['pending', 'confirmed'].includes(row.status)) {
                        btns.push(`<button type="button" class="btn btn-outline btn-sm" data-appt-reschedule="${row.id}">Đổi lịch</button>`);
                        btns.push(`<button type="button" class="btn btn-outline btn-sm" data-appt-noshow="${row.id}">Vắng</button>`);
                        btns.push(`<button type="button" class="btn btn-ghost btn-sm" data-appt-cancel="${row.id}">Hủy</button>`);
                    }
                    return `<div class="admin-row-actions">${btns.join('') || '—'}</div>`;
                }
            }
        ]
    });

    document.getElementById('btnRecBookForPatient')?.addEventListener('click', () => openBookingOrRescheduleDrawer({ mode: 'book' }));
    document.getElementById('btnRecWalkIn')?.addEventListener('click', openWalkInDrawer);

    document.getElementById('recApptDate')?.addEventListener('change', (e) => {
        state.dateFilter = e.target.value;
        refreshTable();
    });
    document.getElementById('recApptAllDates')?.addEventListener('change', (e) => {
        state.allDates = e.target.checked;
        refreshTable();
    });
    document.getElementById('recApptSpecialty')?.addEventListener('change', (e) => {
        state.specialtyId = e.target.value;
        refreshTable();
    });
    document.getElementById('recApptDoctor')?.addEventListener('change', (e) => {
        state.doctorId = e.target.value;
        refreshTable();
    });
    document.getElementById('recApptStatus')?.addEventListener('change', (e) => {
        state.statusFilter = e.target.value;
        refreshTable();
    });

    // Gắn sự kiện ủy quyền (event delegation) cho các nút thao tác trên bảng và banner đổi lịch
    root.addEventListener('click', (e) => {
        const confirmBtn = e.target.closest('[data-appt-confirm]');
        if (confirmBtn) return handleConfirmAppt(Number(confirmBtn.dataset.apptConfirm));

        const rejectBtn = e.target.closest('[data-appt-reject]');
        if (rejectBtn) return handleRejectAppt(Number(rejectBtn.dataset.apptReject));

        const reschedBtn = e.target.closest('[data-appt-reschedule]');
        if (reschedBtn) {
            const appt = state.appointments.find((a) => Number(a.id) === Number(reschedBtn.dataset.apptReschedule));
            if (appt) openBookingOrRescheduleDrawer({ mode: 'reschedule', appt });
            return;
        }

        const noShowBtn = e.target.closest('[data-appt-noshow]');
        if (noShowBtn) return handleNoShow(Number(noShowBtn.dataset.apptNoshow));

        const cancelBtn = e.target.closest('[data-appt-cancel]');
        if (cancelBtn) return handleCancelByClinic(Number(cancelBtn.dataset.apptCancel));
    });

    await loadData();
}

// Tự động khởi tạo trang khi DOM sẵn sàng
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReceptionAppointmentsPage);
}
