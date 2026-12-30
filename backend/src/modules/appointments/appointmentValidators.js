import {
    GENDERS,
    ensureObject,
    parsePositiveIntId,
    isValidCalendarDate,
    isRealCalendarDate
} from '../../shared/commonValidators.js';

// Biểu thức kiểm tra số điện thoại Việt Nam (bắt đầu bằng 0 hoặc +84)
const VN_PHONE_REGEX = /^(0|\+84)[0-9]{8,10}$/;
// Biểu thức kiểm tra giờ định dạng HH:MM (24 giờ)
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
// Biểu thức kiểm tra ngày giờ định dạng YYYY-MM-DD HH:MM(:SS)
const DATETIME_REGEX = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/**
 * Validate tham số truy vấn lấy danh sách slot trống (GET /api/slots)
 */
export const validateSlotsQuery = (query = {}) => {
    const date = String(query.date || '').trim();
    if (!isRealCalendarDate(date)) {
        return { error: 'Ngày khám không hợp lệ (YYYY-MM-DD).' };
    }

    let doctorId = null;
    if (query.doctorId !== undefined && query.doctorId !== '') {
        doctorId = parsePositiveIntId(query.doctorId);
        if (!doctorId) {
            return { error: 'Mã bác sĩ doctorId không hợp lệ.' };
        }
    }

    const rawSpec = query.specialtyId ?? query.specialty_id;
    let specialtyId = null;
    if (rawSpec !== undefined && rawSpec !== '') {
        specialtyId = parsePositiveIntId(rawSpec);
        if (!specialtyId) {
            return { error: 'Mã chuyên khoa specialtyId không hợp lệ.' };
        }
    }

    const rawExclude = query.excludeAppointmentId ?? query.excludeId;
    let excludeAppointmentId = 0;
    if (rawExclude !== undefined && rawExclude !== '') {
        const parsed = parsePositiveIntId(rawExclude);
        if (!parsed) {
            return { error: 'Mã lịch hẹn loại trừ không hợp lệ.' };
        }
        excludeAppointmentId = parsed;
    }

    return { date, doctorId, specialtyId, excludeAppointmentId };
};

/**
 * Trích xuất & chuẩn hóa ngày giờ khám từ body (hỗ trợ cả { date, slotStart/time } lẫn { startTime })
 */
export const extractBookingDateTime = (rawBody = {}) => {
    const body = ensureObject(rawBody);

    if (typeof body.startTime === 'string' && body.startTime.trim()) {
        const match = body.startTime.trim().match(DATETIME_REGEX);
        if (!match) return null;
        const [, datePart, hh, mm] = match;
        if (!isRealCalendarDate(datePart)) return null;
        return {
            apptDate: datePart,
            slotStart: `${hh}:${mm}`,
            startTime: `${datePart} ${hh}:${mm}:00`
        };
    }

    const apptDate = String(body.date || body.apptDate || '').trim();
    const slotStart = String(body.slotStart || body.time || '').trim().slice(0, 5);

    if (!isRealCalendarDate(apptDate) || !TIME_HHMM_REGEX.test(slotStart)) {
        return null;
    }

    return {
        apptDate,
        slotStart,
        startTime: `${apptDate} ${slotStart}:00`
    };
};

/**
 * Validate dữ liệu đặt lịch hẹn (POST /api/appointments) cho khách vãng lai, bệnh nhân hoặc lễ tân
 */
