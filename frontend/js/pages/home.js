/**
 * MediSmart - Homepage Controller (ES Module)
 * Quản lý tương tác Trang chủ: Header Sticky, ScrollSpy, Mobile Menu Drawer,
 * Modal Đặt lịch khám nhanh, Cụm nút liên hệ nổi (Zalo - Hotline - Đặt lịch),
 * Trợ lý AI và Form gửi câu hỏi tư vấn.
 */

import { auth } from '../auth.js';
import { api } from '../api.js';
import { Toast } from '../components/toast.js';
import { CLINIC_CONFIG } from '../clinic-config.js';

export function initHome() {
    const header = document.getElementById('publicHeader');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileMenuCloseBtn = document.getElementById('mobileMenuCloseBtn');
    const mobileDrawer = document.getElementById('mobileDrawer');
    const mobileDrawerBackdrop = document.getElementById('mobileDrawerBackdrop');
    const headerNav = document.getElementById('headerNav');
    const backToTopBtn = document.getElementById('backToTopBtn');

    // 1. Đồng bộ trạng thái tài khoản vào Header (nếu đã đăng nhập)
    updateAuthButtons();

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

    // 9. Khởi tạo Lucide Icons
    if (window.lucide) {
        window.lucide.createIcons();
    }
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

    const role = user.role || 'patient';
    const redirectMap = {
        'admin':        'pages/admin/dashboard.html',
        'doctor':       'pages/doctor/dashboard.html',
        'receptionist': 'pages/receptionist/dashboard.html',
        'patient':      'pages/patient/dashboard.html',
        'pharmacist':   'pages/pharmacy/dashboard.html',
        'cashier':      'pages/cashier/dashboard.html'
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

    if (window.lucide) window.lucide.createIcons();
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

    if (!bookingModal || !bookingForm) return;

    // Thiết lập ngày tối thiểu là ngày hôm nay
    if (dateInput) {
        const today = new Date().toISOString().split('T')[0];
        dateInput.min = today;
        dateInput.value = today;
    }

    function openModal(specialty = '', doctor = '') {
        if (specialtySelect && specialty) specialtySelect.value = specialty;
        if (doctorSelect && doctor) doctorSelect.value = doctor;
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
            const specialty = btn.getAttribute('data-specialty') || '';
            const doctor = btn.getAttribute('data-doctor') || '';
            openModal(specialty, doctor);
        });
    });

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (backdrop) backdrop.addEventListener('click', closeModal);

    // Xử lý Submit đặt lịch
    bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const fullName = document.getElementById('bookingName')?.value.trim();
        const phone = document.getElementById('bookingPhone')?.value.trim();
        const specialty = specialtySelect?.value;
        const doctor = doctorSelect?.value;
        const date = dateInput?.value;
        const time = document.getElementById('bookingTime')?.value;
        const reason = document.getElementById('bookingReason')?.value.trim();

        if (!fullName || !phone || !date || !time) {
            if (Toast) Toast.warning('Vui lòng điền đầy đủ họ tên, số điện thoại và thời gian khám.');
            return;
        }

        const submitBtn = document.getElementById('submitBookingBtn');
        const origText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `
            <span class="loading-spinner" style="width: 14px; height: 14px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang xử lý...
        `;

        try {
            await api.post('/appointments', {
                patientName: fullName,
                patientPhone: phone,
                specialty,
                doctorName: doctor,
                date,
                time,
                reason: reason || 'Khám tổng quát',
                status: 'pending'
            });

            closeModal();
            bookingForm.reset();

            if (Toast) {
                Toast.success(
                    `Lịch hẹn của quý khách (${date} lúc ${time}) đã được ghi nhận. Nhân viên phòng khám sẽ liên hệ xác nhận trong ít phút!`,
                    'Đặt lịch thành công'
                );
            }
        } catch (err) {
            if (Toast) Toast.error(err.message || 'Không thể đặt lịch lúc này. Vui lòng thử lại sau.');
        } finally {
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
