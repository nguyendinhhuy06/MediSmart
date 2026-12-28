/**
 * MediSmart - Header Component (ES Module)
 * Quản lý header: thông tin user động, email, vai trò, avatar/initials, thông báo và user dropdown
 */

import { getUserDisplay, logout } from '../auth.js';
import { getGreeting, escapeHtml } from '../utils/helpers.js';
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

    // Avatar hoặc Initials (escapeHtml chống XSS)
    document.querySelectorAll('.header-avatar-container, .user-avatar-container').forEach(container => {
        if (user.avatar) {
            container.innerHTML = `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.name)}" class="avatar-img" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        } else {
            container.innerHTML = `<span class="user-avatar-initials">${escapeHtml(user.initials)}</span>`;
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

/**
 * Gắn sự kiện + nội dung đầy đủ cho #userDropdownBtn / #userDropdownMenu (dùng chung Staff & Admin)
 */
export function bindHeaderUserDropdown({
    roleLabel = '',
    links = [],
    logoutClass = 'btn-staff-logout'
} = {}) {
    const btn = document.getElementById('userDropdownBtn');
    const menu = document.getElementById('userDropdownMenu');
    if (!btn || !menu) return;

    const user = getUserDisplay();
    const displayName = user.name || roleLabel || 'Nhân viên';
    const displayRole = roleLabel || user.roleName || 'Nhân viên';

    if (!btn.querySelector('.header-user-chevron')) {
        const chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        chev.setAttribute('viewBox', '0 0 24 24');
        chev.setAttribute('width', '14');
        chev.setAttribute('height', '14');
        chev.setAttribute('fill', 'none');
        chev.setAttribute('stroke', 'currentColor');
        chev.setAttribute('stroke-width', '2');
        chev.setAttribute('stroke-linecap', 'round');
        chev.setAttribute('stroke-linejoin', 'round');
        chev.setAttribute('aria-hidden', 'true');
        chev.setAttribute('class', 'header-user-chevron');
        chev.style.color = '#475569';
        chev.style.flexShrink = '0';
        chev.innerHTML = '<path d="m6 9 6 6 6-6"/>';
        btn.appendChild(chev);
    }

    menu.style.width = '230px';
    menu.style.right = '0';
    menu.style.backgroundColor = 'var(--surface, #FFFFFF)';
    menu.style.zIndex = 'var(--z-dropdown, 1050)';
    menu.style.opacity = '1';

    const esc = (s) => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const linksHtml = links.map((l) => `
        <a href="${esc(l.href)}" class="dropdown-item" style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; min-height: 44px; text-decoration: none; color: var(--text-primary); font-size: 14px;">
            ${l.svg || ''}
            <span>${esc(l.label)}</span>
        </a>
    `).join('');

    menu.innerHTML = `
        <div style="padding: 12px 16px; border-bottom: 1px solid var(--border-light);">
            <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">${esc(displayName)}</div>
            <div style="font-size: 12px; color: #475569;">Tài khoản ${esc(displayRole)}</div>
        </div>
        ${linksHtml}
        <div style="border-top: 1px solid var(--border-light); margin: 4px 0;"></div>
        <a href="#" class="dropdown-item ${esc(logoutClass)}" style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; min-height: 44px; text-decoration: none; color: var(--danger); font-size: 14px;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
            <span>Đăng xuất</span>
        </a>
    `;

    if (btn.dataset.dropdownBound === '1') return;
    btn.dataset.dropdownBound = '1';

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = menu.classList.contains('show');
        document.querySelectorAll('.dropdown-menu.show').forEach((m) => m.classList.remove('show'));
        if (!isOpen) {
            menu.classList.add('show');
        }
        btn.setAttribute('aria-expanded', String(!isOpen));
    });

    document.addEventListener('click', (e) => {
        if (menu.classList.contains('show') && !e.target.closest('.dropdown')) {
            menu.classList.remove('show');
            btn.setAttribute('aria-expanded', 'false');
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('show')) {
            menu.classList.remove('show');
            btn.setAttribute('aria-expanded', 'false');
            btn.focus();
        }
    });
}

/**
 * Render Welcome Banner đồng bộ cho các trang Dashboard nhân viên (Lễ tân, Bác sĩ, Dược sĩ)
 */
export function buildStaffWelcomeBannerHtml({ roleLabel = 'Nhân viên', pills = [], description = '' } = {}) {
    const user = getUserDisplay();
    const greeting = getGreeting();
    const name = user.name || roleLabel;
    const allPills = [`Vai trò: ${roleLabel}`, ...pills].filter(Boolean);
    return `
        <section class="staff-welcome-card" aria-label="Lời chào nhân viên">
            <h2 class="staff-welcome-card__title">${escapeHtml(greeting)}, <span style="text-decoration: underline; text-decoration-color: rgba(255,255,255,0.45);">${escapeHtml(name)}</span>!</h2>
            <div class="staff-welcome-card__pills">
                ${allPills.map((p) => `<span class="staff-welcome-pill">${escapeHtml(p)}</span>`).join('')}
            </div>
            ${description ? `<p class="staff-welcome-card__desc">${escapeHtml(description)}</p>` : ''}
        </section>
    `;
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
