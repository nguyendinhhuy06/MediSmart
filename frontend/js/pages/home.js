/**
 * MediSmart - Homepage Controller (ES Module)
 * Quản lý tương tác Trang chủ: Header Sticky, ScrollSpy, Mobile Menu Drawer,
 * Modal Đặt lịch khám nhanh, Cụm nút liên hệ nổi (Zalo - Hotline - Đặt lịch),
 * Trợ lý AI và Form gửi câu hỏi tư vấn.
 */

import { auth } from '../auth.js';
import { api } from '../api.js';
import { Toast } from '../components/toast.js';
import { openSosRequestModal } from '../components/sos-request-modal.js';
import {
    detectEmergencyRedFlag,
    getOrCreatePatientConversation,
    sendPatientMessage,
    submitOfflineMessage
} from '../services/ai-chat-service.js';
import { escapeHtml, formatCurrency } from '../utils/helpers.js';
import { refreshIcons } from '../app.js';

/**
 * Khởi tạo toàn bộ tính năng tương tác trên Trang chủ công khai (header, scrollspy, drawer, modal, AI chat, form liên hệ)
 */
export function initHome() {
    const header = document.getElementById('publicHeader');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileMenuCloseBtn = document.getElementById('mobileMenuCloseBtn');
    const mobileDrawer = document.getElementById('mobileDrawer');
    const mobileDrawerBackdrop = document.getElementById('mobileDrawerBackdrop');
    const headerNav = document.getElementById('headerNav');
    const backToTopBtn = document.getElementById('backToTopBtn');

    // 1. Đồng bộ trạng thái tài khoản vào Header (nếu đã đăng nhập), cấu hình phòng khám & danh mục công khai từ BE
    updateAuthButtons();
    syncPublicClinicSettings();
    loadPublicShowcaseData();

    document.getElementById('btnPublicSosRequest')?.addEventListener('click', (e) => {
        openSosRequestModal({ triggerEl: e.currentTarget });
    });

    // 2. Sticky Header & Nút Back to top
    window.addEventListener('scroll', () => {
        const scrollY = window.scrollY;
        if (header) {
            if (scrollY > 40) {
                header.classList.add('scrolled');
            } else {
                header.classList.remove('scrolled');
            }
        }

        if (backToTopBtn) {
            if (scrollY > 400) {
                backToTopBtn.classList.add('show');
            } else {
                backToTopBtn.classList.remove('show');
            }
        }

        updateScrollSpy();
    }, { passive: true });

    if (backToTopBtn) {
        backToTopBtn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // 3. Mobile Drawer Open / Close
    function openMobileDrawer() {
        if (mobileDrawer) mobileDrawer.classList.add('open');
        if (mobileDrawerBackdrop) mobileDrawerBackdrop.classList.add('show');
        document.body.style.overflow = 'hidden';
    }

    function closeMobileDrawer() {
        if (mobileDrawer) mobileDrawer.classList.remove('open');
        if (mobileDrawerBackdrop) mobileDrawerBackdrop.classList.remove('show');
        document.body.style.overflow = '';
    }

    if (mobileMenuBtn) mobileMenuBtn.addEventListener('click', openMobileDrawer);
    if (mobileMenuCloseBtn) mobileMenuCloseBtn.addEventListener('click', closeMobileDrawer);
    if (mobileDrawerBackdrop) mobileDrawerBackdrop.addEventListener('click', closeMobileDrawer);

    // 4. Smooth Scrolling cho Anchor Links & Đóng Mobile Menu
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId === '#' || targetId === '') return;

            const targetElement = document.querySelector(targetId);
            if (targetElement) {
                e.preventDefault();
                closeMobileDrawer();

                const headerOffset = (header ? header.offsetHeight : 70) + 16;
                const elementPosition = targetElement.getBoundingClientRect().top + window.pageYOffset;
                const offsetPosition = elementPosition - headerOffset;

                window.scrollTo({
                    top: offsetPosition,
                    behavior: 'smooth'
                });
            }
        });
    });

    // 5. ScrollSpy: Tự động highlight mục menu đang xem
    const sectionIds = ['#hero', '#about', '#specialties', '#doctors', '#services', '#process', '#ai-assistant', '#testimonials', '#sos', '#contact'];
    const sections = sectionIds.map(id => document.querySelector(id)).filter(Boolean);

    function updateScrollSpy() {
        const scrollPosition = window.scrollY + 120;
        let currentSectionId = '';

        for (let i = sections.length - 1; i >= 0; i--) {
            const section = sections[i];
            if (section.offsetTop <= scrollPosition) {
                currentSectionId = '#' + section.id;
                break;
            }
        }

        if (headerNav) {
            headerNav.querySelectorAll('.nav-link').forEach(link => {
                if (link.getAttribute('href') === currentSectionId) {
                    link.classList.add('active');
                } else {
                    link.classList.remove('active');
                }
            });
        }
    }

    // 6. Modal Đặt lịch khám nhanh
    setupQuickBookingModal();

    // 7. Live AI Chatbot Simulator
    setupAiChatPreview();

    // 8. Form Liên hệ tư vấn nhanh
    setupQuickContactForm();

    // 9. Khởi tạo SVG Icons nội tuyến
    refreshIcons();
}