export const validateCreateAppointment = (rawBody = {}, currentUser = null) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const dt = extractBookingDateTime(body);
    if (!dt) {
        errors.push('Ngày hoặc khung giờ khám không hợp lệ.');
    }

    const rawSpec = body.specialtyId ?? body.specialty_id;
    const hasSpec = rawSpec !== undefined && rawSpec !== null && rawSpec !== '';
    const hasDoc = body.doctorId !== undefined && body.doctorId !== null && body.doctorId !== '';

    if (!hasSpec && !hasDoc) {
        errors.push('Vui lòng chọn chuyên khoa hoặc bác sĩ khám.');
    }
    if (hasSpec && !parsePositiveIntId(rawSpec)) {
        errors.push('Mã chuyên khoa không hợp lệ.');
    }
    if (hasDoc && !parsePositiveIntId(body.doctorId)) {
        errors.push('Mã bác sĩ không hợp lệ.');
    }

    const hasPatientId =
        body.patientId !== undefined && body.patientId !== null && body.patientId !== '';
    if (hasPatientId && !parsePositiveIntId(body.patientId)) {
        errors.push('Mã hồ sơ bệnh nhân patientId không hợp lệ.');
    }

    // Khách vãng lai hoặc Lễ tân tạo mới không truyền patientId -> bắt buộc Họ tên + SĐT Việt Nam
    if (!currentUser || (!hasPatientId && currentUser.role !== 'patient')) {
        const patientName = String(body.patientName || body.fullName || '').trim();
        const patientPhone = String(body.patientPhone || body.phone || '')
            .trim()
            .replace(/[\s.-]/g, '');

        if (patientName.length < 2 || patientName.length > 120) {
            errors.push('Họ và tên không hợp lệ (từ 2 đến 120 ký tự).');
        }
        if (!VN_PHONE_REGEX.test(patientPhone)) {
            errors.push('Số điện thoại Việt Nam không hợp lệ.');
        }
    }

    if (body.dateOfBirth !== undefined && body.dateOfBirth !== null && body.dateOfBirth !== '') {
        if (!isValidCalendarDate(body.dateOfBirth)) {
            errors.push('Ngày sinh không hợp lệ (YYYY-MM-DD).');
        }
    }

    if (body.gender !== undefined && body.gender !== null && body.gender !== '') {
        if (!GENDERS.includes(body.gender)) {
            errors.push('Giới tính không hợp lệ.');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do khám không được vượt quá 255 ký tự.');
        }
    }

    return errors;
};

// Các trạng thái hợp lệ của lịch hẹn (bảng appointments)
export const APPOINTMENT_STATUSES = [
    'pending',
    'confirmed',
    'checked_in',
    'in_progress',
    'completed',
    'cancelled',
    'no_show'
];

// Nguồn tạo lịch hẹn hợp lệ
export const APPOINTMENT_SOURCES = ['online', 'receptionist', 'walk_in'];
// Các trạng thái hợp lệ của danh sách chờ (bảng waitlist_entries)
export const WAITLIST_STATUSES = ['waiting', 'offered', 'booked', 'expired'];

/**
 * Validate tham số lọc danh sách lịch hẹn (GET /api/appointments)
 */
export const validateListAppointmentsQuery = (query = {}) => {
    let doctorId = null;
    if (query.doctorId !== undefined && query.doctorId !== '') {
        doctorId = parsePositiveIntId(query.doctorId);
        if (!doctorId) return { error: 'Tham số doctorId không hợp lệ' };
    }

    let specialtyId = null;
    if (query.specialtyId !== undefined && query.specialtyId !== '') {
        specialtyId = parsePositiveIntId(query.specialtyId);
        if (!specialtyId) return { error: 'Tham số specialtyId không hợp lệ' };
    }

    let patientId = null;
    if (query.patientId !== undefined && query.patientId !== '') {
        patientId = parsePositiveIntId(query.patientId);
        if (!patientId) return { error: 'Tham số patientId không hợp lệ' };
    }

    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!APPOINTMENT_STATUSES.includes(s)) {
            return { error: 'Trạng thái lịch hẹn status không hợp lệ' };
        }
        status = s;
    }

    let source = null;
    if (query.source !== undefined && query.source !== '') {
        const src = String(query.source).trim();
        if (!APPOINTMENT_SOURCES.includes(src)) {
            return { error: 'Nguồn đặt lịch source không hợp lệ' };
        }
        source = src;
    }

    let date = null;
    if (query.date !== undefined && query.date !== '') {
        if (!isRealCalendarDate(query.date)) {
            return { error: 'Tham số date phải là ngày hợp lệ YYYY-MM-DD' };
        }
        date = query.date.trim();
    }

    let from = null;
    if (query.from !== undefined && query.from !== '') {
        if (!isRealCalendarDate(query.from)) {
            return { error: 'Tham số from phải là ngày hợp lệ YYYY-MM-DD' };
        }
        from = query.from.trim();
    }

    let to = null;
    if (query.to !== undefined && query.to !== '') {
        if (!isRealCalendarDate(query.to)) {
            return { error: 'Tham số to phải là ngày hợp lệ YYYY-MM-DD' };
        }
        to = query.to.trim();
    }

    let limit = 100;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    return {
        doctorId,
        specialtyId,
        patientId,
        status,
        source,
        date,
        from,
        to,
        q,
        limit
    };
};

