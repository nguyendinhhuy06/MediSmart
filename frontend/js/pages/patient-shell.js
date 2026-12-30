/**
 * MediSmart - Patient Portal Shell Controller (ES Module)
 * Khung dùng chung cho tất cả các trang trong Patient Portal:
 * - Auth Guard (chỉ cho phép vai trò 'patient')
 * - Khởi tạo Sidebar, Header, Modal, Lucide Icons
 * - Tải cấu hình phòng khám (clinic_settings) cho thanh SOS cố định và Footer
 * - Đánh dấu mục điều hướng đang hoạt động (Desktop + Mobile Bottom Nav 4 mục)
 */

import { api } from '../api.js';
import { requireAuth, getUserDisplay, logout } from '../auth.js';
import { initApp, refreshIcons } from '../app.js';
import { confirmDialog, openModal } from '../components/modal.js';
import { openAiChatPanel, ensureAiFloatingLauncher } from '../components/ai-chat-panel.js';
import { openSosRequestModal } from '../components/sos-request-modal.js';
import { escapeHtml } from '../utils/helpers.js';

let shellInitialized = false;

/**
 * Khởi tạo khung dùng chung của Patient Portal
 * @param {Object} options
 * @param {string} options.activePage - 'booking' | 'appointments' | 'records' | 'profile' | 'dashboard'
 * @returns {Promise<boolean>} true nếu hợp lệ quyền truy cập, false nếu bị chặn
 */
export async function initPatientShell({ activePage = '' } = {}) {
    // 1. Auth Guard: chưa đăng nhập -> login; khác role 'patient' -> chặn & điều hướng
    if (!(await requireAuth(['patient']))) {
        return false;
    }

    if (shellInitialized) {
        markActiveNavigation(activePage);
        return true;
    }
    shellInitialized = true;

    // 2. Khởi tạo core app (sidebar toggle, modal backdrop, keyboard Escape)
    initApp();

    // 3. Hiển thị thông tin bệnh nhân từ phiên đăng nhập
    renderPatientHeaderUser();

    // 4. Đánh dấu trang hiện tại trên Sidebar & Mobile Bottom Nav
    markActiveNavigation(activePage);

    // 4b. Bật transition sau khi khung hình đầu tiên đã vẽ xong (tránh animation khi chuyển trang)
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

    // 5. Gắn chuông thông báo, nút mở Trợ lý AI, nút gửi SOS & các sự kiện chung
    ensureNotificationBell();
    ensureMobileAiHeaderButton();
    ensureAiFloatingLauncher();
    ensurePortalSosFormButton();
    bindCommonEvents();

    // 6. Tải cấu hình clinic_settings và thông báo qua lớp API tập trung
    await Promise.all([
        loadClinicSettings(),
        refreshPortalNotifications()
    ]);

    refreshIcons();
    return true;
}

/**
 * Cập nhật tên và ảnh đại diện (hoặc chữ viết tắt) của bệnh nhân lên thanh Header dùng chung
 */
