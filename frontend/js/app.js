/**
 * MediSmart - App Core (ES Module)
 * Quản lý vòng đời ứng dụng, khởi tạo component chung và Lucide Icons
 */

import { initSidebar } from './components/sidebar.js';
import { initHeader } from './components/header.js';
import { initModal } from './components/modal.js';
import { debounce } from './utils/helpers.js';

let isInitialized = false;

export function refreshIcons(container = document) {
    if (window.lucide?.createIcons) {
        window.lucide.createIcons({
            root: container
        });
    }
}

export function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    console.log('[MediSmart App] Đang khởi chạy hệ thống...');

    // Khởi tạo các component chung nếu có trong DOM
    initSidebar();
    initHeader();
    initModal();
    refreshIcons();

    // Xử lý phím Escape đóng modal và mobile drawer
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            document.querySelector('.sidebar')?.classList.remove('mobile-open');
            document.querySelector('.mobile-overlay')?.classList.remove('show');
            document.body.style.overflow = '';
        }
    });

    // Resize handler
    window.addEventListener('resize', debounce(() => {
        if (window.innerWidth > 1024) {
            document.querySelector('.sidebar')?.classList.remove('mobile-open');
            document.querySelector('.mobile-overlay')?.classList.remove('show');
            document.body.style.overflow = '';
        }
    }, 200));

    console.log('[MediSmart App] Hệ thống đã sẵn sàng.');
}

export const App = {
    init: initApp,
    refreshIcons
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.App = App;
}

export default App;
