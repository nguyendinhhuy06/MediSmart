import {
    ensureObject,
    parsePositiveIntId,
    isRealCalendarDate,
    checkFullNameField,
    checkOptionalEmailField,
    checkOptionalPhoneField
} from '../../shared/commonValidators.js';

/** Biểu thức kiểm tra định dạng giờ HH:MM (00:00 - 23:59) */
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Chuyển đổi chuỗi giờ HH:MM sang tổng số phút tính từ 00:00 để so sánh khoảng thời gian
 */
const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
};

/**
 * Kiểm tra các trường chuyên môn tùy chọn của hồ sơ bác sĩ (số CCHN, học vị, giới thiệu, thời lượng slot, trạng thái)
 */
const checkDoctorFields = (body, errors) => {
    if (body.licenseNo !== undefined && body.licenseNo !== null && body.licenseNo !== '') {
        if (typeof body.licenseNo !== 'string' || body.licenseNo.trim().length > 40) {
            errors.push('Số chứng chỉ hành nghề không hợp lệ (tối đa 40 ký tự)');
        }
    }

    if (body.title !== undefined && body.title !== null && body.title !== '') {
        if (typeof body.title !== 'string' || body.title.trim().length > 60) {
            errors.push('Học hàm/học vị không hợp lệ (tối đa 60 ký tự)');
        }
    }

    if (body.bio !== undefined && body.bio !== null && body.bio !== '') {
        if (typeof body.bio !== 'string' || body.bio.trim().length > 500) {
            errors.push('Giới thiệu bác sĩ không hợp lệ (tối đa 500 ký tự)');
        }
    }

    if (body.defaultSlotMinutes !== undefined) {
        const mins = Number(body.defaultSlotMinutes);
        if (
            typeof body.defaultSlotMinutes === 'boolean' ||
            !Number.isInteger(mins) ||
            mins < 5 ||
            mins > 120
        ) {
            errors.push('Thời lượng khám mặc định phải là số nguyên từ 5 đến 120 phút');
        }
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }
};

/**
 * Validate dữ liệu tạo hồ sơ bác sĩ (POST /api/doctors)
 */
export const validateCreateDoctor = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (!parsePositiveIntId(body.userId)) {
        errors.push('Mã tài khoản userId không hợp lệ');
    }

    if (!parsePositiveIntId(body.specialtyId)) {
        errors.push('Mã chuyên khoa specialtyId không hợp lệ');
    }

    checkDoctorFields(body, errors);
    return errors;
};

const ALLOWED_UPDATE_DOCTOR_FIELDS = [
    'specialtyId',
    'licenseNo',
    'title',
    'bio',
    'defaultSlotMinutes',
    'isActive',
    'fullName',
    'email',
    'phone'
];

/**
 * Validate dữ liệu cập nhật hồ sơ bác sĩ (PATCH /api/doctors/:id)
 */
export const validateUpdateDoctor = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sentFields = ALLOWED_UPDATE_DOCTOR_FIELDS.filter((field) => body[field] !== undefined);
    if (sentFields.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.specialtyId !== undefined && !parsePositiveIntId(body.specialtyId)) {
        errors.push('Mã chuyên khoa specialtyId không hợp lệ');
    }

    if (body.fullName !== undefined) {
        checkFullNameField(body.fullName, errors);
    }

    checkOptionalEmailField(body.email, errors);
    checkOptionalPhoneField(body.phone, errors);
    checkDoctorFields(body, errors);

    return errors;
};

/**
 * Validate dữ liệu thêm ca làm việc theo thứ (POST /api/doctors/:id/schedules)
 */
export const validateCreateSchedule = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const weekday = Number(body.weekday);
    if (typeof body.weekday === 'boolean' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
        errors.push('Thứ trong tuần weekday phải là số nguyên từ 1 (Thứ 2) đến 7 (Chủ nhật)');
    }

    const start = typeof body.startTime === 'string' ? body.startTime.trim() : '';
    const end = typeof body.endTime === 'string' ? body.endTime.trim() : '';

    if (!TIME_HHMM_REGEX.test(start) || !TIME_HHMM_REGEX.test(end)) {
        errors.push('Giờ bắt đầu startTime và kết thúc endTime phải có dạng HH:MM');
    } else if (toMinutes(start) >= toMinutes(end)) {
        errors.push('Giờ bắt đầu ca làm việc phải nhỏ hơn giờ kết thúc');
    }

    if (body.slotMinutes !== undefined) {
        const mins = Number(body.slotMinutes);
        if (typeof body.slotMinutes === 'boolean' || !Number.isInteger(mins) || mins < 5 || mins > 120) {
            errors.push('Thời lượng mỗi slot phải là số nguyên từ 5 đến 120 phút');
        }
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    return errors;
};

const ALLOWED_UPDATE_SCHEDULE_FIELDS = ['weekday', 'startTime', 'endTime', 'slotMinutes', 'isActive'];

/**
 * Validate dữ liệu sửa ca làm việc (PATCH /api/doctors/:id/schedules/:scheduleId)
 */
