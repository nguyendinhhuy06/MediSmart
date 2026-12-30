/**
 * MediSmart - Mock Audit & Access Log Utility (ES Module)
 * Ghi nhật ký thao tác quản trị & truy cập (đổi giá, phân quyền, khóa tài khoản, đăng nhập/đăng xuất...)
 * // MOCK ONLY – xóa khi nối backend
 */

import { getUserDisplay } from '../auth.js';

export const MOCK_AUDIT_LOGS_KEY = 'medismart_mock_audit_logs'; // MOCK ONLY – xóa khi nối backend
export const MOCK_AUDIT_SEED_VER_KEY = 'medismart_mock_audit_seed_ver'; // MOCK ONLY – xóa khi nối backend
export const AUDIT_SEED_VER = 1;

/** Tập hợp tên khóa nhạy cảm tuyệt đối không lưu thô vào audit log. */
export const SENSITIVE_AUDIT_KEYS = new Set([
    'password',
    'passwordHash',
    'passwordSalt',
    'tempPassword',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'token',
    'accessToken',
    'refreshToken',
    'medicalRecords',
    'diagnosis',
    'prescription',
    'conclusion',
    'symptoms',
    'clinicalNotes',
    'soapNote'
]);

/** Nhóm các mã hành động thuộc loại nhật ký truy cập (`access`). */
const ACCESS_ACTIONS = new Set([
    'LOGIN_SUCCESS',
    'LOGIN_FAILED',
    'LOGIN_LOCKED_ATTEMPT',
    'LOGOUT',
    'CHANGE_PASSWORD',
    'VIEW_AUDIT_LOG'
]);

/**
 * Kiểm tra tên trường dữ liệu có thuộc nhóm thông tin nhạy cảm (mật khẩu, token, hồ sơ y tế...) hay không.
 * @param {string} key - Tên thuộc tính cần kiểm tra.
 * @returns {boolean} `true` nếu là khóa nhạy cảm.
 */
export function isSensitiveAuditKey(key) {
    if (!key) return false;
    const normalized = String(key).trim();
    if (SENSITIVE_AUDIT_KEYS.has(normalized)) return true;
    const lower = normalized.toLowerCase();
    return (
        lower.includes('password') ||
        lower.includes('token') ||
        lower.includes('diagnosis') ||
        lower.includes('prescription') ||
        lower.includes('symptom') ||
        lower.includes('conclusion') ||
        lower.includes('medicalrecord')
    );
}

/**
 * Loại bỏ đệ quy các trường nhạy cảm khỏi snapshot trước khi lưu vào audit log.
 * @param {*} snapshot - Dữ liệu snapshot trước/sau thao tác.
 * @returns {*} Bản sao đã lọc bỏ trường nhạy cảm.
 */
export function sanitizeAuditSnapshot(snapshot) {
    if (snapshot === null || snapshot === undefined) return null;
    if (typeof snapshot !== 'object') return snapshot;
    if (Array.isArray(snapshot)) return snapshot.map(sanitizeAuditSnapshot);

    const clean = {};
    for (const [k, v] of Object.entries(snapshot)) {
        if (isSensitiveAuditKey(k)) continue;
        clean[k] = typeof v === 'object' && v !== null ? sanitizeAuditSnapshot(v) : v;
    }
    return clean;
}

/**
 * Che trường nhạy cảm khi hiển thị bản ghi cũ lỡ chứa dữ liệu nhạy cảm
 */
/**
 * Che trường nhạy cảm khi hiển thị bản ghi cũ lỡ chứa dữ liệu nhạy cảm.
 * @param {*} snapshot - Dữ liệu snapshot cần che.
 * @returns {*} Bản sao với giá trị nhạy cảm được thay bằng `'đã thay đổi'`.
 */
export function maskSensitiveSnapshotForDisplay(snapshot) {
    if (snapshot === null || snapshot === undefined) return null;
    if (typeof snapshot !== 'object') return snapshot;
    if (Array.isArray(snapshot)) return snapshot.map(maskSensitiveSnapshotForDisplay);

    const masked = {};
    for (const [k, v] of Object.entries(snapshot)) {
        if (isSensitiveAuditKey(k)) {
            masked[k] = 'đã thay đổi';
        } else if (typeof v === 'object' && v !== null) {
            masked[k] = maskSensitiveSnapshotForDisplay(v);
        } else {
            masked[k] = v;
        }
    }
    return masked;
}

