/**
 * MediSmart - StatusBadge Component (ES Module)
 * Badge hiển thị trạng thái hoạt động / ngừng / khóa dùng chung cho khu vực quản trị
 */

import { escapeHtml } from '../utils/helpers.js';

/** Bảng ánh xạ trạng thái quản trị mặc định sang nhãn tiếng Việt và màu badge. */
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
/**
 * Render HTML cho badge trạng thái quản trị
 * @param {string} status - Mã trạng thái cần hiển thị (`active`, `inactive`, `locked`, ...).
 * @param {Object} [options] - Tùy chọn mở rộng.
 * @param {Record<string, {label: string, variant: string}>} [options.customMap] - Bảng ánh xạ tùy chỉnh ghi đè `STATUS_MAP`.
 * @returns {string} Chuỗi HTML của thẻ `<span>` badge trạng thái.
 */
export function renderStatusBadge(status, { customMap = {} } = {}) {
    const key = String(status || 'inactive').trim().toLowerCase();
    const config = customMap[key] || STATUS_MAP[key] || { label: status || 'Không xác định', variant: 'neutral' };
    return `<span class="badge badge-${escapeHtml(config.variant)} admin-status-badge" data-status="${escapeHtml(key)}">${escapeHtml(config.label)}</span>`;
}

/** Đối tượng gom tiện ích StatusBadge để sử dụng thống nhất. */
export const StatusBadge = {
    render: renderStatusBadge,
    STATUS_MAP
};

export default StatusBadge;
