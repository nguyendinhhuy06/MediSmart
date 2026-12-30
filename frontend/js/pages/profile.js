/**
 * MediSmart - Patient Profile Page (ES Module)
 * 5 mục dạng Tab (Desktop) / Accordion (Mobile):
 * 1. Thông tin cá nhân  2. Sức khỏe cơ bản  3. Bảo mật  4. Thông báo  5. Quyền riêng tư
 */

import { initPatientShell, renderPatientHeaderUser } from './patient-shell.js';
import { api } from '../api.js';
import { logout, changePassword } from '../auth.js';
import { refreshIcons } from '../app.js';
import { formatDate, escapeHtml } from '../utils/helpers.js';
import {
    Toast,
    confirmDialog,
    renderSkeleton,
    renderErrorState
} from '../components/portal-ui.js';

const SECTIONS = [
    { id: 'personal', title: 'Thông tin cá nhân', icon: 'user-round' },
    { id: 'health', title: 'Sức khỏe cơ bản', icon: 'heart-pulse' },
    { id: 'security', title: 'Bảo mật', icon: 'shield-check' },
    { id: 'notifications', title: 'Thông báo', icon: 'bell' },
    { id: 'privacy', title: 'Quyền riêng tư', icon: 'lock' }
];

const SEVERITY_MAP = {
    mild: { label: 'Nhẹ', badgeClass: 'badge-info' },
    moderate: { label: 'Vừa', badgeClass: 'badge-warning' },
    severe: { label: 'Nặng', badgeClass: 'badge-danger' }
};

const GENDER_LABEL_MAP = {
    male: 'Nam',
    female: 'Nữ',
    other: 'Khác'
};

const state = {
    activeSection: 'personal',
    profile: null,
    relations: [],
    insuranceCards: [],
    clinicSettings: {},

    isEditingPersonal: false,
    isDirtyPersonal: false,
    savingPersonal: false,
    savingAllergy: false,
    savingCondition: false,
    savingRelation: false,
    savingPassword: false,
    savingNotif: false
};

/**
 * Khởi tạo trang Hồ sơ cá nhân bệnh nhân, thiết lập cảnh báo rời trang khi có thay đổi chưa lưu và tải dữ liệu.
 */
export async function initProfilePage() {
    const allowed = await initPatientShell({ activePage: 'profile' });
    if (!allowed) return;

    window.addEventListener('beforeunload', (e) => {
        if (state.isEditingPersonal && state.isDirtyPersonal) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    await loadProfileData();
}

/** Tải đồng thời thông tin cá nhân, người thân, thẻ BHYT và cấu hình phòng khám từ API. */
async function loadProfileData() {
    const root = document.getElementById('profilePageRoot');
    if (root) renderSkeleton(root, 3);

    try {
        const [meRes, relRes, cardsRes, settingsRes] = await Promise.all([
            api.get('/patients/me'),
            api.get('/patients/me/relations').catch(() => ({ success: true, data: [] })),
            api.get('/patients/me/insurance-cards').catch(() => ({ success: true, data: [] })),
            api.get('/clinic-settings').catch(() => ({ success: true, data: {} }))
        ]);

        if (!meRes.success || !meRes.data) {
            throw new Error(meRes.message || 'Không tải được hồ sơ cá nhân.');
        }

        state.profile = meRes.data;
        state.relations = Array.isArray(relRes?.data) ? relRes.data : [];
        state.insuranceCards = Array.isArray(cardsRes?.data) ? cardsRes.data : [];
        state.clinicSettings = settingsRes?.success ? (settingsRes.data || {}) : {};
        renderProfilePage();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err.message || 'Không thể tải thông tin hồ sơ. Vui lòng thử lại.',
                onRetry: loadProfileData
            });
        }
    }
}

/** Tải lại thông tin hồ sơ cá nhân từ GET /api/patients/me. */
async function reloadMeProfile() {
    const res = await api.get('/patients/me');
    if (res?.success && res.data) {
        state.profile = res.data;
    }
}

/** Tải lại danh sách hồ sơ người thân từ GET /api/patients/me/relations. */
async function reloadRelations() {
    const res = await api.get('/patients/me/relations');
    if (res?.success && Array.isArray(res.data)) {
        state.relations = res.data;
    }
}

/** Render toàn bộ cấu trúc Tab (Desktop) và Accordion (Mobile) cho 5 mục hồ sơ cá nhân. */
function renderProfilePage() {
    const root = document.getElementById('profilePageRoot');
    if (!root || !state.profile) return;

    const tabsHtml = `
        <div class="profile-tabs" role="tablist" aria-label="Danh mục hồ sơ cá nhân">
            ${SECTIONS.map(sec => {
                const active = state.activeSection === sec.id;
                return `
                    <button type="button"
                        class="profile-tab-btn ${active ? 'is-active' : ''}"
                        role="tab"
                        aria-selected="${active}"
                        data-profile-tab="${sec.id}">
                        <i data-lucide="${sec.icon}" style="width: 16px; height: 16px;" aria-hidden="true"></i>
                        <span>${sec.title}</span>
                    </button>
                `;
            }).join('')}
        </div>
    `;

    const sectionsHtml = SECTIONS.map(sec => {
        const isOpen = state.activeSection === sec.id;
        return `
            <section class="profile-section-card ${isOpen ? 'is-open' : ''}" data-profile-section="${sec.id}">
                <button type="button"
                    class="profile-accordion-btn"
                    aria-expanded="${isOpen}"
                    data-profile-accordion="${sec.id}">
                    <span class="profile-accordion-btn__left">
                        <i data-lucide="${sec.icon}" style="width: 18px; height: 18px; color: var(--primary);" aria-hidden="true"></i>
                        <span>${sec.title}</span>
                    </span>
                    <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" style="width: 18px; height: 18px;" aria-hidden="true"></i>
                </button>
                <div class="profile-section-body" id="profileSectionBody_${sec.id}"></div>
            </section>
        `;
    }).join('');

    root.innerHTML = `${tabsHtml}<div class="profile-sections">${sectionsHtml}</div>`;

    renderPersonalSection();
    renderHealthSection();
    renderSecuritySection();
    renderNotificationSection();
    renderPrivacySection();

    bindTabAndAccordionEvents(root);
    refreshIcons(root);
}

/**
 * Gắn sự kiện chuyển đổi giữa các Tab trên desktop và Accordion trên mobile.
 * @param {HTMLElement} root - Phần tử gốc chứa các tab và section hồ sơ.
 */
