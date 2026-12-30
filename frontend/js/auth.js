/**
 * MediSmart - Auth Module (ES Module)
 * Quản lý phiên đăng nhập, thông tin người dùng và phân quyền hiển thị (Role-based UI)
 * Đồng bộ hợp đồng dữ liệu với Backend Express (/api/auth/*)
 */

import { api } from './api.js';
import { writeAccessLog } from './utils/audit.js';
import { normalizeRole } from './utils/constants.js';

/** Khóa lưu JWT token trong localStorage */
const TOKEN_KEY = 'medismart_token';
/** Khóa lưu thông tin người dùng hiện tại trong localStorage */
const USER_KEY  = 'medismart_user';

/**
 * Chuẩn hóa đối tượng user từ Backend (full_name -> name, cashier -> receptionist)
 * @param {Object|null} user - Dữ liệu người dùng thô từ API hoặc localStorage
 * @returns {Object|null} Đối tượng người dùng đã chuẩn hóa hoặc null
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
 * @returns {string|null} Chuỗi token JWT hoặc null
 */
export function getToken() {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
}

/**
 * Lấy thông tin người dùng hiện tại từ phiên đăng nhập
 * @returns {Object|null} Đối tượng người dùng đã chuẩn hóa hoặc null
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
 * Kiểm tra người dùng đã đăng nhập chưa (có đồng thời token và thông tin user)
 * @returns {boolean}
 */
export function isLoggedIn() {
    return Boolean(getToken() && getUser());
}

/**
 * Lưu phiên làm việc (JWT token và thông tin user đã chuẩn hóa) vào localStorage sau khi đăng nhập thành công
 * @param {string} token - JWT token từ Backend
 * @param {Object} user - Thông tin tài khoản từ Backend
 */
export function setSession(token, user) {
    if (!token || !user || typeof localStorage === 'undefined') return;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(normalizeUser(user)));
}

/**
 * Đăng nhập qua API (hỗ trợ Username hoặc Email theo hợp đồng Backend)
 * @param {string} account - Tên đăng nhập hoặc email
 * @param {string} password - Mật khẩu
 * @returns {Promise<Object>} Phản hồi từ API /auth/login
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
 * @param {Object} [patientData={}] - Thông tin đăng ký của bệnh nhân
 * @returns {Promise<Object>} Phản hồi tạo tài khoản từ Backend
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
 * Lấy thông tin người dùng hiện tại từ Backend (GET /api/auth/me) và đồng bộ lại vào localStorage
 * @returns {Promise<Object|null>} Thông tin người dùng mới nhất hoặc null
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
 * @param {Object} params - Dữ liệu đổi mật khẩu
 * @param {string} params.oldPassword - Mật khẩu hiện tại / mật khẩu tạm
 * @param {string} params.newPassword - Mật khẩu mới
 * @param {string} params.confirmPassword - Xác nhận mật khẩu mới
 * @returns {Promise<Object>}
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
 * Kiểm tra môi trường phát triển cục bộ (dev) để quyết định hiển thị tài khoản demo
 */
export function isDevEnvironment() {
    if (typeof window === 'undefined' || !window.location) return false;
    const host = String(window.location.hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '';
}

/**
 * Xóa toàn bộ dữ liệu phiên đăng nhập khỏi trình duyệt
 */
function clearLocalSession() {
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }
    if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('medismart_mock_patient_profile');
    }
}

/**
 * Điều hướng về trang đăng nhập phù hợp theo đường dẫn hiện tại
 */
function redirectToLogin() {
    if (typeof window === 'undefined' || !window.location) return;
    const isInsidePages = window.location.pathname.includes('/pages/');
    window.location.href = isInsidePages ? '../auth/login.html' : 'pages/auth/login.html';
}

/**
 * Đăng xuất: gọi POST /api/auth/logout để thu hồi JWT, luôn xóa localStorage kể cả khi API lỗi
 */
