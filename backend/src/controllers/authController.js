import * as authServices from '../services/authServices.js';
import { validateRegister } from '../validators/authValidators.js';

export const register = async (req, res) => {
    try{
        //ktra du lieu dau vao
        const errors = validateRegister(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                errors
            });
        }
        const user = await authServices.register(req.body);
        return res.status(201).json({
            success: true,
            message: 'Đăng ký thành công',
            data: user
        });

    }   
    catch (error) {
        console.error(error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode
                ? error.message
                : 'Lỗi máy chủ'
        });
    }
}

export const login = async (req, res) => {
    try{
        const {username, email, password} = req.body;
        const identifier = username?.trim() || email?.trim();
        if ( typeof identifier !== 'string' ||
            !identifier ||
            typeof password !== 'string' ||
            !password
            ) {
            return res.status(400).json({
                success: false,
                message: 'Vui lòng nhập tài khoản và mật khẩu'
            });
        }
       const user = await authServices.login(
        {
            identifier,
            password,
        },
        {
            ip: req.ip,
            userAgent: req.get('User-Agent') || null
        }
       ); 
       return res.status(200).json({
            success: true,
            message: 'Đăng nhập thành công',
            data: user
        });

    }
    catch (error) {
        console.error(error);
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode
                ? error.message
                : 'Lỗi máy chủ'
        });
    }
}

export const me = async (req, res, next) => {
    try{
        const user = await authServices.getUserById(req.user.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Người dùng không tồn tại'
            });
        }
        return res.status(200).json({
            success: true,
            data: user
        });
    }
    catch (error) {
        next(error);

    }


}
export const changePassword = async (req, res, next) => {
    try {
        const { oldPassword, newPassword, confirmPassword } = req.body;
        if (!oldPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Vui lòng điền đầy đủ thông tin'
            });
        }
        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Mật khẩu mới và xác nhận mật khẩu không khớp'
            });
        }
        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Mật khẩu mới phải có ít nhất 8 ký tự'
            });
        }
        const result = await authServices.changePassword(req.user.id, oldPassword, newPassword);
        return res.status(200).json({
            success: true,
            message: result.message
        });
    }
    catch (error) {
        next(error);
    }
}