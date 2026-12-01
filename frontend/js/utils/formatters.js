/**
 * MediSmart - Formatters
 * Các hàm định dạng hiển thị dữ liệu nâng cao
 */

export function formatNumber(num) {
    if (num == null || isNaN(num)) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
}

export function formatPercent(num) {
    if (num == null || isNaN(num)) return '0%';
    const sign = num > 0 ? '+' : '';
    return `${sign}${num}%`;
}

export function formatAge(dob) {
    if (!dob) return '';
    const birth = new Date(dob);
    if (isNaN(birth.getTime())) return '';
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
        age--;
    }
    return `${age} tuổi`;
}

export function formatGender(gender) {
    if (!gender) return 'Chưa rõ';
    const g = String(gender).toLowerCase();
    if (g === 'male' || g === 'nam') return 'Nam';
    if (g === 'female' || g === 'nu' || g === 'nữ') return 'Nữ';
    return 'Khác';
}

export function formatDuration(minutes) {
    if (!minutes || minutes <= 0) return '0 phút';
    if (minutes < 60) return `${minutes} phút`;
    const hours = Math.floor(minutes / 60);
    const remMins = minutes % 60;
    if (remMins === 0) return `${hours} giờ`;
    return `${hours} giờ ${remMins} phút`;
}

export function getInitials(name) {
    if (!name) return 'BN';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
        return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
}

export const Formatters = {
    formatNumber,
    formatPercent,
    formatAge,
    formatGender,
    formatDuration,
    getInitials
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Formatters = Formatters;
}

export default Formatters;