/**
 * Tính diff trước/sau: chỉ trả về các trường thực sự thay đổi.
 * Trường nhạy cảm chỉ trả 'đã thay đổi'.
 */
export function computeAuditDiff(before, after) {
    const b = before && typeof before === 'object' && !Array.isArray(before) ? before : {};
    const a = after && typeof after === 'object' && !Array.isArray(after) ? after : {};
    const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));
    const changes = [];

    for (const key of keys) {
        const oldVal = b[key];
        const newVal = a[key];
        const sensitive = isSensitiveAuditKey(key);

        const same = sensitive
            ? (oldVal === undefined && newVal === undefined)
            : JSON.stringify(oldVal ?? null) === JSON.stringify(newVal ?? null);

        if (same) continue;

        changes.push({
            field: key,
            sensitive,
            before: sensitive ? 'đã thay đổi' : (oldVal === undefined ? null : oldVal),
            after: sensitive ? 'đã thay đổi' : (newVal === undefined ? null : newVal)
        });
    }

    return changes;
}

/**
 * Tạo bộ dữ liệu mẫu (32 bản ghi) cho nhật ký thao tác & truy cập phục vụ kiểm thử UI
 * lọc, phân trang và tìm kiếm theo tác nhân.
 * @returns {Array<Object>} Danh sách bản ghi audit log mẫu.
 */
