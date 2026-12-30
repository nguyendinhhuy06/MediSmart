/**
 * MediSmart - Formatters
 * Các hàm định dạng hiển thị dữ liệu nâng cao
 */

/**
 * Định dạng số theo chuẩn Việt Nam (phân tách hàng nghìn bằng dấu chấm).
 * @param {number} num - Giá trị số cần định dạng.
 * @returns {string} Chuỗi số đã định dạng hoặc `'0'` nếu không hợp lệ.
 */
export function formatNumber(num) {
    if (num == null || isNaN(num)) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
}

/**
 * Định dạng tỷ lệ phần trăm kèm dấu `+` nếu là số dương.
 * @param {number} num - Giá trị phần trăm.
 * @returns {string} Chuỗi phần trăm (VD: `+12%`, `-5%`, `0%`).
 */
export function formatPercent(num) {
    if (num == null || isNaN(num)) return '0%';
    const sign = num > 0 ? '+' : '';
    return `${sign}${num}%`;
}

/**
 * Tính và định dạng tuổi hiện tại từ ngày sinh.
 * @param {string|Date} dob - Ngày sinh hợp lệ.
 * @returns {string} Chuỗi dạng `"X tuổi"` hoặc chuỗi rỗng nếu ngày sinh không hợp lệ.
 */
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

/**
 * Chuẩn hóa mã giới tính (`male`/`female`/`nam`/`nu`...) sang nhãn tiếng Việt.
 * @param {string} gender - Giá trị giới tính thô.
 * @returns {string} `'Nam'`, `'Nữ'`, `'Khác'` hoặc `'Chưa rõ'`.
 */
export function formatGender(gender) {
    if (!gender) return 'Chưa rõ';
    const g = String(gender).toLowerCase();
    if (g === 'male' || g === 'nam') return 'Nam';
    if (g === 'female' || g === 'nu' || g === 'nữ') return 'Nữ';
    return 'Khác';
}

/**
 * Định dạng khoảng thời gian từ số phút sang chuỗi giờ/phút dễ đọc.
 * @param {number} minutes - Tổng số phút.
 * @returns {string} Chuỗi mô tả thời lượng (VD: `"1 giờ 30 phút"`).
 */
export function formatDuration(minutes) {
    if (!minutes || minutes <= 0) return '0 phút';
    if (minutes < 60) return `${minutes} phút`;
    const hours = Math.floor(minutes / 60);
    const remMins = minutes % 60;
    if (remMins === 0) return `${hours} giờ`;
    return `${hours} giờ ${remMins} phút`;
}

/**
 * Lấy 2 ký tự viết tắt (initials) từ họ tên để hiển thị trên avatar mặc định.
 * @param {string} name - Họ và tên đầy đủ.
 * @returns {string} 2 ký tự viết hoa (mặc định `'BN'` nếu trống).
 */
export function getInitials(name) {
    if (!name) return 'BN';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
        return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
}

/** Đối tượng gom các hàm định dạng hiển thị để export và gắn global fallback. */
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
