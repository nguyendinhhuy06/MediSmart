/**
 * MediSmart - Auth Module (ES Module)
 * Quản lý phiên đăng nhập, thông tin người dùng và phân quyền hiển thị (Role-based UI)
 * 
 * NGUYÊN TẮC BẢO MẬT:
 * 1. Dữ liệu trong localStorage (user, token) chỉ dùng để điều phối hiển thị phía Frontend.
 * 2. Mọi yêu cầu truy xuất dữ liệu nhạy cảm BẮT BUỘC phải gửi JWT Bearer Token lên
 *    Backend Node.js/Express.js để xác thực và ủy quyền ở từng API endpoint.
 * 3. Tuyệt đối không coi localStorage là cơ chế bảo mật thay thế cho Backend.
 */

import { api } from './api.js';

const TOKEN_KEY = 'medismart_token';
const USER_KEY  = 'medismart_user';

/**
 * Lấy Token từ LocalStorage
 */
export function getToken() {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
}

/**
 * Lấy thông tin người dùng hiện tại từ phiên đăng nhập
 */
export function getUser() {
    if (typeof localStorage === 'undefined') return null;
    try {
        const raw = localStorage.getItem(USER_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        console.error('[Auth] Lỗi đọc dữ liệu người dùng:', e);
        return null;
    }
}

/**
 * Kiểm tra người dùng đã đăng nhập chưa
 */
export function isLoggedIn() {
    return Boolean(getToken() && getUser());
}

/**
 * Lưu phiên làm việc sau khi đăng nhập thành công
 */
export function setSession(token, user) {
    if (!token || !user || typeof localStorage === 'undefined') return;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Đăng nhập qua API (hỗ trợ Email hoặc Số điện thoại)
 */
export async function login(account, password) {
    try {
        const payload = { account: account.trim(), password };
        if (account.includes('@')) {
            payload.email = account.trim();
        } else {
            payload.phone = account.trim();
        }

        const response = await api.post('/auth/login', payload);
        if (response.success && response.data) {
            setSession(response.data.token, response.data.user);
            return response;
        }
        throw new Error(response.message || 'Đăng nhập thất bại.');
    } catch (error) {
        console.error('[Auth] Lỗi đăng nhập:', error);
        throw error;
    }
}

/**
 * Đăng ký tài khoản bệnh nhân qua API
 * (Frontend chỉ cho phép đăng ký role = patient, không có trường chọn role)
 */
export async function register(patientData) {
    try {
        const payload = {
            fullName: patientData.fullName ? patientData.fullName.trim() : '',
            email: patientData.email ? patientData.email.trim() : '',
            phone: patientData.phone ? patientData.phone.trim() : '',
            password: patientData.password,
            role: 'patient' // Bắt buộc
        };

        const response = await api.post('/auth/register', payload);
        if (response.success) {
            return response;
        }
        throw new Error(response.message || 'Đăng ký tài khoản thất bại.');
    } catch (error) {
        console.error('[Auth] Lỗi đăng ký:', error);
        throw error;
    }
}

/**
 * Gửi yêu cầu khôi phục mật khẩu (Email hoặc Số điện thoại)
 */
export async function forgotPassword(account) {
    try {
        const response = await api.post('/auth/forgot-password', {
            account: account ? account.trim() : ''
        });
        return response;
    } catch (error) {
        console.error('[Auth] Lỗi yêu cầu khôi phục mật khẩu:', error);
        throw error;
    }
}

/**
 * Đặt lại mật khẩu mới bằng Token khôi phục
 */
export async function resetPassword(token, newPassword) {
    try {
        const response = await api.post('/auth/reset-password', {
            token,
            newPassword
        });
        return response;
    } catch (error) {
        console.error('[Auth] Lỗi đặt lại mật khẩu:', error);
        throw error;
    }
}

/**
 * Xác minh tài khoản bằng mã OTP
 */
export async function verifyAccount(email, otp) {
    try {
        const response = await api.post('/auth/verify-account', {
            email: email ? email.trim() : '',
            otp: otp ? String(otp).trim() : ''
        });
        return response;
    } catch (error) {
        console.error('[Auth] Lỗi xác minh tài khoản:', error);
        throw error;
    }
}

/**
 * Gửi lại mã xác minh OTP
 */
export async function resendOtp(email) {
    try {
        const response = await api.post('/auth/resend-otp', {
            email: email ? email.trim() : ''
        });
        return response;
    } catch (error) {
        console.error('[Auth] Lỗi gửi lại mã OTP:', error);
        throw error;
    }
}

/**
 * Đăng xuất: Xóa session và điều hướng về trang Login
 */
export function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    const isInsidePages = window.location.pathname.includes('/pages/');
    window.location.href = isInsidePages ? '../auth/login.html' : 'pages/auth/login.html';
}

/**
 * Lấy vai trò (role) của người dùng hiện tại
 */
export function getRole() {
    const user = getUser();
    return user ? user.role : null;
}

/**
 * Kiểm tra xem người dùng có vai trò phù hợp không
 */
export function hasRole(roleOrRoles) {
    const currentRole = getRole();
    if (!currentRole) return false;
    if (Array.isArray(roleOrRoles)) {
        return roleOrRoles.includes(currentRole);
    }
    return currentRole === roleOrRoles;
}

/**
 * Bản đồ chuyển hướng Dashboard mặc định theo từng vai trò
 */
export const ROLE_DASHBOARDS = {
    admin:        '../admin/dashboard.html',
    doctor:       '../doctor/dashboard.html',
    receptionist: '../receptionist/dashboard.html',
    pharmacist:   '../pharmacy/dashboard.html',
    cashier:      '../cashier/dashboard.html',
    patient:      '../patient/dashboard.html'
};

/**
 * Route Guard phía Frontend (UI Level)
 * - Nếu chưa đăng nhập: Điều hướng về Login
 * - Nếu đã đăng nhập nhưng không đủ quyền: KHÔNG ĐƯỢC tự động logout!
 *   Điều hướng về Dashboard phù hợp của vai trò người dùng đó.
 */
export function requireAuth(allowedRoles = null) {
    if (!isLoggedIn()) {
        console.warn('[Auth Guard] Chưa đăng nhập. Điều hướng về Login.');
        logout();
        return false;
    }

    if (allowedRoles && !hasRole(allowedRoles)) {
        const currentRole = getRole();
        console.warn(`[Auth Guard] Vai trò '${currentRole}' không có quyền truy cập trang này.`);
        
        // Điều hướng thông minh về trang của vai trò người dùng thay vì xóa phiên đăng nhập
        const targetDashboard = ROLE_DASHBOARDS[currentRole] || '../auth/login.html';
        alert(`Tài khoản của bạn (${currentRole}) không có quyền truy cập khu vực này. Hệ thống sẽ chuyển hướng về trang làm việc phù hợp.`);
        window.location.href = targetDashboard;
        return false;
    }

    return true;
}

/**
 * Trả về thông tin hiển thị định dạng chuẩn cho UI
 */
export function getUserDisplay() {
    const user = getUser();
    if (!user) {
        return {
            id: null,
            name: 'Khách',
            email: '',
            role: 'guest',
            roleName: 'Chưa đăng nhập',
            avatar: null,
            initials: 'K'
        };
    }

    const roleNameMap = {
        admin:        'Quản trị viên',
        doctor:       'Bác sĩ',
        receptionist: 'Lễ tân',
        pharmacist:   'Dược sĩ',
        cashier:      'Thu ngân',
        patient:      'Bệnh nhân'
    };

    // Tạo avatar initials từ tên tiếng Việt
    const nameStr = user.name ? user.name.trim() : 'User';
    const words = nameStr.split(/\s+/);
    let initials = 'U';
    if (words.length >= 2) {
        initials = (words[words.length - 2][0] + words[words.length - 1][0]).toUpperCase();
    } else if (words.length === 1 && words[0].length > 0) {
        initials = words[0].substring(0, 2).toUpperCase();
    }

    return {
        id: user.id || 1,
        name: nameStr,
        email: user.email || '',
        role: user.role || 'admin',
        roleName: roleNameMap[user.role] || user.role,
        avatar: user.avatar || null,
        initials
    };
}

export const auth = {
    getToken,
    getUser,
    isLoggedIn,
    setSession,
    login,
    register,
    forgotPassword,
    resetPassword,
    verifyAccount,
    resendOtp,
    logout,
    getRole,
    hasRole,
    requireAuth,
    getUserDisplay,
    ROLE_DASHBOARDS
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Auth = auth;
}

export default auth;