export function renderPatientHeaderUser() {
    const user = getUserDisplay();

    document.querySelectorAll('.patient-name-display, .header-user-name').forEach(el => {
        el.textContent = user.name;
    });

    document.querySelectorAll('.patient-avatar-container, .header-avatar-container').forEach(container => {
        if (user.avatar) {
            container.innerHTML = `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.name)}" class="avatar-img" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        } else {
            container.innerHTML = `<span class="user-avatar-initials">${escapeHtml(user.initials || 'BN')}</span>`;
        }
    });
}

/**
 * Đánh dấu mục điều hướng đang kích hoạt trên cả Sidebar Desktop và thanh Bottom Nav Mobile
 */
function markActiveNavigation(activePage) {
    if (!activePage) return;

    document.querySelectorAll('.sidebar-nav .nav-item[data-page]').forEach(link => {
        const isCurrent = link.dataset.page === `patient-${activePage}`;
        link.classList.toggle('active', isCurrent);
        if (isCurrent) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }
    });

    document.querySelectorAll('.patient-bottom-nav__item[data-nav]').forEach(link => {
        const isCurrent = link.dataset.nav === activePage;
        link.classList.toggle('active', isCurrent);
        if (isCurrent) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }
    });
}

/**
 * Chèn nút "Gửi yêu cầu SOS" vào thanh SOS cố định nếu trang chưa có sẵn
 */
function ensurePortalSosFormButton() {
    const actions = document.querySelector('.portal-sos-bar__actions');
    if (!actions || document.getElementById('portalSosFormBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'portalSosFormBtn';
    btn.className = 'portal-sos-btn portal-sos-btn--clinic';
    btn.textContent = 'Gửi yêu cầu SOS';
    btn.addEventListener('click', () => openSosRequestModal({ triggerEl: btn }));
    actions.appendChild(btn);
}

/**
 * Chèn nút mở nhanh Trợ lý AI trên Header đối với giao diện mobile
 */
function ensureMobileAiHeaderButton() {
    if (document.getElementById('btnQuickAi') || document.getElementById('mobileAiHeaderBtn')) return;
    const headerRight = document.querySelector('.patient-header__right');
    if (!headerRight) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'mobileAiHeaderBtn';
    btn.className = 'ai-mobile-header-btn';
    btn.setAttribute('aria-label', 'Mở Trợ lý AI Y Tế');
    btn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>
        <span class="ai-mobile-header-btn__text">Trợ lý AI</span>
    `;
    btn.addEventListener('click', () => openAiChatPanel(btn));
    headerRight.insertBefore(btn, headerRight.firstChild);
}

/**
 * Tạo nút chuông thông báo và dropdown danh sách thông báo trên Header nếu chưa tồn tại
 */
function ensureNotificationBell() {
    const headerRight = document.querySelector('.patient-header__right');
    if (!headerRight || document.getElementById('patientNotifBtn')) return;

    const notifWrapper = document.createElement('div');
    notifWrapper.className = 'dropdown';
    notifWrapper.style.position = 'relative';
    notifWrapper.innerHTML = `
        <button type="button" class="header-notification" id="patientNotifBtn" aria-haspopup="true" aria-expanded="false">
            <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;">Thông báo</span>
            <i data-lucide="bell" aria-hidden="true"></i>
            <span class="badge-count" id="patientNotifBadge" style="display: none;">0</span>
        </button>
        <div class="dropdown-menu portal-notif-dropdown" id="patientNotifMenu">
            <div style="padding: 12px 16px; border-bottom: 1px solid var(--border-light); display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 600; font-size: 13px; color: var(--text-primary);">Thông báo của bạn</span>
                <button type="button" id="btnMarkAllRead" style="background: none; border: none; padding: 0; font-size: 12px; color: var(--primary); cursor: pointer;">Đánh dấu đã đọc</button>
            </div>
            <div id="patientNotificationItems" style="max-height: 290px; overflow-y: auto;"></div>
        </div>
    `;
    headerRight.insertBefore(notifWrapper, headerRight.firstChild);
    refreshIcons(notifWrapper);
}

/**
 * Gọi API GET /api/notifications để cập nhật số lượng thông báo chưa đọc và danh sách thông báo
 */
export async function refreshPortalNotifications() {
    const listContainer = document.getElementById('patientNotificationItems');
    const badgeEl = document.getElementById('patientNotifBadge') || document.querySelector('.header-notification .badge-count');
    if (!listContainer && !badgeEl) return;

    try {
        const res = await api.get('/notifications');
        if (!res || !res.success) return;

        const payload = res.data;
        const notifications = Array.isArray(payload?.items) ? payload.items : (Array.isArray(payload) ? payload : []);
        const unreadCount = Number(payload?.unreadCount ?? res.unreadCount ?? notifications.filter(n => !n.isRead).length);

        if (badgeEl) {
            badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
            badgeEl.style.display = unreadCount > 0 ? 'flex' : 'none';
        }

        if (!listContainer) return;

        if (notifications.length === 0) {
            listContainer.innerHTML = `
                <div style="padding: 20px 16px; text-align: center; color: var(--text-muted); font-size: 13px;">
                    Không có thông báo nào.
                </div>
            `;
            return;
        }

        const formatNotifTime = (iso) => {
            if (!iso) return 'Vừa xong';
            try {
                return new Intl.DateTimeFormat('vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false
                }).format(new Date(iso));
            } catch {
                return 'Vừa xong';
            }
        };

        listContainer.innerHTML = notifications.slice(0, 8).map(n => `
            <a href="${escapeHtml(n.link || 'appointments.html')}"
               class="portal-notif-item ${!n.isRead ? 'is-unread' : ''}"
               data-notif-id="${n.id}">
                <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary-light); color: var(--primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    <i data-lucide="${n.type && n.type.includes('cancel') ? 'calendar-x' : 'bell'}" style="width: 15px; height: 15px;" aria-hidden="true"></i>
                </div>
                <div style="flex: 1; min-width: 0;">
                    <div style="font-size: 13px; font-weight: ${!n.isRead ? '600' : '500'}; color: var(--text-primary); margin-bottom: 2px;">${escapeHtml(n.title)}</div>
                    <div style="font-size: 12px; color: var(--text-secondary); line-height: 1.4;">${escapeHtml(n.body || n.message || '')}</div>
                    <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">${escapeHtml(formatNotifTime(n.createdAt))}</div>
                </div>
            </a>
        `).join('');

        refreshIcons(listContainer);

        listContainer.querySelectorAll('[data-notif-id]').forEach(item => {
            item.addEventListener('click', async () => {
                const id = Number(item.dataset.notifId);
                try {
                    await api.patch(`/notifications/${id}/read`, {});
                    await refreshPortalNotifications();
                } catch (e) {}
            });
        });
    } catch (err) {
        console.warn('[Patient Shell] Lỗi tải thông báo:', err.message);
    }
}

/**
 * Gắn sự kiện mở dropdown thông báo/tài khoản, đánh dấu đã đọc, đăng xuất và mở Trợ lý AI
 */
function bindCommonEvents() {
    const notifBtn = document.getElementById('patientNotifBtn');
    const notifMenu = document.getElementById('patientNotifMenu');
    if (notifBtn && notifMenu) {
        notifBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = notifMenu.classList.contains('show');
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            notifMenu.classList.toggle('show', !isOpen);
            notifBtn.setAttribute('aria-expanded', String(!isOpen));
        });
    }

    document.getElementById('btnMarkAllRead')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            await api.patch('/notifications/read-all', {});
            await refreshPortalNotifications();
        } catch (err) {}
    });

    const userBtn = document.getElementById('patientUserBtn');
    const userMenu = document.getElementById('patientUserMenu');
    if (userBtn && userMenu) {
        userBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = userMenu.classList.contains('show');
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            userMenu.classList.toggle('show', !isOpen);
            userBtn.setAttribute('aria-expanded', String(!isOpen));
        });
    }

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.dropdown')) {
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            userBtn?.setAttribute('aria-expanded', 'false');
            notifBtn?.setAttribute('aria-expanded', 'false');
        }
    });

    document.querySelectorAll('.btn-patient-logout').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            const confirmed = await confirmDialog({
                title: 'Đăng xuất tài khoản',
                message: 'Bạn có chắc chắn muốn đăng xuất khỏi Cổng thông tin bệnh nhân?',
                confirmText: 'Đăng xuất',
                cancelText: 'Ở lại',
                type: 'danger'
            });
            if (confirmed) {
                logout();
            }
        });
    });

    document.getElementById('sidebarAiBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        openAiChatPanel(e.currentTarget);
    });

    if (window.location.hash === '#ai') {
        openAiChatPanel();
    }
}