function bindTabAndAccordionEvents(root) {
    const switchSection = (secId) => {
        state.activeSection = secId;
        root.querySelectorAll('.profile-tab-btn').forEach(btn => {
            const active = btn.dataset.profileTab === secId;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        root.querySelectorAll('.profile-section-card').forEach(card => {
            const open = card.dataset.profileSection === secId;
            card.classList.toggle('is-open', open);
            const accBtn = card.querySelector('.profile-accordion-btn');
            if (accBtn) accBtn.setAttribute('aria-expanded', String(open));
        });
    };

    root.querySelectorAll('[data-profile-tab]').forEach(btn => {
        btn.addEventListener('click', () => switchSection(btn.dataset.profileTab));
    });

    root.querySelectorAll('[data-profile-accordion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const secId = btn.dataset.profileAccordion;
            const card = btn.closest('.profile-section-card');
            const willOpen = !card?.classList.contains('is-open');
            if (willOpen) {
                switchSection(secId);
            } else {
                card.classList.remove('is-open');
                btn.setAttribute('aria-expanded', 'false');
            }
        });
    });
}

/* ============================================================
   1. THÔNG TIN CÁ NHÂN
   ============================================================ */
/** Render mục Thông tin cá nhân (định danh chỉ đọc + form chỉnh sửa SĐT, email, địa chỉ, liên hệ khẩn cấp). */
function renderPersonalSection() {
    const body = document.getElementById('profileSectionBody_personal');
    if (!body) return;

    const p = state.profile;
    const editing = state.isEditingPersonal;
    const hotlineDisplay = state.clinicSettings.hotlineDisplay || '1900 1234';
    const hotlineTel = state.clinicSettings.hotlineTel || '19001234';
    const genderLabel = GENDER_LABEL_MAP[p.gender] || p.gender || 'Chưa cập nhật';

    body.innerHTML = `
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: var(--space-4);">
            <div>
                <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 4px 0;">Thông tin định danh & Liên hệ</h2>
                <p style="font-size: var(--font-size-xs); color: var(--text-secondary); margin: 0;">
                    Thông tin định danh do lễ tân quản lý. Cần thay đổi? Liên hệ phòng khám:
                    <a href="tel:${escapeHtml(hotlineTel)}" style="color: var(--primary); font-weight: 600;">${escapeHtml(hotlineDisplay)}</a>
                </p>
            </div>
            ${!editing ? `
                <button type="button" class="btn btn-outline btn-sm" id="btnStartEditPersonal">
                    <i data-lucide="pencil" aria-hidden="true"></i>
                    <span>Chỉnh sửa</span>
                </button>
            ` : ''}
        </div>

        <!-- Định danh chỉ đọc -->
        <div class="profile-readonly-grid">
            <div>
                <div class="profile-readonly-item__label">Mã bệnh nhân</div>
                <div class="profile-readonly-item__value">${escapeHtml(p.patientCode || '—')}</div>
            </div>
            <div>
                <div class="profile-readonly-item__label">Họ và tên</div>
                <div class="profile-readonly-item__value">${escapeHtml(p.fullName || '')}</div>
            </div>
            <div>
                <div class="profile-readonly-item__label">Ngày sinh</div>
                <div class="profile-readonly-item__value">${p.dateOfBirth ? formatDate(p.dateOfBirth) : 'Chưa cập nhật'}</div>
            </div>
            <div>
                <div class="profile-readonly-item__label">Giới tính</div>
                <div class="profile-readonly-item__value">${escapeHtml(genderLabel)}</div>
            </div>
        </div>

        <form id="personalProfileForm" novalidate>
            <div class="profile-form-grid-2">
                <div class="form-group">
                    <label for="profilePhoneInput" class="form-label">Số điện thoại <span class="required">*</span></label>
                    <input type="tel" inputmode="tel" id="profilePhoneInput" class="form-input"
                        value="${escapeHtml(p.phone || '')}" ${!editing ? 'disabled' : ''} required>
                    <span class="form-error" id="err_phone"></span>
                </div>

                <div class="form-group">
                    <label for="profileEmailInput" class="form-label">Email</label>
                    <input type="email" id="profileEmailInput" class="form-input"
                        value="${escapeHtml(p.email || '')}" ${!editing ? 'disabled' : ''}>
                    <span class="form-error" id="err_email"></span>
                </div>
            </div>

            <div class="form-group">
                <label for="profileAddressInput" class="form-label">Địa chỉ liên hệ</label>
                <input type="text" id="profileAddressInput" class="form-input"
                    value="${escapeHtml(p.address || '')}" ${!editing ? 'disabled' : ''}>
                <span class="form-error" id="err_address"></span>
            </div>

            <h3 style="font-size: var(--font-size-md); font-weight: var(--font-weight-semibold); margin: var(--space-5) 0 var(--space-3) 0;">
                Người liên hệ khẩn cấp
            </h3>

            <div class="profile-form-grid-2">
                <div class="form-group">
                    <label for="profileEcNameInput" class="form-label">Họ tên người liên hệ</label>
                    <input type="text" id="profileEcNameInput" class="form-input"
                        value="${escapeHtml(p.emergencyContactName || '')}" ${!editing ? 'disabled' : ''}>
                    <span class="form-error" id="err_ecName"></span>
                </div>

                <div class="form-group">
                    <label for="profileEcPhoneInput" class="form-label">Số điện thoại khẩn cấp</label>
                    <input type="tel" inputmode="tel" id="profileEcPhoneInput" class="form-input"
                        value="${escapeHtml(p.emergencyContactPhone || '')}" ${!editing ? 'disabled' : ''}>
                    <span class="form-error" id="err_ecPhone"></span>
                </div>
            </div>

            ${editing ? `
                <div style="display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4);">
                    <button type="submit" class="btn btn-primary" id="btnSavePersonal">
                        <i data-lucide="save" aria-hidden="true"></i>
                        <span>Lưu thay đổi</span>
                    </button>
                    <button type="button" class="btn btn-outline" id="btnCancelEditPersonal">Hủy</button>
                </div>
            ` : ''}
        </form>
    `;

    refreshIcons(body);

    // Nút bật chế độ chỉnh sửa và hủy chỉnh sửa thông tin cá nhân
    document.getElementById('btnStartEditPersonal')?.addEventListener('click', () => {
        state.isEditingPersonal = true;
        state.isDirtyPersonal = false;
        renderPersonalSection();
    });

    document.getElementById('btnCancelEditPersonal')?.addEventListener('click', () => {
        state.isEditingPersonal = false;
        state.isDirtyPersonal = false;
        renderPersonalSection();
    });

    const form = document.getElementById('personalProfileForm');
    if (form && editing) {
        const fieldMap = {
            phone: { input: document.getElementById('profilePhoneInput'), err: document.getElementById('err_phone') },
            email: { input: document.getElementById('profileEmailInput'), err: document.getElementById('err_email') },
            address: { input: document.getElementById('profileAddressInput'), err: document.getElementById('err_address') },
            ecName: { input: document.getElementById('profileEcNameInput'), err: document.getElementById('err_ecName') },
            ecPhone: { input: document.getElementById('profileEcPhoneInput'), err: document.getElementById('err_ecPhone') }
        };

        Object.values(fieldMap).forEach(({ input, err }) => {
            input?.addEventListener('input', () => {
                state.isDirtyPersonal = true;
                input.classList.remove('error');
                if (err) err.textContent = '';
            });
        });

        // Xác thực dữ liệu và gửi PATCH /api/patients/me cập nhật thông tin liên hệ
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (state.savingPersonal) return;

            Object.values(fieldMap).forEach(({ input, err }) => {
                input?.classList.remove('error');
                if (err) err.textContent = '';
            });

            const phone = fieldMap.phone.input.value.trim();
            const email = fieldMap.email.input.value.trim();
            const address = fieldMap.address.input.value.trim();
            const ecName = fieldMap.ecName.input.value.trim();
            const ecPhone = fieldMap.ecPhone.input.value.trim();

            let valid = true;
            const setFieldError = (key, msg) => {
                fieldMap[key]?.input?.classList.add('error');
                if (fieldMap[key]?.err) fieldMap[key].err.textContent = msg;
                valid = false;
            };

            if (phone && !/^(0|\+84)\d{8,10}$/.test(phone.replace(/[\s.-]/g, ''))) {
                setFieldError('phone', 'Số điện thoại không hợp lệ.');
            }
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                setFieldError('email', 'Email không đúng định dạng.');
            }
            if (ecPhone && !/^(0|\+84)\d{8,10}$/.test(ecPhone.replace(/[\s.-]/g, ''))) {
                setFieldError('ecPhone', 'Số điện thoại khẩn cấp không hợp lệ.');
            }

            if (!valid) return;

            const saveBtn = document.getElementById('btnSavePersonal');
            state.savingPersonal = true;
            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.classList.add('btn-loading');
            }

            try {
                const res = await api.patch('/patients/me', {
                    phone: phone || null,
                    email: email || null,
                    address: address || null,
                    emergencyContactName: ecName || null,
                    emergencyContactPhone: ecPhone || null
                });
                if (!res.success || !res.data) throw new Error(res.message || 'Không thể lưu thông tin.');

                state.profile = res.data;
                state.isEditingPersonal = false;
                state.isDirtyPersonal = false;

                renderPatientHeaderUser();
                renderPersonalSection();
                Toast.success('Đã cập nhật thông tin cá nhân.');
            } catch (err) {
                if (err.field && fieldMap[err.field]) {
                    setFieldError(err.field, err.message);
                }
                Toast.error(err.message || 'Không thể cập nhật thông tin.');
            } finally {
                state.savingPersonal = false;
                if (saveBtn) {
                    saveBtn.disabled = false;
                    saveBtn.classList.remove('btn-loading');
                }
            }
        });
    }
}

