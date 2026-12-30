/**
 * MediSmart - Sidebar Component (ES Module)
 * Quản lý sidebar navigation: Role-based menu rendering, toggle, collapse memory, mobile drawer
 */

import { getRole, logout } from '../auth.js';
import { SIDEBAR_MENU_CONFIG } from '../utils/constants.js';
import { confirmDialog } from './modal.js';

let isInitialized = false;

/** Ngưỡng chiều rộng màn hình (px) phân chia chế độ mobile/tablet và desktop. */
export const MOBILE_BP = 1024;
/**
 * Kiểm tra viewport hiện tại có đang ở chế độ màn hình nhỏ (<= `MOBILE_BP`) hay không.
 * @returns {boolean}
 */
export const isMobile = () => window.innerWidth <= MOBILE_BP;

/**
 * Render Menu Sidebar động theo vai trò người dùng (Role-based Navigation)
 */
export function renderSidebarMenu() {
    const navContainer = document.querySelector('.sidebar-nav') || document.getElementById('sidebarNav');
    if (!navContainer) return;

    // Patient Portal dùng markup tĩnh với SVG inline để không nhấp nháy khi chuyển trang
    if (document.body?.classList.contains('patient-app') || navContainer.dataset.staticNav === 'true') {
        return;
    }

    const currentRole = getRole() || 'admin';
    const currentPath = window.location.pathname;

    let html = '';

    SIDEBAR_MENU_CONFIG.forEach(group => {
        // Kiểm tra xem nhóm này có quyền hiển thị cho role hiện tại không
        if (!group.roles || group.roles.includes(currentRole)) {
            // Lọc các item trong nhóm thuộc quyền của role
            const allowedItems = group.items.filter(item => !item.roles || item.roles.includes(currentRole));

            if (allowedItems.length > 0) {
                html += `
                    <div class="nav-group">
                        <div class="nav-group-title">${group.groupTitle}</div>
                        ${allowedItems.map(item => {
                            const isActive = currentPath.endsWith(item.href) || (currentPath.endsWith('/admin/') && item.id === 'dashboard');
                            return `
                                <a href="${item.href}" class="nav-item ${isActive ? 'active' : ''}" data-page="${item.id}">
                                    <i data-lucide="${item.icon}"></i>
                                    <span>${item.title}</span>
                                </a>
                            `;
                        }).join('')}
                    </div>
                `;
            }
        }
    });

    navContainer.innerHTML = html;

    // Refresh icon Lucide sau khi tạo DOM
    if (window.lucide?.createIcons) {
        window.lucide.createIcons({ root: navContainer });
    }
}

/**
 * Toggle Sidebar trên Desktop (Thu gọn / Mở rộng)
 */
export function toggleSidebar() {
    const sidebar = document.querySelector('.sidebar') || document.getElementById('sidebar');
    const main    = document.querySelector('.main-content') || document.querySelector('.main-layout') || document.querySelector('.patient-main');

    if (sidebar) sidebar.classList.toggle('collapsed');
    if (main) main.classList.toggle('sidebar-collapsed');
    document.body.classList.toggle('sidebar-collapsed');

    const isCollapsed = sidebar && sidebar.classList.contains('collapsed');
    document.documentElement.classList.toggle('sidebar-collapsed', Boolean(isCollapsed));
    localStorage.setItem('medismart_sidebar_collapsed', isCollapsed ? '1' : '0');
}

/**
 * Mở Sidebar Mobile (Drawer)
 */
export function openMobileSidebar() {
    const sidebar = document.querySelector('.sidebar') || document.getElementById('sidebar');
    const overlay = document.querySelector('.mobile-overlay') || document.getElementById('mobileOverlay');

    if (sidebar) sidebar.classList.add('mobile-open');
    if (overlay) overlay.classList.add('show');
    document.body.style.overflow = 'hidden';
}

/**
 * Đóng Sidebar Mobile
 */
export function closeMobileSidebar() {
    const sidebar = document.querySelector('.sidebar') || document.getElementById('sidebar');
    const overlay = document.querySelector('.mobile-overlay') || document.getElementById('mobileOverlay');

    if (sidebar) sidebar.classList.remove('mobile-open');
    if (overlay) overlay.classList.remove('show');
    document.body.style.overflow = '';
}

/**
 * Xử lý Toggle thông minh theo kích thước màn hình
 */
export function handleToggle() {
    if (isMobile()) {
        const sidebar = document.querySelector('.sidebar') || document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('mobile-open')) {
            closeMobileSidebar();
        } else {
            openMobileSidebar();
        }
    } else {
        toggleSidebar();
    }
}

/**
 * Khởi tạo Sidebar
 */
export function initSidebar() {
    renderSidebarMenu();

    if (isInitialized) return;
    isInitialized = true;

    // Toggle Buttons (Dùng handleToggle thay vì toggleSidebar)
    const toggleBtns = document.querySelectorAll('.sidebar-toggle, .header-toggle, #sidebarToggleBtn');
    toggleBtns.forEach(btn => btn.addEventListener('click', handleToggle));

    // Đóng mobile sidebar khi click vào mục menu nav-item
    const navContainer = document.querySelector('.sidebar-nav') || document.getElementById('sidebarNav');
    if (navContainer) {
        navContainer.addEventListener('click', (e) => {
            if (e.target.closest('a.nav-item') && isMobile()) {
                closeMobileSidebar();
            }
        });
    }

    // Mobile Toggle Button (nếu có phần tử riêng)
    const mobileToggle = document.getElementById('mobileMenuBtn');
    if (mobileToggle) mobileToggle.addEventListener('click', openMobileSidebar);

    // Overlay Close
    const overlay = document.querySelector('.mobile-overlay') || document.getElementById('mobileOverlay');
    if (overlay) overlay.addEventListener('click', closeMobileSidebar);

    // Nút đăng xuất chân sidebar
    const logoutBtn = document.getElementById('sidebarLogoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async (e) => {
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
    }

    // Chỉ khôi phục trạng thái "collapsed" từ localStorage khi không phải mobile
    if (!isMobile()) {
        const savedState = localStorage.getItem('medismart_sidebar_collapsed');
        if (savedState === '1') {
            const sidebar = document.querySelector('.sidebar') || document.getElementById('sidebar');
            const main = document.querySelector('.main-content') || document.querySelector('.patient-main');
            if (sidebar) sidebar.classList.add('collapsed');
            if (main) main.classList.add('sidebar-collapsed');
            document.body.classList.add('sidebar-collapsed');
            document.documentElement.classList.add('sidebar-collapsed');
        }
    }
}

/** Đối tượng gom các phương thức điều khiển Sidebar để export và gắn global fallback. */
export const Sidebar = {
    init: initSidebar,
    renderMenu: renderSidebarMenu,
    toggle: toggleSidebar,
    handleToggle,
    isMobile,
    MOBILE_BP,
    openMobile: openMobileSidebar,
    closeMobile: closeMobileSidebar
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Components = window.MediSmart.Components || {};
    window.MediSmart.Components.Sidebar = Sidebar;
}

export default Sidebar;
