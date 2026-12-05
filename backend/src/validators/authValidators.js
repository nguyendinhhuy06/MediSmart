const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+]{9,15}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const OTP_REGEX = /^\d{6}$/;

const ensureObject = (data) => (
    data && typeof data === 'object' && !Array.isArray(data) ? data : {}
);

const isValidCalendarDate = (dateStr) => {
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

export const validateRegister = (data = {}) => {
    const {
        username,
        email,
        phone,
        password,
        full_name,
        date_of_birth,
        gender,
        address
    } = ensureObject(data);

    const errors = [];

    if (typeof username !== 'string' || username.trim().length < 4 || username.trim().length > 50) {
        errors.push('Username phải có từ 4 đến 50 ký tự');
    } else if (/\s/.test(username.trim())) {
        errors.push('Username không được chứa khoảng trắng');
    }

    if (typeof password !== 'string' || password.length < 8) {
        errors.push('Mật khẩu phải có ít nhất 8 ký tự');
    }

    if (typeof full_name !== 'string' || !full_name.trim()) {
        errors.push('Họ tên không được để trống');
    } else if (full_name.trim().length > 120) {
        errors.push('Họ tên không được vượt quá 120 ký tự');
    }

    if (!isValidCalendarDate(date_of_birth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }

    if (!['male', 'female', 'other'].includes(gender)) {
        errors.push('Giới tính không hợp lệ');
    }

    if (email !== undefined && email !== null && email !== '') {
        if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
            errors.push('Email không hợp lệ');
        }
    }

    if (phone !== undefined && phone !== null && phone !== '') {
        if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
            errors.push('Số điện thoại không hợp lệ');
        }
    }

    if (address !== undefined && address !== null && address !== '') {
        if (typeof address !== 'string' || address.trim().length > 255) {
            errors.push('Địa chỉ không hợp lệ (tối đa 255 ký tự)');
        }
    }

    return errors;
};

export const validateLogin = (data = {}) => {
    const { username, email, password } = ensureObject(data);
    const errors = [];

    const rawIdentifier = typeof username === 'string' && username.trim()
        ? username.trim()
        : (typeof email === 'string' ? email.trim() : '');

    if (!rawIdentifier) {
        errors.push('Vui lòng nhập tài khoản hoặc email');
    }

    if (typeof password !== 'string' || !password) {
        errors.push('Vui lòng nhập mật khẩu');
    }

    return errors;
};

export const validatePassword = (data = {}) => {
    const { oldPassword, newPassword, confirmPassword } = ensureObject(data);
    const errors = [];

    if (
        typeof oldPassword !== 'string' || !oldPassword ||
        typeof newPassword !== 'string' || !newPassword ||
        typeof confirmPassword !== 'string' || !confirmPassword
    ) {
        errors.push('Vui lòng nhập đầy đủ thông tin');
        return errors;
    }

    if (newPassword.length < 8) {
        errors.push('Mật khẩu mới phải có ít nhất 8 ký tự');
    }

    if (newPassword !== confirmPassword) {
        errors.push('Mật khẩu xác nhận không khớp');
    }

    return errors;
};

export const validateForgotPassword = (data = {}) => {
    const { email } = ensureObject(data);
    const errors = [];

    if (typeof email !== 'string' || !email.trim()) {
        errors.push('Vui lòng nhập email');
        return errors;
    }

    if (!EMAIL_REGEX.test(email.trim())) {
        errors.push('Email không hợp lệ');
    }

    return errors;
};

export const authOTP = (data = {}) => {
    const { email, otp } = ensureObject(data);
    const errors = [];

    if (
        typeof email !== 'string' || !email.trim() ||
        typeof otp !== 'string' || !otp.trim()
    ) {
        errors.push('Vui lòng nhập mã OTP và email');
        return errors;
    }

    if (!EMAIL_REGEX.test(email.trim())) {
        errors.push('Email không hợp lệ');
    }

    if (!OTP_REGEX.test(otp.trim())) {
        errors.push('OTP phải gồm 6 chữ số');
    }

    return errors;
};

export const validateResetPassword = (data = {}) => {
    const safeData = ensureObject(data);
    const errors = authOTP(safeData);
    const { newPassword, confirmPassword } = safeData;

    if (
        typeof newPassword !== 'string' || !newPassword ||
        typeof confirmPassword !== 'string' || !confirmPassword
    ) {
        errors.push('Vui lòng nhập đầy đủ mật khẩu mới');
        return errors;
    }

    if (newPassword.length < 8) {
        errors.push('Mật khẩu mới phải có ít nhất 8 ký tự');
    }

    if (newPassword !== confirmPassword) {
        errors.push('Mật khẩu xác nhận không khớp');
    }

    return errors;
};
