import * as authServices from '../services/authServices.js';
import * as validate from '../validators/authValidators.js';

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

        const { username, email, password } = req.body;
        const identifier = typeof username === 'string' && username.trim()
            ? username.trim()
            : email.trim().toLowerCase();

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
