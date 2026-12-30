/**
 * MediSmart - Helpers
 * Các hàm tiện ích dùng chung trong toàn bộ ứng dụng
 */

import { APPOINTMENT_STATUSES } from './constants.js';

/**
 * Định dạng số tiền sang đơn vị VND kèm ký hiệu `₫`.
 * @param {number} amount - Số tiền cần định dạng.
 * @returns {string} Chuỗi tiền tệ (VD: `"300.000₫"`).
 */
export function formatCurrency(amount) {
    if (amount == null || isNaN(amount)) return '0₫';
    return amount.toLocaleString('vi-VN') + '₫';
}

/**
 * Định dạng số nguyên/thực theo chuẩn phân cách hàng nghìn Việt Nam.
 * @param {number} num - Giá trị số.
 * @returns {string} Chuỗi số đã định dạng.
 */
export function formatNumber(num) {
    if (num == null || isNaN(num)) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
}

/** Múi giờ chuẩn Việt Nam dùng cho toàn bộ hàm định dạng ngày/giờ. */
const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Định dạng chuỗi ngày thành `dd/mm/yyyy` theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`).
 * @param {string|Date} dateStr - Chuỗi ngày `YYYY-MM-DD`, ISO timestamp hoặc đối tượng `Date`.
 * @returns {string} Ngày đã định dạng hoặc chuỗi rỗng nếu không hợp lệ.
 */
export function formatDate(dateStr) {
    if (!dateStr) return '';
    // Chuỗi YYYY-MM-DD thuần: tránh lệch ngày do parse UTC
    if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
        const [year, month, day] = dateStr.trim().split('-');
        return `${day}/${month}/${year}`;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('vi-VN', {
        timeZone: VN_TIMEZONE,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).format(d);
}

/**
 * Định dạng ngày và giờ theo chuẩn `dd/mm/yyyy HH:mm` (múi giờ Việt Nam).
 * @param {string|Date} dateStr - Chuỗi thời gian hợp lệ.
 * @returns {string} Chuỗi ngày giờ đã định dạng.
 */
export function formatDateTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const datePart = new Intl.DateTimeFormat('vi-VN', {
        timeZone: VN_TIMEZONE,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).format(d);
    const timePart = new Intl.DateTimeFormat('vi-VN', {
        timeZone: VN_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(d);
    return `${datePart} ${timePart}`;
}

/**
 * Định dạng thời gian thành `HH:mm` từ chuỗi ISO hoặc chuỗi giờ `HH:mm(:ss)`.
 * @param {string} timeStr - Chuỗi giờ hoặc timestamp.
 * @returns {string} Chuỗi giờ dạng `HH:mm`.
 */
export function formatTime(timeStr) {
    if (!timeStr) return '';
    if (timeStr.includes('T') || timeStr.includes('-')) {
        const d = new Date(timeStr);
        if (isNaN(d.getTime())) return '';
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: VN_TIMEZONE,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(d);
    }
    const parts = timeStr.split(':');
    return `${String(parts[0]).padStart(2, '0')}:${String(parts[1] || '00').padStart(2, '0')}`;
}

/**
 * Định dạng số điện thoại Việt Nam 10 chữ số thành dạng `0xxx xxx xxx`.
 * @param {string} phone - Số điện thoại thô.
 * @returns {string} Số điện thoại đã chèn khoảng trắng (giữ nguyên nếu không đủ 10 số).
 */
export function formatPhone(phone) {
    if (!phone) return '';
    const cleaned = ('' + phone).replace(/\D/g, '');
    if (cleaned.length === 10) {
        return cleaned.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3');
    }
    return phone;
}

/**
 * Tạo hàm debounce trì hoãn thực thi `fn` sau `delay` ms kể từ lần gọi cuối.
 * @param {Function} fn - Hàm cần trì hoãn.
 * @param {number} [delay=300] - Thời gian chờ tính bằng mili-giây.
 * @returns {Function} Hàm wrapper đã được debounce.
 */
export function debounce(fn, delay = 300) {
    let timer = null;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

/**
 * Cắt ngắn văn bản vượt quá độ dài tối đa và nối thêm dấu `...`.
 * @param {string} text - Văn bản gốc.
 * @param {number} [max=50] - Số ký tự tối đa giữ lại.
 * @returns {string} Văn bản đã rút gọn.
 */
export function truncateText(text, max = 50) {
    if (!text) return '';
    if (text.length <= max) return text;
    return text.substring(0, max) + '...';
}

/**
 * Sinh chuỗi định danh ngẫu nhiên duy nhất ở phía client.
 * @returns {string} Chuỗi ID có tiền tố `id_`.
 */
export function generateId() {
    return 'id_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
}

/**
 * Tạo HTML badge hiển thị trạng thái lịch hẹn dựa trên `APPOINTMENT_STATUSES`.
 * @param {string} status - Mã trạng thái lịch hẹn.
 * @returns {string} Chuỗi HTML của badge.
 */
export function getStatusBadge(status) {
    const info = (APPOINTMENT_STATUSES && APPOINTMENT_STATUSES[status]) || { label: status, color: 'secondary' };
    return `<span class="badge badge-${info.color}">${info.label}</span>`;
}

/**
 * Tính khoảng thời gian tương đối bằng tiếng Việt (VD: `"5 phút trước"`, `"Hôm qua"`).
 * @param {string|Date} dateStr - Mốc thời gian trong quá khứ.
 * @returns {string} Mô tả thời gian tương đối hoặc ngày định dạng nếu quá 30 ngày.
 */
export function getRelativeTime(dateStr) {
    if (!dateStr) return '';
    const now = new Date();
    const past = new Date(dateStr);
    const diffMs = now - past;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return 'Vừa xong';
    if (diffMin < 60) return `${diffMin} phút trước`;
    if (diffHour < 24) return `${diffHour} giờ trước`;
    if (diffDay === 1) return 'Hôm qua';
    if (diffDay < 30) return `${diffDay} ngày trước`;
    return formatDate(dateStr);
}

/**
 * Trả về lời chào tiếng Việt phù hợp theo khung giờ hiện tại trong ngày.
 * @returns {string} `'Chào buổi sáng'`, `'Chào buổi chiều'` hoặc `'Chào buổi tối'`.
 */
export function getGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Chào buổi sáng';
    if (hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
}

/**
 * Escape các ký tự đặc biệt HTML (`&`, `<`, `>`, `"`, `'`) để chống tấn công XSS.
 * @param {string} str - Chuỗi đầu vào cần làm sạch.
 * @returns {string} Chuỗi an toàn để chèn vào HTML template.
 */
