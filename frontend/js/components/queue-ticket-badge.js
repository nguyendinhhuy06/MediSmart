/**
 * MediSmart - QueueTicketBadge Component (ES Module)
 * Hiển thị số thứ tự hàng chờ + trạng thái đồng nhất cho Lễ tân, Bác sĩ, Màn hình công khai
 */

import { escapeHtml } from '../utils/helpers.js';

/** Bảng ánh xạ trạng thái hàng chờ sang nhãn hiển thị tiếng Việt và class badge tương ứng. */
const QUEUE_STATUS_MAP = {
    waiting: { label: 'Đang chờ', badgeClass: 'badge-warning' },
    called: { label: 'Đang gọi', badgeClass: 'badge-info' },
    in_progress: { label: 'Đang khám', badgeClass: 'badge-primary' },
    done: { label: 'Hoàn tất', badgeClass: 'badge-success' },
    skipped: { label: 'Bỏ qua', badgeClass: 'badge-danger' }
};

/**
 * Lấy metadata hiển thị (nhãn và class badge) cho một trạng thái hàng chờ.
 * @param {string} status - Mã trạng thái hàng chờ (`waiting`, `called`, `in_progress`, `done`, `skipped`).
 * @returns {{label: string, badgeClass: string}} Thông tin hiển thị badge.
 */
export function getQueueStatusMeta(status) {
    return QUEUE_STATUS_MAP[status] || { label: status || 'Chờ', badgeClass: 'badge-neutral' };
}

/**
 * Render chuỗi HTML cho huy hiệu số thứ tự (STT) kèm trạng thái hàng chờ.
 * Số thứ tự được đệm 2 chữ số (ví dụ: `01`, `09`) hoặc `--` nếu chưa cấp số.
 * @param {number|string|null|undefined} ticketNumber - Số thứ tự trong hàng chờ.
 * @param {string} [status='waiting'] - Trạng thái hiện tại của lượt chờ.
 * @returns {string} Chuỗi HTML của badge số thứ tự.
 */
export function renderQueueTicketBadge(ticketNumber, status = 'waiting') {
    const numStr = ticketNumber !== null && ticketNumber !== undefined && ticketNumber !== ''
        ? String(ticketNumber).padStart(2, '0')
        : '--';
    const meta = getQueueStatusMeta(status);
    return `
        <span class="queue-ticket-badge" aria-label="Số thứ tự ${escapeHtml(numStr)} - ${escapeHtml(meta.label)}">
            <span class="queue-ticket-badge__num">STT ${escapeHtml(numStr)}</span>
            <span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
        </span>
    `;
}

export default { getQueueStatusMeta, renderQueueTicketBadge };
