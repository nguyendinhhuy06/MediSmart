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
    listStaffConversations,
    updateStaffHeartbeat,
    claimConversationByStaff,
    sendStaffMessage,
    closeOrReturnConversation
} from './aiController.js';

const router = express.Router();

// 1. Tri thức phòng khám (clinic_knowledge)
router.get('/clinic-knowledge', optionalAuthenToken, listClinicKnowledge);
router.post(
    '/clinic-knowledge',
    authenToken,
    authorizeRoles('admin'),
    createClinicKnowledge
);
router.patch(
    '/clinic-knowledge/:id',
    authenToken,
    authorizeRoles('admin'),
    updateClinicKnowledge
);

// 2. Đồng ý sử dụng AI (ai_consents — hỗ trợ cả khách qua sessionKey và tài khoản đăng nhập)
router.post('/ai/consents', aiPublicRateLimiter, optionalAuthenToken, createConsent);
router.post('/ai/consents/:id/revoke', aiPublicRateLimiter, optionalAuthenToken, revokeConsent);

// 3. Hội thoại, tin nhắn, chuyển lễ tân & đặt lịch trực tiếp từ khung chat (kiểu Shopee)
router.post(
    '/ai/staff/heartbeat',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    updateStaffHeartbeat
);
router.get(
    '/ai/staff/conversations',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    listStaffConversations
);
router.post('/ai/conversations', aiPublicRateLimiter, optionalAuthenToken, createConversation);
router.get('/ai/conversations', optionalAuthenToken, listConversations);
router.get('/ai/conversations/:id/messages', optionalAuthenToken, listConversationMessages);
router.post('/ai/conversations/:id/messages', aiPublicRateLimiter, optionalAuthenToken, sendMessage);
router.post('/ai/conversations/:id/handoff', aiPublicRateLimiter, optionalAuthenToken, requestReceptionistHandoff);
router.post('/ai/conversations/:id/book', aiPublicRateLimiter, optionalAuthenToken, bookAppointmentFromConversation);

// 4. Lễ tân tiếp quản, trao đổi trực tiếp và đóng phiên hỗ trợ
router.post(
    '/ai/conversations/:id/claim',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    claimConversationByStaff
);
router.post(
    '/ai/conversations/:id/staff-messages',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    sendStaffMessage
);
router.post(
    '/ai/conversations/:id/close',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    closeOrReturnConversation
);

export default router;
