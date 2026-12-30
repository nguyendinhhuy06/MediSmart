import express from 'express';
import {
    authenToken,
    optionalAuthenToken,
    authorizeRoles
} from '../../middlewares/authMiddleware.js';
import { aiPublicRateLimiter } from '../../middlewares/rateLimitMiddleware.js';
import {
    listClinicKnowledge,
    createClinicKnowledge,
    updateClinicKnowledge,
    createConsent,
    revokeConsent,
    createConversation,
    listConversations,
    listConversationMessages,
    sendMessage,
    bookAppointmentFromConversation,
    requestReceptionistHandoff,
    cancelHandoffByUser,
    listStaffConversations,
    updateStaffHeartbeat,
    claimConversationByStaff,
    sendStaffMessage,
    closeOrReturnConversation
} from './aiController.js';

const router = express.Router();

// 1. Tri thức phòng khám (clinic_knowledge)
// GET /api/clinic-knowledge (Public/Optional Auth): Tra cứu danh sách tri thức phòng khám đang hoạt động (admin có thể xem cả mục ẩn)
router.get('/clinic-knowledge', optionalAuthenToken, listClinicKnowledge);
// POST /api/clinic-knowledge (Admin): Thêm mới một mục tri thức phòng khám vào kho RAG
router.post(
    '/clinic-knowledge',
    authenToken,
    authorizeRoles('admin'),
    createClinicKnowledge
);
// PATCH /api/clinic-knowledge/:id (Admin): Cập nhật nội dung hoặc bật/tắt trạng thái mục tri thức phòng khám
router.patch(
    '/clinic-knowledge/:id',
    authenToken,
    authorizeRoles('admin'),
    updateClinicKnowledge
);

// 2. Đồng ý sử dụng AI (ai_consents — hỗ trợ cả khách qua sessionKey và tài khoản đăng nhập)
// POST /api/ai/consents (Public/Optional Auth + Rate limit): Ghi nhận đồng ý điều khoản sử dụng trợ lý AI và cấp sessionKey cho khách
router.post('/ai/consents', aiPublicRateLimiter, optionalAuthenToken, createConsent);
// POST /api/ai/consents/:id/revoke (Public/Optional Auth + Rate limit): Thu hồi đồng ý sử dụng AI theo consentId
router.post('/ai/consents/:id/revoke', aiPublicRateLimiter, optionalAuthenToken, revokeConsent);

// 3. Hội thoại, tin nhắn, chuyển lễ tân & đặt lịch trực tiếp từ khung chat (kiểu Shopee)
// POST /api/ai/staff/heartbeat (Receptionist, Admin): Cập nhật trạng thái trực tuyến (heartbeat) của lễ tân trực chat
router.post(
    '/ai/staff/heartbeat',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateStaffHeartbeat
);
// GET /api/ai/staff/conversations (Receptionist, Admin): Lấy danh sách hội thoại cần tiếp nhận, đang chat hoặc chờ gọi lại
router.get(
    '/ai/staff/conversations',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    listStaffConversations
);
// POST /api/ai/conversations (Public/Optional Auth + Rate limit): Tạo phiên hội thoại AI mới gắn với consent hợp lệ
router.post('/ai/conversations', aiPublicRateLimiter, optionalAuthenToken, createConversation);
// GET /api/ai/conversations (Public/Optional Auth): Lấy danh sách hội thoại của tài khoản đang đăng nhập hoặc sessionKey khách
router.get('/ai/conversations', optionalAuthenToken, listConversations);
// GET /api/ai/conversations/:id/messages (Public/Optional Auth): Lấy lịch sử tin nhắn của một hội thoại (chủ phiên hoặc lễ tân/admin)
router.get('/ai/conversations/:id/messages', optionalAuthenToken, listConversationMessages);
// POST /api/ai/conversations/:id/messages (Public/Optional Auth + Rate limit): Gửi tin nhắn hỏi AI kèm kiểm tra an toàn y khoa và gợi ý đặt lịch
router.post('/ai/conversations/:id/messages', aiPublicRateLimiter, optionalAuthenToken, sendMessage);
// POST /api/ai/conversations/:id/handoff (Public/Optional Auth + Rate limit): Yêu cầu chuyển cuộc trò chuyện cho lễ tân hoặc để lại SĐT gọi lại
router.post('/ai/conversations/:id/handoff', aiPublicRateLimiter, optionalAuthenToken, requestReceptionistHandoff);
// POST /api/ai/conversations/:id/cancel-handoff (Public/Optional Auth + Rate limit): Khách hủy chờ lễ tân và quay lại trò chuyện với trợ lý AI
router.post('/ai/conversations/:id/cancel-handoff', aiPublicRateLimiter, optionalAuthenToken, cancelHandoffByUser);
// POST /api/ai/conversations/:id/book (Public/Optional Auth + Rate limit): Đặt lịch khám trực tiếp từ khung chat AI
router.post('/ai/conversations/:id/book', aiPublicRateLimiter, optionalAuthenToken, bookAppointmentFromConversation);

// 4. Lễ tân tiếp quản, trao đổi trực tiếp và đóng phiên hỗ trợ
// POST /api/ai/conversations/:id/claim (Receptionist, Admin): Lễ tân nhận tiếp quản cuộc trò chuyện đang chờ hỗ trợ
router.post(
    '/ai/conversations/:id/claim',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    claimConversationByStaff
);
// POST /api/ai/conversations/:id/staff-messages (Receptionist, Admin): Lễ tân gửi tin nhắn trực tiếp tới khách hàng trong hội thoại
router.post(
    '/ai/conversations/:id/staff-messages',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    sendStaffMessage
);
// POST /api/ai/conversations/:id/close (Receptionist, Admin): Đóng phiên hỗ trợ hoặc chuyển hội thoại quay lại cho chatbot AI
router.post(
    '/ai/conversations/:id/close',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    closeOrReturnConversation
);

export default router;
