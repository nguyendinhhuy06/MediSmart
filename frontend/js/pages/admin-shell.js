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
import { confirmDialog } from '../components/modal.js';
import { escapeHtml } from '../utils/helpers.js';

let adminShellInitialized = false;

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

export function initAdminShell({ activePage = '' } = {}) {
    if (!requireAuth(['admin'])) {
        return false;
    }

    if (adminShellInitialized) {
        markActiveAdminNav(activePage);
        return true;
    }
    adminShellInitialized = true;

    initApp();
    renderAdminHeaderUser();
    markActiveAdminNav(activePage);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('is-ready');
        });
    });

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