/**
 * Validate dữ liệu Lễ tân / Admin đổi giờ hoặc đổi bác sĩ cho lịch hẹn (PATCH /api/appointments/:id)
 */
export const validateStaffReschedule = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasTimeInput =
        body.startTime !== undefined ||
        body.date !== undefined ||
        body.apptDate !== undefined ||
        body.slotStart !== undefined ||
        body.time !== undefined;
    const hasDoctorId = body.doctorId !== undefined;
    const hasReason = body.reason !== undefined;

    if (!hasTimeInput && !hasDoctorId && !hasReason) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần đổi (ngày/giờ, bác sĩ hoặc lý do khám)');
        return errors;
    }

    if (hasTimeInput && !extractBookingDateTime(body)) {
        errors.push('Thời gian hẹn mới không hợp lệ (truyền startTime hoặc date + time)');
    }

    if (hasDoctorId && !parsePositiveIntId(body.doctorId)) {
        errors.push('Mã bác sĩ doctorId không hợp lệ');
    }

    if (hasReason && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do khám không được vượt quá 255 ký tự');
        }
    }

    if (
        body.rescheduleReason !== undefined &&
        body.rescheduleReason !== null &&
        body.rescheduleReason !== ''
    ) {
        if (typeof body.rescheduleReason !== 'string' || body.rescheduleReason.trim().length > 255) {
            errors.push('Ghi chú lý do đổi lịch không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu đổi trạng thái lịch hẹn (PATCH /api/appointments/:id/status)
 */
export const validateUpdateAppointmentStatus = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!APPOINTMENT_STATUSES.includes(body.status)) {
        errors.push(
            'Trạng thái status phải thuộc: pending, confirmed, checked_in, in_progress, completed, cancelled, no_show'
        );
    }

    const rawReason = body.reason ?? body.cancelReason;
    if (body.status === 'cancelled') {
        if (typeof rawReason !== 'string' || !rawReason.trim()) {
            errors.push('Khi hủy lịch hẹn bắt buộc phải nhập lý do (reason)');
        }
    }
    if (rawReason !== undefined && rawReason !== null && rawReason !== '') {
        if (typeof rawReason !== 'string' || rawReason.trim().length > 255) {
            errors.push('Lý do không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu hủy lịch hẹn (POST /api/appointments/:id/cancel)
 */
export const validateCancelReason = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const rawReason = body.reason ?? body.cancelReason;
    if (typeof rawReason !== 'string' || !rawReason.trim()) {
        return ['Vui lòng nhập lý do hủy lịch hẹn'];
    }
    if (rawReason.trim().length > 255) {
        return ['Lý do hủy lịch không được vượt quá 255 ký tự'];
    }
    return [];
};

/**
 * Validate dữ liệu thêm bệnh nhân vào danh sách chờ khi kín slot (POST /api/waitlist)
 */
export const validateCreateWaitlist = (rawBody = {}, currentUser = null) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.doctorId)) {
        errors.push('Mã bác sĩ doctorId không hợp lệ');
    }

    if (!isRealCalendarDate(body.desiredDate)) {
        errors.push('Ngày mong muốn khám desiredDate không hợp lệ (YYYY-MM-DD)');
    }

    if (currentUser?.role !== 'patient') {
        if (!parsePositiveIntId(body.patientId)) {
            errors.push('Vui lòng chọn hồ sơ bệnh nhân patientId');
        }
    } else if (
        body.patientId !== undefined &&
        body.patientId !== null &&
        body.patientId !== '' &&
        !parsePositiveIntId(body.patientId)
    ) {
        errors.push('Mã hồ sơ bệnh nhân patientId không hợp lệ');
    }

    return errors;
};

/**
 * Validate dữ liệu đổi trạng thái danh sách chờ (PATCH /api/waitlist/:id/status)
 */
export const validateUpdateWaitlistStatus = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    if (!WAITLIST_STATUSES.includes(body.status)) {
        return ['Trạng thái danh sách chờ phải thuộc: waiting, offered, booked, expired'];
    }
    return [];
};

