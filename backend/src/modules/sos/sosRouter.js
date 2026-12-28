import express from 'express';
import {
    authenToken,
    optionalAuthenToken,
    authorizeRoles
} from '../../middlewares/authMiddleware.js';
import { sosRateLimiter } from '../../middlewares/rateLimitMiddleware.js';
import {
    createSosRequest,
    listSosRequests,
    getSosRequestById,
    updateSosRequestStatus
} from './sosController.js';

const router = express.Router();

// Tiếp nhận SOS (công khai cho cả khách vãng lai và bệnh nhân đã đăng nhập, có rate limit nới lỏng)
router.post('/', sosRateLimiter, optionalAuthenToken, createSosRequest);

// Tra cứu & xem chi tiết yêu cầu SOS (bệnh nhân chỉ xem yêu cầu của chính mình)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listSosRequests
);
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    getSosRequestById
);

// Nhân viên trực cập nhật trạng thái & phân công xử lý
router.patch(
    '/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateSosRequestStatus
);

export default router;
