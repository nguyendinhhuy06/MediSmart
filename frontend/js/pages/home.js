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
import { CLINIC_CONFIG } from '../clinic-config.js';
import { refreshIcons } from '../app.js';

export function initHome() {
    const header = document.getElementById('publicHeader');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileMenuCloseBtn = document.getElementById('mobileMenuCloseBtn');
    const mobileDrawer = document.getElementById('mobileDrawer');
    const mobileDrawerBackdrop = document.getElementById('mobileDrawerBackdrop');
    const headerNav = document.getElementById('headerNav');
    const backToTopBtn = document.getElementById('backToTopBtn');

    // 1. Đồng bộ trạng thái tài khoản vào Header (nếu đã đăng nhập) & cấu hình phòng khám
    updateAuthButtons();
    syncPublicClinicSettings();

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

    // Gắn sự kiện mở modal cho toàn bộ nút CTA Đặt lịch
    document.querySelectorAll('[data-open-booking]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const specialtyId = btn.getAttribute('data-specialty-id') || '';
            const specialtyName = btn.getAttribute('data-specialty') || '';
            const doctorId = btn.getAttribute('data-doctor-id') || '';
            openModal({ specialtyId, specialtyName, doctorId });
        });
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
 * Mô phỏng tương tác AI Chatbot trực tiếp trên trang chủ
 */
function setupAiChatPreview() {
    const chatBody = document.getElementById('aiChatBody');
    const chatInput = document.getElementById('aiChatInput');
    const sendBtn = document.getElementById('aiChatSendBtn');
    const promptChips = document.querySelectorAll('.prompt-chip');

    if (!chatBody || !chatInput || !sendBtn) return;

    const aiKnowledge = {
        'dau_dau': {
            keywords: ['đau đầu', 'nhức đầu', 'chóng mặt', 'hoa mắt'],
            reply: 'Triệu chứng đau đầu có thể do căng thẳng, huyết áp hoặc mệt mỏi. Nếu đau đầu dữ dội kèm buồn nôn, mờ mắt hoặc sốt cao, bạn nên đến cơ sở y tế thăm khám ngay. Bạn có muốn đặt lịch hẹn cùng Bác sĩ Nội khoa không?'
        },
        'gio_lam_viec': {
            keywords: ['giờ làm việc', 'mở cửa', 'thời gian', 'khi nào', 'lịch làm'],
            reply: `Phòng khám MediSmart làm việc từ ${CLINIC_CONFIG.workingHours.weekdays}, và ${CLINIC_CONFIG.workingHours.sunday}. Hệ thống đặt lịch trực tuyến hoạt động 24/7.`
        },
        'tim_mach': {
            keywords: ['tim', 'tim mạch', 'tức ngực', 'khó thở', 'hồi hộp', 'huyết áp'],
            reply: 'Các triệu chứng tức ngực, hồi hộp hoặc khó thở cần được thăm khám cẩn trọng. Phòng khám MediSmart có chuyên khoa Tim mạch do TS.BS Trần Thị Lan phụ trách. Bạn có thể nhấn nút "Đặt lịch khám" để được đo điện tim và tư vấn chuyên sâu.'
        },
        'default': {
            reply: 'Cảm ơn câu hỏi của bạn. Trợ lý AI có thể cung cấp thông tin y tế phổ thông và giải thích quy trình khám. Tuy nhiên, AI không thay thế ý kiến chuyên môn của bác sĩ. Vui lòng đặt lịch khám trực tiếp để được bác sĩ chẩn đoán chuẩn xác nhất!'
        }
    };

    function appendMessage(text, sender = 'user') {
        const bubble = document.createElement('div');
        bubble.className = `chat-bubble ${sender}`;
        bubble.textContent = text;
        chatBody.appendChild(bubble);
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    function handleAiReply(userText) {
        const lower = userText.toLowerCase();
        let matched = aiKnowledge['default'].reply;

        if (aiKnowledge['dau_dau'].keywords.some(k => lower.includes(k))) {
            matched = aiKnowledge['dau_dau'].reply;
        } else if (aiKnowledge['gio_lam_viec'].keywords.some(k => lower.includes(k))) {
            matched = aiKnowledge['gio_lam_viec'].reply;
        } else if (aiKnowledge['tim_mach'].keywords.some(k => lower.includes(k))) {
            matched = aiKnowledge['tim_mach'].reply;
        }

        setTimeout(() => {
            appendMessage(matched, 'bot');
        }, 500);
    }

    function sendMessage() {
        const text = chatInput.value.trim();
        if (!text) return;
        appendMessage(text, 'user');
        chatInput.value = '';
        handleAiReply(text);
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
            appendMessage(promptText, 'user');
            handleAiReply(promptText);
        });
    });
}

/**
 * Xử lý Form gửi câu hỏi tư vấn nhanh ở Section 11
 */
function setupQuickContactForm() {
    const contactForm = document.getElementById('quickContactForm');
    if (!contactForm) return;

    contactForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('contactName')?.value.trim();
        const phone = document.getElementById('contactPhone')?.value.trim();
        const message = document.getElementById('contactMsg')?.value.trim();

        if (!name || !phone) {
            if (Toast) Toast.warning('Vui lòng nhập họ tên và số điện thoại liên hệ.');
            return;
        }

        contactForm.reset();
        if (Toast) {
            Toast.success('Cảm ơn bạn đã gửi câu hỏi. Đội ngũ y tế phòng khám sẽ liên hệ tư vấn trong thời gian sớm nhất!', 'Đã gửi câu hỏi');
        }
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        initHome();
    });
}

async function syncPublicClinicSettings() {
    try {
        const res = await api.get('/clinic-settings');
        if (!res?.success || !res.data) return;
        const { hotlineTel, hotlineDisplay, workingHours } = res.data;
        if (hotlineTel && hotlineDisplay) {
            document.querySelectorAll('.sos-btn-clinic, .floating-pill-hotline').forEach((el) => {
                el.setAttribute('href', `tel:${hotlineTel}`);
                // Tránh chọn nhầm <span class="pill-icon-circle"> chứa icon điện thoại
                const span = el.querySelector('span:not(.pill-icon-circle)');
                if (span) {
                    span.textContent = el.classList.contains('sos-btn-clinic') ? `Hotline: ${hotlineDisplay}` : hotlineDisplay;
                }
                if (el.classList.contains('floating-pill-hotline')) {
                    el.setAttribute('title', `Gọi Hotline: ${hotlineDisplay}`);
                }
            });
        }
        if (workingHours) {
            document.querySelectorAll('[data-public-working-hours]').forEach((el) => {
                el.textContent = workingHours;
            });
        }
    } catch (e) {}
}
