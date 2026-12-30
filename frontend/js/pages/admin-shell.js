/**
 * MediSmart - Admin Shell Controller (ES Module)
 * Khung dùng chung cho toàn bộ trang khu vực Admin:
 * - Auth Guard: requireAuth(['admin'])
 * - Khởi tạo Sidebar, Header, Modal
 * - Hiển thị tên / vai trò quản trị viên
 * - Đánh dấu mục điều hướng đang hoạt động & bật transition sau frame đầu
 */

import { requireAuth, getUserDisplay, logout } from '../auth.js';
import { initApp } from '../app.js';
import { bindHeaderUserDropdown } from '../components/header.js';
import { confirmDialog } from '../components/modal.js';
import { escapeHtml } from '../utils/helpers.js';

// Cờ đánh dấu tránh khởi tạo lặp lại shell Admin khi gọi nhiều lần
let adminShellInitialized = false;

/**
 * Hiển thị tên, vai trò và ảnh đại diện (hoặc chữ cái viết tắt) của quản trị viên lên Header
 */
export function renderAdminHeaderUser() {
    const user = getUserDisplay();
    document.querySelectorAll('.user-name-display').forEach((el) => {
        el.textContent = user.name || 'Quản trị viên';
    });
    document.querySelectorAll('.user-role-display').forEach((el) => {
        el.textContent = 'Quản trị viên';
    });
    document.querySelectorAll('.user-avatar-initials').forEach((el) => {
        el.textContent = user.initials || 'AD';
    });
    document.querySelectorAll('.user-avatar-container').forEach((container) => {
        if (user.avatar) {
            container.innerHTML = `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.name)}" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        }
    });
}

/**
 * Đánh dấu mục menu đang hoạt động trên thanh điều hướng Sidebar dựa vào mã trang
 */
function markActiveAdminNav(activePage) {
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

/**
 * Khởi tạo khung giao diện dùng chung cho toàn bộ trang thuộc khu vực Admin
 * @param {Object} options
 * @param {string} [options.activePage=''] - Mã trang hiện tại để highlight trên sidebar
 * @returns {Promise<boolean>} true nếu hợp lệ quyền admin, false nếu bị chặn
 */
export async function initAdminShell({ activePage = '' } = {}) {
    if (!(await requireAuth(['admin']))) {
        return false;
    }

    if (adminShellInitialized) {
        markActiveAdminNav(activePage);
        return true;
    }
    adminShellInitialized = true;

    initApp();
    renderAdminHeaderUser();
    bindHeaderUserDropdown({
        roleLabel: 'Quản trị viên',
        links: [
            { href: 'dashboard.html', label: 'Tổng quan Quản trị', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
            { href: 'users.html', label: 'Tài khoản & Vai trò', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>' },
            { href: 'settings.html', label: 'Cấu hình hệ thống', svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>' }
        ],
        logoutClass: 'btn-admin-logout'
    });
    markActiveAdminNav(activePage);

    // Bật class is-ready sau 2 frame đầu để tránh hiệu ứng chuyển động giật khi vừa tải trang
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

    // Gắn hộp thoại xác nhận đăng xuất cho các nút logout trên Header
    document.querySelectorAll('.btn-admin-logout:not(#sidebarLogoutBtn)').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            const confirmed = await confirmDialog({
                title: 'Đăng xuất khỏi hệ thống',
                message: 'Bạn có chắc chắn muốn đăng xuất phiên quản trị hiện tại không?',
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

export default initAdminShell;
