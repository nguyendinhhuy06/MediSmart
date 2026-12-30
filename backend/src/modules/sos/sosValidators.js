import {
    ensureObject,
    parsePositiveIntId,
    isRealCalendarDate
} from '../../shared/commonValidators.js';

// Biểu thức chính quy kiểm tra số điện thoại Việt Nam (bắt đầu bằng 0 hoặc +84)
const VN_PHONE_REGEX = /^(0|\+84)[0-9]{8,10}$/;

/**
 * Các trạng thái hợp lệ của yêu cầu cấp cứu SOS.
 */
export const SOS_STATUSES = ['new', 'processing', 'contacted', 'closed'];

/**
 * Kiểm tra hợp lệ dữ liệu gửi yêu cầu SOS khẩn cấp (POST /api/emergency-requests).
 * @param {object} [rawBody={}] - Payload yêu cầu SOS từ người dùng hoặc khách vãng lai.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateSosRequest = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const rawPhone = String(body.contactPhone ?? body.phone ?? '')
        .trim()
        .replace(/[\s.-]/g, '');
    if (!VN_PHONE_REGEX.test(rawPhone)) {
        errors.push('Số điện thoại liên hệ (contactPhone) không hợp lệ');
    }

    const rawName = body.contactName ?? body.callerName ?? body.patientName;
    if (rawName !== undefined && rawName !== null && rawName !== '') {
        if (typeof rawName !== 'string' || rawName.trim().length > 120) {
            errors.push('Tên người liên hệ không được vượt quá 120 ký tự');
        }
    }

    const rawMessage = body.message ?? body.description;
    if (rawMessage !== undefined && rawMessage !== null && rawMessage !== '') {
        if (typeof rawMessage !== 'string' || rawMessage.trim().length > 500) {
            errors.push('Mô tả tình trạng khẩn cấp không được vượt quá 500 ký tự');
        }
    }

    const rawLocation = body.locationText ?? body.location;
    if (rawLocation !== undefined && rawLocation !== null && rawLocation !== '') {
        if (typeof rawLocation !== 'string' || rawLocation.trim().length > 255) {
            errors.push('Địa chỉ / vị trí không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Kiểm tra và chuẩn hóa tham số lọc danh sách yêu cầu SOS (GET /api/emergency-requests).
 * @param {object} [query={}] - Query params lọc theo trạng thái, nhân viên phụ trách, quá hạn, ngày và từ khóa.
 * @returns {object} Bộ lọc đã chuẩn hóa hoặc `{ error }`.
 */
export const validateListSosQuery = (query = {}) => {
    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!SOS_STATUSES.includes(s)) {
            return { error: 'Trạng thái SOS status không hợp lệ' };
        }
        status = s;
    }

    let assignedTo = null;
    if (query.assignedTo !== undefined && query.assignedTo !== '') {
        assignedTo = parsePositiveIntId(query.assignedTo);
        if (!assignedTo) {
            return { error: 'Tham số assignedTo không hợp lệ' };
        }
    }

    let overdueOnly = false;
    if (query.overdueOnly !== undefined && query.overdueOnly !== '') {
        if (!['true', 'false', '1', '0'].includes(String(query.overdueOnly).toLowerCase())) {
            return { error: 'Tham số overdueOnly phải là true hoặc false' };
        }
        overdueOnly = ['true', '1'].includes(String(query.overdueOnly).toLowerCase());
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

    let limit = 50;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    return { status, assignedTo, overdueOnly, from, to, q, limit };
};

/**
 * Kiểm tra hợp lệ dữ liệu cập nhật trạng thái / phân công xử lý SOS (PATCH /api/emergency-requests/:id/status).
 * @param {object} [rawBody={}] - Payload trạng thái mới, người phụ trách và ghi chú xử lý.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateUpdateSosStatus = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!SOS_STATUSES.includes(body.status)) {
        errors.push("Trạng thái SOS phải thuộc: 'new', 'processing', 'contacted', 'closed'");
    }

    if (body.assignedTo !== undefined && body.assignedTo !== null && body.assignedTo !== '') {
        if (!parsePositiveIntId(body.assignedTo)) {
            errors.push('Mã nhân viên phụ trách assignedTo không hợp lệ');
        }
    }

    if (body.status === 'closed') {
        if (typeof body.note !== 'string' || !body.note.trim()) {
            errors.push('Khi đóng yêu cầu SOS (closed) bắt buộc phải nhập ghi chú kết quả xử lý (note)');
        }
    }

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 255) {
            errors.push('Ghi chú xử lý note không được vượt quá 255 ký tự');
        }
    }

    return errors;
};
