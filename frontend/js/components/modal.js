/**
 * MediSmart - Modal Component (ES Module)
 * Quản lý dialog/modal: open, close, confirm dialog với Promise
 */

export function openModal(id) {
    const modal = document.getElementById(id);
    const backdrop = document.querySelector('.modal-backdrop') || createBackdrop();

    if (modal) {
        modal.classList.add('show');
        backdrop.classList.add('show');
        document.body.style.overflow = 'hidden';
    }
}

export function closeModal(id) {
    const modal = document.getElementById(id);
    const backdrop = document.querySelector('.modal-backdrop');

    if (modal) {
        modal.classList.remove('show');
    }

    // Chỉ tắt backdrop khi không còn modal nào mở
    const remainingOpen = document.querySelectorAll('.modal.show');
    if (remainingOpen.length === 0 && backdrop) {
        backdrop.classList.remove('show');
        document.body.style.overflow = '';
    }
}

export function closeAllModals() {
    document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
    const backdrop = document.querySelector('.modal-backdrop');
    if (backdrop) backdrop.classList.remove('show');
    document.body.style.overflow = '';
}

function createBackdrop() {
    let backdrop = document.querySelector('.modal-backdrop');
    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop';
        document.body.appendChild(backdrop);
        backdrop.addEventListener('click', closeAllModals);
    }
    return backdrop;
}

/**
 * Hiển thị Confirm Dialog dưới dạng Promise
 */
export function confirmDialog({
    title = 'Xác nhận thao tác',
    message = 'Bạn có chắc chắn muốn thực hiện hành động này?',
    confirmText = 'Đồng ý',
    cancelText = 'Hủy bỏ',
    type = 'danger'
} = {}) {
    return new Promise((resolve) => {
        const previousActive = document.activeElement;

        const confirmBackdrop = document.createElement('div');
        confirmBackdrop.className = 'modal-backdrop modal-backdrop--confirm show';

        const confirmModal = document.createElement('div');
        confirmModal.id = `dynamicConfirmModal_${Date.now()}`;
        confirmModal.className = 'modal modal-sm modal--confirm show';
        confirmModal.setAttribute('role', 'alertdialog');
        confirmModal.setAttribute('aria-modal', 'true');

        const iconMap = {
            danger: '<i data-lucide="alert-triangle" style="color: var(--danger, #DC2626); width: 48px; height: 48px;"></i>',
            warning: '<i data-lucide="alert-circle" style="color: var(--warning, #F59E0B); width: 48px; height: 48px;"></i>',
            success: '<i data-lucide="check-circle" style="color: var(--success, #16A34A); width: 48px; height: 48px;"></i>',
        };

        confirmModal.innerHTML = `
            <div class="modal-body text-center" style="padding: 32px 24px;">
                <div style="margin-bottom: 16px;">${iconMap[type] || iconMap.danger}</div>
                <h3 style="margin-bottom: 8px; font-size: 18px; font-weight: 600;">${title}</h3>
                <p style="color: var(--text-secondary, #64748B); font-size: 14px; margin-bottom: 24px;">${message}</p>
                <div style="display: flex; gap: 12px; justify-content: center;">
                    <button type="button" class="btn btn-outline" id="confirmCancelBtn">${cancelText}</button>
                    <button type="button" class="btn btn-${type === 'danger' ? 'danger' : 'primary'}" id="confirmAcceptBtn">${confirmText}</button>
                </div>
            </div>
        `;

        document.body.appendChild(confirmBackdrop);
        document.body.appendChild(confirmModal);

        if (window.lucide) window.lucide.createIcons({ root: confirmModal });

        const acceptBtn = confirmModal.querySelector('#confirmAcceptBtn');
        const cancelBtn = confirmModal.querySelector('#confirmCancelBtn');

        let settled = false;
        const cleanUp = (result) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKeyDown, true);
            confirmBackdrop.remove();
            confirmModal.remove();
            if (previousActive && typeof previousActive.focus === 'function') {
                previousActive.focus();
            }
            resolve(result);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cleanUp(false);
            }
        };

        document.addEventListener('keydown', onKeyDown, true);
        confirmBackdrop.addEventListener('click', () => cleanUp(false));
        acceptBtn.addEventListener('click', () => cleanUp(true));
        cancelBtn.addEventListener('click', () => cleanUp(false));

        requestAnimationFrame(() => cancelBtn?.focus());
    });
}

export function initModal() {
    createBackdrop();

    // Event delegation cho nút đóng
    document.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('[data-dismiss="modal"], .modal-close');
        if (closeBtn) {
            const modal = closeBtn.closest('.modal');
            if (modal) closeModal(modal.id);
        }

        const trigger = e.target.closest('[data-toggle="modal"]');
        if (trigger) {
            const targetId = trigger.getAttribute('data-target');
            if (targetId) openModal(targetId.replace('#', ''));
        }
    });

    // Phím Escape đóng modal
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAllModals();
    });
}

export const Modal = {
    init: initModal,
    open: openModal,
    close: closeModal,
    closeAll: closeAllModals,
    confirm: confirmDialog
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Components = window.MediSmart.Components || {};
    window.MediSmart.Components.Modal = Modal;
}

export default Modal;
