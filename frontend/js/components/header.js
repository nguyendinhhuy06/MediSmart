/**
 * MediSmart - Header Component (ES Module)
 * Quản lý header: thông tin user động, email, vai trò, avatar/initials, thông báo và user dropdown
 */

import { getUserDisplay, logout } from '../auth.js';
import { confirmDialog } from './modal.js';

let isInitialized = false;

/**
 * Hiển thị thông tin người dùng động, an toàn XSS (textContent)
 */
export function renderUserInfo() {
    const user = getUserDisplay();
    
    // Tên người dùng
    document.querySelectorAll('.header-user-name, .user-name-display').forEach(el => {
        el.textContent = user.name;
    });

    // Email người dùng
    document.querySelectorAll('.header-user-email, .user-email-display').forEach(el => {
        el.textContent = user.email || `${user.role}@medismart.vn`;
    });

    // Vai trò hiển thị
    document.querySelectorAll('.header-user-role, .user-role-display').forEach(el => {
        el.textContent = user.roleName;
    });

    // Avatar hoặc Initials
    document.querySelectorAll('.header-avatar-container, .user-avatar-container').forEach(container => {
        if (user.avatar) {
            container.innerHTML = `<img src="${user.avatar}" alt="${user.name}" class="avatar-img" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        } else {
            container.innerHTML = `<span class="user-avatar-initials">${user.initials}</span>`;
        }
    });
}

/**
 * Toggle Dropdown Thông báo
 */
export function toggleNotifications() {
    const dropdown = document.querySelector('.dropdown-notifications, #notificationMenu');
    if (dropdown) {
        const isShown = dropdown.classList.contains('show');
        closeAllDropdowns();
        if (!isShown) {
            dropdown.classList.add('show');
        }
    }
}

/**
 * Toggle Dropdown Tài khoản người dùng
 */
export function toggleUserMenu() {
    const dropdown = document.querySelector('.dropdown-user, #userMenu');
    if (dropdown) {
        const isShown = dropdown.classList.contains('show');
        closeAllDropdowns();
        if (!isShown) {
            dropdown.classList.add('show');
        }
    }
}

/**
 * Đóng tất cả dropdown đang mở
 */
export function closeAllDropdowns() {
    document.querySelectorAll('.dropdown-menu.show').forEach(el => {
        el.classList.remove('show');
    });
}

/**
 * Khởi tạo Header và gán sự kiện duy nhất (tránh trùng lặp)
 */
export function initHeader() {
    renderUserInfo();

    if (isInitialized) return;
    isInitialized = true;

    // Nút Thông báo
    const notifBtn = document.getElementById('notificationBtn');
    if (notifBtn) {
        notifBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleNotifications();
        });
    }

    // Nút User Profile
    const userBtn = document.getElementById('userBtn');
    if (userBtn) {
        userBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleUserMenu();
        });
    }

    // Nút Đăng xuất
    const logoutBtns = document.querySelectorAll('#headerLogoutBtn, .logout-btn');
    logoutBtns.forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            const confirmed = await confirmDialog({
                title: 'Đăng xuất khỏi MediSmart',
                message: 'Bạn có chắc chắn muốn kết thúc phiên làm việc hiện tại không?',
                confirmText: 'Đăng xuất',
                type: 'danger'
            });
            if (confirmed) {
                logout();
            }
        });
    });

    // Click ra ngoài để đóng dropdowns
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.dropdown')) {
            closeAllDropdowns();
        }
    });
}

export const Header = {
    init: initHeader,
    renderUserInfo,
    toggleNotifications,
    toggleUserMenu,
    closeAll: closeAllDropdowns
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Components = window.MediSmart.Components || {};
    window.MediSmart.Components.Header = Header;
}

export default Header;