export async function logout() {
    const token = getToken();
    try {
        if (token) {
            await api.post('/auth/logout', {});
        }
    } catch (e) {
        console.warn('[Auth] API đăng xuất gặp lỗi, vẫn xóa phiên cục bộ:', e?.message || e);
    } finally {
        clearLocalSession();
        redirectToLogin();
    }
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
 * Hiển thị màn hình báo lỗi kết nối / máy chủ (không đăng xuất người dùng khi gặp lỗi mạng hoặc 500)
 */
function renderAuthNetworkError(message) {
    if (typeof document === 'undefined' || !document.body) return;
    let overlay = document.getElementById('medismartAuthErrorOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'medismartAuthErrorOverlay';
        overlay.setAttribute('role', 'alert');
        overlay.style.cssText =
            'position:fixed;inset:0;z-index:9999;background:var(--bg,#F8FAFC);display:flex;align-items:center;justify-content:center;padding:24px;';
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = '';

    const card = document.createElement('div');
    card.style.cssText =
        'max-width:420px;width:100%;background:var(--surface,#FFFFFF);border:1px solid var(--border,#E2E8F0);border-radius:16px;padding:24px;text-align:center;box-shadow:0 10px 25px rgba(15,23,42,0.08);';

    const title = document.createElement('h2');
    title.style.cssText = 'margin:0 0 8px 0;font-size:18px;color:var(--text-primary,#0F172A);';
    title.textContent = 'Không thể xác thực phiên làm việc';

    const desc = document.createElement('p');
    desc.style.cssText = 'margin:0 0 18px 0;font-size:14px;color:var(--text-secondary,#475569);line-height:1.5;';
    desc.textContent = message || 'Không thể kết nối tới máy chủ. Vui lòng thử lại.';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn-primary';
    retryBtn.textContent = 'Thử lại';
    retryBtn.addEventListener('click', () => window.location.reload());

    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(retryBtn);
    overlay.appendChild(card);
}

/**
 * Route Guard bất đồng bộ phía Frontend:
 * - Ẩn nội dung trang cho đến khi GET /api/auth/me xác thực xong
 * - Chỉ xóa phiên khi BE trả 401; lỗi mạng / 500 thì báo lỗi, không đăng xuất
 */
export async function requireAuth(allowedRoles = null) {
    if (!getToken()) {
        console.warn('[Auth Guard] Chưa có token. Điều hướng về Login.');
        clearLocalSession();
        redirectToLogin();
        return false;
    }

    const bodyEl = typeof document !== 'undefined' ? document.body : null;
    if (bodyEl) {
        bodyEl.style.visibility = 'hidden';
    }

    let freshUser = null;
    try {
        freshUser = await fetchCurrentUser();
    } catch (err) {
        if (err?.statusCode === 401) {
            return false;
        }
        // Lỗi mạng hoặc 500: giữ nguyên phiên đăng nhập, hiển thị thông báo lỗi + nút Thử lại
        console.error('[Auth Guard] Lỗi xác thực /auth/me (giữ nguyên phiên):', err);
        if (bodyEl) bodyEl.style.visibility = '';
        renderAuthNetworkError(err?.message);
        return false;
    }

    if (!freshUser) {
        clearLocalSession();
        redirectToLogin();
        return false;
    }

    if (allowedRoles && !hasRole(allowedRoles)) {
        const currentRole = freshUser.role;
        console.warn(`[Auth Guard] Vai trò '${currentRole}' không có quyền truy cập trang này.`);
        const targetDashboard = ROLE_DASHBOARDS[currentRole] || '../auth/login.html';
        window.location.href = targetDashboard;
        return false;
    }

    if (freshUser.mustChangePassword) {
        if (bodyEl) bodyEl.style.visibility = '';
        renderMustChangePasswordOverlay(freshUser);
        return false;
    }

    if (bodyEl) {
        bodyEl.style.visibility = '';
    }
    return true;
}

/**
 * Màn hình bắt buộc đổi mật khẩu tạm ở lần đăng nhập đầu tiên (khi mustChangePassword = true)
 */
function renderMustChangePasswordOverlay(user) {
    if (typeof document === 'undefined' || !document.body) return;
    document.getElementById('medismartMustChangePwOverlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'medismartMustChangePwOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText =
        'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;padding:24px;';

    const card = document.createElement('div');
    card.style.cssText =
        'max-width:440px;width:100%;background:var(--surface,#FFFFFF);border:1px solid var(--border,#E2E8F0);border-radius:16px;padding:24px;box-shadow:0 20px 40px rgba(15,23,42,0.18);';

    const title = document.createElement('h2');
    title.style.cssText = 'margin:0 0 6px;font-size:18px;color:var(--text-primary,#0F172A);';
    title.textContent = 'Đổi mật khẩu lần đăng nhập đầu tiên';

    const desc = document.createElement('p');
    desc.style.cssText = 'margin:0 0 16px;font-size:13px;color:var(--text-secondary,#475569);line-height:1.5;';
    desc.textContent = `Xin chào ${user.name || user.username}. Tài khoản của bạn đang dùng mật khẩu tạm do phòng khám cấp. Vui lòng đổi sang mật khẩu mới trước khi tiếp tục.`;

    const form = document.createElement('form');
    form.noValidate = true;
    form.style.cssText = 'display:flex;flex-direction:column;gap:12px;';

    const makeField = (id, labelText, placeholder) => {
        const wrap = document.createElement('div');
        wrap.className = 'form-group';
        wrap.style.margin = '0';
        const label = document.createElement('label');
        label.className = 'form-label';
        label.htmlFor = id;
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'password';
        input.id = id;
        input.className = 'form-input';
        input.placeholder = placeholder;
        input.required = true;
        wrap.appendChild(label);
        wrap.appendChild(input);
        return { wrap, input };
    };

    const oldF = makeField('mcOldPw', 'Mật khẩu tạm hiện tại *', 'Nhập mật khẩu tạm phòng khám đã cấp');
    const newF = makeField('mcNewPw', 'Mật khẩu mới *', 'Tối thiểu 8 ký tự, khác mật khẩu tạm');
    const cfmF = makeField('mcCfmPw', 'Xác nhận mật khẩu mới *', 'Nhập lại mật khẩu mới');

    const errBox = document.createElement('div');
    errBox.className = 'form-error';
    errBox.setAttribute('role', 'alert');
    errBox.style.cssText = 'font-size:13px;color:var(--danger,#DC2626);min-height:18px;';

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:4px;';

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.className = 'btn btn-outline';
    logoutBtn.textContent = 'Đăng xuất';
    logoutBtn.addEventListener('click', () => logout());

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = 'Cập nhật mật khẩu';

    actions.appendChild(logoutBtn);
    actions.appendChild(submitBtn);

    form.appendChild(oldF.wrap);
    form.appendChild(newF.wrap);
    form.appendChild(cfmF.wrap);
    form.appendChild(errBox);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox.textContent = '';
        const oldPassword = oldF.input.value;
        const newPassword = newF.input.value;
        const confirmPassword = cfmF.input.value;

        if (!oldPassword || !newPassword || !confirmPassword) {
            errBox.textContent = 'Vui lòng nhập đầy đủ các trường mật khẩu.';
            return;
        }
        if (newPassword !== confirmPassword) {
            errBox.textContent = 'Mật khẩu xác nhận không khớp.';
            return;
        }
        if (oldPassword === newPassword) {
            errBox.textContent = 'Mật khẩu mới không được trùng với mật khẩu tạm.';
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang cập nhật...';
        try {
            await changePassword({ oldPassword, newPassword, confirmPassword });
            await fetchCurrentUser();
            overlay.remove();
            window.location.reload();
        } catch (err) {
            errBox.textContent = err?.message || 'Không thể đổi mật khẩu. Vui lòng thử lại.';
            submitBtn.disabled = false;
            submitBtn.textContent = 'Cập nhật mật khẩu';
        }
    });

    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(form);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    oldF.input.focus();
}

/**
 * Trả về thông tin hiển thị định dạng chuẩn cho UI (tên, vai trò tiếng Việt, chữ cái viết tắt avatar)
 * @returns {Object} Thông tin hiển thị người dùng hiện tại (hoặc thông tin Khách nếu chưa đăng nhập)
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

/** Tập API và hàm tiện ích xác thực đóng gói để export default và gắn vào window.MediSmart.Auth */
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
    isDevEnvironment,
    getUserDisplay,
    ROLE_DASHBOARDS
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Auth = auth;
}

export default auth;
