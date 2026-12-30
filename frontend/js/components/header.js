/**
 * MediSmart - Header Component (ES Module)
 * Quản lý header: thông tin user động, email, vai trò, avatar/initials, thông báo và user dropdown
 */

import { getUserDisplay, logout, changePassword } from '../auth.js';
import { getGreeting, escapeHtml } from '../utils/helpers.js';
import { confirmDialog } from './modal.js';
import { Toast } from './toast.js';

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
/**
 * Gắn sự kiện và dựng nội dung menu dropdown tài khoản (`#userDropdownBtn` / `#userDropdownMenu`)
 * dùng chung cho giao diện Nhân viên & Quản trị (liên kết nhanh, đổi mật khẩu, đăng xuất).
 * @param {Object} [options={}] - Cấu hình dropdown người dùng.
 * @param {string} [options.roleLabel=''] - Nhãn vai trò hiển thị trong menu.
 * @param {Array<{href: string, label: string, svg?: string}>} [options.links=[]] - Danh sách liên kết điều hướng nhanh.
 * @param {string} [options.logoutClass='btn-staff-logout'] - Class CSS gắn vào nút đăng xuất để page handler bắt sự kiện.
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

    // Gắn icon mũi tên chevron một lần duy nhất vào nút dropdown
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
        <button type="button" class="dropdown-item btn-staff-change-password" style="display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 16px; min-height: 44px; background: none; border: none; text-align: left; color: var(--text-primary); font-size: 14px; cursor: pointer;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Đổi mật khẩu</span>
        </button>
        <div style="border-top: 1px solid var(--border-light); margin: 4px 0;"></div>
        <a href="#" class="dropdown-item ${esc(logoutClass)}" style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; min-height: 44px; text-decoration: none; color: var(--danger); font-size: 14px;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
            <span>Đăng xuất</span>
        </a>
    `;

    menu.querySelector('.btn-staff-change-password')?.addEventListener('click', (e) => {
        e.preventDefault();
        menu.classList.remove('show');
        btn.setAttribute('aria-expanded', 'false');
        openStaffChangePasswordModal();
    });

    // Tránh gắn trùng sự kiện click/keydown nếu dropdown đã được bind trước đó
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
/**
 * Tạo chuỗi HTML cho banner chào mừng đồng bộ trên các trang Dashboard nhân viên
 * (Lễ tân, Bác sĩ, Dược sĩ).
 * @param {Object} [options={}] - Thông tin hiển thị trên banner.
 * @param {string} [options.roleLabel='Nhân viên'] - Tên vai trò hiển thị dạng pill.
 * @param {Array<string>} [options.pills=[]] - Danh sách các thẻ thông tin phụ (ca trực, phòng khám...).
 * @param {string} [options.description=''] - Dòng mô tả ngắn phía dưới tiêu đề chào.
 * @returns {string} Chuỗi HTML của banner chào mừng.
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

/**
 * Mở modal Đổi mật khẩu cho nhân viên / quản trị viên đang đăng nhập
 */
function openStaffChangePasswordModal() {
    if (document.getElementById('staffChangePwdModal')) return;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop modal-backdrop--confirm show';

    const modal = document.createElement('div');
    modal.id = 'staffChangePwdModal';
    modal.className = 'modal modal-sm modal--confirm show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'staffChangePwdTitle');

    modal.innerHTML = `
        <div class="modal-header">
            <h3 class="modal-title" id="staffChangePwdTitle">Đổi mật khẩu</h3>
            <button type="button" class="modal-close" id="scpCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <form id="staffChangePwdForm" novalidate>
            <div class="modal-body">
                <div class="form-group">
                    <label class="form-label" for="scpOldPwd">Mật khẩu hiện tại</label>
                    <input type="password" id="scpOldPwd" class="form-input" autocomplete="current-password" required placeholder="Nhập mật khẩu hiện tại...">
                </div>
                <div class="form-group">
                    <label class="form-label" for="scpNewPwd">Mật khẩu mới</label>
                    <input type="password" id="scpNewPwd" class="form-input" autocomplete="new-password" required minlength="6" placeholder="Tối thiểu 6 ký tự...">
                </div>
                <div class="form-group">
                    <label class="form-label" for="scpConfirmPwd">Xác nhận mật khẩu mới</label>
                    <input type="password" id="scpConfirmPwd" class="form-input" autocomplete="new-password" required minlength="6" placeholder="Nhập lại mật khẩu mới...">
                </div>
                <div id="scpError" class="form-error" role="alert" style="color: var(--danger); font-size: 13px; margin-top: 6px;"></div>
            </div>
            <div class="modal-footer" style="justify-content: flex-end; gap: 8px;">
                <button type="button" class="btn btn-outline btn-sm" id="scpCancelBtn">Hủy</button>
                <button type="submit" class="btn btn-primary btn-sm" id="scpSubmitBtn">Cập nhật mật khẩu</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown, true);
        backdrop.remove();
        modal.remove();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeModal();
        }
    };
    document.addEventListener('keydown', onKeyDown, true);

    modal.querySelector('#scpCloseBtn')?.addEventListener('click', closeModal);
    modal.querySelector('#scpCancelBtn')?.addEventListener('click', closeModal);
    backdrop.addEventListener('click', closeModal);
    modal.querySelector('#scpOldPwd')?.focus();

    // Kiểm tra hợp lệ đầu vào trước khi gọi API đổi mật khẩu
    modal.querySelector('#staffChangePwdForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = modal.querySelector('#scpError');
        const submitBtn = modal.querySelector('#scpSubmitBtn');
        const oldPassword = modal.querySelector('#scpOldPwd')?.value || '';
        const newPassword = modal.querySelector('#scpNewPwd')?.value || '';
        const confirmPassword = modal.querySelector('#scpConfirmPwd')?.value || '';

        errEl.textContent = '';

        if (!oldPassword || !newPassword || !confirmPassword) {
            errEl.textContent = 'Vui lòng nhập đầy đủ các trường mật khẩu.';
            return;
        }
        if (newPassword.length < 6) {
            errEl.textContent = 'Mật khẩu mới phải có tối thiểu 6 ký tự.';
            return;
        }
        if (newPassword !== confirmPassword) {
            errEl.textContent = 'Xác nhận mật khẩu mới không khớp.';
            return;
        }
        if (newPassword === oldPassword) {
            errEl.textContent = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang cập nhật...';
        }
        try {
            await changePassword({ oldPassword, newPassword, confirmPassword });
            closeModal();
            Toast.success('Đã đổi mật khẩu thành công.');
        } catch (err) {
            errEl.textContent = err?.message || 'Không thể đổi mật khẩu.';
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Cập nhật mật khẩu';
            }
        }
    });
}

/** Đối tượng gom các hàm quản lý Header để export và gắn global fallback. */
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
