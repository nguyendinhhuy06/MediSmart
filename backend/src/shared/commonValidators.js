export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[0-9+]{9,15}$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const OTP_REGEX = /^\d{6}$/;
export const USERNAME_REGEX = /^[a-zA-Z0-9_.\-@+]+$/;
export const GENDERS = ['male', 'female', 'other'];

// Đảm bảo dữ liệu đầu vào luôn là plain object để destructure an toàn
export const ensureObject = (data) =>
    data && typeof data === 'object' && !Array.isArray(data) ? data : {};

/**
 * Chuyển và kiểm tra ID trên URL param là số nguyên dương; không hợp lệ trả về null
 */
export const parsePositiveIntId = (rawId) => {
    if (typeof rawId !== 'string' && typeof rawId !== 'number') return null;
    if (!/^\d+$/.test(String(rawId).trim())) return null;
    const id = Number(rawId);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
};

/**
 * Kiểm tra ngày sinh hợp lệ theo lịch dương (YYYY-MM-DD, từ 1900 đến hiện tại)
 */
export const isValidCalendarDate = (dateStr) => {
    if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) {
        return false;
    }

    const [year, month, day] = dateStr.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day));

    if (
        utcDate.getUTCFullYear() !== year ||
        utcDate.getUTCMonth() !== month - 1 ||
        utcDate.getUTCDate() !== day
    ) {
        return false;
    }

    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return year >= 1900 && utcDate.getTime() <= todayUtc;
};

/**
 * Kiểm tra chuỗi ngày dương lịch hợp lệ YYYY-MM-DD (không giới hạn <= hôm nay, dùng cho lọc báo cáo/lịch nghỉ)
 */
export const isRealCalendarDate = (dateStr) => {
    if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr.trim())) return false;
    const [year, month, day] = dateStr.trim().split('-').map(Number);
    const utc = new Date(Date.UTC(year, month - 1, day));
    return (
        year >= 2000 &&
        utc.getUTCFullYear() === year &&
        utc.getUTCMonth() === month - 1 &&
        utc.getUTCDate() === day
    );
};

/**
 * Kiểm tra định dạng và độ dài trường username (4–50 ký tự, không khoảng trắng, chỉ gồm chữ/số/_.-@+)
 */
export const checkUsernameField = (username, errors) => {
    if (typeof username !== 'string' || username.trim().length < 4 || username.trim().length > 50) {
        errors.push('Username phải có từ 4 đến 50 ký tự');
    } else if (/\s/.test(username.trim())) {
        errors.push('Username không được chứa khoảng trắng');
    } else if (!USERNAME_REGEX.test(username.trim())) {
        errors.push('Username chỉ được chứa chữ cái, số và các ký tự _ . - @ +');
    }
};

/**
 * Kiểm tra trường họ tên bắt buộc (không rỗng, tối đa 120 ký tự)
 */
export const checkFullNameField = (fullName, errors, label = 'Họ tên') => {
    if (typeof fullName !== 'string' || !fullName.trim()) {
        errors.push(`${label} không được để trống`);
    } else if (fullName.trim().length > 120) {
        errors.push(`${label} không được vượt quá 120 ký tự`);
    }
};

/**
 * Kiểm tra trường email tùy chọn (nếu truyền lên phải đúng định dạng email, tối đa 120 ký tự)
 */
export const checkOptionalEmailField = (email, errors) => {
    if (email !== undefined && email !== null && email !== '') {
        if (
            typeof email !== 'string' ||
            email.trim().length > 120 ||
            !EMAIL_REGEX.test(email.trim())
        ) {
            errors.push('Email không hợp lệ');
        }
    }
};

/**
 * Kiểm tra trường số điện thoại tùy chọn (nếu truyền lên gồm 9–15 chữ số/dấu +)
 */
export const checkOptionalPhoneField = (phone, errors, label = 'Số điện thoại') => {
    if (phone !== undefined && phone !== null && phone !== '') {
        if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
            errors.push(`${label} không hợp lệ`);
        }
    }
};

/**
 * Kiểm tra trường địa chỉ tùy chọn (tối đa 255 ký tự)
 */
export const checkOptionalAddressField = (address, errors) => {
    if (address !== undefined && address !== null && address !== '') {
        if (typeof address !== 'string' || address.trim().length > 255) {
            errors.push('Địa chỉ không hợp lệ (tối đa 255 ký tự)');
        }
    }
};
