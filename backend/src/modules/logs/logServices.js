import * as auditLogModel from './auditLogModel.js';
import * as accessLogModel from './accessLogModel.js';
import * as loginLogModel from './loginLogModel.js';

/** Biểu thức nhận diện tên khóa nhạy cảm cần che giấu khi trả về log cho UI */
const SENSITIVE_KEY_RE = /(password|passwd|secret|token|otp|apikey|api_key|authorization)/i;

/**
 * Đệ quy che giấu giá trị của các trường nhạy cảm (mật khẩu, token, secret...) thành '[REDACTED]'
 */
const maskSensitiveRecursive = (val) => {
    if (val === null || val === undefined) return val;
    if (Array.isArray(val)) return val.map(maskSensitiveRecursive);
    if (typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : maskSensitiveRecursive(v);
        }
        return out;
    }
    return val;
};

/**
 * Giải mã chuỗi JSON detail_json từ audit_logs và che giấu dữ liệu nhạy cảm nếu có
 */
const parseDetailJson = (raw) => {
    if (!raw) return null;
    if (typeof raw === 'object') return maskSensitiveRecursive(raw);
    try {
        return maskSensitiveRecursive(JSON.parse(raw));
    } catch {
        return null;
    }
};

/**
 * Admin tra cứu nhật ký thao tác hệ thống
 */
export const listAuditLogs = async (filters = {}) => {
    const rows = await auditLogModel.listForAdmin(filters);
    return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        fullName: row.full_name,
        userRole: row.user_role,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        detail: parseDetailJson(row.detail_json),
        ipAddress: row.ip_address,
        createdAt: row.created_at
    }));
};

/**
 * Admin tra cứu nhật ký truy cập hồ sơ bệnh nhân / bệnh án
 */
export const listAccessLogs = async (filters = {}) => {
    const rows = await accessLogModel.listForAdmin(filters);
    return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        actorName: row.actor_name,
        actorRole: row.actor_role,
        patientId: row.patient_id,
        patientCode: row.patient_code,
        patientName: row.patient_name,
        recordId: row.record_id,
        action: row.action,
        createdAt: row.created_at
    }));
};

/**
 * Admin tra cứu nhật ký đăng nhập & khóa tài khoản
 */
export const listLoginLogs = async (filters = {}) => {
    const rows = await loginLogModel.listForAdmin(filters);
    return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        fullName: row.full_name,
        userRole: row.user_role,
        usernameAttempted: row.username_attempted,
        status: row.status,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        createdAt: row.created_at
    }));
};