export const validateUpdateSchedule = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sent = ALLOWED_UPDATE_SCHEDULE_FIELDS.filter((f) => body[f] !== undefined);
    if (sent.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.weekday !== undefined) {
        const weekday = Number(body.weekday);
        if (
            typeof body.weekday === 'boolean' ||
            !Number.isInteger(weekday) ||
            weekday < 1 ||
            weekday > 7
        ) {
            errors.push('Thứ trong tuần weekday phải là số nguyên từ 1 (Thứ 2) đến 7 (Chủ nhật)');
        }
    }

    if (body.startTime !== undefined && (typeof body.startTime !== 'string' || !TIME_HHMM_REGEX.test(body.startTime.trim()))) {
        errors.push('Giờ bắt đầu startTime phải có dạng HH:MM');
    }

    if (body.endTime !== undefined && (typeof body.endTime !== 'string' || !TIME_HHMM_REGEX.test(body.endTime.trim()))) {
        errors.push('Giờ kết thúc endTime phải có dạng HH:MM');
    }

    if (
        body.startTime !== undefined &&
        body.endTime !== undefined &&
        typeof body.startTime === 'string' &&
        typeof body.endTime === 'string' &&
        TIME_HHMM_REGEX.test(body.startTime.trim()) &&
        TIME_HHMM_REGEX.test(body.endTime.trim()) &&
        toMinutes(body.startTime.trim()) >= toMinutes(body.endTime.trim())
    ) {
        errors.push('Giờ bắt đầu ca làm việc phải nhỏ hơn giờ kết thúc');
    }

    if (body.slotMinutes !== undefined) {
        const mins = Number(body.slotMinutes);
        if (typeof body.slotMinutes === 'boolean' || !Number.isInteger(mins) || mins < 5 || mins > 120) {
            errors.push('Thời lượng mỗi slot phải là số nguyên từ 5 đến 120 phút');
        }
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    return errors;
};

/**
 * Validate dữ liệu tạo ngày nghỉ / ngoại lệ lịch làm việc (POST /api/doctors/:id/exceptions)
 */
export const validateCreateException = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (!isRealCalendarDate(body.exceptionDate)) {
        errors.push('Ngày nghỉ exceptionDate không hợp lệ (định dạng YYYY-MM-DD)');
    }

    const hasStart = body.startTime !== undefined && body.startTime !== null && body.startTime !== '';
    const hasEnd = body.endTime !== undefined && body.endTime !== null && body.endTime !== '';

    if (hasStart !== hasEnd) {
        errors.push('Nghỉ một khoảng giờ phải nhập đủ cả startTime và endTime (hoặc bỏ trống cả hai nếu nghỉ cả ngày)');
    } else if (hasStart && hasEnd) {
        const start = typeof body.startTime === 'string' ? body.startTime.trim() : '';
        const end = typeof body.endTime === 'string' ? body.endTime.trim() : '';
        if (!TIME_HHMM_REGEX.test(start) || !TIME_HHMM_REGEX.test(end)) {
            errors.push('Giờ nghỉ startTime và endTime phải có dạng HH:MM');
        } else if (toMinutes(start) >= toMinutes(end)) {
            errors.push('Giờ bắt đầu nghỉ phải nhỏ hơn giờ kết thúc');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do nghỉ không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu đồng bộ toàn bộ lịch làm việc theo tuần (PUT /api/doctors/:id/schedules)
 */
export const validateSyncSchedules = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (!Array.isArray(body.schedules)) {
        errors.push('Danh sách schedules bắt buộc phải là mảng');
        return errors;
    }

    if (body.defaultSlotMinutes !== undefined) {
        const mins = Number(body.defaultSlotMinutes);
        if (
            typeof body.defaultSlotMinutes === 'boolean' ||
            !Number.isInteger(mins) ||
            mins < 5 ||
            mins > 120
        ) {
            errors.push('Thời lượng mỗi lượt khám phải là số nguyên từ 5 đến 120 phút');
        }
    }

    // Kiểm tra chồng chéo thời gian giữa các ca đang kích hoạt trong cùng một thứ
    const byWeekday = new Map();
    for (let i = 0; i < body.schedules.length; i += 1) {
        const item = ensureObject(body.schedules[i]);
        const itemErrors = validateCreateSchedule(item);
        if (itemErrors.length > 0) {
            errors.push(`Ca làm việc #${i + 1}: ${itemErrors[0]}`);
            continue;
        }
        const wd = Number(item.weekday);
        const start = toMinutes(item.startTime.trim());
        const end = toMinutes(item.endTime.trim());
        const list = byWeekday.get(wd) || [];
        if (item.isActive !== false) {
            const overlap = list.some((s) => s.start < end && s.end > start);
            if (overlap) {
                errors.push(`Ca làm việc #${i + 1} bị trùng thời gian với ca khác cùng thứ`);
            }
            list.push({ start, end });
            byWeekday.set(wd, list);
        }
    }

    return errors;
};

/**
 * Validate dữ liệu gửi thông báo cần đổi giờ (POST /api/doctors/:id/notify-reschedule)
 */
export const validateNotifyReschedule = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (!Array.isArray(body.appointmentIds) || body.appointmentIds.length === 0) {
        errors.push('Danh sách appointmentIds không được để trống');
    } else if (body.appointmentIds.some((id) => !parsePositiveIntId(id))) {
        errors.push('Danh sách appointmentIds chứa mã lịch hẹn không hợp lệ');
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do thông báo không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

export { toMinutes };
