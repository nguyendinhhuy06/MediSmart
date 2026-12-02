export const validateRegister = (data) => {
    const {
        username,
        email,
        phone,
        password,
        full_name,
        date_of_birth,
        gender,
        address
    } = data;
     const errors = [];

    if (!username || username.trim().length < 4) {
        errors.push('Username phải có ít nhất 4 ký tự');
    }

    if (!password || password.length < 8) {
        errors.push('Mật khẩu phải có ít nhất 8 ký tự');
    }

    if (!full_name || !full_name.trim()) {
        errors.push('Họ tên không được để trống');
    }

    if (!date_of_birth || Number.isNaN(Date.parse(date_of_birth))) {
        errors.push('Ngày sinh không hợp lệ');
    }

    if (!['male', 'female', 'other'].includes(gender)) {
        errors.push('Giới tính không hợp lệ');
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push('Email không hợp lệ');
    }

    if (phone && !/^[0-9+]{9,15}$/.test(phone)) {
        errors.push('Số điện thoại không hợp lệ');
    }

    return errors;
};