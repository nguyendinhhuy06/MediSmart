/**
 * MediSmart - Patient Portal Shared UI Components (ES Module)
 * Tái sử dụng Toast, Modal, Badge có sẵn và bổ sung Skeleton, Empty State, Error State.
 */

import { Toast } from './toast.js';
import { openModal, closeModal, confirmDialog } from './modal.js';
import { escapeHtml, getStatusBadge } from '../utils/helpers.js';
import { refreshIcons } from '../app.js';

/**
 * Render Skeleton Loading dạng thẻ
 */
export function renderSkeleton(container, count = 2) {
    if (!container) return;
    const cards = Array.from({ length: count }, () => `
        <div class="portal-skeleton-card" aria-hidden="true">
            <div class="portal-skeleton portal-skeleton--title"></div>
            <div class="portal-skeleton portal-skeleton--line"></div>
            <div class="portal-skeleton portal-skeleton--short"></div>
        </div>
    `).join('');

    container.innerHTML = `
        <div class="portal-skeleton-list" role="status" aria-live="polite" aria-label="Đang tải dữ liệu">
            ${cards}
        </div>
    `;
}

/**
 * Render Empty State dùng chung
 */
export function renderEmptyState(container, {
    icon = 'inbox',
    title = 'Chưa có dữ liệu',
    description = 'Hiện tại chưa có thông tin nào để hiển thị.',
    actionText = '',
    actionHref = '',
    onAction = null
} = {}) {
    if (!container) return;

    let actionHtml = '';
    if (actionText && actionHref) {
        actionHtml = `<a href="${escapeHtml(actionHref)}" class="btn btn-primary btn-sm">${escapeHtml(actionText)}</a>`;
    } else if (actionText && typeof onAction === 'function') {
        actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-portal-empty-action>${escapeHtml(actionText)}</button>`;
    }

    container.innerHTML = `
        <div class="portal-empty-state" role="status">
            <div class="portal-state-icon" aria-hidden="true">
                <i data-lucide="${escapeHtml(icon)}" style="width: 26px; height: 26px;"></i>
            </div>
            <h2 class="portal-state-title">${escapeHtml(title)}</h2>
            <p class="portal-state-desc">${escapeHtml(description)}</p>
            ${actionHtml}
        </div>
    `;

    if (typeof onAction === 'function') {
        container.querySelector('[data-portal-empty-action]')?.addEventListener('click', onAction);
    }

    refreshIcons(container);
}

/**
 * Render Error State có nút "Thử lại"
 */
export function renderErrorState(container, {
    title = 'Không thể tải dữ liệu',
    message = 'Đã xảy ra lỗi khi kết nối tới hệ thống. Vui lòng thử lại.',
    retryText = 'Thử lại',
    onRetry = null
} = {}) {
    if (!container) return;

    container.innerHTML = `
        <div class="portal-error-state" role="alert">
            <div class="portal-state-icon" aria-hidden="true">
                <i data-lucide="alert-circle" style="width: 26px; height: 26px;"></i>
            </div>
            <h2 class="portal-state-title">${escapeHtml(title)}</h2>
            <p class="portal-state-desc">${escapeHtml(message)}</p>
            <button type="button" class="btn btn-outline btn-sm" data-portal-retry style="background-color: var(--surface);">
                <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i>
                <span>${escapeHtml(retryText)}</span>
            </button>
        </div>
    `;

    const retryBtn = container.querySelector('[data-portal-retry]');
    if (retryBtn) {
        retryBtn.addEventListener('click', () => {
            if (typeof onRetry === 'function') {
                onRetry();
            } else {
                window.location.reload();
            }
        });
    }

    refreshIcons(container);
}

export {
    Toast,
    openModal,
    closeModal,
    confirmDialog,
    getStatusBadge as renderStatusBadge
};

export const PortalUI = {
    Toast,
    openModal,
    closeModal,
    confirmDialog,
    renderSkeleton,
    renderEmptyState,
    renderErrorState,
    renderStatusBadge: getStatusBadge
};

export default PortalUI;
