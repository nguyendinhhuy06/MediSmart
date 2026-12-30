/**
 * MediSmart - Toast Notification Component (ES Module)
 * Hiển thị thông báo tạm thời: success, error, warning, info
 */

import { refreshIcons } from '../app.js';

/**
 * Hiển thị một thông báo Toast nổi trên màn hình và tự động ẩn sau `duration` ms.
 * Tạm dừng đếm ngược tự động đóng khi người dùng rê chuột vào toast.
 * @param {Object} [options={}] - Cấu hình thông báo Toast.
 * @param {'success'|'error'|'warning'|'info'} [options.type='info'] - Loại thông báo quyết định màu sắc và icon.
 * @param {string} [options.title=''] - Tiêu đề ngắn của thông báo.
 * @param {string} [options.message=''] - Nội dung chi tiết của thông báo.
 * @param {number} [options.duration=4000] - Thời gian tự đóng tính bằng mili-giây.
 */
export function show({ type = 'info', title = '', message = '', duration = 4000 } = {}) {
    // Tạo container chứa các toast nếu chưa có trong DOM
    let container = document.querySelector('.toast-container') || document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        container.id = 'toastContainer';
        document.body.appendChild(container);
    }

    const icons = {
        success: 'check-circle',
        error:   'x-circle',
        warning: 'alert-triangle',
        info:    'info'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <div class="toast-icon">
            <i data-lucide="${icons[type] || 'info'}"></i>
        </div>
        <div class="toast-content">
            ${title ? `<div class="toast-title">${title}</div>` : ''}
            <div class="toast-message">${message}</div>
        </div>
        <button class="toast-close" type="button" aria-label="Đóng">
            <i data-lucide="x"></i>
        </button>
    `;

    container.appendChild(toast);

    refreshIcons(toast);

    // Trigger animation
    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    const removeToast = () => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    };

    const closeBtn = toast.querySelector('.toast-close');
    if (closeBtn) closeBtn.addEventListener('click', removeToast);

    const timer = setTimeout(removeToast, duration);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
}

/**
 * Hiển thị Toast thông báo thành công.
 * @param {string} msg - Nội dung thông báo.
 * @param {string} [title='Thành công'] - Tiêu đề Toast.
 */
export function success(msg, title = 'Thành công') {
    show({ type: 'success', title, message: msg });
}

/**
 * Hiển thị Toast thông báo lỗi (thời gian hiển thị 6000ms).
 * @param {string} msg - Nội dung lỗi.
 * @param {string} [title='Lỗi'] - Tiêu đề Toast.
 */
export function error(msg, title = 'Lỗi') {
    show({ type: 'error', title, message: msg, duration: 6000 });
}

/**
 * Hiển thị Toast cảnh báo.
 * @param {string} msg - Nội dung cảnh báo.
 * @param {string} [title='Cảnh báo'] - Tiêu đề Toast.
 */
export function warning(msg, title = 'Cảnh báo') {
    show({ type: 'warning', title, message: msg });
}

/**
 * Hiển thị Toast thông tin chung.
 * @param {string} msg - Nội dung thông tin.
 * @param {string} [title='Thông tin'] - Tiêu đề Toast.
 */
export function info(msg, title = 'Thông tin') {
    show({ type: 'info', title, message: msg });
}

/** Đối tượng gom các hàm Toast để export và gắn global fallback. */
export const Toast = {
    show,
    success,
    error,
    warning,
    info
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Components = window.MediSmart.Components || {};
    window.MediSmart.Components.Toast = Toast;
}

export default Toast;
