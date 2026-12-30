import {
    EMAIL_REGEX,
    OTP_REGEX,
    GENDERS,
    ensureObject,
    isValidCalendarDate,
    checkUsernameField,
    checkFullNameField,
    checkOptionalEmailField,
    checkOptionalPhoneField,
    checkOptionalAddressField
} from '../../shared/commonValidators.js';

/**
 * Validate dữ liệu đăng ký tài khoản bệnh nhân
 */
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

    checkUsernameField(username, errors);

    if (typeof password !== 'string' || password.length < 8) {
        errors.push('Mật khẩu phải có ít nhất 8 ký tự');
    }

    checkFullNameField(full_name, errors);

    if (!isValidCalendarDate(date_of_birth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }

    if (!GENDERS.includes(gender)) {
        errors.push('Giới tính không hợp lệ');
    }

    checkOptionalEmailField(email, errors);
    checkOptionalPhoneField(phone, errors);
    checkOptionalAddressField(address, errors);

    return errors;
};

/**
 * Validate dữ liệu đăng nhập (chấp nhận username, email hoặc số điện thoại)
 */
export const validateLogin = (data = {}) => {
    const { username, email, phone, password } = ensureObject(data);
    const errors = [];

    // Lấy định danh đầu tiên có giá trị trong 3 trường: username, email, phone
    const rawIdentifier =
        (typeof username === 'string' && username.trim()) ||
        (typeof email === 'string' && email.trim()) ||
        (typeof phone === 'string' && phone.trim()) ||
        '';

    if (!rawIdentifier) {
        errors.push('Vui lòng nhập tài khoản, email hoặc số điện thoại');
    }

    if (typeof password !== 'string' || !password) {
        errors.push('Vui lòng nhập mật khẩu');
    }

    return errors;
};

/**
 * Validate dữ liệu đổi mật khẩu khi đang đăng nhập
 */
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

/**
 * Validate email gửi yêu cầu quên mật khẩu
 */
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

/**
 * Validate email và mã OTP 6 chữ số
 */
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

/**
 * Validate dữ liệu đặt lại mật khẩu bằng OTP
 */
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