export function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Tạo HTML avatar chữ viết tắt từ họ tên với kích thước tùy chọn.
 * @param {string} name - Họ và tên người dùng.
 * @param {string} [size='md'] - Kích thước avatar (`sm`, `md`, `lg`).
 * @returns {string} Chuỗi HTML của avatar.
 */
export function generateAvatar(name, size = 'md') {
    if (!name) return '';
    const parts = name.trim().split(' ');
    let initials = '';
    if (parts.length >= 2) {
        initials = (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
    } else if (parts.length === 1) {
        initials = parts[0].substring(0, 2).toUpperCase();
    }
    return `<div class="avatar avatar-${size}"><span>${initials}</span></div>`;
}

/**
 * Phân tích toàn bộ query parameters trên URL hiện tại thành object key-value.
 * @returns {Record<string, string>} Đối tượng chứa các tham số URL.
 */
export function parseQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const result = {};
    for (const [key, value] of params.entries()) {
        result[key] = value;
    }
    return result;
}

/** Tập hợp các hàm tiện ích dùng chung để export và gắn global fallback. */
export const Helpers = {
    formatCurrency,
    formatNumber,
    formatDate,
    formatDateTime,
    formatTime,
    formatPhone,
    debounce,
    truncateText,
    generateId,
    getStatusBadge,
    getRelativeTime,
    getGreeting,
    escapeHtml,
    generateAvatar,
    parseQueryParams
};

// Global fallback
if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Helpers = Helpers;
}

export default Helpers;