/**
 * Hiển thị avatar & link vào Dashboard nếu người dùng đã đăng nhập
 */
function updateAuthButtons() {
    const headerActions = document.getElementById('headerActions');
    const mobileDrawerActions = document.getElementById('mobileDrawerActions');

    if (!auth || !auth.isLoggedIn()) return;

    const user = auth.getUser();
    if (!user) return;

    const role = user.role === 'cashier' ? 'receptionist' : (user.role || 'patient');
    const redirectMap = {
        'admin':        'pages/admin/dashboard.html',
        'doctor':       'pages/doctor/dashboard.html',
        'receptionist': 'pages/reception/dashboard.html',
        'patient':      'pages/patient/dashboard.html',
        'pharmacist':   'pages/pharmacy/dashboard.html'
    };
    const targetDashboard = redirectMap[role] || 'pages/patient/dashboard.html';

    const displayName = user.name || 'Tài khoản';
    const initials = displayName.split(' ').map(w => w[0]).slice(-2).join('').toUpperCase() || 'MD';

    // Desktop Header
    if (headerActions) {
        headerActions.innerHTML = `
            <a href="${targetDashboard}" class="btn btn-outline" style="height: 40px; padding: 0 14px; gap: 8px; border-radius: 9999px;">
                <span style="width: 26px; height: 26px; border-radius: 50%; background: var(--primary); color: white; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700;">
                    ${initials}
                </span>
                <span style="font-size: 13.5px; font-weight: 600; color: var(--text-primary); max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                    ${displayName}
                </span>
                <i data-lucide="layout-dashboard" style="width: 15px; height: 15px; color: var(--primary);"></i>
            </a>
            <button type="button" class="btn btn-ghost" id="quickLogoutBtn" title="Đăng xuất" style="padding: 8px; color: var(--danger);">
                <i data-lucide="log-out" style="width: 16px; height: 16px;"></i>
            </button>
        `;
    }

    // Mobile Drawer
    if (mobileDrawerActions) {
        mobileDrawerActions.innerHTML = `
            <a href="${targetDashboard}" class="btn btn-primary" style="width: 100%; height: 44px;">
                <i data-lucide="layout-dashboard" style="width: 16px; height: 16px;"></i>
                <span>Truy cập Dashboard</span>
            </a>
            <button type="button" class="btn btn-outline" id="mobileLogoutBtn" style="width: 100%; height: 44px; color: var(--danger); border-color: var(--danger-light);">
                <i data-lucide="log-out" style="width: 16px; height: 16px;"></i>
                <span>Đăng xuất</span>
            </button>
        `;
    }

    // Logout events
    const logoutAction = () => {
        auth.logout();
        window.location.reload();
    };

    document.getElementById('quickLogoutBtn')?.addEventListener('click', logoutAction);
    document.getElementById('mobileLogoutBtn')?.addEventListener('click', logoutAction);

    refreshIcons();
}

/**
 * Quản lý Modal Đặt lịch khám nhanh
 */
