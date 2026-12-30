/**
 * MediSmart - ReasonDialog Component (ES Module)
 * Hộp thoại bắt buộc nhập lý do cho các thao tác nhạy cảm:
 * đổi giá dịch vụ, đổi vai trò/quyền, khóa tài khoản, xóa mềm...
 */

import { escapeHtml } from '../utils/helpers.js';

/**
 * Mở hộp thoại yêu cầu nhập lý do
 * @param {Object} options
 * @param {string} [options.title]
 * @param {string} [options.message]
 * @param {string} [options.label]
 * @param {string} [options.placeholder]
 * @param {string} [options.confirmText]
 * @param {string} [options.cancelText]
 * @param {'danger'|'warning'|'primary'} [options.type]
 * @param {number} [options.minLength]
 * @param {number} [options.maxLength]
 * @returns {Promise<string|null>} Trả về chuỗi lý do đã trim hoặc null nếu hủy
 */
export function promptReason({
    title = 'Xác nhận thao tác',
    message = 'Vui lòng nhập lý do thực hiện để lưu vào nhật ký hệ thống.',
    label = 'Lý do thực hiện',
    placeholder = 'Nhập lý do cụ thể...',
    confirmText = 'Xác nhận',
    cancelText = 'Hủy',
    type = 'warning',
    minLength = 5,
    maxLength = 300
} = {}) {
    return new Promise((resolve) => {
        const previousActive = document.activeElement;
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop modal-backdrop--confirm show';

        const modal = document.createElement('div');
        modal.className = 'modal modal-sm modal--confirm show';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'reasonDialogTitle');

        const btnClass = type === 'danger' ? 'btn-danger' : 'btn-primary';

        modal.innerHTML = `
            <div class="modal-header">
                <h3 class="modal-title" id="reasonDialogTitle">${escapeHtml(title)}</h3>
                <button type="button" class="modal-close" id="reasonCloseBtn" aria-label="Đóng hộp thoại">&times;</button>
            </div>
            <form id="reasonDialogForm" novalidate>
                <div class="modal-body">
                    <p style="font-size: var(--font-size-sm); color: var(--text-secondary); margin-bottom: var(--space-4); line-height: 1.5;">
                        ${escapeHtml(message)}
                    </p>
                    <div class="form-group" style="margin-bottom: 0;">
                        <label class="form-label" for="reasonDialogInput">
                            ${escapeHtml(label)} <span style="color: var(--danger);">*</span>
                        </label>
                        <textarea
                            id="reasonDialogInput"
                            class="form-textarea"
                            rows="3"
                            maxlength="${Number(maxLength)}"
                            placeholder="${escapeHtml(placeholder)}"
                            required
                            aria-describedby="reasonDialogError reasonDialogCount"
                        ></textarea>
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-top: 4px;">
                            <div id="reasonDialogError" class="form-error" style="min-height: 18px;" role="alert"></div>
                            <span id="reasonDialogCount" style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">0/${Number(maxLength)}</span>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-outline" id="reasonCancelBtn">${escapeHtml(cancelText)}</button>
                    <button type="submit" class="btn ${btnClass}" id="reasonConfirmBtn">${escapeHtml(confirmText)}</button>
                </div>
            </form>
        `;

        document.body.appendChild(backdrop);
        document.body.appendChild(modal);

        const form = modal.querySelector('#reasonDialogForm');
        const input = modal.querySelector('#reasonDialogInput');
        const errorEl = modal.querySelector('#reasonDialogError');
        const countEl = modal.querySelector('#reasonDialogCount');
        const cancelBtn = modal.querySelector('#reasonCancelBtn');
        const closeBtn = modal.querySelector('#reasonCloseBtn');

        // Dọn dẹp modal/backdrop, gỡ listener phím tắt và trả focus về phần tử trước đó
        const cleanup = (result) => {
            document.removeEventListener('keydown', onKeyDown, true);
            backdrop.remove();
            modal.remove();
            if (previousActive && typeof previousActive.focus === 'function') {
                previousActive.focus();
            }
            resolve(result);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cleanup(null);
            }
        };

        document.addEventListener('keydown', onKeyDown, true);

        // Cập nhật bộ đếm ký tự và xóa lỗi cũ khi người dùng đang nhập lý do
        input.addEventListener('input', () => {
            countEl.textContent = `${input.value.length}/${Number(maxLength)}`;
            if (errorEl.textContent) {
                errorEl.textContent = '';
                input.classList.remove('is-invalid');
            }
        });

        // Kiểm tra bắt buộc nhập và độ dài tối thiểu trước khi trả về chuỗi lý do
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const val = input.value.trim();
            if (!val) {
                errorEl.textContent = 'Vui lòng nhập lý do thực hiện.';
                input.classList.add('is-invalid');
                input.focus();
                return;
            }
            if (val.length < minLength) {
                errorEl.textContent = `Lý do cần tối thiểu ${minLength} ký tự.`;
                input.classList.add('is-invalid');
                input.focus();
                return;
            }
            cleanup(val);
        });

        cancelBtn.addEventListener('click', () => cleanup(null));
        closeBtn.addEventListener('click', () => cleanup(null));
        backdrop.addEventListener('click', () => cleanup(null));

        requestAnimationFrame(() => input.focus());
    });
}

/** Đối tượng export hộp thoại nhập lý do dùng chung. */
export const ReasonDialog = {
    prompt: promptReason
};

export default ReasonDialog;