// =====================================================================
// CỤM 3: VALIDATORS CHO HÀNG CHỜ KHÁM TRONG NGÀY (queue_tickets)
// =====================================================================

// Các trạng thái hợp lệ của phiếu hàng chờ khám trong ngày (bảng queue_tickets)
export const QUEUE_STATUSES = [
    'waiting',
    'called',
    'in_progress',
    'done',
    'skipped',
    'cancelled'
];

/**
 * Validate dữ liệu check-in cấp số thứ tự hàng chờ (POST /api/queues)
 * Hỗ trợ 2 chế độ:
 * 1) Check-in từ lịch hẹn: truyền appointmentId (có thể kèm doctorId/priority/reason)
 * 2) Khách walk-in: truyền doctorId + (patientId HOẶC patientName + patientPhone)
 */
export const validateCreateQueueTicket = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasApptId =
        body.appointmentId !== undefined &&
        body.appointmentId !== null &&
        body.appointmentId !== '';
    const hasDocId =
        body.doctorId !== undefined && body.doctorId !== null && body.doctorId !== '';
    const hasPatientId =
        body.patientId !== undefined && body.patientId !== null && body.patientId !== '';

    if (hasApptId) {
        if (!parsePositiveIntId(body.appointmentId)) {
            errors.push('Mã lịch hẹn appointmentId không hợp lệ');
        }
        if (hasDocId && !parsePositiveIntId(body.doctorId)) {
            errors.push('Mã bác sĩ doctorId không hợp lệ');
        }
    } else {
        if (!hasDocId || !parsePositiveIntId(body.doctorId)) {
            errors.push('Khách khám trực tiếp (walk-in) bắt buộc phải chọn bác sĩ doctorId hợp lệ');
        }

        if (hasPatientId) {
            if (!parsePositiveIntId(body.patientId)) {
                errors.push('Mã hồ sơ bệnh nhân patientId không hợp lệ');
            }
        } else {
            const patientName = String(body.patientName || body.fullName || '').trim();
            const patientPhone = String(body.patientPhone || body.phone || '')
                .trim()
                .replace(/[\s.-]/g, '');

            if (patientName.length < 2 || patientName.length > 120) {
                errors.push('Họ và tên bệnh nhân walk-in phải từ 2 đến 120 ký tự');
            }
            if (!VN_PHONE_REGEX.test(patientPhone)) {
                errors.push('Số điện thoại Việt Nam của bệnh nhân walk-in không hợp lệ');
            }
        }
    }

    if (body.priority !== undefined && body.priority !== null && body.priority !== '') {
        const prio = Number(body.priority);
        if (!Number.isInteger(prio) || prio < 0 || prio > 10) {
            errors.push('Mức ưu tiên priority phải là số nguyên từ 0 đến 10');
        }
    }

    if (body.dateOfBirth !== undefined && body.dateOfBirth !== null && body.dateOfBirth !== '') {
        if (!isValidCalendarDate(body.dateOfBirth)) {
            errors.push('Ngày sinh dateOfBirth không hợp lệ (YYYY-MM-DD)');
        }
    }

    if (body.gender !== undefined && body.gender !== null && body.gender !== '') {
        if (!GENDERS.includes(body.gender)) {
            errors.push('Giới tính gender không hợp lệ');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Ghi chú / lý do không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate tham số truy vấn bảng hàng chờ (GET /api/queues/today)
 */
export const validateQueueTodayQuery = (query = {}) => {
    let doctorId = null;
    if (query.doctorId !== undefined && query.doctorId !== '') {
        doctorId = parsePositiveIntId(query.doctorId);
        if (!doctorId) return { error: 'Tham số doctorId không hợp lệ' };
    }

    let specialtyId = null;
    if (query.specialtyId !== undefined && query.specialtyId !== '') {
        specialtyId = parsePositiveIntId(query.specialtyId);
        if (!specialtyId) return { error: 'Tham số specialtyId không hợp lệ' };
    }

    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!QUEUE_STATUSES.includes(s)) {
            return { error: 'Trạng thái hàng chờ status không hợp lệ' };
        }
        status = s;
    }

    let date = null;
    if (query.date !== undefined && query.date !== '') {
        if (!isRealCalendarDate(query.date)) {
            return { error: 'Tham số date phải là ngày hợp lệ YYYY-MM-DD' };
        }
        date = query.date.trim();
    }

    return { doctorId, specialtyId, status, date };
};

