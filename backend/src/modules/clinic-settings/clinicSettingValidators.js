// Biểu thức kiểm tra khoảng giờ định dạng HH:MM-HH:MM (VD: 07:00-21:00)
const TIME_RANGE_REGEX = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;
// Biểu thức kiểm tra số điện thoại/hotline hiển thị (3-20 ký tự gồm số, +, ., -, khoảng trắng)
const PHONE_DISPLAY_REGEX = /^[0-9+\s.\-]{3,20}$/;

// Các trường được phép cập nhật (tên gửi lên trong body)
export const ALLOWED_FIELDS = [
    'clinicName',
    'hotlineDisplay',
    'address',
    'sosHours',
    'receptionistWorkingHours',
    'sosResponseMinutes',
    'minCancelHours',
    'defaultSlotMinutes',
    'workingWeekdays',
    'bhytEnabled',
    'bhytBaseSalary',
    'bhytBaseSalaryEffectiveFrom'
];

/**
 * Đảm bảo dữ liệu đầu vào là plain object (loại bỏ null, mảng hoặc kiểu nguyên thủy)
 */
const ensureObject = (data) => (
    data && typeof data === 'object' && !Array.isArray(data) ? data : {}
);

/**
 * Kiểm tra số nguyên trong khoảng [min, max]; chấp nhận cả số và chuỗi số ("5")
 */
const isIntInRange = (value, min, max) => {
    if (typeof value === 'boolean' || value === null || value === '') return false;
    const num = Number(value);
    return Number.isInteger(num) && num >= min && num <= max;
};

/**
 * Chuyển chuỗi giờ HH:MM sang tổng số phút tính từ 00:00 để so sánh thứ tự thời gian
 */
const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
};

/**
 * Validate dữ liệu cập nhật cấu hình phòng khám (PATCH: chỉ kiểm tra trường được gửi lên)
 */
export const validateUpdateClinicSettings = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    // Số cấp cứu 115 cố định theo quy định, không cho sửa
    if (body.emergencyTel !== undefined) {
        errors.push('Số cấp cứu 115 là cố định, không thể thay đổi');
    }

    const sentFields = ALLOWED_FIELDS.filter((field) => body[field] !== undefined);
    if (sentFields.length === 0) {
        errors.push('Không có trường cấu hình hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.clinicName !== undefined) {
        if (typeof body.clinicName !== 'string' || !body.clinicName.trim()) {
            errors.push('Tên phòng khám không được để trống');
        } else if (body.clinicName.trim().length > 120) {
            errors.push('Tên phòng khám không được vượt quá 120 ký tự');
        }
    }

    if (body.hotlineDisplay !== undefined) {
        const phone = typeof body.hotlineDisplay === 'string' ? body.hotlineDisplay.trim() : '';
        const digitCount = phone.replace(/\D/g, '').length;
        if (!PHONE_DISPLAY_REGEX.test(phone) || digitCount < 3) {
            errors.push('Số hotline không hợp lệ (chỉ gồm số, dấu cách, dấu . - +)');
        }
    }

    if (body.address !== undefined) {
        if (typeof body.address !== 'string' || body.address.trim().length > 255) {
            errors.push('Địa chỉ không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (body.sosHours !== undefined) {
        const value = typeof body.sosHours === 'string' ? body.sosHours.trim() : '';
        if (!TIME_RANGE_REGEX.test(value)) {
            errors.push('Giờ trực SOS phải có dạng HH:MM-HH:MM (vd 07:00-21:00)');
        } else {
            const [start, end] = value.split('-');
            if (toMinutes(start) >= toMinutes(end)) {
                errors.push('Giờ bắt đầu trực SOS phải trước giờ kết thúc');
            }
        }
    }

    if (body.receptionistWorkingHours !== undefined) {
        const value =
            typeof body.receptionistWorkingHours === 'string'
                ? body.receptionistWorkingHours.trim()
                : '';
        if (!TIME_RANGE_REGEX.test(value)) {
            errors.push('Giờ làm việc lễ tân phải có dạng HH:MM-HH:MM (vd 07:30-19:30)');
        } else {
            const [start, end] = value.split('-');
            if (toMinutes(start) >= toMinutes(end)) {
                errors.push('Giờ bắt đầu làm việc lễ tân phải trước giờ kết thúc');
            }
        }
    }

    if (body.sosResponseMinutes !== undefined && !isIntInRange(body.sosResponseMinutes, 1, 60)) {
        errors.push('Thời gian phản hồi SOS phải là số nguyên từ 1 đến 60 phút');
    }

    if (body.minCancelHours !== undefined && !isIntInRange(body.minCancelHours, 0, 72)) {
        errors.push('Thời gian tối thiểu được hủy lịch phải là số nguyên từ 0 đến 72 giờ');
    }

    if (body.defaultSlotMinutes !== undefined && !isIntInRange(body.defaultSlotMinutes, 5, 120)) {
        errors.push('Thời lượng mỗi lượt khám phải là số nguyên từ 5 đến 120 phút');
    }

    if (body.workingWeekdays !== undefined) {
        const list = Array.isArray(body.workingWeekdays)
            ? body.workingWeekdays
            : typeof body.workingWeekdays === 'string'
              ? body.workingWeekdays.split(',').map((s) => s.trim())
              : [];
        const valid =
            list.length > 0 &&
            list.every((d) => isIntInRange(d, 1, 7));
        if (!valid) {
            errors.push('Ngày làm việc workingWeekdays phải gồm các thứ từ 1 (Thứ 2) đến 7 (Chủ nhật)');
        }
    }

    if (body.bhytEnabled !== undefined && typeof body.bhytEnabled !== 'boolean') {
        errors.push('Cấu hình bật/tắt BHYT (bhytEnabled) phải là kiểu boolean (true/false)');
    }

    if (body.bhytBaseSalary !== undefined) {
        const sal = Number(body.bhytBaseSalary);
        if (typeof body.bhytBaseSalary === 'boolean' || body.bhytBaseSalary === '' || !Number.isFinite(sal) || sal <= 0 || sal > 100000000) {
            errors.push('Lương cơ sở BHYT (bhytBaseSalary) phải là số dương hợp lệ');
        }
    }

    if (body.bhytBaseSalaryEffectiveFrom !== undefined) {
        const raw = typeof body.bhytBaseSalaryEffectiveFrom === 'string' ? body.bhytBaseSalaryEffectiveFrom.trim() : '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) {
            errors.push('Ngày hiệu lực lương cơ sở (bhytBaseSalaryEffectiveFrom) phải có dạng YYYY-MM-DD');
        }
    }

    return errors;
};