/* ============================================================
   2. SỨC KHỎE CƠ BẢN (DỊ ỨNG & BỆNH NỀN)
   ============================================================ */
/** Render mục Sức khỏe cơ bản gồm danh sách/biểu mẫu thêm xóa dị ứng và bệnh nền. */
function renderHealthSection() {
    const body = document.getElementById('profileSectionBody_health');
    if (!body) return;

    const allergies = state.profile.allergies || [];
    const conditions = state.profile.conditions || [];

    body.innerHTML = `
        <div class="booking-alert-banner booking-alert-banner--warning" role="note">
            <i data-lucide="info" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
            <div>Thông tin này giúp bác sĩ kê đơn an toàn hơn. Bác sĩ sẽ xác nhận lại khi khám.</div>
        </div>

        <!-- Dị ứng -->
        <div style="margin-bottom: var(--space-6);">
            <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-3) 0;">Dị ứng</h2>
            <form id="addAllergyForm" class="profile-form-grid-2" style="align-items: end;" novalidate>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="allergyNameInput" class="form-label">Tên tác nhân dị ứng <span class="required">*</span></label>
                    <input type="text" id="allergyNameInput" class="form-input" placeholder="Ví dụ: Penicillin, Hải sản...">
                    <span class="form-error" id="err_allergyName"></span>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="allergySeveritySelect" class="form-label">Mức độ</label>
                    <select id="allergySeveritySelect" class="form-select">
                        <option value="mild">Nhẹ</option>
                        <option value="moderate" selected>Vừa</option>
                        <option value="severe">Nặng</option>
                    </select>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="allergyNoteInput" class="form-label">Ghi chú (tùy chọn)</label>
                    <input type="text" id="allergyNoteInput" class="form-input" placeholder="Biểu hiện: nổi mẩn, khó thở...">
                </div>
                <div>
                    <button type="submit" class="btn btn-primary" id="btnAddAllergy">
                        <i data-lucide="plus" aria-hidden="true"></i>
                        <span>Thêm dị ứng</span>
                    </button>
                </div>
            </form>

            <div class="profile-health-list">
                ${allergies.length === 0
                    ? '<p style="font-size: var(--font-size-sm); color: var(--text-muted); margin: 0;">Chưa có mục dị ứng nào được khai báo.</p>'
                    : allergies.map(a => {
                        const sev = SEVERITY_MAP[a.severity] || SEVERITY_MAP.moderate;
                        const isClinic = a.canEdit === false || a.isClinicRecorded === true;
                        return `
                            <div class="profile-health-item">
                                <div>
                                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                        <strong>${escapeHtml(a.allergen)}</strong>
                                        <span class="badge ${sev.badgeClass}">Mức độ: ${sev.label}</span>
                                        ${isClinic ? '<span class="badge badge-secondary" style="font-size: 11px;">Do phòng khám nhập</span>' : ''}
                                    </div>
                                    ${a.reaction ? `<div style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-top: 4px;">${escapeHtml(a.reaction)}</div>` : ''}
                                    <div class="profile-health-item__meta">
                                        Ghi nhận: ${formatDate(a.createdAt)}${isClinic ? ' • Do phòng khám nhập' : ''}
                                    </div>
                                </div>
                                ${isClinic
                                    ? '<span style="font-size: 12px; color: var(--text-muted); white-space: nowrap;">Do phòng khám nhập</span>'
                                    : `<button type="button" class="btn btn-outline btn-sm" data-delete-allergy="${a.id}" style="color: var(--danger); border-color: var(--danger);" aria-label="Xóa dị ứng ${escapeHtml(a.allergen)}">
                                        <i data-lucide="trash-2" aria-hidden="true"></i>
                                        <span>Xóa</span>
                                    </button>`}
                            </div>
                        `;
                    }).join('')}
            </div>
        </div>

        <!-- Bệnh nền -->
        <div>
            <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-3) 0;">Bệnh nền</h2>
            <form id="addConditionForm" class="profile-form-grid-2" style="align-items: end;" novalidate>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="conditionNameInput" class="form-label">Tên bệnh nền <span class="required">*</span></label>
                    <input type="text" id="conditionNameInput" class="form-input" placeholder="Ví dụ: Tăng huyết áp, Đái tháo đường...">
                    <span class="form-error" id="err_conditionName"></span>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="conditionNoteInput" class="form-label">Ghi chú (tùy chọn)</label>
                    <input type="text" id="conditionNoteInput" class="form-input" placeholder="Thời gian phát hiện, thuốc đang dùng...">
                </div>
                <div>
                    <button type="submit" class="btn btn-primary" id="btnAddCondition">
                        <i data-lucide="plus" aria-hidden="true"></i>
                        <span>Thêm bệnh nền</span>
                    </button>
                </div>
            </form>

            <div class="profile-health-list">
                ${conditions.length === 0
                    ? '<p style="font-size: var(--font-size-sm); color: var(--text-muted); margin: 0;">Chưa có bệnh nền nào được khai báo.</p>'
                    : conditions.map(c => {
                        const isClinic = c.canEdit === false || c.isClinicRecorded === true;
                        return `
                        <div class="profile-health-item">
                            <div>
                                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                    <strong>${escapeHtml(c.conditionName)}</strong>
                                    ${isClinic ? '<span class="badge badge-secondary" style="font-size: 11px;">Do phòng khám nhập</span>' : ''}
                                </div>
                                ${c.note ? `<div style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-top: 4px;">${escapeHtml(c.note)}</div>` : ''}
                                <div class="profile-health-item__meta">
                                    Ghi nhận: ${formatDate(c.createdAt)}${isClinic ? ' • Do phòng khám nhập' : ''}
                                </div>
                            </div>
                            ${isClinic
                                ? '<span style="font-size: 12px; color: var(--text-muted); white-space: nowrap;">Do phòng khám nhập</span>'
                                : `<button type="button" class="btn btn-outline btn-sm" data-delete-condition="${c.id}" style="color: var(--danger); border-color: var(--danger);" aria-label="Xóa bệnh nền ${escapeHtml(c.conditionName)}">
                                    <i data-lucide="trash-2" aria-hidden="true"></i>
                                    <span>Xóa</span>
                                </button>`}
                        </div>
                    `;
                    }).join('')}
            </div>
        </div>
    `;

    refreshIcons(body);

    // Thêm dị ứng
    document.getElementById('addAllergyForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.savingAllergy) return;

        const nameInput = document.getElementById('allergyNameInput');
        const sevSelect = document.getElementById('allergySeveritySelect');
        const noteInput = document.getElementById('allergyNoteInput');
        const errEl = document.getElementById('err_allergyName');
        const addBtn = document.getElementById('btnAddAllergy');

        const name = (nameInput?.value || '').trim();
        if (!name) {
            nameInput?.classList.add('error');
            if (errEl) errEl.textContent = 'Vui lòng nhập tên dị ứng.';
            return;
        }

        state.savingAllergy = true;
        if (addBtn) { addBtn.disabled = true; addBtn.classList.add('btn-loading'); }

        try {
            await api.post('/patients/me/allergies', {
                allergen: name,
                severity: sevSelect?.value || 'moderate',
                reaction: (noteInput?.value || '').trim() || null
            });
            await reloadMeProfile();
            Toast.success('Đã thêm thông tin dị ứng.');
            renderHealthSection();
        } catch (err) {
            if (errEl) errEl.textContent = err.message;
            Toast.error(err.message);
        } finally {
            state.savingAllergy = false;
            if (addBtn) { addBtn.disabled = false; addBtn.classList.remove('btn-loading'); }
        }
    });

    // Xóa dị ứng qua confirmDialog
    body.querySelectorAll('[data-delete-allergy]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = Number(btn.dataset.deleteAllergy);
            const ok = await confirmDialog({
                title: 'Xóa thông tin dị ứng?',
                message: 'Bạn có chắc chắn muốn xóa mục dị ứng này khỏi hồ sơ sức khỏe?',
                confirmText: 'Xóa',
                cancelText: 'Giữ lại',
                type: 'danger'
            });
            if (!ok) return;

            try {
                await api.delete(`/patients/me/allergies/${id}`);
                await reloadMeProfile();
                Toast.success('Đã xóa mục dị ứng.');
                renderHealthSection();
            } catch (err) {
                Toast.error(err.message || 'Không thể xóa mục dị ứng.');
            }
        });
    });

    // Thêm bệnh nền
    document.getElementById('addConditionForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.savingCondition) return;

        const nameInput = document.getElementById('conditionNameInput');
        const noteInput = document.getElementById('conditionNoteInput');
        const errEl = document.getElementById('err_conditionName');
        const addBtn = document.getElementById('btnAddCondition');

        const name = (nameInput?.value || '').trim();
        if (!name) {
            nameInput?.classList.add('error');
            if (errEl) errEl.textContent = 'Vui lòng nhập tên bệnh nền.';
            return;
        }

        state.savingCondition = true;
        if (addBtn) { addBtn.disabled = true; addBtn.classList.add('btn-loading'); }

        try {
            await api.post('/patients/me/conditions', {
                conditionName: name,
                note: (noteInput?.value || '').trim() || null
            });
            await reloadMeProfile();
            Toast.success('Đã thêm thông tin bệnh nền.');
            renderHealthSection();
        } catch (err) {
            if (errEl) errEl.textContent = err.message;
            Toast.error(err.message);
        } finally {
            state.savingCondition = false;
            if (addBtn) { addBtn.disabled = false; addBtn.classList.remove('btn-loading'); }
        }
    });

    // Xóa bệnh nền qua confirmDialog
    body.querySelectorAll('[data-delete-condition]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = Number(btn.dataset.deleteCondition);
            const ok = await confirmDialog({
                title: 'Xóa thông tin bệnh nền?',
                message: 'Bạn có chắc chắn muốn xóa bệnh nền này khỏi hồ sơ?',
                confirmText: 'Xóa',
                cancelText: 'Giữ lại',
                type: 'danger'
            });
            if (!ok) return;

            try {
                await api.delete(`/patients/me/conditions/${id}`);
                await reloadMeProfile();
                Toast.success('Đã xóa mục bệnh nền.');
                renderHealthSection();
            } catch (err) {
                Toast.error(err.message || 'Không thể xóa mục bệnh nền.');
            }
        });
    });

    // Khai báo thẻ BHYT mới
    document.getElementById('declareBhytCardForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('err_bhytCard');
        const btn = document.getElementById('btnDeclareBhytCard');
        if (errEl) errEl.textContent = '';

        const payload = {
            cardNumber: document.getElementById('bhytCardNoInput')?.value.trim() || '',
            benefitCode: Number(document.getElementById('bhytBenefitCodeSelect')?.value || 4),
            validFrom: document.getElementById('bhytValidFromInput')?.value || '',
            validTo: document.getElementById('bhytValidToInput')?.value || '',
            initialFacilityName: document.getElementById('bhytFacilityNameInput')?.value.trim() || ''
        };

        if (btn) btn.disabled = true;
        try {
            const res = await api.post('/patients/me/insurance-cards', payload);
            const cardsRes = await api.get('/patients/me/insurance-cards').catch(() => ({ data: [] }));
            state.insuranceCards = Array.isArray(cardsRes?.data) ? cardsRes.data : [];
            Toast.success(res.message || 'Đã khai báo thẻ BHYT.');
            renderHealthSection();
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể khai báo thẻ BHYT.';
            Toast.error(err?.message || 'Không thể khai báo thẻ BHYT.');
            if (btn) btn.disabled = false;
        }
    });
}

