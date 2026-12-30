import {
    GENDERS,
    ensureObject,
    isValidCalendarDate,
    parsePositiveIntId,
    checkFullNameField,
    checkOptionalEmailField,
    checkOptionalPhoneField,
    checkOptionalAddressField
} from '../../shared/commonValidators.js';

export { parsePositiveIntId };

// Danh sách trường hồ sơ bệnh nhân được phép cập nhật
export const ALLOWED_PROFILE_FIELDS = [
    'fullName',
    'dateOfBirth',
    'gender',
    'phone',
    'email',
    'address',
    'emergencyContactName',
    'emergencyContactPhone'
];

// Mức độ dị ứng hợp lệ và các trường cho phép sửa ở mục dị ứng
const ALLERGY_SEVERITIES = ['mild', 'moderate', 'severe'];
const ALLOWED_ALLERGY_UPDATE_FIELDS = ['allergen', 'reaction', 'severity', 'activeIngredientId'];

/**
 * Validate dữ liệu khai báo dị ứng (POST /api/patients/me/allergies)
 */
export const validateCreateAllergy = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (typeof body.allergen !== 'string' || !body.allergen.trim()) {
        errors.push('Vui lòng nhập tên chất/thuốc gây dị ứng');
    } else if (body.allergen.trim().length > 120) {
        errors.push('Tên chất gây dị ứng không được vượt quá 120 ký tự');
    }

    if (body.reaction !== undefined && body.reaction !== null && body.reaction !== '') {
        if (typeof body.reaction !== 'string' || body.reaction.trim().length > 255) {
            errors.push('Mô tả phản ứng không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (body.severity !== undefined && body.severity !== null && body.severity !== '') {
        if (!ALLERGY_SEVERITIES.includes(body.severity)) {
            errors.push('Mức độ dị ứng phải là mild, moderate hoặc severe');
        }
    }

    if (body.activeIngredientId !== undefined && body.activeIngredientId !== null) {
        const id = Number(body.activeIngredientId);
        if (typeof body.activeIngredientId === 'boolean' || !Number.isInteger(id) || id <= 0) {
            errors.push('Mã hoạt chất không hợp lệ');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu sửa thông tin dị ứng (PATCH /api/patients/me/allergies/:id)
 */
export const validateUpdateAllergy = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sentFields = ALLOWED_ALLERGY_UPDATE_FIELDS.filter((field) => body[field] !== undefined);
    if (sentFields.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.allergen !== undefined) {
        if (typeof body.allergen !== 'string' || !body.allergen.trim()) {
            errors.push('Tên chất/thuốc gây dị ứng không được để trống');
        } else if (body.allergen.trim().length > 120) {
            errors.push('Tên chất gây dị ứng không được vượt quá 120 ký tự');
        }
    }

    if (body.reaction !== undefined && body.reaction !== null && body.reaction !== '') {
        if (typeof body.reaction !== 'string' || body.reaction.trim().length > 255) {
            errors.push('Mô tả phản ứng không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (body.severity !== undefined && body.severity !== null && body.severity !== '') {
        if (!ALLERGY_SEVERITIES.includes(body.severity)) {
            errors.push('Mức độ dị ứng phải là mild, moderate hoặc severe');
        }
    }

    if (body.activeIngredientId !== undefined && body.activeIngredientId !== null) {
        const id = Number(body.activeIngredientId);
        if (typeof body.activeIngredientId === 'boolean' || !Number.isInteger(id) || id <= 0) {
            errors.push('Mã hoạt chất không hợp lệ');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu bệnh nhân tự cập nhật hồ sơ cá nhân (PATCH /api/patients/me)
 */
export const validateUpdateMyProfile = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sentFields = ALLOWED_PROFILE_FIELDS.filter((field) => body[field] !== undefined);
    if (sentFields.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.fullName !== undefined) {
        checkFullNameField(body.fullName, errors);
    }

    if (body.dateOfBirth !== undefined && !isValidCalendarDate(body.dateOfBirth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }

    if (body.gender !== undefined && !GENDERS.includes(body.gender)) {
        errors.push('Giới tính không hợp lệ');
    }

    checkOptionalEmailField(body.email, errors);
    checkOptionalPhoneField(body.phone, errors);
    checkOptionalAddressField(body.address, errors);

    if (
        body.emergencyContactName !== undefined &&
        body.emergencyContactName !== null &&
        body.emergencyContactName !== ''
    ) {
        if (
            typeof body.emergencyContactName !== 'string' ||
            body.emergencyContactName.trim().length > 120
        ) {
            errors.push('Tên người liên hệ khẩn cấp không hợp lệ (tối đa 120 ký tự)');
        }
    }

    checkOptionalPhoneField(body.emergencyContactPhone, errors, 'Số điện thoại liên hệ khẩn cấp');

    return errors;
};

/**
 * Validate dữ liệu khai báo bệnh nền / tiền sử bệnh (POST /api/patients/me/conditions)
 */
export const validateCreateCondition = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (typeof body.conditionName !== 'string' || !body.conditionName.trim()) {
        errors.push('Vui lòng nhập tên bệnh nền / tiền sử bệnh');
    } else if (body.conditionName.trim().length > 160) {
        errors.push('Tên bệnh nền không được vượt quá 160 ký tự');
    }

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 255) {
            errors.push('Ghi chú bệnh nền không hợp lệ (tối đa 255 ký tự)');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu thêm hồ sơ người thân (POST /api/patients/me/relations)
 */
export const validateCreateRelation = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (typeof body.relationship !== 'string' || !body.relationship.trim()) {
        errors.push('Vui lòng nhập mối quan hệ với người thân (vd: Con, Cha, Mẹ...)');
    } else if (body.relationship.trim().length > 40) {
        errors.push('Mối quan hệ không được vượt quá 40 ký tự');
    }

    checkFullNameField(body.fullName, errors, 'Họ tên người thân');

    if (!isValidCalendarDate(body.dateOfBirth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }

    if (!GENDERS.includes(body.gender)) {
        errors.push('Giới tính không hợp lệ');
    }

    checkOptionalPhoneField(body.phone, errors);
    checkOptionalAddressField(body.address, errors);

    return errors;
};

/**
 * Validate dữ liệu cấp / liên kết tài khoản cho hồ sơ bệnh nhân tại quầy (POST /api/patients/:id/account)
 * Hỗ trợ 3 chế độ: 'create' (mặc định), 'link_existing' (khách lỡ tự đăng ký), 'link_relation' (người thân dùng chung SĐT)
 */
export const validateProvisionPatientAccount = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const mode = body.mode ? String(body.mode).trim() : 'create';
    if (!['create', 'link_existing', 'link_relation'].includes(mode)) {
        errors.push("Chế độ xử lý (mode) phải là 'create', 'link_existing' hoặc 'link_relation'");
        return errors;
    }

    if (body.identityVerified !== true) {
        errors.push('Lễ tân phải xác nhận đã đối chiếu giấy tờ tùy thân với bệnh nhân tại quầy');
    }

    if (mode === 'create') {
        if (body.username !== undefined && body.username !== null && String(body.username).trim() !== '') {
            const u = String(body.username).trim();
            if (!/^[a-zA-Z0-9._-]{4,50}$/.test(u)) {
                errors.push('Username phải dài 4–50 ký tự, chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới');
            }
        }
        checkOptionalEmailField(body.email, errors);
        checkOptionalPhoneField(body.phone, errors);
    } else if (mode === 'link_existing') {
        const identifier = body.existingAccount ?? body.existingUserId ?? body.username ?? body.phone;
        if (identifier === undefined || identifier === null || String(identifier).trim() === '') {
            errors.push('Vui lòng nhập tài khoản (username, email hoặc SĐT) cần chuyển liên kết');
        }
    } else if (mode === 'link_relation') {
        if (body.accountOwnerConsent !== true) {
            errors.push('Chủ tài khoản phải có mặt tại quầy và xác nhận đồng ý liên kết hồ sơ người thân');
        }
        const identifier = body.accountIdentifier ?? body.accountUserId ?? body.phone;
        if (identifier === undefined || identifier === null || String(identifier).trim() === '') {
            errors.push('Vui lòng nhập tài khoản chủ (username, email hoặc SĐT) để liên kết người thân');
        }
        if (typeof body.relationship !== 'string' || !body.relationship.trim()) {
            errors.push('Vui lòng nhập mối quan hệ với chủ tài khoản (vd: Con, Cha, Mẹ...)');
        } else if (body.relationship.trim().length > 40) {
            errors.push('Mối quan hệ không được vượt quá 40 ký tự');
        }
    }

    return errors;
};

// Tập trạng thái lịch hẹn hợp lệ dùng cho bộ lọc danh sách lịch hẹn
export const APPOINTMENT_STATUSES = [
    'pending',
    'confirmed',
    'checked_in',
    'in_progress',
    'completed',
    'cancelled',
    'no_show'
];

/**
 * Validate dữ liệu hủy lịch hẹn của bệnh nhân (POST /api/patients/me/appointments/:id/cancel)
 */
export const validateCancelAppointment = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];
    const rawReason = body.reason ?? body.cancelReason;

    if (typeof rawReason !== 'string' || !rawReason.trim()) {
        errors.push('Vui lòng nhập lý do hủy lịch hẹn');
    } else if (rawReason.trim().length > 255) {
        errors.push('Lý do hủy lịch không được vượt quá 255 ký tự');
    }

    return errors;
};

// Regex kiểm tra định dạng ngày giờ hẹn YYYY-MM-DD HH:MM(:SS)
const DATETIME_INPUT_REGEX = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/**
 * Chuẩn hóa chuỗi ngày giờ hẹn về định dạng MySQL DATETIME (YYYY-MM-DD HH:MM:SS); sai trả null
 */
export const normalizeAppointmentDateTime = (raw) => {
    if (typeof raw !== 'string') return null;
    const match = raw.trim().match(DATETIME_INPUT_REGEX);
    if (!match) return null;

    const [, datePart, hh, mm, ss = '00'] = match;
    const [year, month, day] = datePart.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
        utcDate.getUTCFullYear() !== year ||
        utcDate.getUTCMonth() !== month - 1 ||
        utcDate.getUTCDate() !== day
    ) {
        return null;
    }

    return `${datePart} ${hh}:${mm}:${ss}`;
};

/**
 * Validate dữ liệu đổi lịch hẹn của bệnh nhân (PATCH /api/patients/me/appointments/:id)
 */
export const validateRescheduleAppointment = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const hasStartTime = body.startTime !== undefined;
    const hasDoctorId = body.doctorId !== undefined;
    const hasReason = body.reason !== undefined;

    if (!hasStartTime && !hasDoctorId && !hasReason) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần thay đổi (startTime, doctorId hoặc reason)');
        return errors;
    }

    if (hasStartTime && !normalizeAppointmentDateTime(body.startTime)) {
        errors.push('Thời gian hẹn startTime không hợp lệ (định dạng YYYY-MM-DD HH:MM)');
    }

    if (hasDoctorId) {
        const docId = Number(body.doctorId);
        if (typeof body.doctorId === 'boolean' || !Number.isInteger(docId) || docId <= 0) {
            errors.push('Mã bác sĩ doctorId không hợp lệ');
        }
    }

    if (hasReason && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do khám không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (
        body.rescheduleReason !== undefined &&
        body.rescheduleReason !== null &&
        body.rescheduleReason !== ''
    ) {
        if (typeof body.rescheduleReason !== 'string' || body.rescheduleReason.trim().length > 255) {
            errors.push('Lý do đổi lịch không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu bệnh nhân đặt lịch hẹn mới (POST /api/patients/me/appointments)
 */
export const validateCreatePatientAppointment = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (!normalizeAppointmentDateTime(body.startTime)) {
        errors.push('Thời gian hẹn startTime không hợp lệ (định dạng YYYY-MM-DD HH:MM)');
    }

    const hasDoctorId = body.doctorId !== undefined && body.doctorId !== null && body.doctorId !== '';
    const hasSpecialtyId =
        body.specialtyId !== undefined && body.specialtyId !== null && body.specialtyId !== '';

    if (!hasDoctorId && !hasSpecialtyId) {
        errors.push('Vui lòng chọn bác sĩ (doctorId) hoặc chuyên khoa khám (specialtyId)');
    }

    if (hasDoctorId) {
        const docId = Number(body.doctorId);
        if (typeof body.doctorId === 'boolean' || !Number.isInteger(docId) || docId <= 0) {
            errors.push('Mã bác sĩ doctorId không hợp lệ');
        }
    }

    if (hasSpecialtyId) {
        const specId = Number(body.specialtyId);
        if (typeof body.specialtyId === 'boolean' || !Number.isInteger(specId) || specId <= 0) {
            errors.push('Mã chuyên khoa specialtyId không hợp lệ');
        }
    }

    if (body.patientId !== undefined && body.patientId !== null && body.patientId !== '') {
        const patId = Number(body.patientId);
        if (typeof body.patientId === 'boolean' || !Number.isInteger(patId) || patId <= 0) {
            errors.push('Mã hồ sơ bệnh nhân patientId không hợp lệ');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do khám không hợp lệ (tối đa 255 ký tự)');
        }
    }

    return errors;
};

/**
 * Kiểm tra các trường liên hệ tùy chọn (SĐT, địa chỉ, liên hệ khẩn cấp) và ghi chú hồ sơ.
 */
const checkOptionalContactAndNote = (body, errors) => {
    checkOptionalPhoneField(body.phone, errors);
    checkOptionalAddressField(body.address, errors);

    if (
        body.emergencyContactName !== undefined &&
        body.emergencyContactName !== null &&
        body.emergencyContactName !== ''
    ) {
        if (
            typeof body.emergencyContactName !== 'string' ||
            body.emergencyContactName.trim().length > 120
        ) {
            errors.push('Tên người liên hệ khẩn cấp không hợp lệ (tối đa 120 ký tự)');
        }
    }

    checkOptionalPhoneField(body.emergencyContactPhone, errors, 'Số điện thoại liên hệ khẩn cấp');

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 500) {
            errors.push('Ghi chú hồ sơ không được vượt quá 500 ký tự');
        }
    }
};

/**
 * Validate Lễ tân / Admin tạo hồ sơ bệnh nhân mới tại quầy (POST /api/patients)
 */
export const validateCreatePatientByStaff = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    checkFullNameField(body.fullName, errors);

    if (!isValidCalendarDate(body.dateOfBirth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }

    if (!GENDERS.includes(body.gender)) {
        errors.push('Giới tính không hợp lệ (male, female hoặc other)');
    }

    checkOptionalContactAndNote(body, errors);
    return errors;
};

// Danh sách trường nhân viên được phép cập nhật trên hồ sơ bệnh nhân
const ALLOWED_STAFF_PATIENT_UPDATE_FIELDS = [...ALLOWED_PROFILE_FIELDS, 'note'];

/**
 * Validate Lễ tân / Admin cập nhật hồ sơ bệnh nhân (PATCH /api/patients/:id — tái sử dụng validateUpdateMyProfile + note)
 */
export const validateUpdatePatientByStaff = (data = {}) => {
    const body = ensureObject(data);
    const sent = ALLOWED_STAFF_PATIENT_UPDATE_FIELDS.filter((f) => body[f] !== undefined);
    if (sent.length === 0) {
        return ['Không có thông tin hợp lệ nào để cập nhật'];
    }

    const errors = [];
    if (body.fullName !== undefined) checkFullNameField(body.fullName, errors);
    if (body.dateOfBirth !== undefined && !isValidCalendarDate(body.dateOfBirth)) {
        errors.push('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD và không vượt quá ngày hiện tại)');
    }
    if (body.gender !== undefined && !GENDERS.includes(body.gender)) {
        errors.push('Giới tính không hợp lệ');
    }
    checkOptionalEmailField(body.email, errors);
    checkOptionalContactAndNote(body, errors);

    return errors;
};