function buildSeededAuditLogs() {
    const now = Date.now();
    const minsAgo = (m) => new Date(now - m * 60 * 1000).toISOString();
    const hoursAgo = (h) => new Date(now - h * 60 * 60 * 1000).toISOString();
    const daysAgo = (d, h = 9) => {
        const dt = new Date(now - d * 24 * 60 * 60 * 1000);
        dt.setHours(h, 15, 0, 0);
        return dt.toISOString();
    };

    // 32 bản ghi đa dạng (22 thay đổi + 10 truy cập) phục vụ test lọc, phân trang, tra tên
    return [
        {
            id: 'AUD-SEED-032',
            logType: 'changes',
            timestamp: minsAgo(12),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_SERVICE_PRICE',
            entity: 'service',
            entityId: 1,
            before: { name: 'Khám Nội tổng quát', price: 300000 },
            after: { name: 'Khám Nội tổng quát', price: 350000 },
            reason: 'Điều chỉnh bảng giá theo quý mới'
        },
        {
            id: 'AUD-SEED-031',
            logType: 'access',
            timestamp: minsAgo(25),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'LOGIN_SUCCESS',
            entity: 'auth',
            entityId: 1,
            before: null,
            after: { channel: 'web' },
            reason: 'Đăng nhập thành công'
        },
        {
            id: 'AUD-SEED-030',
            logType: 'changes',
            timestamp: minsAgo(45),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'LOCK_ACCOUNT',
            entity: 'user',
            entityId: 6,
            before: { fullName: 'Đỗ Văn Khóa', status: 'active' },
            after: { fullName: 'Đỗ Văn Khóa', status: 'locked' },
            reason: 'Tạm khóa theo yêu cầu nhân sự'
        },
        {
            id: 'AUD-SEED-029',
            logType: 'access',
            timestamp: hoursAgo(1.5),
            actor: { id: 6, name: 'Đỗ Văn Khóa', role: 'receptionist' },
            action: 'LOGIN_LOCKED_ATTEMPT',
            entity: 'auth',
            entityId: 6,
            before: null,
            after: { blocked: true },
            reason: 'Tài khoản bị khóa cố đăng nhập'
        },
        {
            id: 'AUD-SEED-028',
            logType: 'changes',
            timestamp: hoursAgo(2),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_SOS_HOTLINE_SETTINGS',
            entity: 'setting',
            entityId: 1,
            before: { hotlineDisplay: '1900 1000', minCancelHours: 2 },
            after: { hotlineDisplay: '1900 1234', minCancelHours: 2 },
            reason: 'Cập nhật tổng đài tiếp nhận mới'
        },
        {
            id: 'AUD-SEED-027',
            logType: 'changes',
            timestamp: hoursAgo(3),
            actor: { id: 2, name: 'PGS.TS Nguyễn Văn Minh', role: 'doctor' },
            action: 'VIEW_RECORD',
            entity: 'record',
            entityId: 101,
            before: null,
            after: { recordCode: 'HS-101', status: 'viewed' },
            reason: 'Bác sĩ xem hồ sơ khám'
        },
        {
            id: 'AUD-SEED-026',
            logType: 'access',
            timestamp: hoursAgo(4),
            actor: { id: 3, name: 'Lê Thị Hoa', role: 'receptionist' },
            action: 'LOGIN_FAILED',
            entity: 'auth',
            entityId: 3,
            before: null,
            after: { attempt: 1 },
            reason: 'Sai mật khẩu'
        },
        {
            id: 'AUD-SEED-025',
            logType: 'access',
            timestamp: hoursAgo(4.2),
            actor: { id: 3, name: 'Lê Thị Hoa', role: 'receptionist' },
            action: 'LOGIN_SUCCESS',
            entity: 'auth',
            entityId: 3,
            before: null,
            after: { channel: 'web' },
            reason: 'Đăng nhập thành công'
        },
        {
            id: 'AUD-SEED-024',
            logType: 'changes',
            timestamp: hoursAgo(5),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'TOGGLE_SERVICE_STATUS',
            entity: 'service',
            entityId: 8,
            before: { name: 'Nội soi tai mũi họng', status: 'active' },
            after: { name: 'Nội soi tai mũi họng', status: 'inactive' },
            reason: 'Bảo trì thiết bị nội soi'
        },
        {
            id: 'AUD-SEED-023',
            logType: 'changes',
            timestamp: hoursAgo(6),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'ADD_DOCTOR_LEAVE',
            entity: 'doctor',
            entityId: 2,
            before: null,
            after: { date: '2026-12-20', reason: 'Hội nghị chuyên khoa' },
            reason: 'Đăng ký nghỉ phép'
        },
        {
            id: 'AUD-SEED-022',
            logType: 'changes',
            timestamp: daysAgo(1, 16),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CHANGE_USER_ROLE',
            entity: 'user',
            entityId: 5,
            before: { fullName: 'Nguyễn Thị Thu', role: 'receptionist' },
            after: { fullName: 'Nguyễn Thị Thu', role: 'cashier' },
            reason: 'Điều chuyển sang bộ phận thu ngân'
        },
        {
            id: 'AUD-SEED-021',
            logType: 'access',
            timestamp: daysAgo(1, 14),
            actor: { id: 2, name: 'PGS.TS Nguyễn Văn Minh', role: 'doctor' },
            action: 'CHANGE_PASSWORD',
            entity: 'auth',
            entityId: 2,
            before: { mustChangePassword: true },
            after: { mustChangePassword: false },
            reason: 'Đổi mật khẩu định kỳ'
        },
        {
            id: 'AUD-SEED-020',
            logType: 'changes',
            timestamp: daysAgo(1, 10),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_SPECIALTY',
            entity: 'specialty',
            entityId: 2,
            before: { name: 'Tim mạch', description: 'Khám tim mạch' },
            after: { name: 'Tim mạch', description: 'Khám và điều trị bệnh lý tim mạch' },
            reason: 'Chuẩn hóa mô tả chuyên khoa'
        },
        {
            id: 'AUD-SEED-019',
            logType: 'changes',
            timestamp: daysAgo(2, 15),
            actor: { id: 6, name: 'Đỗ Văn Khóa', role: 'receptionist' },
            action: 'UPDATE_DOCTOR_SCHEDULE',
            entity: 'doctor',
            entityId: 1,
            before: { shift: '08:00-12:00' },
            after: { shift: '07:30-11:30' },
            reason: 'Điều chỉnh giờ bắt đầu ca sáng'
        },
        {
            id: 'AUD-SEED-018',
            logType: 'changes',
            timestamp: daysAgo(2, 11),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'DELETE_USER',
            entity: 'user',
            entityId: 999,
            before: { fullName: 'Nhân viên Thử việc', role: 'receptionist' },
            after: null,
            reason: 'Xóa tài khoản chưa phát sinh hoạt động'
        },
        {
            id: 'AUD-SEED-017',
            logType: 'access',
            timestamp: daysAgo(3, 18),
            actor: { id: 3, name: 'Lê Thị Hoa', role: 'receptionist' },
            action: 'LOGOUT',
            entity: 'auth',
            entityId: 3,
            before: null,
            after: null,
            reason: 'Đăng xuất cuối ca'
        },
        {
            id: 'AUD-SEED-016',
            logType: 'changes',
            timestamp: daysAgo(3, 9),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CREATE_SERVICE',
            entity: 'service',
            entityId: 7,
            before: null,
            after: { name: 'Siêu âm tổng quát', price: 250000, status: 'active' },
            reason: 'Bổ sung dịch vụ cận lâm sàng'
        },
        {
            id: 'AUD-SEED-015',
            logType: 'changes',
            timestamp: daysAgo(4, 14),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'RESET_PASSWORD',
            entity: 'user',
            entityId: 4,
            before: null,
            after: { fullName: 'Phạm Văn Dược', mustChangePassword: true },
            reason: 'Cấp lại mật khẩu tạm theo yêu cầu'
        },
        {
            id: 'AUD-SEED-014',
            logType: 'changes',
            timestamp: daysAgo(5, 16),
            actor: { id: 2, name: 'PGS.TS Nguyễn Văn Minh', role: 'doctor' },
            action: 'CREATE_RECORD',
            entity: 'record',
            entityId: 100,
            before: null,
            after: { recordCode: 'HS-100', status: 'completed' },
            reason: 'Đã bổ sung hồ sơ khám'
        },
        {
            id: 'AUD-SEED-013',
            logType: 'access',
            timestamp: daysAgo(5, 8),
            actor: { id: 999, name: 'Nhân viên Thử việc', role: 'receptionist' },
            action: 'LOGIN_FAILED',
            entity: 'auth',
            entityId: 999,
            before: null,
            after: { attempt: 2 },
            reason: 'Tài khoản không tồn tại hoặc đã xóa'
        },
        {
            id: 'AUD-SEED-012',
            logType: 'changes',
            timestamp: daysAgo(6, 11),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CHANGE_DOCTOR_STATUS',
            entity: 'doctor',
            entityId: 7,
            before: { name: 'BS. Lê Minh Tuấn', status: 'active' },
            after: { name: 'BS. Lê Minh Tuấn', status: 'on_leave' },
            reason: 'Nghỉ phép dài hạn'
        },
        {
            id: 'AUD-SEED-011',
            logType: 'changes',
            timestamp: daysAgo(8, 15),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_CLINIC_SETTINGS',
            entity: 'setting',
            entityId: 1,
            before: { minCancelHours: 4 },
            after: { minCancelHours: 2 },
            reason: 'Nới lỏng thời gian hủy lịch cho bệnh nhân'
        },
        {
            id: 'AUD-SEED-010',
            logType: 'changes',
            timestamp: daysAgo(9, 10),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CREATE_SPECIALTY',
            entity: 'specialty',
            entityId: 6,
            before: null,
            after: { name: 'Da liễu', status: 'active' },
            reason: 'Mở thêm chuyên khoa Da liễu'
        },
        {
            id: 'AUD-SEED-009',
            logType: 'access',
            timestamp: daysAgo(10, 8),
            actor: { id: 5, name: 'Nguyễn Thị Thu', role: 'cashier' },
            action: 'LOGIN_SUCCESS',
            entity: 'auth',
            entityId: 5,
            before: null,
            after: { channel: 'web' },
            reason: 'Đăng nhập thành công'
        },
        {
            id: 'AUD-SEED-008',
            logType: 'changes',
            timestamp: daysAgo(12, 13),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_SERVICE',
            entity: 'service',
            entityId: 2,
            before: { name: 'Khám Tim mạch', category: 'Khám chuyên khoa' },
            after: { name: 'Khám Tim mạch chuyên sâu', category: 'Khám chuyên khoa' },
            reason: 'Cập nhật tên dịch vụ hiển thị'
        },
        {
            id: 'AUD-SEED-007',
            logType: 'changes',
            timestamp: daysAgo(14, 9),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CREATE_DOCTOR',
            entity: 'doctor',
            entityId: 6,
            before: null,
            after: { name: 'BS. Trần Thu Hà', specialtyId: 3, status: 'active' },
            reason: 'Thêm bác sĩ mới'
        },
        {
            id: 'AUD-SEED-006',
            logType: 'access',
            timestamp: daysAgo(16, 17),
            actor: { id: 4, name: 'Phạm Văn Dược', role: 'pharmacist' },
            action: 'LOGOUT',
            entity: 'auth',
            entityId: 4,
            before: null,
            after: null,
            reason: 'Đăng xuất hệ thống'
        },
        {
            id: 'AUD-SEED-005',
            logType: 'changes',
            timestamp: daysAgo(19, 10),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UNLOCK_ACCOUNT',
            entity: 'user',
            entityId: 3,
            before: { fullName: 'Lê Thị Hoa', status: 'locked' },
            after: { fullName: 'Lê Thị Hoa', status: 'active' },
            reason: 'Mở khóa sau khi xác minh nhân viên'
        },
        {
            id: 'AUD-SEED-004',
            logType: 'changes',
            timestamp: daysAgo(22, 14),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'TOGGLE_SPECIALTY_STATUS',
            entity: 'specialty',
            entityId: 5,
            before: { name: 'Răng Hàm Mặt', status: 'active' },
            after: { name: 'Răng Hàm Mặt', status: 'inactive' },
            reason: 'Tạm ngừng nhận lịch ngoài giờ'
        },
        {
            id: 'AUD-SEED-003',
            logType: 'changes',
            timestamp: daysAgo(25, 11),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'CREATE_USER',
            entity: 'user',
            entityId: 5,
            before: null,
            after: { fullName: 'Nguyễn Thị Thu', email: 'cashier@medismart.vn', role: 'cashier', status: 'active' },
            reason: 'Tạo tài khoản thu ngân'
        },
        {
            id: 'AUD-SEED-002',
            logType: 'access',
            timestamp: daysAgo(27, 8),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'LOGIN_SUCCESS',
            entity: 'auth',
            entityId: 1,
            before: null,
            after: { channel: 'web' },
            reason: 'Đăng nhập thành công'
        },
        {
            id: 'AUD-SEED-001',
            logType: 'changes',
            timestamp: daysAgo(35, 9),
            actor: { id: 1, name: 'Nguyễn Văn Admin', role: 'admin' },
            action: 'UPDATE_USER',
            entity: 'user',
            entityId: 3,
            before: { phone: '0902345000' },
            after: { phone: '0902345678' },
            reason: 'Cập nhật số điện thoại nội bộ'
        }
    ];
}