/* ============================================================
   3. BẢO MẬT (ĐỔI MẬT KHẨU + ĐĂNG XUẤT + LỊCH SỬ ĐĂNG NHẬP [S])
   ============================================================ */
/** Render mục Bảo mật: biểu mẫu đổi mật khẩu (kèm thanh đánh giá độ mạnh) và nút đăng xuất. */
function renderSecuritySection() {
    const body = document.getElementById('profileSectionBody_security');
    if (!body) return;

    body.innerHTML = `
        <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-4) 0;">Đổi mật khẩu</h2>

        <form id="changePasswordForm" style="max-width: 480px;" novalidate>
            <div class="form-group">
                <label for="currentPasswordInput" class="form-label">Mật khẩu hiện tại <span class="required">*</span></label>
                <div class="profile-password-wrap">
                    <input type="password" id="currentPasswordInput" class="form-input" autocomplete="current-password" required>
                    <button type="button" class="profile-password-toggle" data-toggle-pwd="currentPasswordInput" aria-label="Hiện hoặc ẩn mật khẩu hiện tại">
                        <i data-lucide="eye" aria-hidden="true"></i>
                    </button>
                </div>
                <span class="form-error" id="err_currentPassword"></span>
            </div>

            <div class="form-group">
                <label for="newPasswordInput" class="form-label">Mật khẩu mới <span class="required">*</span></label>
                <div class="profile-password-wrap">
                    <input type="password" id="newPasswordInput" class="form-input" autocomplete="new-password" placeholder="Tối thiểu 8 ký tự, gồm chữ và số" required>
                    <button type="button" class="profile-password-toggle" data-toggle-pwd="newPasswordInput" aria-label="Hiện hoặc ẩn mật khẩu mới">
                        <i data-lucide="eye" aria-hidden="true"></i>
                    </button>
                </div>
                <div class="profile-strength-bars" aria-hidden="true">
                    <div class="profile-strength-bar" id="pwdBar1"></div>
                    <div class="profile-strength-bar" id="pwdBar2"></div>
                    <div class="profile-strength-bar" id="pwdBar3"></div>
                    <div class="profile-strength-bar" id="pwdBar4"></div>
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--text-muted); margin-top: 4px;" id="pwdStrengthText">Độ mạnh: Chưa nhập</div>
                <span class="form-error" id="err_newPassword"></span>
            </div>

            <div class="form-group">
                <label for="confirmPasswordInput" class="form-label">Nhập lại mật khẩu mới <span class="required">*</span></label>
                <div class="profile-password-wrap">
                    <input type="password" id="confirmPasswordInput" class="form-input" autocomplete="new-password" required>
                    <button type="button" class="profile-password-toggle" data-toggle-pwd="confirmPasswordInput" aria-label="Hiện hoặc ẩn mật khẩu nhập lại">
                        <i data-lucide="eye" aria-hidden="true"></i>
                    </button>
                </div>
                <span class="form-error" id="err_confirmPassword"></span>
            </div>

            <button type="submit" class="btn btn-primary" id="btnChangePassword">
                <i data-lucide="key-round" aria-hidden="true"></i>
                <span>Cập nhật mật khẩu</span>
            </button>
        </form>

        <hr style="border: none; border-top: 1px solid var(--border-light); margin: var(--space-6) 0;">

        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-5);">
            <div>
                <h3 style="font-size: var(--font-size-md); font-weight: var(--font-weight-bold); margin: 0 0 4px 0;">Phiên đăng nhập</h3>
                <p style="font-size: var(--font-size-xs); color: var(--text-secondary); margin: 0;">Đăng xuất khỏi thiết bị hiện tại để bảo vệ thông tin y tế.</p>
            </div>
            <button type="button" class="btn btn-danger btn-sm" id="btnProfileLogout">
                <i data-lucide="log-out" aria-hidden="true"></i>
                <span>Đăng xuất</span>
            </button>
        </div>

        <div style="background-color: var(--bg); border: 1px dashed var(--border); border-radius: var(--radius-xl); padding: var(--space-4);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <strong style="font-size: var(--font-size-sm);">Lịch sử đăng nhập [S]</strong>
                <span class="badge badge-secondary">Sắp có</span>
            </div>
            <p style="font-size: var(--font-size-xs); color: var(--text-muted); margin: 6px 0 0 0;">
                Danh sách thiết bị và thời điểm đăng nhập gần đây đang được hoàn thiện – sắp có.
            </p>
        </div>
    `;

    refreshIcons(body);

    // Hiện/ẩn mật khẩu
    body.querySelectorAll('[data-toggle-pwd]').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = document.getElementById(btn.dataset.togglePwd);
            if (!target) return;
            const show = target.type === 'password';
            target.type = show ? 'text' : 'password';
            btn.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}" aria-hidden="true"></i>`;
            btn.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
            refreshIcons(btn);
        });
    });

    const curInput = document.getElementById('currentPasswordInput');
    const newInput = document.getElementById('newPasswordInput');
    const cfmInput = document.getElementById('confirmPasswordInput');
    const errMap = {
        currentPassword: document.getElementById('err_currentPassword'),
        newPassword: document.getElementById('err_newPassword'),
        confirmPassword: document.getElementById('err_confirmPassword')
    };

    // Đánh giá độ mạnh mật khẩu theo 4 tiêu chí và cập nhật thanh hiển thị
    const updateStrength = (pwd) => {
        const bars = [1, 2, 3, 4].map(n => document.getElementById(`pwdBar${n}`));
        const txt = document.getElementById('pwdStrengthText');
        bars.forEach(b => { if (b) b.className = 'profile-strength-bar'; });
        if (!pwd) {
            if (txt) txt.textContent = 'Độ mạnh: Chưa nhập';
            return;
        }
        let score = 0;
        if (pwd.length >= 8) score++;
        if (/[A-Za-z]/.test(pwd) && /\d/.test(pwd)) score++;
        if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
        if (/[^A-Za-z0-9]/.test(pwd) || pwd.length >= 12) score++;

        const levels = [
            { label: 'Rất yếu', cls: 'is-weak' },
            { label: 'Yếu', cls: 'is-weak' },
            { label: 'Trung bình', cls: 'is-fair' },
            { label: 'Khá', cls: 'is-good' },
            { label: 'Mạnh', cls: 'is-strong' }
        ];
        const info = levels[score] || levels[0];
        for (let i = 0; i < score; i++) {
            if (bars[i]) bars[i].classList.add(info.cls);
        }
        if (txt) txt.textContent = `Độ mạnh: ${info.label}`;
    };

    newInput?.addEventListener('input', () => {
        updateStrength(newInput.value);
        newInput.classList.remove('error');
        if (errMap.newPassword) errMap.newPassword.textContent = '';
    });
    curInput?.addEventListener('input', () => {
        curInput.classList.remove('error');
        if (errMap.currentPassword) errMap.currentPassword.textContent = '';
    });
    cfmInput?.addEventListener('input', () => {
        cfmInput.classList.remove('error');
        if (errMap.confirmPassword) errMap.confirmPassword.textContent = '';
    });

    // Gửi yêu cầu đổi mật khẩu qua API auth.changePassword
    document.getElementById('changePasswordForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.savingPassword) return;

        Object.values(errMap).forEach(el => { if (el) el.textContent = ''; });
        [curInput, newInput, cfmInput].forEach(i => i?.classList.remove('error'));

        const currentPassword = curInput?.value || '';
        const newPassword = newInput?.value || '';
        const confirmPassword = cfmInput?.value || '';

        let valid = true;
        if (!currentPassword) {
            if (errMap.currentPassword) errMap.currentPassword.textContent = 'Vui lòng nhập mật khẩu hiện tại.';
            curInput?.classList.add('error');
            valid = false;
        }
        if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
            if (errMap.newPassword) errMap.newPassword.textContent = 'Mật khẩu mới tối thiểu 8 ký tự, gồm cả chữ và số.';
            newInput?.classList.add('error');
            valid = false;
        } else if (newPassword === currentPassword) {
            if (errMap.newPassword) errMap.newPassword.textContent = 'Mật khẩu mới không được trùng mật khẩu cũ.';
            newInput?.classList.add('error');
            valid = false;
        }
        if (confirmPassword !== newPassword) {
            if (errMap.confirmPassword) errMap.confirmPassword.textContent = 'Mật khẩu nhập lại không khớp.';
            cfmInput?.classList.add('error');
            valid = false;
        }

        if (!valid) return;

        const btn = document.getElementById('btnChangePassword');
        state.savingPassword = true;
        if (btn) { btn.disabled = true; btn.classList.add('btn-loading'); }

        try {
            const res = await changePassword({
                oldPassword: currentPassword,
                newPassword,
                confirmPassword
            });
            Toast.success(res.message || 'Đổi mật khẩu thành công!');
            e.target.reset();
            updateStrength('');
        } catch (err) {
            if (err.field && errMap[err.field]) {
                errMap[err.field].textContent = err.message;
                const inputByField = {
                    currentPassword: curInput,
                    newPassword: newInput,
                    confirmPassword: cfmInput
                };
                inputByField[err.field]?.classList.add('error');
            }
            Toast.error(err.message || 'Không thể đổi mật khẩu.');
        } finally {
            state.savingPassword = false;
            if (btn) { btn.disabled = false; btn.classList.remove('btn-loading'); }
        }
    });

    // Xác nhận và thực hiện đăng xuất
    document.getElementById('btnProfileLogout')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
            title: 'Đăng xuất tài khoản',
            message: 'Bạn có chắc chắn muốn đăng xuất khỏi Cổng thông tin bệnh nhân?',
            confirmText: 'Đăng xuất',
            cancelText: 'Ở lại',
            type: 'danger'
        });
        if (ok) {
            logout();
        }
    });
}