function setupQuickBookingModal() {
    const bookingModal = document.getElementById('quickBookingModal');
    const bookingForm = document.getElementById('quickBookingForm');
    const closeBtn = document.getElementById('closeBookingModalBtn');
    const cancelBtn = document.getElementById('cancelBookingBtn');
    const backdrop = document.getElementById('bookingModalBackdrop');
    const specialtySelect = document.getElementById('bookingSpecialty');
    const doctorSelect = document.getElementById('bookingDoctor');
    const dateInput = document.getElementById('bookingDate');
    const timeSelect = document.getElementById('bookingTime');
    const errorBox = document.getElementById('bookingModalError');

    if (!bookingModal || !bookingForm) return;

    let specialtiesCache = [];
    let isSubmitting = false;

    const escapeHtml = (str) => String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const getVnNow = () => {
        const now = new Date();
        const todayStr = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(now);
        const hm = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(now).split(':').map(Number);
        const minutes = (hm[0] === 24 ? 0 : hm[0]) * 60 + hm[1];
        return { todayStr, minutes };
    };

    const toMinutes = (hhmm) => {
        const [h, m] = String(hhmm || '00:00').slice(0, 5).split(':').map(Number);
        return h * 60 + m;
    };

    const showModalError = (msg) => {
        if (!errorBox) return;
        if (!msg) {
            errorBox.style.display = 'none';
            errorBox.textContent = '';
            return;
        }
        errorBox.textContent = msg;
        errorBox.style.display = 'block';
    };

    // Thiết lập ngày tối thiểu là ngày hôm nay (giờ Việt Nam)
    if (dateInput) {
        const { todayStr } = getVnNow();
        dateInput.min = todayStr;
        dateInput.value = todayStr;
    }

    async function loadSpecialties() {
        if (!specialtySelect) return;
        try {
            const res = await api.get('/specialties');
            specialtiesCache = Array.isArray(res?.data) ? res.data : [];
            specialtySelect.innerHTML = [
                '<option value="">-- Chọn chuyên khoa --</option>',
                ...specialtiesCache.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
            ].join('');
        } catch (err) {
            console.warn('[QuickBooking] Không tải được danh sách chuyên khoa:', err);
        }
    }

    function resetSlotsPlaceholder(text = '-- Chọn khung giờ --') {
        if (!timeSelect) return;
        timeSelect.innerHTML = `<option value="">${escapeHtml(text)}</option>`;
        timeSelect.value = '';
    }

    async function loadDoctorsForSpecialty(specialtyId, preselectDoctorId = '') {
        if (!doctorSelect) return;
        doctorSelect.value = '';
        resetSlotsPlaceholder();

        if (!specialtyId) {
            doctorSelect.innerHTML = '<option value="">-- Bất kỳ bác sĩ sẵn sàng --</option>';
            return;
        }

        try {
            const res = await api.get(`/doctors?specialty_id=${encodeURIComponent(specialtyId)}`);
            const docs = Array.isArray(res?.data) ? res.data : [];
            if (docs.length === 0) {
                doctorSelect.innerHTML = '<option value="">Chưa có bác sĩ, hệ thống sẽ sắp xếp</option>';
                doctorSelect.value = '';
                return;
            }
            doctorSelect.innerHTML = [
                '<option value="">-- Bất kỳ bác sĩ sẵn sàng --</option>',
                ...docs.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`)
            ].join('');

            if (preselectDoctorId && docs.some((d) => String(d.id) === String(preselectDoctorId))) {
                doctorSelect.value = String(preselectDoctorId);
            } else {
                doctorSelect.value = '';
            }
        } catch (err) {
            doctorSelect.innerHTML = '<option value="">-- Bất kỳ bác sĩ sẵn sàng --</option>';
            showModalError('Không tải được danh sách bác sĩ. Vui lòng thử lại.');
        }
    }

    async function loadSlots() {
        if (!timeSelect) return;
        const specialtyId = specialtySelect?.value || '';
        const doctorId = doctorSelect?.value || '';
        const date = dateInput?.value || '';

        if (!date || (!specialtyId && !doctorId)) {
            resetSlotsPlaceholder('-- Chọn chuyên khoa và ngày --');
            return;
        }

        try {
            const qs = new URLSearchParams({ date });
            if (doctorId) qs.set('doctorId', doctorId);
            if (specialtyId) qs.set('specialtyId', specialtyId);

            const res = await api.get(`/slots?${qs.toString()}`);
            const slots = Array.isArray(res?.data) ? res.data : [];
            const { todayStr, minutes: nowMin } = getVnNow();
            const isToday = date === todayStr;
            const isPastDate = date < todayStr;

            if (!slots.length) {
                resetSlotsPlaceholder('Không có khung giờ khả dụng');
                return;
            }

            const optionsHtml = ['<option value="">-- Chọn khung giờ --</option>'];
            let firstOpen = '';

            slots.forEach((s) => {
                const slotTime = String(s.time || s.start || '').slice(0, 5);
                const slotLabel = s.label || slotTime;
                const isPastSlot = isPastDate || (isToday && toMinutes(slotTime) <= nowMin);
                const isAvailable = Boolean(s.available) && !isPastSlot;

                if (isAvailable && !firstOpen) firstOpen = slotTime;

                const suffix = isPastSlot
                    ? ' (đã qua)'
                    : (!s.available ? ' (đã kín)' : '');

                optionsHtml.push(
                    `<option value="${escapeHtml(slotTime)}" ${isAvailable ? '' : 'disabled'}>${escapeHtml(slotLabel + suffix)}</option>`
                );
            });

            timeSelect.innerHTML = optionsHtml.join('');
            timeSelect.value = firstOpen;
        } catch (err) {
            resetSlotsPlaceholder('Không tải được khung giờ');
        }
    }

    const specialtiesReady = loadSpecialties();

    specialtySelect?.addEventListener('change', async () => {
        showModalError('');
        await loadDoctorsForSpecialty(specialtySelect.value);
        await loadSlots();
    });

    doctorSelect?.addEventListener('change', async () => {
        showModalError('');
        await loadSlots();
    });

    dateInput?.addEventListener('change', async () => {
        showModalError('');
        await loadSlots();
    });

    async function openModal({ specialtyId = '', specialtyName = '', doctorId = '' } = {}) {
        showModalError('');
        await specialtiesReady;

        let targetSpecId = specialtyId ? String(specialtyId) : '';
        if (!targetSpecId && specialtyName) {
            const matched = specialtiesCache.find(
                (s) => String(s.name || '').trim().toLowerCase() === String(specialtyName).trim().toLowerCase()
            );
            if (matched) targetSpecId = String(matched.id);
        }

        if (specialtySelect) {
            specialtySelect.value = targetSpecId;
        }
        if (dateInput && !dateInput.value) {
            dateInput.value = getVnNow().todayStr;
        }

        await loadDoctorsForSpecialty(targetSpecId, doctorId);
        await loadSlots();

        bookingModal.classList.add('show');
        if (backdrop) backdrop.classList.add('show');
        document.body.style.overflow = 'hidden';
    }

    function closeModal() {
        bookingModal.classList.remove('show');
        if (backdrop) backdrop.classList.remove('show');
        document.body.style.overflow = '';
    }

    // Gắn sự kiện mở modal cho toàn bộ nút CTA Đặt lịch (kể cả phần tử render động)
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-open-booking]');
        if (!btn) return;
        e.preventDefault();
        const specialtyId = btn.getAttribute('data-specialty-id') || '';
        const specialtyName = btn.getAttribute('data-specialty') || '';
        const doctorId = btn.getAttribute('data-doctor-id') || '';
        openModal({ specialtyId, specialtyName, doctorId });
    });

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (backdrop) backdrop.addEventListener('click', closeModal);

    // Xử lý Submit đặt lịch
    bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        showModalError('');
        const fullName = document.getElementById('bookingName')?.value.trim();
        const phone = document.getElementById('bookingPhone')?.value.trim();
        const specialtyId = specialtySelect?.value;
        const doctorId = doctorSelect?.value;
        const date = dateInput?.value;
        const time = timeSelect?.value;
        const reason = document.getElementById('bookingReason')?.value.trim();

        if (!fullName || !phone || !specialtyId || !date || !time) {
            const msg = 'Vui lòng điền đầy đủ họ tên, số điện thoại, chuyên khoa, ngày và khung giờ khám.';
            showModalError(msg);
            if (Toast) Toast.warning(msg);
            return;
        }

        const submitBtn = document.getElementById('submitBookingBtn');
        const origText = submitBtn.innerHTML;
        isSubmitting = true;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `
            <span class="loading-spinner" style="width: 14px; height: 14px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang xử lý...
        `;

        try {
            const res = await api.post('/appointments', {
                patientName: fullName,
                patientPhone: phone,
                specialtyId: Number(specialtyId),
                doctorId: doctorId ? Number(doctorId) : null,
                date,
                slotStart: time,
                time,
                reason: reason || 'Khám tổng quát',
                status: 'pending'
            });

            const assignedDoc = res?.data?.doctorName ? ` (${res.data.doctorName})` : '';
            closeModal();
            bookingForm.reset();
            if (dateInput) dateInput.value = getVnNow().todayStr;
            resetSlotsPlaceholder();

            if (Toast) {
                Toast.success(
                    `Lịch hẹn của quý khách (${date} lúc ${time})${assignedDoc} đã được ghi nhận. Nhân viên phòng khám sẽ liên hệ xác nhận trong ít phút!`,
                    'Đặt lịch thành công'
                );
            }
        } catch (err) {
            const errMsg = err?.message || 'Không thể đặt lịch lúc này. Vui lòng thử lại sau.';
            showModalError(errMsg);
            if (Toast) Toast.error(errMsg);
            if (err?.statusCode === 409) {
                await loadSlots();
            }
        } finally {
            isSubmitting = false;
            submitBtn.disabled = false;
            submitBtn.innerHTML = origText;
        }
    });
}

/**
 * Tải và render Chuyên khoa, Đội ngũ bác sĩ & Dịch vụ y tế từ Backend thật
 */
async function loadPublicShowcaseData() {
    const specGrid = document.getElementById('homeSpecialtiesGrid');
    const docGrid = document.getElementById('homeDoctorsGrid');
    const svcGrid = document.getElementById('homeServicesGrid');

    const iconColors = ['blue', 'amber', 'teal', 'red', 'purple', 'indigo'];
    const avatarColors = ['', 'teal', 'purple', 'rose'];
    const categoryLabels = {
        consultation: 'Khám bệnh',
        lab: 'Xét nghiệm / CLS',
        procedure: 'Thủ thuật',
        other: 'Dịch vụ khác'
    };

    const [specRes, docRes, svcRes] = await Promise.allSettled([
        api.get('/specialties'),
        api.get('/doctors'),
        api.get('/services')
    ]);

    if (specGrid) {
        if (specRes.status === 'fulfilled' && Array.isArray(specRes.value?.data)) {
            const items = specRes.value.data;
            specGrid.innerHTML = items.length === 0
                ? '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-muted);">Chưa có chuyên khoa nào đang hoạt động.</div>'
                : items.map((s, idx) => `
                    <div class="specialty-card">
                        <div class="specialty-icon-box ${iconColors[idx % iconColors.length]}">
                            <i data-lucide="stethoscope"></i>
                        </div>
                        <h3>${escapeHtml(s.name)}</h3>
                        <p>${escapeHtml(s.description || 'Thăm khám, chẩn đoán và theo dõi điều trị chuyên sâu cùng đội ngũ bác sĩ giàu kinh nghiệm.')}</p>
                        <button type="button" class="specialty-action-btn" data-open-booking data-specialty-id="${escapeHtml(String(s.id))}" data-specialty="${escapeHtml(s.name)}">
                            <span>Đặt lịch chuyên khoa</span>
                            <i data-lucide="arrow-right" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                `).join('');
        } else {
            specGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--danger);">Không tải được danh sách chuyên khoa.</div>';
        }
    }

    if (docGrid) {
        if (docRes.status === 'fulfilled' && Array.isArray(docRes.value?.data)) {
            const docs = docRes.value.data;
            docGrid.innerHTML = docs.length === 0
                ? '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-muted);">Chưa có bác sĩ nào đang hoạt động.</div>'
                : docs.map((d, idx) => {
                    const name = d.name || d.fullName || 'Bác sĩ';
                    const initials = name.split(/\s+/).map(w => w[0]).slice(-3).join('').toUpperCase() || 'BS';
                    const color = avatarColors[idx % avatarColors.length];
                    return `
                        <div class="doctor-card">
                            <div class="doctor-avatar-circle ${color}">
                                <span>${escapeHtml(initials)}</span>
                            </div>
                            <h3>${escapeHtml(name)}</h3>
                            <span class="doctor-specialty-tag">${escapeHtml(d.specialtyName || 'Chuyên khoa')}</span>
                            <p><i data-lucide="award"></i> ${escapeHtml(d.bio || (d.licenseNo ? `CCHN: ${d.licenseNo}` : 'Bác sĩ chuyên khoa'))}</p>
                            <button type="button" class="btn btn-outline" data-open-booking
                                data-doctor-id="${escapeHtml(String(d.id))}"
                                data-specialty-id="${escapeHtml(String(d.specialtyId || ''))}"
                                data-doctor="${escapeHtml(name)}"
                                data-specialty="${escapeHtml(d.specialtyName || '')}">
                                <span>Đặt lịch khám</span>
                            </button>
                        </div>
                    `;
                }).join('');
        } else {
            docGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--danger);">Không tải được danh sách bác sĩ.</div>';
        }
    }

    if (svcGrid) {
        if (svcRes.status === 'fulfilled' && Array.isArray(svcRes.value?.data)) {
            const svcs = svcRes.value.data.slice(0, 6);
            svcGrid.innerHTML = svcs.length === 0
                ? '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-muted);">Chưa có dịch vụ y tế nào.</div>'
                : svcs.map((svc) => `
                    <div class="service-item-card">
                        <div class="service-item-icon">
                            <i data-lucide="clipboard-check"></i>
                        </div>
                        <h3>${escapeHtml(svc.name)}</h3>
                        <p>${escapeHtml(categoryLabels[svc.category] || 'Dịch vụ')} • Giá niêm yết: <strong>${escapeHtml(formatCurrency(svc.price || 0))}</strong></p>
                        <a href="#" class="service-item-link" data-open-booking>
                            <span>Tìm hiểu &amp; Đặt hẹn</span>
                            <i data-lucide="arrow-right" style="width: 14px; height: 14px;"></i>
                        </a>
                    </div>
                `).join('');
        } else {
            svcGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--danger);">Không tải được bảng dịch vụ y tế.</div>';
        }
    }

    refreshIcons();
}

/**
 * Kết nối khung Chat AI trên trang chủ trực tiếp tới Backend (/api/ai/*)
 */
function setupAiChatPreview() {
    const chatBody = document.getElementById('aiChatBody');
    const chatInput = document.getElementById('aiChatInput');
    const sendBtn = document.getElementById('aiChatSendBtn');
    const promptChips = document.querySelectorAll('.prompt-chip');

    if (!chatBody || !chatInput || !sendBtn) return;

    let activeConvId = null;
    let sending = false;

    function appendMessage(text, sender = 'user') {
        const bubble = document.createElement('div');
        bubble.className = `chat-bubble ${sender}`;
        bubble.textContent = text;
        chatBody.appendChild(bubble);
        chatBody.scrollTop = chatBody.scrollHeight;
        return bubble;
    }

    async function handleSendText(userText) {
        if (sending) return;
        const text = String(userText || '').trim();
        if (!text) return;

        appendMessage(text, 'user');

        const redFlag = detectEmergencyRedFlag(text);
        if (redFlag.isEmergency) {
            appendMessage('⚠️ Phát hiện dấu hiệu nghi ngờ cấp cứu! Vui lòng gọi ngay 115 hoặc bấm nút SOS khẩn cấp để được hỗ trợ ngay lập tức.', 'bot');
            return;
        }

        sending = true;
        sendBtn.disabled = true;
        const typingBubble = appendMessage('Đang soạn câu trả lời...', 'bot');

        try {
            if (!activeConvId) {
                const conv = await getOrCreatePatientConversation();
                activeConvId = conv.id;
            }
            const res = await sendPatientMessage(activeConvId, text);
            const botMsg = res?.assistantMessage?.content || 'Xin lỗi, tôi chưa thể phản hồi lúc này. Vui lòng thử lại.';
            typingBubble.textContent = botMsg;
        } catch (err) {
            typingBubble.textContent = err?.message || 'Không thể kết nối Trợ lý AI lúc này. Vui lòng thử lại sau.';
        } finally {
            sending = false;
            sendBtn.disabled = false;
            chatBody.scrollTop = chatBody.scrollHeight;
        }
    }

    function sendMessage() {
        const text = chatInput.value.trim();
        if (!text) return;
        chatInput.value = '';
        handleSendText(text);
    }

    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            sendMessage();
        }
    });

    promptChips.forEach(chip => {
        chip.addEventListener('click', () => {
            const promptText = chip.getAttribute('data-prompt') || chip.textContent.trim();
            handleSendText(promptText);
        });
    });
}

/**
 * Xử lý Form gửi câu hỏi tư vấn nhanh ở Section 11 -> gửi thật vào hàng chờ lễ tân (/api/ai/*)
 */
function setupQuickContactForm() {
    const contactForm = document.getElementById('quickContactForm');
    if (!contactForm) return;

    let submitting = false;
    contactForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submitting) return;

        const name = document.getElementById('contactName')?.value.trim();
        const phone = document.getElementById('contactPhone')?.value.trim();
        const message = document.getElementById('contactMsg')?.value.trim() || 'Yêu cầu tư vấn từ trang chủ';

        if (!name || !phone) {
            if (Toast) Toast.warning('Vui lòng nhập họ tên và số điện thoại liên hệ.');
            return;
        }

        const submitBtn = contactForm.querySelector('button[type="submit"]');
        submitting = true;
        if (submitBtn) submitBtn.disabled = true;

        try {
            const conv = await getOrCreatePatientConversation();
            await submitOfflineMessage(conv.id, {
                guestName: name,
                guestPhone: phone,
                message
            });
            contactForm.reset();
            if (Toast) {
                Toast.success('Câu hỏi của bạn đã được chuyển tới bộ phận lễ tân phòng khám để phản hồi sớm nhất!', 'Đã gửi câu hỏi');
            }
        } catch (err) {
            if (Toast) Toast.error(err?.message || 'Không thể gửi câu hỏi lúc này. Vui lòng thử lại.');
        } finally {
            submitting = false;
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        initHome();
    });
}

/**
 * Định dạng chuỗi ngày làm việc trong tuần kèm khung giờ mở cửa để hiển thị trên trang chủ
 */
function formatWorkingWeekdaysText(weekdays, hoursStr) {
    const days = Array.isArray(weekdays) ? weekdays.map(Number) : [1, 2, 3, 4, 5, 6];
    const hasSun = days.includes(7);
    const hasSat = days.includes(6);
    const rangeLabel = hasSun ? 'Thứ 2 – Chủ nhật' : (hasSat ? 'Thứ 2 – Thứ 7' : 'Thứ 2 – Thứ 6');
    const hours = hoursStr || '07:30-19:30';
    return `${rangeLabel}: ${hours}`;
}

/**
 * Đồng bộ thông tin phòng khám công khai (hotline, địa chỉ, bản đồ, giờ làm việc) từ GET /api/clinic-settings
 */
async function syncPublicClinicSettings() {
    try {
        const res = await api.get('/clinic-settings');
        if (!res?.success || !res.data) return;
        const {
            clinicName,
            address,
            hotlineTel,
            hotlineDisplay,
            receptionistWorkingHours,
            workingWeekdays
        } = res.data;

        if (hotlineTel && hotlineDisplay) {
            document.querySelectorAll('.sos-btn-clinic, .floating-pill-hotline').forEach((el) => {
                el.setAttribute('href', `tel:${hotlineTel}`);
                const span = el.querySelector('span:not(.pill-icon-circle)');
                if (span) {
                    span.textContent = el.classList.contains('sos-btn-clinic') ? `Hotline: ${hotlineDisplay}` : hotlineDisplay;
                }
                if (el.classList.contains('floating-pill-hotline')) {
                    el.setAttribute('title', `Gọi Hotline: ${hotlineDisplay}`);
                }
            });
            document.querySelectorAll('[data-clinic-phone]').forEach((el) => {
                el.textContent = hotlineDisplay;
            });
        }

        document.querySelectorAll('[data-clinic-address]').forEach((el) => {
            el.textContent = address && address.trim() ? address.trim() : (clinicName || 'Phòng khám MediSmart');
        });

        const mapQuery = encodeURIComponent(address && address.trim() ? address.trim() : (clinicName || 'MediSmart'));
        document.querySelectorAll('[data-clinic-maps]').forEach((el) => {
            el.setAttribute('href', `https://maps.google.com/?q=${mapQuery}`);
        });

        const workingText = formatWorkingWeekdaysText(workingWeekdays, receptionistWorkingHours);
        document.querySelectorAll('[data-public-working-hours]').forEach((el) => {
            el.textContent = workingText;
        });
    } catch (e) {}
}
