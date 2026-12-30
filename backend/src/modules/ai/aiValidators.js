import {
    ensureObject,
    parsePositiveIntId
} from '../../shared/commonValidators.js';

/**
 * Validate dữ liệu ghi nhận đồng ý sử dụng AI (POST /api/ai/consents)
 * Lưu ý: sessionKey của khách do Server tự sinh (không nhận từ client để tránh giả mạo/đoán phiên)
 */
export const validateCreateConsent = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (
        body.policyVersion !== undefined &&
        body.policyVersion !== null &&
        body.policyVersion !== ''
    ) {
        if (typeof body.policyVersion !== 'string' || body.policyVersion.trim().length > 20) {
            errors.push('Phiên bản chính sách (policyVersion) tối đa 20 ký tự');
        }
    }

    if (body.consentType !== undefined && body.consentType !== null && body.consentType !== '') {
        if (typeof body.consentType !== 'string' || body.consentType.trim().length > 40) {
            errors.push('Loại đồng ý (consentType) tối đa 40 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu tạo hội thoại AI mới (POST /api/ai/conversations)
 */
export const validateCreateConversation = (rawBody = {}, currentUser = null, sessionKey = null) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.consentId)) {
        errors.push('Bắt buộc truyền mã đồng ý sử dụng AI hợp lệ (consentId)');
    }

    if (!currentUser) {
        const sk = typeof sessionKey === 'string' ? sessionKey.trim() : '';
        if (sk.length < 16 || sk.length > 64) {
            errors.push('Khách chưa đăng nhập cần truyền sessionKey hợp lệ do hệ thống cấp');
        }
    }

    return errors;
};

/**
 * Validate nội dung tin nhắn gửi tới trợ lý AI (POST /api/ai/conversations/:id/messages)
 */
export const validateSendMessage = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const text = typeof body.content === 'string' ? body.content.trim() : '';
    if (!text) {
        errors.push('Nội dung tin nhắn (content) không được để trống');
    } else if (text.length > 2000) {
        errors.push('Nội dung tin nhắn không được vượt quá 2000 ký tự');
    }

    return errors;
};

/**
 * Validate dữ liệu thêm mục tri thức phòng khám (POST /api/clinic-knowledge)
 */
export const validateCreateKnowledge = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (typeof body.topic !== 'string' || !body.topic.trim() || body.topic.trim().length > 80) {
        errors.push('Chủ đề (topic) bắt buộc và tối đa 80 ký tự');
    }

    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 160) {
        errors.push('Tiêu đề (title) bắt buộc và tối đa 160 ký tự');
    }

    if (typeof body.content !== 'string' || !body.content.trim()) {
        errors.push('Nội dung tri thức (content) không được để trống');
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean');
    }

    return errors;
};

/**
 * Validate dữ liệu cập nhật mục tri thức phòng khám (PATCH /api/clinic-knowledge/:id)
 */
export const validateUpdateKnowledge = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasAny = ['topic', 'title', 'content', 'isActive'].some((k) => body[k] !== undefined);
    if (!hasAny) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần cập nhật');
        return errors;
    }

    if (body.topic !== undefined) {
        if (typeof body.topic !== 'string' || !body.topic.trim() || body.topic.trim().length > 80) {
            errors.push('Chủ đề (topic) phải từ 1 đến 80 ký tự');
        }
    }

    if (body.title !== undefined) {
        if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 160) {
            errors.push('Tiêu đề (title) phải từ 1 đến 160 ký tự');
        }
    }

    if (body.content !== undefined) {
        if (typeof body.content !== 'string' || !body.content.trim()) {
            errors.push('Nội dung tri thức (content) không được để trống');
        }
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean');
    }

    return errors;
};

// Danh sách các trạng thái hợp lệ của phiên hội thoại AI / hỗ trợ trực tuyến
export const CHAT_MODES = ['bot', 'waiting_staff', 'staff', 'callback_pending', 'closed'];
// Biểu thức kiểm tra số điện thoại Việt Nam (bắt đầu bằng 0 hoặc +84)
const VN_PHONE_REGEX = /^(0|\+84)[0-9]{8,10}$/;

/**
 * Validate dữ liệu yêu cầu chuyển cuộc trò chuyện cho lễ tân / để lại SĐT gọi lại (POST /api/ai/conversations/:id/handoff)
 */
export const validateHandoffRequest = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const rawPhone = body.contactPhone ?? body.phone;
    if (rawPhone !== undefined && rawPhone !== null && rawPhone !== '') {
        const cleaned = String(rawPhone).trim().replace(/[\s.-]/g, '');
        if (!VN_PHONE_REGEX.test(cleaned)) {
            errors.push('Số điện thoại liên hệ (contactPhone) không hợp lệ');
        }
    }

    const rawName = body.contactName ?? body.fullName;
    if (rawName !== undefined && rawName !== null && rawName !== '') {
        if (typeof rawName !== 'string' || rawName.trim().length > 120) {
            errors.push('Tên người liên hệ (contactName) tối đa 120 ký tự');
        }
    }

    const rawReason = body.reason ?? body.question;
    if (rawReason !== undefined && rawReason !== null && rawReason !== '') {
        if (typeof rawReason !== 'string' || rawReason.trim().length > 255) {
            errors.push('Nội dung câu hỏi / lý do chuyển lễ tân tối đa 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate tham số lọc danh sách hội thoại dành cho Lễ tân (GET /api/ai/staff/conversations)
 */
export const validateListStaffConversationsQuery = (query = {}) => {
    let mode = null;
    if (query.mode !== undefined && query.mode !== '') {
        const m = String(query.mode).trim();
        if (!CHAT_MODES.includes(m)) {
            return { error: 'Trạng thái hội thoại mode không hợp lệ' };
        }
        mode = m;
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
    return { mode, q, limit };
};