/**
 * Đảm bảo dữ liệu seed nhật ký kiểm toán đã được khởi tạo và hợp nhất vào `localStorage`.
 * @returns {Array<Object>} Danh sách audit log hiện có (tối đa 500 bản ghi).
 */
export function ensureSeededAuditLogs() {
    if (typeof localStorage === 'undefined') return [];
    try {
        const ver = localStorage.getItem(MOCK_AUDIT_SEED_VER_KEY);
        const raw = localStorage.getItem(MOCK_AUDIT_LOGS_KEY);
        const existing = raw ? JSON.parse(raw) : [];

        if (ver !== String(AUDIT_SEED_VER) || !Array.isArray(existing) || existing.length === 0) {
            const seeded = buildSeededAuditLogs();
            const existingIds = new Set(Array.isArray(existing) ? existing.map(x => x.id) : []);
            const merged = [
                ...(Array.isArray(existing) ? existing : []),
                ...seeded.filter(s => !existingIds.has(s.id))
            ].slice(0, 500);
            localStorage.setItem(MOCK_AUDIT_LOGS_KEY, JSON.stringify(merged));
            localStorage.setItem(MOCK_AUDIT_SEED_VER_KEY, String(AUDIT_SEED_VER));
            return merged;
        }
        return existing;
    } catch (e) {
        return buildSeededAuditLogs();
    }
}

