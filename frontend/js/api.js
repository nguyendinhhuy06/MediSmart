/**
 * MediSmart - API Service Layer (ES Module)
 * Quản lý kết nối REST API tập trung với Backend Node.js / Express.js và MySQL.
 *
 * NGUYÊN TẮC:
 * - Toàn bộ HTTP request đều đi qua module này.
 * - Tự động gắn Bearer Token từ localStorage (nếu có).
 * - Chỉ xóa phiên đăng nhập khi nhận 401 (trừ các endpoint xác thực mật khẩu/OTP).
 * - Lỗi mạng (statusCode = 0) hoặc 5xx không xóa phiên, trả lỗi rõ ràng cho giao diện.
 */

/** Địa chỉ gốc REST API Backend (tự suy diễn từ origin hiện tại khi chạy HTTP/HTTPS) */
export const API_BASE_URL =
    typeof window !== 'undefined' && window.location && /^https?:/.test(window.location.origin)
        ? `${window.location.origin}/api`
        : 'http://localhost:3000/api';

/**
 * Lấy Bearer Token lưu trong LocalStorage
 * @returns {string|null} Chuỗi JWT hoặc null nếu chưa đăng nhập / chạy ngoài trình duyệt
 */
export function getAuthToken() {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('medismart_token') : null;
}

/**
 * Gửi HTTP Request tới Backend Express REST API
 * Tự động gắn JSON header, Bearer Token, chuẩn hóa lỗi mạng/401/403/5xx
 * @param {string} endpoint - Ví dụ: '/dashboard/overview', '/appointments?limit=20'
 * @param {Object} options - Các options chuẩn của Fetch API
 * @returns {Promise<Object>} Payload JSON trả về từ máy chủ
 */
export async function request(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const token = getAuthToken();
    const endpointPath = String(endpoint || '').split('?')[0];

    // Các endpoint kiểm tra thông tin xác thực không được tự động đăng xuất nếu trả về 401
    const skip401SessionClear = [
        '/auth/login',
        '/auth/change-password',
        '/auth/forgot-password',
        '/auth/verify-otp',
        '/auth/reset-password'
    ].includes(endpointPath);

    const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
    };

    const config = {
        ...options,
        headers
    };

    // Tự động stringify body nếu truyền vào là object
    if (config.body && typeof config.body === 'object') {
        config.body = JSON.stringify(config.body);
    }

    let response;
    try {
        response = await fetch(url, config);
    } catch (networkErr) {
        // Lỗi mạng (mất kết nối / server chưa bật): KHÔNG xóa phiên đăng nhập
        const err = new Error('Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng hoặc thử lại.');
        err.statusCode = 0;
        err.isNetworkError = true;
        console.error(`[API Network Error] ${endpoint}:`, networkErr);
        throw err;
    }

    // HTTP 204 No Content không có body JSON
    if (response.status === 204) {
        return { success: true };
    }

    const payload = await response.json().catch(() => ({}));

    // Xử lý 401: xóa phiên và chuyển về trang đăng nhập (trừ các endpoint xác thực)
    if (response.status === 401) {
        if (!skip401SessionClear && typeof localStorage !== 'undefined') {
            console.warn('[API] Phiên đăng nhập hết hạn hoặc không hợp lệ (401).');
            localStorage.removeItem('medismart_token');
            localStorage.removeItem('medismart_user');
            if (typeof window !== 'undefined' && window.location) {
                const pathname = String(window.location.pathname || '');
                const isInsidePages = pathname.includes('/pages/');
                if (!pathname.endsWith('/login.html')) {
                    window.location.href = isInsidePages ? '../auth/login.html' : 'pages/auth/login.html';
                }
            }
        }
        const err = new Error(payload.message || 'Phiên đăng nhập hết hạn hoặc không hợp lệ.');
        err.statusCode = 401;
        throw err;
    }

    if (response.status === 403) {
        const err = new Error(payload.message || 'Bạn không có quyền thực hiện thao tác này.');
        err.statusCode = 403;
        if (payload.code) err.code = payload.code;
        throw err;
    }

    if (!response.ok) {
        const err = new Error(
            payload.message ||
                (response.status >= 500
                    ? 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
                    : `Lỗi yêu cầu (HTTP ${response.status})`)
        );
        err.statusCode = response.status;
        if (payload.code) err.code = payload.code;
        if (payload.field) err.field = payload.field;
        if (Array.isArray(payload.errors)) err.errors = payload.errors;
        throw err;
    }

    return payload;
}

/**
 * Tập phương thức gọi API rút gọn (GET, POST, PUT, PATCH, DELETE) dùng chung toàn Frontend
 */
export const api = {
    get: (endpoint) => request(endpoint, { method: 'GET' }),
    post: (endpoint, body) => request(endpoint, { method: 'POST', body }),
    put: (endpoint, body) => request(endpoint, { method: 'PUT', body }),
    patch: (endpoint, body) => request(endpoint, { method: 'PATCH', body }),
    delete: (endpoint) => request(endpoint, { method: 'DELETE' }),
    request
};

// Gắn API client vào global namespace window.MediSmart để tương thích với các script không dùng ESM import
if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.API = api;
    window.MediSmart.API_BASE_URL = API_BASE_URL;
}

export default api;
