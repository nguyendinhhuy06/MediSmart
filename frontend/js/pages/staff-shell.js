/**
 * MediSmart - Staff Shell Controller (ES Module)
 * Khung dùng chung cho 3 vai trò nhân viên:
 * - Lễ tân / Thu ngân (receptionist)
 * - Bác sĩ (doctor)
 * - Dược sĩ (pharmacist)
 * Tái sử dụng requireAuth, initApp, sidebar, modal, GET /notifications.
 */

import { requireAuth, getUserDisplay, logout } from '../auth.js';
import { initApp, refreshIcons } from '../app.js';
import { bindHeaderUserDropdown } from '../components/header.js';
import { api } from '../api.js';
import { confirmDialog } from '../components/modal.js';
import { escapeHtml } from '../utils/helpers.js';

let staffShellInitialized = false;

/** Hiển thị tên, vai trò và chữ cái đại diện của nhân viên đang đăng nhập lên header/sidebar. */
export function renderStaffHeaderUser() {
    const user = getUserDisplay();
    document.querySelectorAll('.user-name-display').forEach((el) => {
        el.textContent = user.name || 'Nhân viên';
    });
    document.querySelectorAll('.user-role-display').forEach((el) => {
        el.textContent = user.roleName || 'Nhân viên';
    });
    document.querySelectorAll('.user-avatar-initials').forEach((el) => {
        el.textContent = user.initials || 'NV';
    });
}

/**
 * Đánh dấu mục điều hướng đang kích hoạt trên sidebar theo `activePage`.
 * @param {string} activePage - Định danh trang hiện tại.
 */
function markActiveStaffNav(activePage) {
    if (!activePage) return;
    document.querySelectorAll('#sidebarNav .nav-item[data-page]').forEach((link) => {
        const isCurrent = link.dataset.page === activePage;
        link.classList.toggle('active', isCurrent);
        if (isCurrent) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }
    });
}

/** Khởi tạo nút chuông thông báo nội bộ trên header nhân viên và gắn sự kiện mở/đóng, đánh dấu đã đọc. */
async function initStaffNotifications() {
    const headerRight = document.querySelector('.header-right');
    if (!headerRight || document.getElementById('staffNotifBtn')) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'dropdown';
    wrapper.style.position = 'relative';
    wrapper.innerHTML = `
        <button type="button" class="header-notification staff-notif-btn" id="staffNotifBtn" aria-haspopup="true" aria-expanded="false">
            <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;">Thông báo</span>
            <i data-lucide="bell" aria-hidden="true"></i>
            <span class="badge-count" id="staffNotifBadge" style="display: none;">0</span>
        </button>
        <div class="dropdown-menu portal-notif-dropdown" id="staffNotifMenu" style="width: 320px; right: 0;">
            <div style="padding: 12px 16px; border-bottom: 1px solid var(--border-light); display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 600; font-size: 13px; color: var(--text-primary);">Thông báo nội bộ</span>
                <button type="button" id="staffMarkAllReadBtn" style="background: none; border: none; padding: 0; font-size: 12px; color: var(--primary); cursor: pointer;">Đánh dấu đã đọc</button>
            </div>
            <div id="staffNotifItems" style="max-height: 280px; overflow-y: auto; padding: 8px 12px;">
                <p style="font-size: 13px; color: var(--text-secondary); margin: 8px 0;">Đang tải thông báo...</p>
            </div>
        </div>
    `;
    headerRight.insertBefore(wrapper, headerRight.firstChild);

    refreshIcons(wrapper);

    const notifBtn = document.getElementById('staffNotifBtn');
    const notifMenu = document.getElementById('staffNotifMenu');
    notifBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextOpen = !notifMenu?.classList.contains('show');
        notifMenu?.classList.toggle('show', nextOpen);
        notifBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
        if (notifMenu?.classList.contains('show') && !wrapper.contains(e.target)) {
            notifMenu.classList.remove('show');
            notifBtn?.setAttribute('aria-expanded', 'false');
        }
    });

    document.getElementById('staffMarkAllReadBtn')?.addEventListener('click', async () => {
        try {
            await api.patch('/notifications/read-all', {});
            await loadStaffNotifications();
        } catch (e) {}
    });

    await loadStaffNotifications();
}

