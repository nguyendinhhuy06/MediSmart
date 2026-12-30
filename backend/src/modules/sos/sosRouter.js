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

// =====================================================================
// 1. TIẾP NHẬN YÊU CẦU CẤP CỨU SOS
// =====================================================================
// POST / - Gửi yêu cầu SOS khẩn cấp (Quyền: công khai - khách vãng lai hoặc user đã đăng nhập, có sosRateLimiter)
router.post('/', sosRateLimiter, optionalAuthenToken, createSosRequest);

// =====================================================================
// 2. TRA CỨU & XEM CHI TIẾT YÊU CẦU SOS
// =====================================================================
// GET / - Tra cứu danh sách yêu cầu SOS (Quyền: patient chỉ xem của mình; receptionist, doctor, admin xem toàn bộ)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    listSosRequests
);
// GET /:id - Xem chi tiết yêu cầu SOS & lịch sử trạng thái (Quyền: patient sở hữu, receptionist, doctor, admin)
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'doctor', 'admin'),
    getSosRequestById
);

// =====================================================================
// 3. CẬP NHẬT TRẠNG THÁI & PHÂN CÔNG XỬ LÝ SOS
// =====================================================================
// PATCH /:id/status - Nhân viên trực cập nhật trạng thái và gán người xử lý SOS (Quyền: receptionist, doctor, admin)
router.patch(
    '/:id/status',
    authenToken,
    authorizeRoles('receptionist', 'doctor', 'admin'),
    updateSosRequestStatus
);

export default router;
