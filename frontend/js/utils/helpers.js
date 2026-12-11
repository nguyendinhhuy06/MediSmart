/**
 * MediSmart - Helpers
 * Các hàm tiện ích dùng chung trong toàn bộ ứng dụng
 */

import { APPOINTMENT_STATUSES } from './constants.js';

export function formatCurrency(amount) {
    if (amount == null || isNaN(amount)) return '0₫';
    return amount.toLocaleString('vi-VN') + '₫';
}

export function formatNumber(num) {
    if (num == null || isNaN(num)) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
}

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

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

export function formatPhone(phone) {
    if (!phone) return '';
    const cleaned = ('' + phone).replace(/\D/g, '');
    if (cleaned.length === 10) {
        return cleaned.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3');
    }
    return phone;
}

export function debounce(fn, delay = 300) {
    let timer = null;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

export function truncateText(text, max = 50) {
    if (!text) return '';
    if (text.length <= max) return text;
    return text.substring(0, max) + '...';
}

export function generateId() {
    return 'id_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
}

export function getStatusBadge(status) {
    const info = (APPOINTMENT_STATUSES && APPOINTMENT_STATUSES[status]) || { label: status, color: 'secondary' };
    return `<span class="badge badge-${info.color}">${info.label}</span>`;
}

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

export function getGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Chào buổi sáng';
    if (hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
}

export function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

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

export function parseQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const result = {};
    for (const [key, value] of params.entries()) {
        result[key] = value;
    }
    return result;
}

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
