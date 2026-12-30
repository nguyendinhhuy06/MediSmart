import * as userServices from './userServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    VALID_ROLES,
    validateCreateUser,
    validateUpdateUser,
    validateUpdateUserStatus
} from './userValidators.js';

/**
 * Admin xem danh sách tài khoản (GET /api/users)
 * Query hỗ trợ: ?role=doctor&isActive=true&q=nguyen
 * @param {import('express').Request} req - Request chứa các query lọc role, isActive, q
 * @param {import('express').Response} res - Response trả về danh sách tài khoản
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const listUsers = async (req, res, next) => {
    try {
        // Chuẩn hóa và kiểm tra tham số lọc theo vai trò (role)
        let role = null;
        if (req.query.role !== undefined && req.query.role !== '') {
            const rawRole = String(req.query.role).trim().toLowerCase();
            if (!VALID_ROLES.includes(rawRole)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số role không hợp lệ'
                });
            }
            role = rawRole;
        }

        let isActive = null;
        if (req.query.isActive !== undefined && req.query.isActive !== '') {
            const rawActive = String(req.query.isActive).trim().toLowerCase();
            if (!['true', 'false', '1', '0'].includes(rawActive)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số isActive phải là true hoặc false'
                });
            }
            isActive = rawActive === 'true' || rawActive === '1';
        }

        const q =
            typeof req.query.q === 'string' && req.query.q.trim()
                ? req.query.q.trim()
                : null;

        const data = await userServices.listUsers({ role, isActive, q });
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xem chi tiết một tài khoản theo ID (GET /api/users/:id)
 * @param {import('express').Request} req - Request chứa params.id là mã tài khoản
 * @param {import('express').Response} res - Response trả về chi tiết tài khoản
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const getUserDetailById = async (req, res, next) => {
    try {
        const userId = parsePositiveIntId(req.params.id);
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Mã tài khoản không hợp lệ'
            });
        }

        const data = await userServices.getUserDetailById(userId);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin tạo mới tài khoản nhân viên hoặc bệnh nhân (POST /api/users)
 * Nếu không truyền mật khẩu sẽ tự sinh mật khẩu tạm 1 lần và trả về trong tempPassword
 * @param {import('express').Request} req - Request chứa dữ liệu tạo tài khoản trong body
 * @param {import('express').Response} res - Response trả về HTTP 201 cùng tài khoản vừa tạo
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const createUser = async (req, res, next) => {
    try {
        const errors = validateCreateUser(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { user, tempPassword } = await userServices.createUser(req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(201).json({
            success: true,
            message: 'Tạo tài khoản thành công',
            data: user,
            ...(tempPassword ? { tempPassword } : {})
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật thông tin tài khoản (PATCH /api/users/:id)
 * @param {import('express').Request} req - Request chứa params.id và các trường cập nhật
 * @param {import('express').Response} res - Response trả về thông tin tài khoản sau cập nhật
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const updateUser = async (req, res, next) => {
    try {
        const userId = parsePositiveIntId(req.params.id);
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Mã tài khoản không hợp lệ'
            });
        }

        const errors = validateUpdateUser(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await userServices.updateUser(userId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: 'Cập nhật tài khoản thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin khóa hoặc mở khóa tài khoản (PATCH /api/users/:id/status)
 * @param {import('express').Request} req - Request chứa params.id, body.isActive và tùy chọn body.reason
 * @param {import('express').Response} res - Response trả về trạng thái tài khoản mới
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const updateUserStatus = async (req, res, next) => {
    try {
        const userId = parsePositiveIntId(req.params.id);
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Mã tài khoản không hợp lệ'
            });
        }

        const errors = validateUpdateUserStatus(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await userServices.updateUserStatus(userId, req.body.isActive, {
            adminUserId: req.user.id,
            ip: req.ip,
            reason: req.body.reason
        });

        return res.status(200).json({
            success: true,
            message: req.body.isActive
                ? 'Mở khóa tài khoản thành công'
                : 'Khóa tài khoản thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin đặt lại mật khẩu tạm 1 lần cho tài khoản (POST /api/users/:id/reset-password)
 * @param {import('express').Request} req - Request chứa params.id là mã tài khoản
 * @param {import('express').Response} res - Response trả về user và tempPassword vừa sinh
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const resetUserPassword = async (req, res, next) => {
    try {
        const userId = parsePositiveIntId(req.params.id);
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Mã tài khoản không hợp lệ'
            });
        }

        const { user, tempPassword } = await userServices.resetUserPassword(userId, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: 'Đã đặt lại mật khẩu tạm thành công',
            data: user,
            tempPassword
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xóa mềm tài khoản chưa phát sinh hoạt động (DELETE /api/users/:id)
 * @param {import('express').Request} req - Request chứa params.id là mã tài khoản cần xóa
 * @param {import('express').Response} res - Response xác nhận xóa thành công
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const deleteUser = async (req, res, next) => {
    try {
        const userId = parsePositiveIntId(req.params.id);
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Mã tài khoản không hợp lệ'
            });
        }

        await userServices.deleteUser(userId, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: 'Đã xóa tài khoản thành công'
        });
    } catch (error) {
        return next(error);
    }
};
