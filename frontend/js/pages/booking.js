/**
 * MediSmart - Patient Booking Wizard (ES Module)
 * Quy trình đặt lịch khám 4 bước: Chuyên khoa -> Bác sĩ -> Ngày & giờ -> Xác nhận
 */

import { initPatientShell, refreshPortalNotifications } from './patient-shell.js';
import { api } from '../api.js';
import { getUserDisplay } from '../auth.js';
import { refreshIcons } from '../app.js';
import { formatCurrency, formatDate, escapeHtml } from '../utils/helpers.js';
import { openAiChatPanel } from '../components/ai-chat-panel.js';
import { getInitials } from '../utils/formatters.js';
import {
    Toast,
    confirmDialog,
    renderSkeleton,
    renderEmptyState,
    renderErrorState,
    renderStatusBadge
} from '../components/portal-ui.js';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const REASON_MAX_LEN = 250;
const NOTES_MAX_LEN = 300;
const ACTIVE_STATUSES = ['pending', 'confirmed', 'checked-in', 'checked_in', 'in-progress', 'in_progress'];

const STEP_LABELS = [
    { step: 1, title: 'Chuyên khoa' },
    { step: 2, title: 'Bác sĩ' },
    { step: 3, title: 'Ngày & giờ' },
    { step: 4, title: 'Xác nhận' }
];

const state = {
    step: 1,
    specialties: [],
    doctors: [],
    slots: [],
    slotsMeta: { isAvailable: true, reason: '' },
    myAppointments: [],
    searchQuery: '',

    // Lựa chọn được giữ nguyên khi quay lại bước trước
    selectedSpecialty: null,
    selectedDoctor: null,
    selectedDate: '',
    selectedTime: '',
    reason: '',
    notes: '',
    agreed: false,

    submitting: false,
    createdAppointment: null,
    rescheduleAppointment: null,
    wasRescheduled: false
};

/**
 * Lấy ngày YYYY-MM-DD hiện tại theo múi giờ Asia/Ho_Chi_Minh
 */
function getTodayVnDateStr() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

/**
 * Sinh danh sách 14 ngày tới theo múi giờ Asia/Ho_Chi_Minh
 */
