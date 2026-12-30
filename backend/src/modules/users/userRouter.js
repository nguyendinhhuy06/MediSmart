import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listUsers,
    getUserDetailById,
    createUser,
    updateUser,
    updateUserStatus,
    resetUserPassword,
    deleteUser
} from './userController.js';

const router = express.Router();

// Toàn bộ nhóm route /api/users chỉ dành cho Admin (bắt buộc JWT + vai trò 'admin')
router.use(authenToken, authorizeRoles('admin'));

// GET /api/users - Lấy danh sách tài khoản (lọc theo role, isActive, từ khóa q)
router.get('/', listUsers);
// GET /api/users/:id - Xem chi tiết một tài khoản
router.get('/:id', getUserDetailById);
// POST /api/users - Tạo mới tài khoản nhân sự hoặc bệnh nhân
router.post('/', createUser);
// POST /api/users/:id/reset-password - Đặt lại mật khẩu tạm 1 lần cho tài khoản
router.post('/:id/reset-password', resetUserPassword);
// PATCH /api/users/:id/status - Khóa hoặc mở khóa tài khoản
router.patch('/:id/status', updateUserStatus);
// PATCH /api/users/:id - Cập nhật thông tin hoặc vai trò tài khoản
router.patch('/:id', updateUser);
// DELETE /api/users/:id - Xóa mềm tài khoản chưa phát sinh hoạt động
router.delete('/:id', deleteUser);

export default router;