/* ============================================================
   4. THÔNG BÁO
   ============================================================ */
/** Render mục Cài đặt thông báo trong website (lưu tùy chọn vào localStorage). */
function renderNotificationSection() {
    const body = document.getElementById('profileSectionBody_notifications');
    if (!body) return;

    const prefKey = 'medismart_inapp_notif_pref';
    const enabled = (() => {
        try { return localStorage.getItem(prefKey) !== '0'; } catch { return true; }
    })();

    body.innerHTML = `
        <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-4) 0;">Cài đặt thông báo</h2>

        <label class="profile-switch-row" for="inAppNotifSwitch" style="cursor: pointer;">
            <div>
                <div style="font-size: var(--font-size-base); font-weight: var(--font-weight-semibold); color: var(--text-primary);">
                    Nhận thông báo trong website
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--text-secondary); margin-top: 2px;">
                    Hiển thị thông báo khi phòng khám xác nhận, đổi giờ hoặc hủy lịch hẹn.
                </div>
            </div>
            <input type="checkbox" id="inAppNotifSwitch" class="profile-switch-input" ${enabled ? 'checked' : ''}>
        </label>

        <div class="booking-alert-banner booking-alert-banner--warning" style="margin-top: var(--space-4); margin-bottom: 0;">
            <i data-lucide="info" style="width: 18px; height: 18px; color: var(--warning); flex-shrink: 0; margin-top: 2px;" aria-hidden="true"></i>
            <div>
                <strong>Lưu ý:</strong> Tính năng nhắc lịch qua SMS / Zalo / Email sẽ được mở rộng sau.
            </div>
        </div>
    `;
    refreshIcons(body);

    document.getElementById('inAppNotifSwitch')?.addEventListener('change', (e) => {
        const nextVal = e.target.checked;
        try { localStorage.setItem(prefKey, nextVal ? '1' : '0'); } catch {}
        Toast.success(nextVal ? 'Đã bật thông báo trong website.' : 'Đã tắt thông báo trong website.');
    });
}