/**
 * Kiểm tra thời điểm hiện tại (theo giờ Việt Nam) có nằm trong khung giờ trực SOS của phòng khám hay không
 */
export function isWithinSosHours(settings = {}, now = new Date()) {
    const parseMin = (hhmm) => {
        const [h, m] = String(hhmm || '').split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) return null;
        return h * 60 + m;
    };

    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).formatToParts(now);

    const getPart = (type) => parts.find(p => p.type === type)?.value || '';
    const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const todayDow = weekdayMap[getPart('weekday')] ?? 0;
    const yesterdayDow = (todayDow + 6) % 7;

    let hour = Number(getPart('hour'));
    if (hour === 24) hour = 0;
    const minute = Number(getPart('minute'));
    const curMin = hour * 60 + minute;

    if (settings.sosSchedule && typeof settings.sosSchedule === 'object') {
        const todayCfg = settings.sosSchedule[todayDow] || settings.sosSchedule[String(todayDow)];
        if (todayCfg?.enabled && Array.isArray(todayCfg.slots)) {
            for (const slot of todayCfg.slots) {
                const startMin = parseMin(slot.start);
                const endMin = parseMin(slot.end);
                if (startMin === null || endMin === null || startMin === endMin) continue;
                if (startMin < endMin) {
                    if (curMin >= startMin && curMin < endMin) return true;
                } else {
                    // Ca qua đêm bắt đầu hôm nay (end < start)
                    if (curMin >= startMin) return true;
                }
            }
        }

        const yestCfg = settings.sosSchedule[yesterdayDow] || settings.sosSchedule[String(yesterdayDow)];
        if (yestCfg?.enabled && Array.isArray(yestCfg.slots)) {
            for (const slot of yestCfg.slots) {
                const startMin = parseMin(slot.start);
                const endMin = parseMin(slot.end);
                if (startMin === null || endMin === null || startMin === endMin) continue;
                if (startMin > endMin && curMin < endMin) {
                    // Ca qua đêm từ hôm qua kéo sang hôm nay
                    return true;
                }
            }
        }
        return false;
    }

    const start = String(settings.sosStartTime || '00:00').trim();
    const end = String(settings.sosEndTime || '24:00').trim();
    if (start === '00:00' && (end === '24:00' || end === '23:59')) return true;

    const startMin = parseMin(start);
    const endMin = parseMin(end);
    if (startMin === null || endMin === null || startMin === endMin) return true;
    if (startMin < endMin) return curMin >= startMin && curMin < endMin;
    return curMin >= startMin || curMin < endMin;
}