function buildUpcomingDays(doctor) {
    const todayStr = getTodayVnDateStr();
    const [y, m, d] = todayStr.split('-').map(Number);
    const weekdaysShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const offWeekdays = Array.isArray(doctor?.offWeekdays) ? doctor.offWeekdays : [0];
    const days = [];

    for (let i = 0; i < 14; i++) {
        const dt = new Date(Date.UTC(y, m - 1, d + i));
        const isoDate = dt.toISOString().slice(0, 10);
        const weekdayIdx = dt.getUTCDay();
        const isPast = isoDate < todayStr;
        const isLeaveDay = Array.isArray(doctor?.leaves) && doctor.leaves.some(l => l.startDate <= isoDate && isoDate <= l.endDate);
        const isOff = offWeekdays.includes(weekdayIdx) || isLeaveDay;
        const dayMonth = `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;

        days.push({
            date: isoDate,
            weekdayLabel: i === 0 ? 'Hôm nay' : weekdaysShort[weekdayIdx],
            dayMonth,
            disabled: isPast || isOff,
            note: isLeaveDay ? 'Nghỉ phép' : (isOff ? 'Nghỉ' : (i === 1 ? 'Ngày mai' : ''))
        });
    }
    return days;
}

/**
 * Khởi tạo trang Đặt lịch khám
 */
export async function initBookingPage() {
    const allowed = await initPatientShell({ activePage: 'booking' });
    if (!allowed) return;

    await handleQueryPrefill();
    renderWizard();
}

/**
 * Đọc query string (?rescheduleId=...&doctorId=...&specialtyId=...) để phục vụ Đổi lịch / Đặt tái khám
 */
async function handleQueryPrefill() {
    const params = new URLSearchParams(window.location.search);
    const paramRescheduleId = params.get('rescheduleId') ? Number(params.get('rescheduleId')) : null;
    let paramSpecialtyId = params.get('specialtyId') ? Number(params.get('specialtyId')) : null;
    let paramDoctorId = params.get('doctorId') ? Number(params.get('doctorId')) : null;

    if (!paramRescheduleId && !paramSpecialtyId && !paramDoctorId) return;

    try {
        const requests = [
            api.get(paramRescheduleId ? '/specialties?includeInactive=1' : '/specialties'),
            api.get('/doctors')
        ];
        if (paramRescheduleId) {
            requests.push(api.get('/appointments'));
        }

        const [specRes, docRes, apptsRes] = await Promise.all(requests);

        if (specRes.success && Array.isArray(specRes.data)) {
            state.specialties = specRes.data;
        }
        const allDoctors = docRes.success && Array.isArray(docRes.data) ? docRes.data : [];

        if (paramRescheduleId) {
            const appts = apptsRes?.success && Array.isArray(apptsRes.data) ? apptsRes.data : [];
            const target = appts.find(a => Number(a.id) === paramRescheduleId);

            if (!target) {
                Toast.error('Không tìm thấy lịch hẹn cần đổi.');
                window.history.replaceState({}, '', 'booking.html');
                return;
            }

            if (!['pending', 'confirmed'].includes(target.status)) {
                Toast.error('Chỉ được đổi lịch khi lịch đang ở trạng thái Chờ xác nhận hoặc Đã xác nhận.');
                window.history.replaceState({}, '', 'booking.html');
                return;
            }

            state.rescheduleAppointment = {
                ...target,
                code: target.code || target.appointmentCode || '',
                time: target.slotStart || target.time || '',
                specialty: target.specialtyName || target.specialty || ''
            };
            state.reason = target.reason || '';
            state.notes = target.notes || '';
            state.selectedDate = target.date || '';
            state.selectedTime = target.slotStart || target.time || '';
            if (!paramDoctorId && target.doctorId) paramDoctorId = Number(target.doctorId);
            if (!paramSpecialtyId && target.specialtyId) paramSpecialtyId = Number(target.specialtyId);
        }

        if (paramDoctorId) {
            const doc = allDoctors.find(d => Number(d.id) === paramDoctorId);
            const docIsActive = doc && (doc.isActive !== undefined ? Boolean(doc.isActive) : doc.status === 'active');
            if (doc && docIsActive) {
                state.selectedDoctor = {
                    ...doc,
                    name: doc.displayName || doc.fullName || doc.name || '',
                    specialty: doc.specialtyName || doc.specialty || '',
                    status: 'active'
                };
                state.selectedSpecialty = state.specialties.find(s => Number(s.id) === Number(doc.specialtyId)) || {
                    id: doc.specialtyId,
                    name: doc.specialtyName || doc.specialty || '',
                    price: doc.price
                };
                state.doctors = allDoctors.filter(d => Number(d.specialtyId) === Number(doc.specialtyId));
                state.step = 3;
                return;
            }
            if (doc && !docIsActive) {
                Toast.warning('Bác sĩ được chọn hiện đang nghỉ. Vui lòng chọn bác sĩ khác.');
            }
        }

        if (paramSpecialtyId) {
            const spec = state.specialties.find(s => Number(s.id) === paramSpecialtyId);
            if (spec) {
                state.selectedSpecialty = spec;
                state.step = 2;
            }
        }
    } catch (err) {
        console.warn('[Booking] Không thể đọc thông tin đặt lịch trước:', err);
    }
}

/**
 * Render toàn bộ Wizard (Stepper + Nội dung bước hiện tại)
 */
function renderWizard() {
    const root = document.getElementById('bookingWizardRoot');
    if (!root) return;

    if (state.createdAppointment) {
        renderSuccessView(root, state.createdAppointment);
        return;
    }

    const rescheduleBannerHtml = state.rescheduleAppointment ? `
        <div class="booking-alert-banner booking-alert-banner--warning" role="status">
            <i data-lucide="calendar-sync" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
            <div>
                Bạn đang đổi lịch <strong>${escapeHtml(state.rescheduleAppointment.code)}</strong>
                (giờ cũ <strong>${escapeHtml(state.rescheduleAppointment.time)} • ${formatDate(state.rescheduleAppointment.date)}</strong>).
            </div>
        </div>
    ` : '';

    const stepperHtml = `
        ${rescheduleBannerHtml}
        <nav class="booking-stepper" aria-label="Tiến trình đặt lịch khám 4 bước">
            ${STEP_LABELS.map(item => {
                const isDone = item.step < state.step;
                const isActive = item.step === state.step;
                const cls = isActive ? 'is-active' : (isDone ? 'is-done booking-step--clickable' : '');
                if (isDone) {
                    return `
                        <button type="button" class="booking-step ${cls}" data-jump-step="${item.step}" aria-label="Quay lại Bước ${item.step}: ${item.title}">
                            <span class="booking-step__num" aria-hidden="true">✓</span>
                            <div class="booking-step__text">
                                <span class="booking-step__label">Bước ${item.step}</span>
                                <span class="booking-step__title">${item.title}</span>
                            </div>
                        </button>
                    `;
                }
                return `
                    <div class="booking-step ${cls}" ${isActive ? 'aria-current="step"' : ''}>
                        <span class="booking-step__num" aria-hidden="true">${item.step}</span>
                        <div class="booking-step__text">
                            <span class="booking-step__label">Bước ${item.step}</span>
                            <span class="booking-step__title">${item.title}</span>
                        </div>
                    </div>
                `;
            }).join('')}
        </nav>
        <div id="bookingStepBody"></div>
    `;

    root.innerHTML = stepperHtml;

    root.querySelectorAll('[data-jump-step]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetStep = Number(btn.dataset.jumpStep);
            if (targetStep >= 1 && targetStep < state.step) {
                state.step = targetStep;
                renderWizard();
            }
        });
    });

    const bodyEl = document.getElementById('bookingStepBody');
    if (state.step === 1) renderStep1(bodyEl);
    else if (state.step === 2) renderStep2(bodyEl);
    else if (state.step === 3) renderStep3(bodyEl);
    else if (state.step === 4) renderStep4(bodyEl);

    refreshIcons(root);
}

/* ============================================================
   BƯỚC 1: CHỌN CHUYÊN KHOA
   ============================================================ */
async function renderStep1(container) {
    container.innerHTML = `
        <section class="booking-panel" aria-labelledby="step1Title">
            <div class="booking-panel__header">
                <div>
                    <h2 class="booking-panel__title" id="step1Title">1. Chọn chuyên khoa khám</h2>
                    <p class="booking-panel__subtitle">Tìm kiếm hoặc chọn chuyên khoa phù hợp với nhu cầu thăm khám của bạn.</p>
                </div>
                <div class="booking-search-wrap">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                    <input type="search" id="specialtySearchInput" class="form-input"
                        placeholder="Tìm chuyên khoa (vd: Tim mạch)"
                        value="${escapeHtml(state.searchQuery)}"
                        aria-label="Tìm kiếm chuyên khoa">
                </div>
            </div>
            <div id="specialtyListArea"></div>
        </section>
    `;
    refreshIcons(container);

    const searchInput = document.getElementById('specialtySearchInput');
    const listArea = document.getElementById('specialtyListArea');

    const loadSpecialties = async () => {
        if (state.specialties.length === 0) {
            renderSkeleton(listArea, 2);
            try {
                const res = await api.get('/specialties');
                if (!res.success) throw new Error(res.message || 'Không tải được chuyên khoa');
                state.specialties = res.data || [];
            } catch (err) {
                renderErrorState(listArea, {
                    message: err.message || 'Không thể tải danh sách chuyên khoa.',
                    onRetry: loadSpecialties
                });
                return;
            }
        }
        drawSpecialties(listArea);
    };

    searchInput?.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        drawSpecialties(listArea);
    });

    await loadSpecialties();
}

/**
 * Render danh sách thẻ chuyên khoa ở Bước 1 kèm thẻ gợi ý Trợ lý AI khi bệnh nhân chưa rõ khoa cần khám
 */
function drawSpecialties(listArea) {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.specialties.filter(s =>
        !q ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.description && s.description.toLowerCase().includes(q))
    );

    if (filtered.length === 0) {
        renderEmptyState(listArea, {
            icon: 'search-x',
            title: 'Không tìm thấy chuyên khoa phù hợp',
            description: `Không có chuyên khoa nào khớp với từ khóa "${state.searchQuery}".`,
            actionText: 'Xóa bộ lọc',
            onAction: () => {
                state.searchQuery = '';
                const input = document.getElementById('specialtySearchInput');
                if (input) input.value = '';
                drawSpecialties(listArea);
            }
        });
        return;
    }

    const getSpecialtyIconSvg = (iconName) => {
        const icons = {
            'heart-pulse': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/></svg>',
            'hand': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
            'ear': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0"/><path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4"/></svg>',
            'baby': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12h.01"/><path d="M15 12h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/></svg>',
            'heart-handshake': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M12 5 9.04 7.96a2.17 2.17 0 0 0 0 3.08c.82.82 2.13.85 3 .07l2.07-1.9a2.82 2.82 0 0 1 3.79 0l2.96 2.66"/><path d="m18 15-2-2"/><path d="m15 18-2-2"/></svg>',
            'stethoscope': '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>'
        };
        return icons[iconName] || icons.stethoscope;
    };

    const cardsHtml = filtered.map(spec => {
        const isSelected = state.selectedSpecialty && Number(state.selectedSpecialty.id) === Number(spec.id);
        return `
            <button type="button" class="booking-option-card ${isSelected ? 'is-selected' : ''}" data-specialty-id="${spec.id}">
                <div class="booking-option-card__top">
                    <div class="booking-option-card__icon" aria-hidden="true">
                        ${getSpecialtyIconSvg(spec.icon || 'stethoscope')}
                    </div>
                    ${isSelected ? '<span class="badge badge-primary">Đã chọn</span>' : ''}
                </div>
                <h3 class="booking-option-card__title">${escapeHtml(spec.name)}</h3>
                <p class="booking-option-card__desc">${escapeHtml(spec.description || '')}</p>
                <div class="booking-option-card__meta">
                    <span>${spec.doctorCount || 0} bác sĩ</span>
                    <strong>${formatCurrency(spec.price || 300000)}</strong>
                </div>
            </button>
        `;
    }).join('');

    const unknownCardHtml = `
        <button type="button" class="booking-option-card booking-option-card--ai" data-open-ai-chat="1">
            <div class="booking-option-card__top">
                <div class="booking-option-card__icon" aria-hidden="true">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>
                </div>
                <span class="badge badge-info">Gợi ý AI</span>
            </div>
            <h3 class="booking-option-card__title">Chưa biết khám khoa nào?</h3>
            <p class="booking-option-card__desc">Mô tả triệu chứng với trợ lý AI MediSmart để được gợi ý chuyên khoa phù hợp.</p>
            <div class="booking-option-card__meta">
                <span>Mở trợ lý tư vấn</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </div>
        </button>
    `;

    listArea.innerHTML = `<div class="booking-specialty-grid">${cardsHtml}${unknownCardHtml}</div>`;
    refreshIcons(listArea);

    listArea.querySelector('[data-open-ai-chat]')?.addEventListener('click', (e) => {
        openAiChatPanel(e.currentTarget);
    });

    listArea.querySelectorAll('[data-specialty-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const specId = Number(btn.dataset.specialtyId);
            const chosen = state.specialties.find(s => Number(s.id) === specId);
            if (!chosen) return;

            if (!state.selectedSpecialty || Number(state.selectedSpecialty.id) !== specId) {
                state.selectedSpecialty = chosen;
                state.selectedDoctor = null;
                state.selectedDate = '';
                state.selectedTime = '';
                state.doctors = [];
                state.slots = [];
            }
            state.step = 2;
            renderWizard();
        });
    });
}

/* ============================================================
   BƯỚC 2: CHỌN BÁC SĨ
   ============================================================ */
/**
 * Render bước 2: Chọn bác sĩ thuộc chuyên khoa đã chọn từ GET /api/doctors
 */
async function renderStep2(container) {
    const specName = state.selectedSpecialty ? state.selectedSpecialty.name : '';
    container.innerHTML = `
        <section class="booking-panel" aria-labelledby="step2Title">
            <div class="booking-panel__header">
                <div>
                    <h2 class="booking-panel__title" id="step2Title">2. Chọn bác sĩ phụ trách</h2>
                    <p class="booking-panel__subtitle">Chuyên khoa đã chọn: <strong>${escapeHtml(specName)}</strong></p>
                </div>
            </div>

            <div id="doctorListArea"></div>

            <div class="booking-wizard-footer">
                <button type="button" class="btn btn-outline" id="btnBackToStep1">
                    <i data-lucide="arrow-left" aria-hidden="true"></i>
                    <span>Quay lại</span>
                </button>
            </div>
        </section>
    `;
    refreshIcons(container);

    document.getElementById('btnBackToStep1')?.addEventListener('click', () => {
        state.step = 1;
        renderWizard();
    });

    const listArea = document.getElementById('doctorListArea');

    const loadDoctors = async () => {
        renderSkeleton(listArea, 2);
        try {
            const res = await api.get(`/doctors?specialtyId=${encodeURIComponent(state.selectedSpecialty.id)}`);
            if (!res.success) throw new Error(res.message || 'Không tải được danh sách bác sĩ');
            state.doctors = res.data || [];
            drawDoctors(listArea);
        } catch (err) {
            renderErrorState(listArea, {
                message: err.message || 'Không thể tải danh sách bác sĩ.',
                onRetry: loadDoctors
            });
        }
    };

    await loadDoctors();
}

/**
 * Render lưới thẻ bác sĩ (hiển thị trạng thái đang khám / tạm nghỉ và phí khám)
 */
function drawDoctors(listArea) {
    if (!state.doctors || state.doctors.length === 0) {
        renderEmptyState(listArea, {
            icon: 'user-x',
            title: 'Chưa có bác sĩ ở chuyên khoa này',
            description: 'Vui lòng chọn chuyên khoa khác hoặc liên hệ phòng khám để được hỗ trợ.',
            actionText: 'Chọn chuyên khoa khác',
            onAction: () => {
                state.step = 1;
                renderWizard();
            }
        });
        return;
    }

    const html = state.doctors.map(rawDoc => {
        const doc = {
            ...rawDoc,
            name: rawDoc.displayName || rawDoc.fullName || rawDoc.name || '',
            specialty: rawDoc.specialtyName || rawDoc.specialty || '',
            status: rawDoc.isActive !== undefined ? (rawDoc.isActive ? 'active' : 'inactive') : (rawDoc.status || 'active')
        };
        const isActive = doc.status === 'active';
        const isSelected = state.selectedDoctor && Number(state.selectedDoctor.id) === Number(doc.id);
        const initials = getInitials(doc.name);

        return `
            <button type="button"
                class="booking-option-card ${isSelected ? 'is-selected' : ''} ${!isActive ? 'is-disabled' : ''}"
                data-doctor-id="${doc.id}"
                ${!isActive ? 'disabled aria-disabled="true"' : ''}>
                <div class="booking-doctor-card__head">
                    <div class="booking-doctor-card__avatar" aria-hidden="true">${escapeHtml(initials)}</div>
                    <div class="booking-doctor-card__info">
                        <h3 class="booking-doctor-card__name">${escapeHtml(doc.name)}</h3>
                        <div class="booking-doctor-card__spec">${escapeHtml(doc.specialty)}</div>
                    </div>
                    ${!isActive
                        ? `<span class="badge badge-secondary">Tạm nghỉ</span>`
                        : (isSelected ? '<span class="badge badge-primary">Đã chọn</span>' : '<span class="badge badge-success">Đang khám</span>')
                    }
                </div>
                <div class="booking-option-card__meta">
                    <span>${escapeHtml(doc.title || 'Bác sĩ chuyên khoa')} • ${Number(doc.defaultSlotMinutes || 20)} phút/lượt</span>
                    <strong>${formatCurrency(doc.price || state.selectedSpecialty?.price || 300000)}</strong>
                </div>
            </button>
        `;
    }).join('');

    listArea.innerHTML = `<div class="booking-doctor-grid">${html}</div>`;
    refreshIcons(listArea);

    listArea.querySelectorAll('[data-doctor-id]:not(:disabled)').forEach(btn => {
        btn.addEventListener('click', () => {
            const docId = Number(btn.dataset.doctorId);
            const rawChosen = state.doctors.find(d => Number(d.id) === docId);
            const isActive = rawChosen && (rawChosen.isActive !== undefined ? Boolean(rawChosen.isActive) : rawChosen.status === 'active');
            if (!rawChosen || !isActive) return;

            const chosen = {
                ...rawChosen,
                name: rawChosen.displayName || rawChosen.fullName || rawChosen.name || '',
                specialty: rawChosen.specialtyName || rawChosen.specialty || '',
                status: 'active'
            };

            if (!state.selectedDoctor || Number(state.selectedDoctor.id) !== docId) {
                state.selectedDoctor = chosen;
                state.selectedDate = '';
                state.selectedTime = '';
                state.slots = [];
            }
            state.step = 3;
            renderWizard();
        });
    });
}

/* ============================================================
   BƯỚC 3: CHỌN NGÀY & KHUNG GIỜ
   ============================================================ */
/**
 * Render bước 3: Dải chọn 14 ngày khám tới và các khung giờ sáng/chiều khả dụng
 */
async function renderStep3(container) {
    const doc = state.selectedDoctor;
    const days = buildUpcomingDays(doc);

    // Tự động chọn ngày khả dụng đầu tiên nếu chưa chọn hoặc ngày đã chọn không hợp lệ
    if (!state.selectedDate || days.find(d => d.date === state.selectedDate)?.disabled) {
        const firstAvailable = days.find(d => !d.disabled);
        state.selectedDate = firstAvailable ? firstAvailable.date : days[0].date;
        state.selectedTime = '';
    }

    const estimatedPrice = doc.price || state.selectedSpecialty?.price || 300000;
    container.innerHTML = `
        <section class="booking-panel" aria-labelledby="step3Title">
            <div class="booking-panel__header">
                <div>
                    <h2 class="booking-panel__title" id="step3Title">3. Chọn ngày & khung giờ khám</h2>
                    <p class="booking-panel__subtitle">
                        Bác sĩ: <strong>${escapeHtml(doc.name)}</strong> (${escapeHtml(doc.specialty)})
                    </p>
                    <div class="booking-context-pill" aria-label="Thông tin đã chọn">
                        <span>Chuyên khoa: ${escapeHtml(state.selectedSpecialty?.name || doc.specialty)}</span>
                        <span aria-hidden="true">•</span>
                        <span>Phí dự kiến: ${formatCurrency(estimatedPrice)}</span>
                    </div>
                </div>
            </div>

            <div class="booking-date-scroll-hint">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
                <span>Chọn ngày khám (vuốt ngang trên điện thoại để xem 14 ngày tới):</span>
            </div>

            <div class="booking-date-strip" role="listbox" aria-label="Chọn ngày khám">
                ${days.map(d => `
                    <button type="button"
                        class="booking-date-chip ${state.selectedDate === d.date ? 'is-selected' : ''}"
                        data-date="${d.date}"
                        ${d.disabled ? 'disabled aria-disabled="true"' : ''}
                        aria-selected="${state.selectedDate === d.date}">
                        <span class="booking-date-chip__weekday">${d.weekdayLabel}</span>
                        <span class="booking-date-chip__day">${d.dayMonth}</span>
                        <span class="booking-date-chip__note">${d.note || '&nbsp;'}</span>
                    </button>
                `).join('')}
            </div>

            <div class="booking-slot-legend">
                <span class="booking-slot-legend__item"><span class="booking-slot-legend__dot booking-slot-legend__dot--free" aria-hidden="true"></span> Còn trống</span>
                <span class="booking-slot-legend__item"><span class="booking-slot-legend__dot booking-slot-legend__dot--selected" aria-hidden="true"></span> ✓ Đang chọn</span>
                <span class="booking-slot-legend__item"><span class="booking-slot-legend__dot booking-slot-legend__dot--booked" aria-hidden="true"></span> — Đã đầy</span>
            </div>

            <div id="patientConflictBanner"></div>
            <div id="slotsArea"></div>

            <div class="booking-wizard-footer">
                <button type="button" class="btn btn-outline" id="btnBackToStep2">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
                    <span>Quay lại</span>
                </button>
                <div class="booking-wizard-footer__next">
                    <span class="booking-step-hint" id="step3SelectHint" ${state.selectedTime ? 'style="display: none;"' : ''}>Chọn một khung giờ để tiếp tục</span>
                    <button type="button" class="btn btn-primary" id="btnNextToStep4" ${!state.selectedTime ? 'disabled aria-disabled="true"' : ''}>
                        <span>Tiếp tục xác nhận</span>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                    </button>
                </div>
            </div>
        </section>
    `;
    refreshIcons(container);

    document.getElementById('btnBackToStep2')?.addEventListener('click', () => {
        state.step = 2;
        renderWizard();
    });

    document.getElementById('btnNextToStep4')?.addEventListener('click', () => {
        if (!state.selectedDate || !state.selectedTime) {
            Toast.warning('Vui lòng chọn ngày và khung giờ khám.');
            return;
        }
        state.step = 4;
        renderWizard();
    });

    container.querySelectorAll('.booking-date-chip:not(:disabled)').forEach(btn => {
        btn.addEventListener('click', async () => {
            const newDate = btn.dataset.date;
            if (newDate === state.selectedDate) return;
            state.selectedDate = newDate;
            state.selectedTime = '';
            container.querySelectorAll('.booking-date-chip').forEach(c => {
                const active = c.dataset.date === newDate;
                c.classList.toggle('is-selected', active);
                c.setAttribute('aria-selected', String(active));
            });
            const nextBtn = document.getElementById('btnNextToStep4');
            const hintEl = document.getElementById('step3SelectHint');
            if (nextBtn) {
                nextBtn.disabled = true;
                nextBtn.setAttribute('aria-disabled', 'true');
            }
            if (hintEl) hintEl.style.display = '';
            await loadSlotsAndAppointments();
        });
    });

    await loadSlotsAndAppointments();
}

/**
 * Gọi API GET /api/slots và GET /api/appointments để lấy khung giờ trống và kiểm tra trùng lịch của bệnh nhân
 */
async function loadSlotsAndAppointments() {
    const slotsArea = document.getElementById('slotsArea');
    if (!slotsArea) return;

    renderSkeleton(slotsArea, 2);

    try {
        const excludeParam = state.rescheduleAppointment
            ? `&excludeAppointmentId=${encodeURIComponent(state.rescheduleAppointment.id)}`
            : '';
        const [slotsRes, apptsRes] = await Promise.all([
            api.get(`/slots?doctorId=${encodeURIComponent(state.selectedDoctor.id)}&date=${encodeURIComponent(state.selectedDate)}${excludeParam}`),
            api.get('/appointments').catch(() => ({ success: true, data: [] }))
        ]);

        if (!slotsRes.success) throw new Error(slotsRes.message || 'Không tải được khung giờ khám.');

        const rawSlots = Array.isArray(slotsRes.data) ? slotsRes.data : (slotsRes.data?.slots || []);
        const anyAvail = rawSlots.some(s => s.available);
        state.slotsMeta = {
            isAvailable: rawSlots.length > 0,
            allExpiredToday: state.selectedDate === getTodayVnDateStr() && rawSlots.length > 0 && !anyAvail,
            reason: rawSlots.length === 0 ? 'Bác sĩ không có lịch khám vào ngày này.' : ''
        };
        state.slots = rawSlots;
        state.myAppointments = apptsRes.success
            ? (apptsRes.data || []).map(a => ({
                ...a,
                code: a.code || a.appointmentCode || '',
                time: a.slotStart || a.time || '',
                specialty: a.specialtyName || a.specialty || ''
            }))
            : [];

        drawSlots(slotsArea);
        updatePatientConflictBanner();
    } catch (err) {
        renderErrorState(slotsArea, {
            message: err.message || 'Không thể tải khung giờ khám. Vui lòng thử lại.',
            onRetry: loadSlotsAndAppointments
        });
    }
}

/**
 * Phân nhóm khung giờ buổi sáng / buổi chiều và render các chip chọn giờ
 */
function drawSlots(slotsArea) {
    if (!state.slotsMeta.isAvailable || state.slots.length === 0) {
        const isExpiredToday = Boolean(state.slotsMeta.allExpiredToday);
        renderEmptyState(slotsArea, {
            icon: 'calendar-off',
            title: isExpiredToday ? 'Hôm nay đã hết giờ khám' : 'Không có khung giờ trống',
            description: isExpiredToday
                ? 'Các khung giờ còn lại hôm nay đã qua hoặc sát giờ. Vui lòng chọn ngày khám khác ở dải ngày phía trên.'
                : (state.slotsMeta.reason || 'Bác sĩ không có lịch khám vào ngày này. Vui lòng chọn ngày khác.')
        });
        return;
    }

    const getSlotHour = (slot) => Number.parseInt(String(slot?.time || '').split(':')[0], 10);
    const morning = state.slots.filter((s) => s.period === 'morning' || (!s.period && getSlotHour(s) < 12));
    const afternoon = state.slots.filter((s) => s.period === 'afternoon' || (!s.period && !(getSlotHour(s) < 12)));

    const renderGroup = (title, icon, list) => `
        <div class="booking-slots-section">
            <h3 class="booking-slots-section__title">
                <i data-lucide="${icon}" style="width: 15px; height: 15px;" aria-hidden="true"></i>
                <span>${title}</span>
            </h3>
            <div class="booking-slots-grid">
                ${list.map(slot => {
                    const isBooked = !slot.available;
                    const isSelected = !isBooked && state.selectedTime === slot.time;
                    let subLabel = '';
                    if (isBooked) {
                        subLabel = slot.reason === 'past' ? 'Đã qua' : 'Đã đầy';
                    } else if (isSelected) {
                        subLabel = '✓ Đang chọn';
                    } else if (Number(slot.maxPerSlot) > 1 && (slot.remainingCount === 1 || slot.remainingCount === 2)) {
                        subLabel = `Còn ${slot.remainingCount} chỗ`;
                    }
                    return `
                        <button type="button"
                            class="booking-slot-chip ${isBooked ? 'is-booked' : ''} ${isSelected ? 'is-selected' : ''}"
                            data-slot-time="${slot.time}"
                            ${isBooked ? 'disabled aria-disabled="true"' : ''}
                            aria-pressed="${isSelected}">
                            <span>${slot.time}</span>
                            ${subLabel ? `<span class="booking-slot-chip__sub">${subLabel}</span>` : ''}
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    `;

    slotsArea.innerHTML = `
        ${morning.length ? renderGroup('Buổi sáng', 'sun', morning) : ''}
        ${afternoon.length ? renderGroup('Buổi chiều', 'sunset', afternoon) : ''}
    `;
    refreshIcons(slotsArea);

    slotsArea.querySelectorAll('.booking-slot-chip:not(:disabled)').forEach(btn => {
        btn.addEventListener('click', () => {
            state.selectedTime = btn.dataset.slotTime;
            drawSlots(slotsArea);
            updatePatientConflictBanner();
            const nextBtn = document.getElementById('btnNextToStep4');
            const hintEl = document.getElementById('step3SelectHint');
            if (nextBtn) {
                nextBtn.disabled = false;
                nextBtn.removeAttribute('aria-disabled');
            }
            if (hintEl) hintEl.style.display = 'none';
        });
    });
}

/**
 * Kiểm tra bệnh nhân có lịch hẹn đang hoạt động nào khác trùng ngày và giờ vừa chọn hay không
 */
function findPatientSameSlotConflict() {
    if (!state.selectedDate || !state.selectedTime) return null;
    const excludeId = state.rescheduleAppointment ? Number(state.rescheduleAppointment.id) : null;
    return state.myAppointments.find(a =>
        (!excludeId || Number(a.id) !== excludeId) &&
        a.date === state.selectedDate &&
        a.time === state.selectedTime &&
        ACTIVE_STATUSES.includes(a.status)
    ) || null;
}

/**
 * Cập nhật banner cảnh báo trùng khung giờ ở Bước 3 nếu phát hiện lịch hẹn trùng
 */
function updatePatientConflictBanner() {
    const bannerEl = document.getElementById('patientConflictBanner');
    if (!bannerEl) return;

    const conflict = findPatientSameSlotConflict();
    if (!conflict) {
        bannerEl.innerHTML = '';
        return;
    }

    bannerEl.innerHTML = `
        <div class="booking-alert-banner booking-alert-banner--warning" role="alert">
            <i data-lucide="alert-triangle" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
            <div>
                <strong>Cảnh báo trùng lịch:</strong> Bạn đã có lịch hẹn <strong>${escapeHtml(conflict.code)}</strong>
                với ${escapeHtml(conflict.doctorName)} vào lúc <strong>${escapeHtml(conflict.time)} ngày ${formatDate(conflict.date)}</strong>.
                Vui lòng cân nhắc chọn khung giờ khác để tránh trùng giờ khám.
            </div>
        </div>
    `;
    refreshIcons(bannerEl);
}

/* ============================================================
   BƯỚC 4: XÁC NHẬN & GỬI ĐẶT LỊCH
   ============================================================ */
/**
 * Render bước 4: Tóm tắt lịch hẹn, biểu mẫu lý do khám/ghi chú, xác nhận cam kết và xử lý submit
 */
function renderStep4(container) {
    const doc = state.selectedDoctor;
    const spec = state.selectedSpecialty;
    const fee = doc?.price || spec?.price || 300000;
    const conflict = findPatientSameSlotConflict();

    container.innerHTML = `
        <section class="booking-panel" aria-labelledby="step4Title">
            <div class="booking-panel__header">
                <div>
                    <h2 class="booking-panel__title" id="step4Title">4. Xác nhận thông tin đặt lịch</h2>
                    <p class="booking-panel__subtitle">Kiểm tra lại thông tin trước khi gửi yêu cầu đặt lịch khám.</p>
                </div>
            </div>

            <div class="booking-alert-banner booking-alert-banner--danger" role="note">
                <i data-lucide="phone-forwarded" style="width: 18px; height: 18px; flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
                <div>
                    <strong>Lưu ý khẩn cấp:</strong> Nếu có dấu hiệu nguy hiểm, không chờ lịch hẹn, gọi <a href="tel:115" style="color: inherit; font-weight: 700; text-decoration: underline;">115</a>.
                </div>
            </div>

            ${conflict ? `
                <div class="booking-alert-banner booking-alert-banner--warning" role="alert">
                    <i data-lucide="alert-triangle" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
                    <div>
                        Bạn đang có lịch <strong>${escapeHtml(conflict.code)}</strong> cùng khung giờ <strong>${escapeHtml(conflict.time)} (${formatDate(conflict.date)})</strong>.
                    </div>
                </div>
            ` : ''}

            <div class="booking-confirm-grid">
                <div class="booking-summary-box">
                    <h3 style="font-size: var(--font-size-md); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-3) 0;">Tóm tắt lịch hẹn</h3>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Chuyên khoa</span>
                        <span class="booking-summary-row__value">${escapeHtml(spec?.name || doc.specialty)}</span>
                    </div>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Bác sĩ</span>
                        <span class="booking-summary-row__value">${escapeHtml(doc.name)}</span>
                    </div>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Ngày khám</span>
                        <span class="booking-summary-row__value">${formatDate(state.selectedDate)}</span>
                    </div>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Giờ khám</span>
                        <span class="booking-summary-row__value">${escapeHtml(state.selectedTime)}</span>
                    </div>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Phòng khám</span>
                        <span class="booking-summary-row__value">${escapeHtml(doc.room || 'Phòng khám tổng quát')}</span>
                    </div>
                    <div class="booking-summary-row">
                        <span class="booking-summary-row__label">Phí khám dự kiến</span>
                        <span class="booking-summary-row__value" style="color: var(--primary); font-size: var(--font-size-lg);">${formatCurrency(fee)}</span>
                    </div>
                </div>

                <form id="bookingConfirmForm" novalidate>
                    <!-- [S] Đặt cho người thân (patient_relations): sẽ bổ sung bộ chọn hồ sơ ở phase mở rộng -->
                    <!-- [S] Xác thực OTP trước khi chốt lịch: sẽ bổ sung bước OTP ở phase mở rộng -->

                    <div class="form-group">
                        <label for="bookingReasonInput" class="form-label">Lý do khám / Triệu chứng <span class="required">*</span></label>
                        <textarea id="bookingReasonInput" class="form-textarea" rows="3" maxlength="${REASON_MAX_LEN}"
                            placeholder="Mô tả ngắn gọn lý do khám hoặc triệu chứng hiện tại..." required>${escapeHtml(state.reason)}</textarea>
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                            <span class="form-error" id="bookingReasonError"></span>
                            <span style="font-size: var(--font-size-xs); color: var(--text-muted);" id="reasonCharCount">${state.reason.length}/${REASON_MAX_LEN}</span>
                        </div>
                    </div>

                    <div class="form-group">
                        <label for="bookingNotesInput" class="form-label">Ghi chú thêm cho bác sĩ (tùy chọn)</label>
                        <textarea id="bookingNotesInput" class="form-textarea" rows="2" maxlength="${NOTES_MAX_LEN}"
                            placeholder="Tiền sử dị ứng, thuốc đang sử dụng...">${escapeHtml(state.notes)}</textarea>
                    </div>

                    <div class="form-group">
                        <label class="form-check" style="align-items: flex-start; gap: 10px; cursor: pointer;">
                            <input type="checkbox" id="bookingAgreeCheckbox" ${state.agreed ? 'checked' : ''} style="margin-top: 3px;" required>
                            <span style="font-size: var(--font-size-sm); color: var(--text-secondary); line-height: 1.5;">
                                Tôi xác nhận thông tin trên là chính xác và đồng ý đến trước giờ hẹn 15 phút để làm thủ tục tiếp nhận.
                            </span>
                        </label>
                        <span class="form-error" id="bookingAgreeError"></span>
                    </div>

                    <div class="booking-wizard-footer">
                        <button type="button" class="btn btn-outline" id="btnBackToStep3">
                            <i data-lucide="arrow-left" aria-hidden="true"></i>
                            <span>Quay lại</span>
                        </button>
                        <button type="submit" class="btn btn-primary" id="btnSubmitBooking">
                            <i data-lucide="calendar-check" aria-hidden="true"></i>
                            <span>${state.rescheduleAppointment ? 'Xác nhận đổi lịch' : 'Xác nhận đặt lịch'}</span>
                        </button>
                    </div>
                </form>
            </div>
        </section>
    `;
    refreshIcons(container);

    const reasonInput = document.getElementById('bookingReasonInput');
    const notesInput = document.getElementById('bookingNotesInput');
    const agreeCheck = document.getElementById('bookingAgreeCheckbox');
    const reasonError = document.getElementById('bookingReasonError');
    const agreeError = document.getElementById('bookingAgreeError');
    const charCount = document.getElementById('reasonCharCount');

    reasonInput?.addEventListener('input', () => {
        state.reason = reasonInput.value;
        if (charCount) charCount.textContent = `${state.reason.length}/${REASON_MAX_LEN}`;
        if (reasonError) reasonError.textContent = '';
        reasonInput.classList.remove('error');
    });

    notesInput?.addEventListener('input', () => {
        state.notes = notesInput.value;
    });

    agreeCheck?.addEventListener('change', () => {
        state.agreed = agreeCheck.checked;
        if (agreeError) agreeError.textContent = '';
    });

    document.getElementById('btnBackToStep3')?.addEventListener('click', () => {
        state.step = 3;
        renderWizard();
    });

    document.getElementById('bookingConfirmForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.submitting) return;

        const reasonTrimmed = (reasonInput?.value || '').trim();
        let valid = true;
        let firstInvalidEl = null;

        if (!reasonTrimmed) {
            if (reasonError) reasonError.textContent = 'Vui lòng nhập lý do khám (ví dụ: Đau đầu, ho 3 ngày hoặc tái khám định kỳ).';
            reasonInput?.classList.add('error');
            reasonInput?.setAttribute('aria-invalid', 'true');
            firstInvalidEl = reasonInput;
            valid = false;
        } else if (reasonTrimmed.length > REASON_MAX_LEN) {
            if (reasonError) reasonError.textContent = `Lý do khám tối đa ${REASON_MAX_LEN} ký tự. Vui lòng viết ngắn gọn hơn.`;
            reasonInput?.classList.add('error');
            reasonInput?.setAttribute('aria-invalid', 'true');
            firstInvalidEl = reasonInput;
            valid = false;
        } else {
            reasonInput?.removeAttribute('aria-invalid');
        }

        if (!agreeCheck?.checked) {
            if (agreeError) agreeError.textContent = 'Vui lòng tích chọn ô xác nhận thông tin ở trên trước khi đặt lịch.';
            agreeCheck?.setAttribute('aria-invalid', 'true');
            if (!firstInvalidEl) firstInvalidEl = agreeCheck;
            valid = false;
        } else {
            agreeCheck?.removeAttribute('aria-invalid');
        }

        if (!valid) {
            firstInvalidEl?.focus();
            return;
        }

        if (conflict) {
            const proceed = await confirmDialog({
                title: 'Xác nhận đặt trùng khung giờ?',
                message: `Bạn đã có lịch <strong>${escapeHtml(conflict.code)}</strong> lúc <strong>${escapeHtml(conflict.time)} ngày ${formatDate(conflict.date)}</strong>. Bạn vẫn muốn đặt thêm lịch này?`,
                confirmText: 'Vẫn đặt lịch',
                cancelText: 'Chọn giờ khác',
                type: 'warning'
            });
            if (!proceed) {
                state.step = 3;
                renderWizard();
                return;
            }
        }

        await submitBooking(reasonTrimmed);
    });
}

/**
 * Gửi yêu cầu đặt lịch mới (POST /api/appointments) hoặc đổi lịch (PATCH /api/patients/me/appointments/:id)
 */
async function submitBooking(reasonTrimmed) {
    const submitBtn = document.getElementById('btnSubmitBooking');
    state.submitting = true;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('btn-loading');
    }

    try {
        const isReschedule = Boolean(state.rescheduleAppointment);
        const startTimeStr = `${state.selectedDate} ${state.selectedTime}`;
        const combinedReason = state.notes.trim()
            ? `${reasonTrimmed} (${state.notes.trim()})`.slice(0, 255)
            : reasonTrimmed;

        const res = isReschedule
            ? await api.patch(`/patients/me/appointments/${state.rescheduleAppointment.id}`, {
                doctorId: state.selectedDoctor.id,
                startTime: startTimeStr,
                reason: combinedReason,
                rescheduleReason: 'Bệnh nhân đổi lịch hẹn trực tuyến'
            })
            : await api.post('/appointments', {
                specialtyId: state.selectedSpecialty?.id || state.selectedDoctor.specialtyId,
                doctorId: state.selectedDoctor.id,
                date: state.selectedDate,
                slotStart: state.selectedTime,
                reason: combinedReason
            });

        if (!res.success || !res.data) {
            throw new Error(res.message || 'Không thể xử lý lịch hẹn.');
        }

        const apptData = {
            ...res.data,
            code: res.data.code || res.data.appointmentCode || '',
            specialty: res.data.specialtyName || res.data.specialty || state.selectedSpecialty?.name || '',
            doctorName: res.data.doctorName || state.selectedDoctor?.name || '',
            date: res.data.date || state.selectedDate,
            time: res.data.slotStart || res.data.time || state.selectedTime,
            reason: res.data.reason || reasonTrimmed
        };

        state.wasRescheduled = isReschedule;
        state.createdAppointment = apptData;
        state.rescheduleAppointment = null;
        await refreshPortalNotifications();
        Toast.success(isReschedule ? `Đã đổi lịch ${apptData.code} thành công!` : `Đặt lịch thành công! Mã lịch: ${apptData.code}`);
        renderWizard();
    } catch (err) {
        const msg = err.message || 'Đặt lịch thất bại. Vui lòng thử lại.';
        if (msg.toLowerCase().includes('vừa có người đặt')) {
            Toast.error(msg);
            state.selectedTime = '';
            state.step = 3;
            renderWizard();
        } else {
            Toast.error(msg);
        }
    } finally {
        state.submitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.classList.remove('btn-loading');
        }
    }
}

/* ============================================================
   MÀN HÌNH THÀNH CÔNG
   ============================================================ */
/**
 * Hiển thị màn hình đặt lịch / đổi lịch thành công kèm mã lịch hẹn và nút điều hướng
 */
function renderSuccessView(root, appt) {
    root.innerHTML = `
        <section class="booking-success-card" aria-labelledby="bookingSuccessTitle">
            <div class="booking-success-card__icon" aria-hidden="true">
                <i data-lucide="check-circle-2" style="width: 34px; height: 34px;"></i>
            </div>
            <h2 id="bookingSuccessTitle" style="font-size: var(--font-size-2xl); margin: 0 0 6px 0;">
                ${state.wasRescheduled ? 'Đã đổi lịch thành công!' : 'Đặt lịch khám thành công!'}
            </h2>
            <p style="font-size: var(--font-size-sm); color: var(--text-secondary); margin: 0;">
                ${state.wasRescheduled
                    ? 'Thông tin lịch hẹn của bạn đã được cập nhật và đang chờ phòng khám xác nhận lại.'
                    : 'Yêu cầu đặt lịch của bạn đã được ghi nhận và đang chờ phòng khám xác nhận.'}
            </p>
            <div class="booking-success-card__code">${escapeHtml(appt.code)}</div>
            <div style="margin-bottom: var(--space-5);">${renderStatusBadge(appt.status || 'pending')}</div>

            <div class="booking-summary-box booking-success-card__details">
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">Chuyên khoa</span>
                    <span class="booking-summary-row__value">${escapeHtml(appt.specialty)}</span>
                </div>
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">Bác sĩ</span>
                    <span class="booking-summary-row__value">${escapeHtml(appt.doctorName)}</span>
                </div>
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">Thời gian khám</span>
                    <span class="booking-summary-row__value">${escapeHtml(appt.time)} • ${formatDate(appt.date)}</span>
                </div>
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">Lý do khám</span>
                    <span class="booking-summary-row__value">${escapeHtml(appt.reason)}</span>
                </div>
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">Phí khám dự kiến</span>
                    <span class="booking-summary-row__value" style="color: var(--primary);">${formatCurrency(appt.price || 300000)}</span>
                </div>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: center;">
                <a href="appointments.html" class="btn btn-primary">
                    <i data-lucide="calendar-clock" aria-hidden="true"></i>
                    <span>Xem lịch hẹn của tôi</span>
                </a>
                <button type="button" class="btn btn-outline" id="btnBookAnother">
                    <i data-lucide="calendar-plus" aria-hidden="true"></i>
                    <span>Đặt lịch khác</span>
                </button>
            </div>
        </section>
    `;
    refreshIcons(root);

    document.getElementById('btnBookAnother')?.addEventListener('click', () => {
        state.step = 1;
        state.selectedSpecialty = null;
        state.selectedDoctor = null;
        state.selectedDate = '';
        state.selectedTime = '';
        state.reason = '';
        state.notes = '';
        state.agreed = false;
        state.createdAppointment = null;
        state.rescheduleAppointment = null;
        state.wasRescheduled = false;
        window.history.replaceState({}, '', 'booking.html');
        renderWizard();
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initBookingPage);
}
