
import express from 'express';
import * as authController from './authController.js';
import { authenToken } from '../../middlewares/authMiddleware.js';

const router = express.Router();

// Các chức năng không yêu cầu đăng nhập
// POST /api/auth/register (Public): Đăng ký tài khoản bệnh nhân mới kèm hồ sơ bệnh nhân
router.post('/register', authController.register);
// POST /api/auth/login (Public): Đăng nhập bằng username, email hoặc số điện thoại để nhận JWT
router.post('/login', authController.login);
// POST /api/auth/forgot-password (Public): Gửi mã OTP khôi phục mật khẩu 6 số qua email
router.post('/forgot-password', authController.forgotPassword);
// POST /api/auth/verify-otp (Public): Kiểm tra tính hợp lệ của mã OTP trước khi đặt lại mật khẩu
router.post('/verify-otp', authController.verifyOTP);
// POST /api/auth/reset-password (Public): Đặt lại mật khẩu mới bằng OTP hợp lệ và mở khóa tài khoản nếu có
router.post('/reset-password', authController.resetPassword);

// Các chức năng yêu cầu đăng nhập
// GET /api/auth/me (Auth): Lấy thông tin tài khoản đang đăng nhập từ JWT
router.get('/me', authenToken, authController.me);
// POST /api/auth/logout (Auth): Đăng xuất và đưa Bearer Token hiện tại vào blacklist thu hồi
router.post('/logout', authenToken, authController.logout);
// PATCH /api/auth/change-password (Auth): Đổi mật khẩu khi người dùng đang đăng nhập
router.patch('/change-password', authenToken, authController.changePassword);

export default router;