/** Gọi GET /api/notifications để cập nhật badge số lượng chưa đọc và danh sách thông báo nội bộ. */
export async function loadStaffNotifications() {
    const badgeEl = document.getElementById('staffNotifBadge');
    const listEl = document.getElementById('staffNotifItems');
    try {
        const res = await api.get('/notifications');
        const payload = res?.data;
        const items = Array.isArray(payload?.items) ? payload.items : (Array.isArray(payload) ? payload : []);
        const unread = Number(payload?.unreadCount ?? res?.unreadCount ?? items.filter((n) => !n.isRead).length);
        if (badgeEl) {
            badgeEl.textContent = String(unread);
            badgeEl.style.display = unread > 0 ? 'inline-flex' : 'none';
        }
        if (listEl) {
            if (!items.length) {
                listEl.innerHTML = `<p style="font-size: 13px; color: var(--text-secondary); margin: 8px 0;">Chưa có thông báo mới.</p>`;
            } else {
                listEl.innerHTML = items.slice(0, 8).map((n) => `
                    <div style="padding: 8px 4px; border-bottom: 1px solid var(--border-light); font-size: 13px; ${n.isRead ? '' : 'background: var(--primary-50);'}">
                        <div style="font-weight: ${n.isRead ? '500' : '600'}; color: var(--text-primary);">${escapeHtml(n.title || 'Thông báo')}</div>
                        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">${escapeHtml(n.body || n.message || '')}</div>
                    </div>
                `).join('');
            }
        }
    } catch (e) {}
}

const STAFF_USER_MENU_LINKS = {
    receptionist: [
        { href: 'dashboard.html', label: 'Tổng quan Lễ tân', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
        { href: 'appointments.html', label: 'Quản lý lịch hẹn', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>' },
        { href: 'invoices.html', label: 'Hóa đơn & Thu phí', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/></svg>' }
    ],
    doctor: [
        { href: 'dashboard.html', label: 'Tổng quan Bác sĩ', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
        { href: 'queue.html', label: 'Hàng đợi khám', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/></svg>' },
        { href: 'history.html', label: 'Lịch sử khám', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>' }
    ],
    pharmacist: [
        { href: 'dashboard.html', label: 'Tổng quan Nhà thuốc', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
        { href: 'dispense.html', label: 'Cấp phát thuốc', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/></svg>' },
        { href: 'alerts.html', label: 'Cảnh báo kho', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/></svg>' }
    ]
};

/**
 * Khởi tạo khung giao diện dùng chung cho các trang nhân viên (Lễ tân, Bác sĩ, Dược sĩ):
 * xác thực vai trò, gắn header/dropdown người dùng, thông báo nội bộ, heartbeat trực chat và nút đăng xuất.
 * @param {Object} [options]
 * @param {Array<string>} [options.allowedRoles=[]] - Danh sách vai trò được phép truy cập trang.
 * @param {string} [options.activePage=''] - Mã trang đang mở để tô sáng menu sidebar.
 * @returns {Promise<boolean>} True nếu xác thực thành công và đã khởi tạo shell.
 */
export async function initStaffShell({ allowedRoles = [], activePage = '' } = {}) {
    if (!(await requireAuth(allowedRoles))) {
        return false;
    }

    if (staffShellInitialized) {
        markActiveStaffNav(activePage);
        return true;
    }
    staffShellInitialized = true;

    initApp();
    renderStaffHeaderUser();
    const currentUser = getUserDisplay();
    bindHeaderUserDropdown({
        roleLabel: currentUser.roleName,
        links: STAFF_USER_MENU_LINKS[currentUser.role] || [],
        logoutClass: 'btn-staff-logout'
    });

    // Heartbeat báo lễ tân đang trực chat online (Bước 11)
    if (currentUser.role === 'receptionist') {
        const sendHb = () => api.post('/ai/staff/heartbeat', {}).catch(() => {});
        sendHb();
        setInterval(sendHb, 60000);
    }
    markActiveStaffNav(activePage);
    initStaffNotifications();

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

    document.querySelectorAll('.btn-staff-logout:not(#sidebarLogoutBtn)').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            const confirmed = await confirmDialog({
                title: 'Đăng xuất khỏi hệ thống',
                message: 'Bạn có chắc chắn muốn đăng xuất phiên làm việc hiện tại không?',
                confirmText: 'Đăng xuất',
                type: 'danger'
            });
            if (confirmed) {
                logout();
            }
        });
    });

    return true;
}

export default initStaffShell;