/**
 * Tải cấu hình phòng khám (hotline, giờ trực SOS, thông tin footer) từ GET /api/clinic-settings
 */
async function loadClinicSettings() {
    try {
        const res = await api.get('/clinic-settings');
        if (!res || !res.success || !res.data) return;

        const settings = res.data;
        const hotlineTel = settings.hotlineTel || '19001234';
        const hotlineDisplay = settings.hotlineDisplay || '1900 1234';

        document.querySelectorAll('[data-clinic-call-btn]').forEach(link => {
            link.setAttribute('href', `tel:${hotlineTel}`);
            link.setAttribute('aria-label', `Gọi phòng khám ${hotlineDisplay}`);
            const labelEl = link.querySelector('[data-clinic-hotline-text]');
            if (labelEl) {
                labelEl.textContent = `Gọi phòng khám (${hotlineDisplay})`;
            }
        });

        const sosNoticeEl = document.querySelector('.portal-sos-bar__notice span');
        if (sosNoticeEl) {
            if (!isWithinSosHours(settings)) {
                const offMsg = settings.sosOffHoursMessage || 'Phòng khám hiện ngoài giờ trực, nếu khẩn cấp hãy gọi 115';
                sosNoticeEl.textContent = offMsg;
            } else {
                const hoursText = String(settings.sosHours || settings.workingHours || '07:00–20:00').replace(/[()]/g, '').trim();
                sosNoticeEl.textContent = `Nếu đang nguy hiểm, gọi 115 ngay, không chờ phản hồi. Phòng khám nghe máy: ${hoursText}`;
            }
        }

        const footerClinicName = document.getElementById('footerClinicName');
        if (footerClinicName && settings.clinicName) {
            footerClinicName.textContent = settings.clinicName;
        }

        const footerWorkingHours = document.getElementById('footerWorkingHours');
        if (footerWorkingHours && settings.workingHours) {
            footerWorkingHours.textContent = settings.workingHours;
        }
    } catch (err) {
        console.warn('[Patient Shell] Không tải được clinic_settings, dùng số mặc định:', err.message);
    }
}

export default initPatientShell;
