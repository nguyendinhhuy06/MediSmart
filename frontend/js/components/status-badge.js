/**
 * MediSmart - StatusBadge Component (ES Module)
 * Badge hiển thị trạng thái hoạt động / ngừng / khóa dùng chung cho khu vực quản trị
 */

import { escapeHtml } from '../utils/helpers.js';

const STATUS_MAP = {
    active: { label: 'Hoạt động', variant: 'success' },
    enabled: { label: 'Đang bật', variant: 'success' },
    inactive: { label: 'Ngừng hoạt động', variant: 'neutral' },
    disabled: { label: 'Đã tắt', variant: 'neutral' },
    locked: { label: 'Đã khóa', variant: 'danger' },
    suspended: { label: 'Tạm ngưng', variant: 'warning' },
    pending: { label: 'Chờ duyệt', variant: 'warning' },
    deleted: { label: 'Đã ẩn', variant: 'danger' }
};

/**
 * Render HTML cho badge trạng thái
 * @param {string} status
 * @param {Object} [options]
 * @param {Record<string, {label: string, variant: string}>} [options.customMap]
 * @returns {string}
 */
export function renderStatusBadge(status, { customMap = {} } = {}) {
    const key = String(status || 'inactive').trim().toLowerCase();
    const config = customMap[key] || STATUS_MAP[key] || { label: status || 'Không xác định', variant: 'neutral' };
    return `<span class="badge badge-${escapeHtml(config.variant)} admin-status-badge" data-status="${escapeHtml(key)}">${escapeHtml(config.label)}</span>`;
}

export const StatusBadge = {
    render: renderStatusBadge,
    STATUS_MAP
};

export default StatusBadge;
