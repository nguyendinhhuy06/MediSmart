import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import * as userModel from '../modules/users/userModel.js';
import { isTokenRevoked } from '../shared/tokenBlacklist.js';

/**
 * Middleware xác thực JWT Bearer Token và kiểm tra trạng thái tài khoản trong DB
 */
export const authenToken = async (req, res, next) => {
    try {
        const authHeader = req.headers['authorization'];

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Bạn cần đăng nhập để truy cập tài nguyên này'
            });
        }

        const token = authHeader.split(' ')[1];

        if (isTokenRevoked(token)) {
            return res.status(401).json({
                success: false,
                message: 'Phiên đăng nhập đã kết thúc, vui lòng đăng nhập lại'
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Kiểm tra lại trong DB để chặn ngay các tài khoản vừa bị khóa hoặc xóa mềm
        const user = await userModel.findActiveById(pool, decoded.sub);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa'
            });
        }

        req.user = {
            id: user.id,
            role: user.role,
            mustChangePassword: Boolean(user.must_change_password)
        };
        req.auth = {
            token,
            exp: decoded.exp
        };

        // Bắt buộc đổi mật khẩu tạm ở lần đăng nhập đầu: chỉ cho gọi /auth/me, /auth/change-password, /auth/logout
        if (req.user.mustChangePassword) {
            const pathOnly = String(req.originalUrl || '').split('?')[0].replace(/\/+$/, '');
            const method = String(req.method || '').toUpperCase();
            const allowed =
                (method === 'GET' && pathOnly === '/api/auth/me') ||
                (method === 'PATCH' && pathOnly === '/api/auth/change-password') ||
                (method === 'POST' && pathOnly === '/api/auth/logout');

            if (!allowed) {
                return res.status(403).json({
                    success: false,
                    code: 'MUST_CHANGE_PASSWORD',
                    message:
                        'Bạn cần đổi mật khẩu tạm ở lần đăng nhập đầu tiên trước khi sử dụng hệ thống'
                });
            }
        }

        return next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: 'Token không hợp lệ hoặc đã hết hạn'
        });
    }
};

/**
 * Middleware phân quyền theo vai trò (RBAC), dùng sau authenToken
 * @param {...string} allowedRoles - Danh sách mã role được phép truy cập
 */
export const authorizeRoles = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: 'Bạn không có quyền thực hiện thao tác này'
        });
    }
    return next();
};

// Alias ngắn gọn cho middleware phân quyền theo vai trò
export const requireRole = authorizeRoles;

/**
 * Middleware xác thực tùy chọn:
 * - Nếu không gửi header Authorization -> cho qua với req.user = null (khách vãng lai)
 * - Nếu có gửi header Authorization -> kiểm tra chặt chẽ y hệt authenToken (token sai trả 401)
 */
export const optionalAuthenToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
        req.user = null;
        return next();
    }
    return authenToken(req, res, next);
};