/* ============================================================
   5. QUYỀN RIÊNG TƯ & HỒ SƠ NGƯỜI THÂN [S]
   ============================================================ */
/** Render mục Quyền riêng tư, quản lý hồ sơ người thân và khai báo thẻ BHYT. */
function renderPrivacySection() {
    const body = document.getElementById('profileSectionBody_privacy');
    if (!body) return;

    const clinicName = state.clinicSettings.clinicName || 'Phòng khám Đa khoa Quốc tế MediSmart';
    const hotlineDisplay = state.clinicSettings.hotlineDisplay || '1900 1234';
    const hotlineTel = state.clinicSettings.hotlineTel || '19001234';
    const clinicEmail = state.clinicSettings.email || 'contact@medismart.vn';

    body.innerHTML = `
        <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-4) 0;">Quyền riêng tư & Dữ liệu cá nhân</h2>

        <div style="font-size: var(--font-size-sm); color: var(--text-secondary); line-height: 1.65; margin-bottom: var(--space-5);">
            <p style="margin: 0 0 var(--space-3) 0;">
                <strong>Dữ liệu được lưu trữ và mục đích sử dụng:</strong>
            </p>
            <ul style="margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px;">
                <li><strong>Thông tin cá nhân & liên hệ khẩn cấp:</strong> Dùng để định danh hồ sơ bệnh nhân, xác nhận lịch khám và liên hệ trong tình huống khẩn cấp.</li>
                <li><strong>Lịch hẹn, hồ sơ khám, dị ứng & bệnh nền:</strong> Hỗ trợ bác sĩ theo dõi bệnh sử, kê đơn an toàn và tránh tương tác/dị ứng thuốc.</li>
                <li><strong>Lịch sử trò chuyện với Trợ lý AI:</strong> Phục vụ gợi ý chuyên khoa và sàng lọc dấu hiệu cảnh báo ban đầu (chỉ mang tính tham khảo).</li>
            </ul>
        </div>

        <div style="background-color: var(--primary-50); border: 1px solid var(--primary-light); border-radius: var(--radius-xl); padding: var(--space-4); margin-bottom: var(--space-5); font-size: var(--font-size-sm);">
            <strong>Yêu cầu xuất hoặc xóa dữ liệu cá nhân:</strong>
            <div style="margin-top: 6px; color: var(--text-secondary);">
                Vui lòng liên hệ trực tiếp <strong>${escapeHtml(clinicName)}</strong> qua số
                <a href="tel:${escapeHtml(hotlineTel)}" style="color: var(--primary); font-weight: 600;">${escapeHtml(hotlineDisplay)}</a>
                hoặc email <a href="mailto:${escapeHtml(clinicEmail)}" style="color: var(--primary); font-weight: 600;">${escapeHtml(clinicEmail)}</a>.
            </div>
        </div>

        <div style="border: 1px solid var(--border); border-radius: var(--radius-xl); padding: var(--space-4);">
            <h3 style="font-size: var(--font-size-md); font-weight: var(--font-weight-bold); margin: 0 0 var(--space-3) 0;">
                Hồ sơ người thân (${state.relations.length})
            </h3>
            <p style="font-size: var(--font-size-xs); color: var(--text-secondary); margin: 0 0 var(--space-3) 0;">
                Thêm hồ sơ người thân (con nhỏ, cha mẹ...) để đặt lịch khám và theo dõi hồ sơ sức khỏe tập trung.
            </p>
            <form id="addRelationForm" class="profile-form-grid-2" style="align-items: end; margin-bottom: var(--space-4);" novalidate>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="relFullName" class="form-label">Họ tên người thân <span class="required">*</span></label>
                    <input type="text" id="relFullName" class="form-input" placeholder="Ví dụ: Nguyễn Minh Khang" required>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="relRelationship" class="form-label">Mối quan hệ <span class="required">*</span></label>
                    <input type="text" id="relRelationship" class="form-input" placeholder="Con, Cha, Mẹ, Vợ/Chồng..." maxlength="40" required>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="relDob" class="form-label">Ngày sinh <span class="required">*</span></label>
                    <input type="date" id="relDob" class="form-input" required>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="relGender" class="form-label">Giới tính <span class="required">*</span></label>
                    <select id="relGender" class="form-select">
                        <option value="male">Nam</option>
                        <option value="female">Nữ</option>
                        <option value="other">Khác</option>
                    </select>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="relPhone" class="form-label">Số điện thoại (tùy chọn)</label>
                    <input type="tel" id="relPhone" class="form-input" placeholder="09xxxxxxxx">
                </div>
                <div>
                    <button type="submit" class="btn btn-primary" id="btnAddRelation">
                        <i data-lucide="user-plus" aria-hidden="true"></i>
                        <span>Thêm người thân</span>
                    </button>
                </div>
            </form>

            <div class="profile-health-list">
                ${state.relations.length === 0
                    ? '<p style="font-size: var(--font-size-sm); color: var(--text-muted); margin: 0;">Chưa có hồ sơ người thân nào được liên kết.</p>'
                    : state.relations.map((r) => `
                        <div class="profile-health-item">
                            <div>
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <strong>${escapeHtml(r.fullName)}</strong>
                                    <span class="badge badge-info">${escapeHtml(r.relationship)}</span>
                                    <span class="badge badge-neutral">${escapeHtml(r.patientCode || '')}</span>
                                </div>
                                <div class="profile-health-item__meta">
                                    Ngày sinh: ${r.dateOfBirth ? formatDate(r.dateOfBirth) : '—'} • ${escapeHtml(GENDER_LABEL_MAP[r.gender] || '—')}${r.phone ? ` • ${escapeHtml(r.phone)}` : ''}
                                </div>
                            </div>
                            <button type="button" class="btn btn-outline btn-sm" data-delete-relation="${r.id ?? r.relationId}" style="color: var(--danger); border-color: var(--danger);">
                                Gỡ liên kết
                            </button>
                        </div>
                    `).join('')}
            </div>
        </div>

        <!-- Thẻ BHYT của bệnh nhân -->
        <div style="margin-top: var(--space-6); padding-top: var(--space-5); border-top: 1px solid var(--border-light);">
            <h2 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); margin: 0 0 4px 0;">Thẻ Bảo hiểm Y tế (BHYT)</h2>
            <p style="font-size: var(--font-size-xs); color: var(--text-secondary); margin: 0 0 var(--space-3) 0;">
                Khai báo thông tin thẻ BHYT để lễ tân đối chiếu và xác nhận khi đến khám. Thẻ đã xác nhận không thể tự chỉnh sửa; khai thẻ mới không làm mất thẻ cũ.
            </p>
            <form id="declareBhytCardForm" class="profile-form-grid-2" style="align-items: end; margin-bottom: var(--space-4);" novalidate>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="bhytCardNoInput" class="form-label">Mã thẻ BHYT (15 ký tự hoặc 10 số) <span class="required">*</span></label>
                    <input type="text" id="bhytCardNoInput" class="form-input" placeholder="VD: DN4012345678901" maxlength="20">
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="bhytBenefitCodeSelect" class="form-label">Ký hiệu mức hưởng (1–5) <span class="required">*</span></label>
                    <select id="bhytBenefitCodeSelect" class="form-select">
                        <option value="1">1 — Hưởng 100%</option>
                        <option value="2">2 — Hưởng 100%</option>
                        <option value="3">3 — Hưởng 95%</option>
                        <option value="4" selected>4 — Hưởng 80%</option>
                        <option value="5">5 — Hưởng 100%</option>
                    </select>
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="bhytValidFromInput" class="form-label">Giá trị từ ngày <span class="required">*</span></label>
                    <input type="date" id="bhytValidFromInput" class="form-input">
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="bhytValidToInput" class="form-label">Đến ngày <span class="required">*</span></label>
                    <input type="date" id="bhytValidToInput" class="form-input">
                </div>
                <div class="form-group" style="margin-bottom: 0;">
                    <label for="bhytFacilityNameInput" class="form-label">Nơi đăng ký KCB ban đầu <span class="required">*</span></label>
                    <input type="text" id="bhytFacilityNameInput" class="form-input" placeholder="VD: Phòng khám Đa khoa MediSmart" maxlength="200">
                </div>
                <div>
                    <button type="submit" class="btn btn-primary" id="btnDeclareBhytCard">
                        <i data-lucide="shield-plus" aria-hidden="true"></i>
                        <span>Khai báo thẻ BHYT</span>
                    </button>
                </div>
            </form>
            <div id="err_bhytCard" class="form-error" style="margin-bottom: 8px;"></div>

            <div class="profile-health-list">
                ${(state.insuranceCards || []).length === 0
                    ? '<p style="font-size: var(--font-size-sm); color: var(--text-muted); margin: 0;">Chưa có thẻ BHYT nào được khai báo.</p>'
                    : state.insuranceCards.map((c) => {
                        const stMap = {
                            verified: { label: 'Đã xác nhận', cls: 'badge-success' },
                            pending: { label: 'Chờ xác minh', cls: 'badge-warning' },
                            rejected: { label: 'Từ chối', cls: 'badge-danger' }
                        };
                        const st = stMap[c.verificationStatus] || stMap.pending;
                        return `
                            <div class="profile-health-item">
                                <div>
                                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                        <strong>${escapeHtml(c.cardNumber)}</strong>
                                        <span class="badge badge-info">Mức hưởng: ${escapeHtml(String(c.benefitCode))}</span>
                                        <span class="badge ${st.cls}">${escapeHtml(st.label)}</span>
                                    </div>
                                    <div style="font-size:var(--font-size-sm);color:var(--text-secondary);margin-top:4px;">
                                        Hạn thẻ: ${escapeHtml(formatDate(c.validFrom))} → ${escapeHtml(formatDate(c.validTo))} • Nơi ĐKKCB: ${escapeHtml(c.initialFacilityName || '—')}
                                    </div>
                                    ${c.verificationNote ? `<div class="profile-health-item__meta">Ghi chú: ${escapeHtml(c.verificationNote)}</div>` : ''}
                                </div>
                            </div>
                        `;
                    }).join('')}
            </div>
        </div>
    `;

    refreshIcons(body);

    // Xử lý submit form thêm hồ sơ người thân qua POST /api/patients/me/relations
    document.getElementById('addRelationForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.savingRelation) return;
        const fullName = document.getElementById('relFullName')?.value.trim() || '';
        const relationship = document.getElementById('relRelationship')?.value.trim() || '';
        const dateOfBirth = document.getElementById('relDob')?.value || '';
        const gender = document.getElementById('relGender')?.value || 'male';
        const phone = document.getElementById('relPhone')?.value.trim() || null;

        if (!fullName || !relationship || !dateOfBirth) {
            Toast.warning('Vui lòng nhập họ tên, mối quan hệ và ngày sinh người thân.');
            return;
        }
        state.savingRelation = true;
        const btn = document.getElementById('btnAddRelation');
        if (btn) btn.disabled = true;
        try {
            await api.post('/patients/me/relations', { fullName, relationship, dateOfBirth, gender, phone });
            await reloadRelations();
            Toast.success('Đã thêm hồ sơ người thân.');
            renderPrivacySection();
        } catch (err) {
            Toast.error(err?.message || 'Không thể thêm hồ sơ người thân.');
        } finally {
            state.savingRelation = false;
            if (btn) btn.disabled = false;
        }
    });

    // Gỡ liên kết hồ sơ người thân qua DELETE /api/patients/me/relations/:id
    body.querySelectorAll('[data-delete-relation]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const relId = Number(btn.dataset.deleteRelation);
            const ok = await confirmDialog({
                title: 'Gỡ liên kết người thân?',
                message: 'Bạn có chắc muốn gỡ liên kết hồ sơ người thân này khỏi tài khoản?',
                confirmText: 'Gỡ liên kết',
                cancelText: 'Giữ lại',
                type: 'danger'
            });
            if (!ok) return;
            try {
                await api.delete(`/patients/me/relations/${relId}`);
                await reloadRelations();
                Toast.success('Đã gỡ liên kết người thân.');
                renderPrivacySection();
            } catch (err) {
                Toast.error(err?.message || 'Không thể gỡ liên kết.');
            }
        });
    });
}

// Tự động khởi chạy trang Hồ sơ cá nhân khi DOM sẵn sàng
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initProfilePage);
}