/**
 * Lấy danh sách audit log đang lưu trong `localStorage`.
 * @returns {Array<Object>} Danh sách bản ghi audit log.
 */
export function getStoredAuditLogs() {
    if (typeof localStorage === 'undefined') return [];
    try {
        return ensureSeededAuditLogs();
    } catch (e) {
        return [];
    }
}

/**
 * Đẩy một bản ghi audit mới vào đầu danh sách trong `localStorage` (giữ tối đa 500 bản ghi).
 * @param {Object} record - Bản ghi audit đã chuẩn hóa.
 * @returns {Object} Chính bản ghi vừa lưu.
 */
function appendAuditRecord(record) {
    if (typeof localStorage !== 'undefined') {
        try {
            const list = ensureSeededAuditLogs();
            list.unshift(record);
            localStorage.setItem(MOCK_AUDIT_LOGS_KEY, JSON.stringify(list.slice(0, 500)));
        } catch (e) {}
    }
    return record;
}

/**
 * Ghi một bản ghi audit log mock.
 * Tự động xác định thông tin người thao tác hiện tại, phân loại `changes`/`access`
 * và lọc bỏ các trường nhạy cảm khỏi `before`/`after`.
 * @param {Object} [options={}] - Thông tin bản ghi audit.
 * @param {Object|string|null} [options.actor=null] - Người thực hiện thao tác.
 * @param {string} [options.action=''] - Mã hành động (VD: `UPDATE_SERVICE_PRICE`).
 * @param {string} [options.entity=''] - Đối tượng bị tác động (`user`, `service`, `doctor`...).
 * @param {string|number|null} [options.entityId=null] - ID đối tượng bị tác động.
 * @param {Object|null} [options.before=null] - Trạng thái trước khi thay đổi.
 * @param {Object|null} [options.after=null] - Trạng thái sau khi thay đổi.
 * @param {string} [options.reason=''] - Lý do thực hiện thao tác.
 * @param {'changes'|'access'|null} [options.logType=null] - Loại nhật ký (tự suy luận nếu bỏ qua).
 * @returns {Object} Bản ghi audit đã lưu.
 */
