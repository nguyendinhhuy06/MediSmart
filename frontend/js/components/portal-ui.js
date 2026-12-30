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
/**
 * Render giao diện tải dữ liệu giả lập (Skeleton Loading) dạng thẻ vào container.
 * @param {HTMLElement} container - Phần tử DOM chứa danh sách skeleton.
 * @param {number} [count=2] - Số lượng thẻ skeleton cần hiển thị.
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
/**
 * Render trạng thái rỗng (Empty State) dùng chung cho Cổng Bệnh nhân,
 * hỗ trợ nút hành động dạng liên kết (`actionHref`) hoặc callback (`onAction`).
 * @param {HTMLElement} container - Phần tử DOM đích.
 * @param {Object} [options={}] - Cấu hình hiển thị trạng thái rỗng.
 * @param {string} [options.icon='inbox'] - Tên icon Lucide.
 * @param {string} [options.title='Chưa có dữ liệu'] - Tiêu đề trạng thái rỗng.
 * @param {string} [options.description] - Mô tả chi tiết.
 * @param {string} [options.actionText=''] - Nhãn nút hành động (nếu có).
 * @param {string} [options.actionHref=''] - Đường dẫn điều hướng khi bấm nút.
 * @param {Function|null} [options.onAction=null] - Callback khi bấm nút nếu không dùng `actionHref`.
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
/**
 * Render trạng thái lỗi (Error State) kèm nút "Thử lại" cho Cổng Bệnh nhân.
 * Nếu không truyền `onRetry`, mặc định sẽ tải lại trang khi người dùng bấm thử lại.
 * @param {HTMLElement} container - Phần tử DOM đích.
 * @param {Object} [options={}] - Cấu hình hiển thị lỗi.
 * @param {string} [options.title='Không thể tải dữ liệu'] - Tiêu đề lỗi.
 * @param {string} [options.message] - Thông điệp mô tả lỗi.
 * @param {string} [options.retryText='Thử lại'] - Nhãn nút thử lại.
 * @param {Function|null} [options.onRetry=null] - Callback xử lý khi người dùng bấm nút thử lại.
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

/** Tập hợp các tiện ích UI dùng chung cho Cổng Bệnh nhân. */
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
