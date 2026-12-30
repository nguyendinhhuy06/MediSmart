import * as aiServices from './aiServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import { validateCreateAppointment } from '../appointments/appointmentValidators.js';
import {
    validateCreateConsent,
    validateCreateConversation,
    validateSendMessage,
    validateCreateKnowledge,
    validateUpdateKnowledge,
    validateHandoffRequest,
    validateListStaffConversationsQuery
} from './aiValidators.js';

/**
 * Đọc sessionKey khách từ header x-ai-session-key, query hoặc body
 */
const extractSessionKey = (req) =>
    req.headers['x-ai-session-key'] ?? req.query?.sessionKey ?? req.body?.sessionKey ?? null;

/**
 * Tra cứu danh sách tri thức phòng khám (GET /api/clinic-knowledge)
 */
export const listClinicKnowledge = async (req, res, next) => {
    try {
        // Chuẩn hóa bộ lọc truy vấn từ query string
        const topic =
            typeof req.query.topic === 'string' && req.query.topic.trim()
                ? req.query.topic.trim()
                : null;
        const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : null;
        const includeInactive = ['true', '1'].includes(
            String(req.query.includeInactive || '').toLowerCase()
        );

        const data = await aiServices.listClinicKnowledge(
            { topic, q, includeInactive },
            req.user
        );
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin thêm mục tri thức phòng khám (POST /api/clinic-knowledge)
 */
export const createClinicKnowledge = async (req, res, next) => {
    try {
        const errors = validateCreateKnowledge(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.createClinicKnowledge(req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Thêm tri thức phòng khám thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật mục tri thức phòng khám (PATCH /api/clinic-knowledge/:id)
 */
export const updateClinicKnowledge = async (req, res, next) => {
    try {
        const knowledgeId = parsePositiveIntId(req.params.id);
        if (!knowledgeId) {
            return res.status(400).json({ success: false, message: 'Mã tri thức không hợp lệ' });
        }

        const errors = validateUpdateKnowledge(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.updateClinicKnowledge(
            knowledgeId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật tri thức phòng khám thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Ghi nhận đồng ý sử dụng AI (POST /api/ai/consents)
 */
export const createConsent = async (req, res, next) => {
    try {
        const errors = validateCreateConsent(req.body, req.user);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.createConsent(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Đã ghi nhận đồng ý sử dụng trợ lý AI',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Thu hồi đồng ý sử dụng AI (POST /api/ai/consents/:id/revoke)
 */
export const revokeConsent = async (req, res, next) => {
    try {
        const consentId = parsePositiveIntId(req.params.id);
        if (!consentId) {
            return res.status(400).json({ success: false, message: 'Mã đồng ý AI không hợp lệ' });
        }

        const data = await aiServices.revokeConsent(consentId, extractSessionKey(req), req.user);
        return res.status(200).json({
            success: true,
            message: 'Đã thu hồi đồng ý sử dụng trợ lý AI',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo hội thoại AI mới (POST /api/ai/conversations)
 */
export const createConversation = async (req, res, next) => {
    try {
        const sessionKey = extractSessionKey(req);
        const errors = validateCreateConversation(req.body, req.user, sessionKey);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.createConversation(req.body, sessionKey, req.user);
        return res.status(201).json({
            success: true,
            message: 'Khởi tạo hội thoại AI thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy danh sách hội thoại AI của đúng người dùng / session khách (GET /api/ai/conversations)
 */
export const listConversations = async (req, res, next) => {
    try {
        const data = await aiServices.listConversations(extractSessionKey(req), req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy lịch sử tin nhắn của 1 hội thoại AI (GET /api/ai/conversations/:id/messages)
 */
export const listConversationMessages = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const data = await aiServices.listConversationMessages(
            conversationId,
            extractSessionKey(req),
            req.user
        );
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Gửi câu hỏi tới trợ lý AI kèm kiểm tra an toàn và gợi ý slot đặt lịch (POST /api/ai/conversations/:id/messages)
 */
export const sendMessage = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const errors = validateSendMessage(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.sendMessage(
            conversationId,
            req.body,
            extractSessionKey(req),
            req.user
        );
        return res.status(201).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Đặt lịch khám trực tiếp từ khung chat AI (POST /api/ai/conversations/:id/book)
 */
export const bookAppointmentFromConversation = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        // Tận dụng validateCreateAppointment của module appointments
        const errors = validateCreateAppointment(req.body, req.user);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.bookAppointmentFromConversation(
            conversationId,
            req.body,
            extractSessionKey(req),
            req.user
        );
        return res.status(201).json({
            success: true,
            message: 'Đặt lịch khám từ trợ lý AI thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Chuyển cuộc trò chuyện cho lễ tân hoặc để lại SĐT & câu hỏi ngoài giờ trực (POST /api/ai/conversations/:id/handoff)
 */
export const requestReceptionistHandoff = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const errors = validateHandoffRequest(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.requestReceptionistHandoff(
            conversationId,
            req.body,
            extractSessionKey(req),
            req.user
        );
        // Trả thông báo tùy theo lễ tân đang trực tuyến hay ngoài giờ trực
        return res.status(200).json({
            success: true,
            message: data.isReceptionistOnDuty
                ? 'Đã chuyển cuộc trò chuyện cho lễ tân'
                : 'Đã ghi nhận yêu cầu phản hồi ngoài giờ trực',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin xem danh sách hội thoại cần hỗ trợ & yêu cầu gọi lại (GET /api/ai/staff/conversations)
 */
export const listStaffConversations = async (req, res, next) => {
    try {
        const parsed = validateListStaffConversationsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await aiServices.listStaffConversations(parsed);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân nhận tiếp quản cuộc trò chuyện (POST /api/ai/conversations/:id/claim)
 */
export const claimConversationByStaff = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const data = await aiServices.claimConversationByStaff(conversationId, req.user);
        return res.status(200).json({
            success: true,
            message: 'Tiếp nhận cuộc trò chuyện thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân nhắn tin trực tiếp với bệnh nhân trong khung chat (POST /api/ai/conversations/:id/staff-messages)
 */
export const sendStaffMessage = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const errors = validateSendMessage(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await aiServices.sendStaffMessage(conversationId, req.body, req.user);
        return res.status(201).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân gửi nhịp heartbeat xác nhận đang online trực chat (POST /api/ai/staff/heartbeat)
 */
export const updateStaffHeartbeat = async (req, res, next) => {
    try {
        const online = req.body?.online !== false;
        const data = await aiServices.updateStaffHeartbeat(req.user, online);
        return res.status(200).json({
            success: true,
            message: online ? 'Đã cập nhật trạng thái trực tuyến' : 'Đã chuyển trạng thái ngoại tuyến',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân đóng phiên hỗ trợ hoặc chuyển lại cho chatbot AI (POST /api/ai/conversations/:id/close)
 */
export const closeOrReturnConversation = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }

        const data = await aiServices.closeOrReturnConversation(conversationId, req.body, req.user);
        return res.status(200).json({
            success: true,
            message: 'Đã cập nhật trạng thái phiên hỗ trợ',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Khách hàng hủy chờ lễ tân và quay lại trợ lý AI (POST /api/ai/conversations/:id/cancel-handoff)
 */
export const cancelHandoffByUser = async (req, res, next) => {
    try {
        const conversationId = parsePositiveIntId(req.params.id);
        if (!conversationId) {
            return res.status(400).json({ success: false, message: 'Mã hội thoại không hợp lệ' });
        }
        const data = await aiServices.cancelHandoffByUser(
            conversationId,
            extractSessionKey(req),
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Đã hủy yêu cầu gặp lễ tân',
            data
        });
    } catch (error) {
        return next(error);
    }
};