/**
 * Validate tham số truy vấn màn hình TV hiển thị hàng chờ công cộng (GET /api/queues/display)
 */
export const validateQueueDisplayQuery = (query = {}) => {
    let doctorId = null;
    if (query.doctorId !== undefined && query.doctorId !== '') {
        doctorId = parsePositiveIntId(query.doctorId);
        if (!doctorId) return { error: 'Tham số doctorId không hợp lệ' };
    }

    let specialtyId = null;
    if (query.specialtyId !== undefined && query.specialtyId !== '') {
        specialtyId = parsePositiveIntId(query.specialtyId);
        if (!specialtyId) return { error: 'Tham số specialtyId không hợp lệ' };
    }

    return { doctorId, specialtyId };
};

/**
 * Validate dữ liệu chuyển trạng thái phiếu hàng chờ (PATCH /api/queues/:id/status)
 */
export const validateUpdateQueueStatus = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!QUEUE_STATUSES.includes(body.status)) {
        errors.push(
            'Trạng thái status phải thuộc: waiting, called, in_progress, done, skipped, cancelled'
        );
    }

    if (body.status === 'cancelled') {
        if (typeof body.reason !== 'string' || !body.reason.trim()) {
            errors.push('Khi hủy phiếu hàng chờ bắt buộc phải nhập lý do (reason)');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu điều chỉnh số thứ tự / mức ưu tiên phiếu hàng chờ (PATCH /api/queues/:id/number)
 */
export const validateUpdateQueueNumber = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasTicketNumber =
        body.ticketNumber !== undefined && body.ticketNumber !== null && body.ticketNumber !== '';
    const hasPriority =
        body.priority !== undefined && body.priority !== null && body.priority !== '';

    if (!hasTicketNumber && !hasPriority) {
        errors.push('Vui lòng truyền số thứ tự mới (ticketNumber) hoặc mức ưu tiên mới (priority)');
        return errors;
    }

    if (hasTicketNumber) {
        const num = Number(body.ticketNumber);
        if (!Number.isInteger(num) || num < 1 || num > 9999) {
            errors.push('Số thứ tự ticketNumber phải là số nguyên từ 1 đến 9999');
        }
    }

    if (hasPriority) {
        const prio = Number(body.priority);
        if (!Number.isInteger(prio) || prio < 0 || prio > 10) {
            errors.push('Mức ưu tiên priority phải là số nguyên từ 0 đến 10');
        }
    }

    if (body.swap !== undefined && typeof body.swap !== 'boolean') {
        errors.push('Tham số swap phải là kiểu boolean (true/false)');
    }

    if (typeof body.reason !== 'string' || !body.reason.trim()) {
        errors.push('Vui lòng nhập lý do điều chỉnh thứ tự / mức ưu tiên (reason)');
    } else if (body.reason.trim().length > 255) {
        errors.push('Lý do điều chỉnh không được vượt quá 255 ký tự');
    }

    return errors;
};
