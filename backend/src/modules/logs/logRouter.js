import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listAuditLogs,
    listAccessLogs,
    listLoginLogs
} from './logController.js';

const router = express.Router();

// =====================================================================
// NHÓM ROUTE TRA CỨU NHẬT KÝ HỆ THỐNG (Chỉ dành cho Admin)
// =====================================================================
// GET /api/audit-logs - Tra cứu nhật ký thao tác nghiệp vụ trên hệ thống (Quyền: admin)
router.get('/audit-logs', authenToken, authorizeRoles('admin'), listAuditLogs);
// GET /api/access-logs - Tra cứu nhật ký truy cập hồ sơ bệnh nhân / bệnh án (Quyền: admin)
router.get('/access-logs', authenToken, authorizeRoles('admin'), listAccessLogs);
// GET /api/login-logs - Tra cứu nhật ký đăng nhập và các lần đăng nhập thất bại / khóa tài khoản (Quyền: admin)
router.get('/login-logs', authenToken, authorizeRoles('admin'), listLoginLogs);

export default router;