export function writeAudit({
    actor = null,
    action = '',
    entity = '',
    entityId = null,
    before = null,
    after = null,
    reason = '',
    logType = null
} = {}) {
    const currentUser = getUserDisplay();
    const resolvedActor = actor && typeof actor === 'object'
        ? {
            id: actor.id ?? currentUser.id ?? null,
            name: actor.name || actor.fullName || currentUser.name || 'Hệ thống',
            role: actor.role || currentUser.role || 'admin'
        }
        : {
            id: currentUser.id ?? null,
            name: typeof actor === 'string' && actor.trim() ? actor.trim() : (currentUser.name || 'Hệ thống'),
            role: currentUser.role || 'admin'
        };

    const actStr = String(action || '').trim();
    const resolvedType = logType || (ACCESS_ACTIONS.has(actStr) ? 'access' : 'changes');

    const record = {
        id: `AUD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
        logType: resolvedType,
        timestamp: new Date().toISOString(),
        actor: resolvedActor,
        action: actStr,
        entity: String(entity || '').trim(),
        entityId: entityId ?? null,
        before: sanitizeAuditSnapshot(before),
        after: sanitizeAuditSnapshot(after),
        reason: String(reason || '').trim()
    };

    return appendAuditRecord(record);
}

/**
 * Ghi sự kiện truy cập (đăng nhập thành công/thất bại, khóa cố đăng nhập, đăng xuất, đổi mật khẩu, xem nhật ký).
 * KHÔNG BAO GIỜ ghi mật khẩu, mật khẩu tạm hay băm mật khẩu.
 */
export function writeAccessLog({
    actor = null,
    action = 'LOGIN_SUCCESS',
    entity = 'auth',
    entityId = null,
    before = null,
    after = null,
    reason = ''
} = {}) {
    return writeAudit({
        actor,
        action,
        entity,
        entityId,
        before,
        after,
        reason,
        logType: 'access'
    });
}

export default {
    MOCK_AUDIT_LOGS_KEY,
    MOCK_AUDIT_SEED_VER_KEY,
    AUDIT_SEED_VER,
    SENSITIVE_AUDIT_KEYS,
    isSensitiveAuditKey,
    sanitizeAuditSnapshot,
    maskSensitiveSnapshotForDisplay,
    computeAuditDiff,
    ensureSeededAuditLogs,
    getStoredAuditLogs,
    writeAudit,
    writeAccessLog
};
