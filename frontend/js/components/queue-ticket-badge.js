/**
 * MediSmart - QueueTicketBadge Component (ES Module)
 * Hiển thị số thứ tự hàng chờ + trạng thái đồng nhất cho Lễ tân, Bác sĩ, Màn hình công khai
 */

import { escapeHtml } from '../utils/helpers.js';

const QUEUE_STATUS_MAP = {
    waiting: { label: 'Đang chờ', badgeClass: 'badge-warning' },
    called: { label: 'Đang gọi', badgeClass: 'badge-info' },
    in_progress: { label: 'Đang khám', badgeClass: 'badge-primary' },
    done: { label: 'Hoàn tất', badgeClass: 'badge-success' },
    skipped: { label: 'Bỏ qua', badgeClass: 'badge-danger' }
};

export function getQueueStatusMeta(status) {
    return QUEUE_STATUS_MAP[status] || { label: status || 'Chờ', badgeClass: 'badge-neutral' };
}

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
