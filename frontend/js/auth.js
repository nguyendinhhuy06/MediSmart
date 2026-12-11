/**
 * MediSmart - Auth Module (ES Module)
 * Quản lý phiên đăng nhập, thông tin người dùng và phân quyền hiển thị (Role-based UI)
 * Đồng bộ hợp đồng dữ liệu với Backend Express (/api/auth/*)
 */

import { api } from './api.js';
import { writeAccessLog } from './utils/audit.js';
import { normalizeRole } from './utils/constants.js';

const TOKEN_KEY = 'medismart_token';
const USER_KEY  = 'medismart_user';

/**
 * Chuẩn hóa đối tượng user từ Backend (full_name -> name, cashier -> receptionist)
 */
function normalizeUser(user) {
    if (!user || typeof user !== 'object') return null;
    const displayName = user.full_name || user.name || user.username || 'Người dùng';
    return {
        ...user,
        role: normalizeRole(user.role),
        full_name: user.full_name || displayName,
        name: displayName
    };
}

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
        return raw ? normalizeUser(JSON.parse(raw)) : null;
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
    localStorage.setItem(USER_KEY, JSON.stringify(normalizeUser(user)));
}

/**
 * Đăng nhập qua API (hỗ trợ Username hoặc Email theo hợp đồng Backend)
 */
export async function login(account, password) {
    try {
        const trimmed = String(account || '').trim();
        const payload = trimmed.includes('@')
            ? { email: trimmed.toLowerCase(), password }
            : { username: trimmed, password };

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
 * Đăng ký tài khoản bệnh nhân qua API (POST /api/auth/register)
 */
export async function register(patientData = {}) {
    try {
        const payload = {
            username: patientData.username ? patientData.username.trim() : '',
            full_name: patientData.full_name ? patientData.full_name.trim() : '',
            date_of_birth: patientData.date_of_birth || '',
            gender: patientData.gender || '',
            email: patientData.email ? patientData.email.trim().toLowerCase() : null,
            phone: patientData.phone ? patientData.phone.trim() : null,
            address: patientData.address ? patientData.address.trim() : null,
            password: patientData.password || ''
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
 * Lấy thông tin người dùng hiện tại từ Backend (GET /api/auth/me)
 */
export async function fetchCurrentUser() {
    const response = await api.get('/auth/me');
    if (response.success && response.data) {
        const token = getToken();
        if (token) {
            setSession(token, response.data);
        }
        return normalizeUser(response.data);
    }
    return null;
}

/**
 * Đổi mật khẩu khi đang đăng nhập (PATCH /api/auth/change-password)
 */
export async function changePassword({ oldPassword, newPassword, confirmPassword }) {
    return api.patch('/auth/change-password', {
        oldPassword,
        newPassword,
        confirmPassword
    });
}

/**
 * Gửi yêu cầu khôi phục mật khẩu bằng Email (POST /api/auth/forgot-password)
 */
export async function forgotPassword(email) {
    try {
        return await api.post('/auth/forgot-password', {
            email: email ? email.trim().toLowerCase() : ''
        });
    } catch (error) {
        console.error('[Auth] Lỗi yêu cầu khôi phục mật khẩu:', error);
        throw error;
    }
}

/**
 * Xác minh mã OTP khôi phục mật khẩu (POST /api/auth/verify-otp)
 */
export async function verifyOTP(email, otp) {
    try {
        return await api.post('/auth/verify-otp', {
            email: email ? email.trim().toLowerCase() : '',
            otp: otp ? String(otp).trim() : ''
        });
    } catch (error) {
        console.error('[Auth] Lỗi xác minh OTP:', error);
        throw error;
    }
}

// Giữ alias tương thích ngược
export const verifyAccount = verifyOTP;

/**
 * Gửi lại mã OTP qua email (gọi lại /auth/forgot-password để sinh OTP mới và xóa OTP cũ)
 */
export async function resendOtp(email) {
    return forgotPassword(email);
}

/**
 * Đặt lại mật khẩu mới bằng Email + OTP (POST /api/auth/reset-password)
 */
export async function resetPassword({ email, otp, newPassword, confirmPassword }) {
    try {
        return await api.post('/auth/reset-password', {
            email: email ? email.trim().toLowerCase() : '',
            otp: otp ? String(otp).trim() : '',
            newPassword,
            confirmPassword
        });
    } catch (error) {
        console.error('[Auth] Lỗi đặt lại mật khẩu:', error);
        throw error;
    }
}

/**
 * Đăng xuất: Xóa session và điều hướng về trang Login
 */
export function logout() {
    try {
        const current = getUser();
        if (current) {
            writeAccessLog({
                actor: { id: current.id ?? null, name: current.full_name || current.name || current.email, role: current.role || 'user' },
                action: 'LOGOUT',
                entity: 'auth',
                entityId: current.id ?? null,
                reason: 'Đăng xuất khỏi hệ thống'
            });
        }
    } catch (e) {}
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }
    // MOCK ONLY – xóa bản chỉnh sửa hồ sơ tạm khi đăng xuất để reset dữ liệu mock
    if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('medismart_mock_patient_profile');
    }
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
    receptionist: '../reception/dashboard.html',
    pharmacist:   '../pharmacy/dashboard.html',
    patient:      '../patient/dashboard.html'
};

/**
 * Route Guard phía Frontend (UI Level)
 */
export function requireAuth(allowedRoles = null) {
    if (!isLoggedIn()) {
        console.warn('[Auth Guard] Chưa đăng nhập. Điều hướng về Login.');
        logout();
        return false;
    }

    const user = getUser();
    if (user?.mustChangePassword) {
        console.warn('[Auth Guard] Tài khoản cần đổi mật khẩu tạm trước khi sử dụng.');
        if (typeof window !== 'undefined' && window.location && !String(window.location.pathname || '').includes('/auth/login.html')) {
            window.location.href = '../auth/login.html?mustChangePassword=1';
        }
        return false;
    }

    if (allowedRoles && !hasRole(allowedRoles)) {
        const currentRole = getRole();
        console.warn(`[Auth Guard] Vai trò '${currentRole}' không có quyền truy cập trang này.`);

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
        receptionist: 'Lễ tân / Thu ngân',
        pharmacist:   'Dược sĩ',
        patient:      'Bệnh nhân'
    };

    const nameStr = (user.full_name || user.name || user.username || 'User').trim();
    const words = nameStr.split(/\s+/);
    let initials = 'U';
    if (words.length >= 2) {
        initials = (words[words.length - 2][0] + words[words.length - 1][0]).toUpperCase();
    } else if (words.length === 1 && words[0].length > 0) {
        initials = words[0].substring(0, 2).toUpperCase();
    }

    return {
        id: user.id || 1,
        patientId: user.patientId || user.linkedPatientId || null,
        doctorId: user.doctorId || null,
        name: nameStr,
        email: user.email || '',
        role: user.role || 'patient',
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
    fetchCurrentUser,
    changePassword,
    forgotPassword,
    verifyOTP,
    verifyAccount,
    resendOtp,
    resetPassword,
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
