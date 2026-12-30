import * as authServices from './authServices.js';
import * as validate from './authValidators.js';

/**
 * Đăng ký tài khoản bệnh nhân mới (POST /api/auth/register)
 */
export const register = async (req, res, next) => {
    try {
        const errors = validate.validateRegister(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const user = await authServices.register(req.body);
        return res.status(201).json({
            success: true,
            message: 'Đăng ký tài khoản bệnh nhân thành công',
            data: user
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Đăng nhập bằng username hoặc email (POST /api/auth/login)
 */
export const login = async (req, res, next) => {
    try {
        const errors = validate.validateLogin(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { username, email, phone, password } = req.body;
        // Xác định định danh đăng nhập theo thứ tự ưu tiên: username > email > số điện thoại
        const identifier =
            typeof username === 'string' && username.trim()
                ? username.trim()
                : typeof email === 'string' && email.trim()
                  ? email.trim().toLowerCase()
                  : phone.trim();

        const data = await authServices.login(
            { identifier, password },
            {
                ip: req.ip,
                userAgent: req.get('User-Agent') || null
            }
        );

        return res.status(200).json({
            success: true,
            message: 'Đăng nhập thành công',
            data
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Lấy thông tin người dùng hiện tại từ JWT (GET /api/auth/me)
 */
export const me = async (req, res, next) => {
    try {
        const user = await authServices.getUserById(req.user.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Người dùng không tồn tại hoặc đã bị vô hiệu hóa'
            });
        }

        return res.status(200).json({
            success: true,
            data: user
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Đăng xuất phiên hiện tại và thu hồi Bearer Token (POST /api/auth/logout)
 */
export const logout = async (req, res, next) => {
    try {
        const result = await authServices.logout({
            userId: req.user.id,
            token: req.auth?.token,
            exp: req.auth?.exp,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: result.message
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Đổi mật khẩu khi đã đăng nhập (PATCH /api/auth/change-password)
 */
export const changePassword = async (req, res, next) => {
    try {
        const errors = validate.validatePassword(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { oldPassword, newPassword } = req.body;
        const result = await authServices.changePassword(req.user.id, oldPassword, newPassword);
        return res.status(200).json({
            success: true,
            message: result.message
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Gửi mã OTP khôi phục mật khẩu qua email (POST /api/auth/forgot-password)
 */
export const forgotPassword = async (req, res, next) => {
    try {
        const errors = validate.validateForgotPassword(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { email } = req.body;
        const result = await authServices.forgotPassword(email.trim().toLowerCase());
        return res.status(200).json(result);
    } catch (error) {
        next(error);
    }
};

/**
 * Kiểm tra tính hợp lệ của mã OTP (POST /api/auth/verify-otp)
 */
export const verifyOTP = async (req, res, next) => {
    try {
        const errors = validate.authOTP(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { email, otp } = req.body;
        const result = await authServices.verifyOTP(email.trim().toLowerCase(), otp.trim());
        return res.status(200).json(result);
    } catch (error) {
        next(error);
    }
};

/**
 * Đặt lại mật khẩu mới sau khi xác thực OTP (POST /api/auth/reset-password)
 */
export const resetPassword = async (req, res, next) => {
    try {
        const errors = validate.validateResetPassword(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const { email, otp, newPassword } = req.body;
        const result = await authServices.resetPassword(
            email.trim().toLowerCase(),
            otp.trim(),
            newPassword
        );
        return res.status(200).json(result);
    } catch (error) {
        next(error);
    }
};
