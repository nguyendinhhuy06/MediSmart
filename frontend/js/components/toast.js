/**
 * MediSmart - Toast Notification Component (ES Module)
 * Hiển thị thông báo tạm thời: success, error, warning, info
 */

export function show({ type = 'info', title = '', message = '', duration = 4000 } = {}) {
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

    if (window.lucide) {
        window.lucide.createIcons();
    }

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

export function success(msg, title = 'Thành công') {
    show({ type: 'success', title, message: msg });
}

export function error(msg, title = 'Lỗi') {
    show({ type: 'error', title, message: msg, duration: 6000 });
}

export function warning(msg, title = 'Cảnh báo') {
    show({ type: 'warning', title, message: msg });
}

export function info(msg, title = 'Thông tin') {
    show({ type: 'info', title, message: msg });
}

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
