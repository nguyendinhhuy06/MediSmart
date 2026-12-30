import {
    GENDERS,
    ensureObject,
    isValidCalendarDate,
    checkUsernameField,
    checkFullNameField,
    checkOptionalEmailField,
    checkOptionalPhoneField,
    checkOptionalAddressField
} from '../../shared/commonValidators.js';

/** Danh sách mã vai trò hợp lệ trong hệ thống MediSmart */
export const VALID_ROLES = ['admin', 'receptionist', 'doctor', 'pharmacist', 'patient'];

/**
 * Validate dữ liệu Admin tạo tài khoản mới (POST /api/users) — tái sử dụng từ commonValidators
 * @param {Object} [data={}] - Payload tạo tài khoản từ client
 * @returns {string[]} Danh sách lỗi (rỗng nếu hợp lệ)
 */
export const validateCreateUser = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    checkUsernameField(body.username, errors);

    if (body.password !== undefined && body.password !== null && body.password !== '') {
        if (typeof body.password !== 'string' || body.password.length < 8) {
            errors.push('Mật khẩu phải có ít nhất 8 ký tự');
        }
    }

    checkFullNameField(body.fullName, errors);

    const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
    if (!VALID_ROLES.includes(role)) {
        errors.push('Vai trò role phải thuộc: admin, receptionist, doctor, pharmacist, patient');
    }

    checkOptionalEmailField(body.email, errors);
    checkOptionalPhoneField(body.phone, errors);

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    // Nếu tạo tài khoản bệnh nhân thì bắt buộc có ngày sinh & giới tính để tạo hồ sơ patients đồng bộ
    if (role === 'patient') {
        if (!isValidCalendarDate(body.dateOfBirth)) {
            errors.push(
                'Tài khoản patient bắt buộc có ngày sinh hợp lệ (dateOfBirth dạng YYYY-MM-DD)'
            );
        }
        if (!GENDERS.includes(body.gender)) {
            errors.push('Tài khoản patient bắt buộc có giới tính hợp lệ (male/female/other)');
        }
        checkOptionalAddressField(body.address, errors);
    }

    return errors;
};

/** Danh sách các trường được phép cập nhật khi Admin chỉnh sửa tài khoản */
const ALLOWED_UPDATE_USER_FIELDS = ['fullName', 'email', 'phone', 'role', 'password'];

/**
 * Validate dữ liệu Admin cập nhật thông tin tài khoản (PATCH /api/users/:id)
 * @param {Object} [data={}] - Payload cập nhật tài khoản
 * @returns {string[]} Danh sách lỗi (rỗng nếu hợp lệ)
 */
export const validateUpdateUser = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sentFields = ALLOWED_UPDATE_USER_FIELDS.filter((field) => body[field] !== undefined);
    if (sentFields.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.fullName !== undefined) {
        checkFullNameField(body.fullName, errors);
    }

    checkOptionalEmailField(body.email, errors);
    checkOptionalPhoneField(body.phone, errors);

    if (body.role !== undefined) {
        const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
        if (!VALID_ROLES.includes(role)) {
            errors.push('Vai trò role phải thuộc: admin, receptionist, doctor, pharmacist, patient');
        }
    }

    if (body.password !== undefined) {
        if (typeof body.password !== 'string' || body.password.length < 8) {
            errors.push('Mật khẩu mới phải có ít nhất 8 ký tự');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do cập nhật không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu khóa/mở khóa tài khoản (PATCH /api/users/:id/status)
 * @param {Object} [data={}] - Payload gồm isActive (boolean) và tùy chọn reason
 * @returns {string[]} Danh sách lỗi (rỗng nếu hợp lệ)
 */
export const validateUpdateUserStatus = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (typeof body.isActive !== 'boolean') {
        errors.push('Trường isActive bắt buộc phải là kiểu boolean (true hoặc false)');
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do không được vượt quá 255 ký tự');
        }
    }

    return errors;
};
