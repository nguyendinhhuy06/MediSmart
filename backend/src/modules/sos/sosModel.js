import pool from '../../config/database.js';

/**
 * Tạo yêu cầu cấp cứu SOS mới trong bảng `emergency_requests` (tính `due_at` trực tiếp bằng `NOW()` của MySQL).
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - Thông tin yêu cầu SOS và thời hạn phản hồi `responseMinutes`.
 * @returns {Promise<number>} ID yêu cầu SOS vừa tạo.
 */
export const createRequest = async (
    executor,
    {
        requestCode,
        userId = null,
        contactName = null,
        contactPhone,
        message = null,
        locationText = null,
        responseMinutes = 5
    }
) => {
    const safeMinutes = Math.max(Number(responseMinutes) || 5, 1);
    const [result] = await executor.execute(
        `INSERT INTO emergency_requests
         (request_code, user_id, contact_name, contact_phone, message, location_text, status, due_at)
         VALUES (?, ?, ?, ?, ?, ?, 'new', DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [requestCode, userId, contactName, contactPhone, message, locationText, safeMinutes]
    );
    return result.insertId;
};

/**
 * Ghi nhật ký chuyển trạng thái SOS vào bảng bất biến `emergency_status_logs`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `requestId`, `oldStatus`, `newStatus`, `changedBy`, `note`.
 */
export const createStatusLog = async (
    executor,
    { requestId, oldStatus = null, newStatus, changedBy = null, note = null }
) => {
    await executor.execute(
        `INSERT INTO emergency_status_logs
         (request_id, old_status, new_status, changed_by, note)
         VALUES (?, ?, ?, ?, ?)`,
        [requestId, oldStatus, newStatus, changedBy, note]
    );
};

/**
 * Lấy danh sách `user_id` nhân viên trực SOS đang hoạt động (`receptionist`, `doctor`, `admin`) từ `users` và `roles` để gửi thông báo khẩn.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<number>>} Danh sách ID người dùng nhân viên trực.
 */
export const listActiveDutyStaffUserIds = async (executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT u.id
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.is_active = 1
           AND u.deleted_at IS NULL
           AND r.code IN ('receptionist', 'doctor', 'admin')`
    );
    return rows.map((r) => Number(r.id));
};

/**
 * Kiểm tra nhân viên được phân công xử lý SOS trong `users` + `roles` có tồn tại, đang hoạt động và thuộc vai trò hợp lệ không.
 * @param {number|string} userId - ID nhân viên được phân công.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Thông tin nhân viên hợp lệ hoặc null.
 */
export const findActiveDutyStaffById = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT u.id, u.full_name, r.code AS role
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?
           AND u.is_active = 1
           AND u.deleted_at IS NULL
           AND r.code IN ('receptionist', 'doctor', 'admin')
         LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
};

/**
 * Lấy họ tên người dùng theo `user_id` từ bảng `users` (dùng điền mặc định `contact_name` khi người dùng đã đăng nhập gửi SOS).
 * @param {number|string} userId - ID người dùng.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<string|null>} Họ tên người dùng hoặc null.
 */
export const findUserFullNameById = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT full_name FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [userId]
    );
    return rows[0]?.full_name || null;
};

/**
 * Lấy và khóa dòng yêu cầu SOS theo ID (`FOR UPDATE`) trong bảng `emergency_requests` khi chạy transaction.
 * @param {number|string} requestId - ID yêu cầu SOS.
 * @param {object} executor - Kết nối transaction.
 * @returns {Promise<object|null>} Bản ghi yêu cầu SOS hoặc null.
 */
export const findRequestByIdForUpdate = async (requestId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            request_code,
            user_id,
            contact_name,
            contact_phone,
            status,
            assigned_to,
            due_at,
            closed_at
         FROM emergency_requests
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [requestId]
    );
    return rows[0] || null;
};

/**
 * Cập nhật trạng thái, nhân viên phụ trách và `closed_at` (khi đóng ca) của yêu cầu SOS trong bảng `emergency_requests`.
 * @param {number|string} requestId - ID yêu cầu SOS.
 * @param {object} payload - `{ status, assignedTo }`.
 * @param {object} executor - Kết nối transaction.
 */
export const updateRequestStatusAndAssignee = async (
    requestId,
    { status, assignedTo },
    executor
) => {
    if (status === 'closed') {
        await executor.execute(
            `UPDATE emergency_requests
             SET status = 'closed',
                 assigned_to = ?,
                 closed_at = NOW()
             WHERE id = ?`,
            [assignedTo, requestId]
        );
    } else {
        await executor.execute(
            `UPDATE emergency_requests
             SET status = ?,
                 assigned_to = ?
             WHERE id = ?`,
            [status, assignedTo, requestId]
        );
    }
};

/**
 * Tra cứu danh sách yêu cầu SOS từ `emergency_requests` kết hợp `users` theo bộ lọc (ưu tiên ca chưa đóng và ca quá hạn lên đầu).
 * @param {object} [filters={}] - Bộ lọc `userId`, `status`, `assignedTo`, `overdueOnly`, `from`, `to`, `q`, `limit`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách yêu cầu SOS kèm cờ `is_overdue`.
 */
export const listRequests = async (
    {
        userId = null,
        status = null,
        assignedTo = null,
        overdueOnly = false,
        from = null,
        to = null,
        q = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (userId) {
        conditions.push('er.user_id = ?');
        params.push(userId);
    }

    if (status) {
        conditions.push('er.status = ?');
        params.push(status);
    }

    if (assignedTo) {
        conditions.push('er.assigned_to = ?');
        params.push(assignedTo);
    }

    if (overdueOnly) {
        conditions.push("er.status <> 'closed' AND er.due_at IS NOT NULL AND er.due_at < NOW()");
    }

    if (from) {
        conditions.push('er.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }

    if (to) {
        conditions.push('er.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(er.request_code LIKE ? OR er.contact_name LIKE ? OR er.contact_phone LIKE ? OR er.location_text LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            er.id,
            er.request_code,
            er.user_id,
            er.contact_name,
            er.contact_phone,
            er.message,
            er.location_text,
            er.status,
            er.assigned_to,
            au.full_name AS assigned_to_name,
            er.created_at,
            er.due_at,
            er.closed_at,
            CASE
                WHEN er.status <> 'closed' AND er.due_at IS NOT NULL AND er.due_at < NOW() THEN 1
                ELSE 0
            END AS is_overdue
         FROM emergency_requests er
         LEFT JOIN users au ON au.id = er.assigned_to
         WHERE ${conditions.join(' AND ')}
         ORDER BY
            FIELD(er.status, 'new', 'processing', 'contacted', 'closed'),
            is_overdue DESC,
            er.created_at DESC,
            er.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Lấy chi tiết 1 yêu cầu SOS theo ID từ `emergency_requests` kết hợp `users`.
 * @param {number|string} requestId - ID yêu cầu SOS.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Chi tiết yêu cầu SOS hoặc null.
 */
export const findRequestDetailById = async (requestId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            er.id,
            er.request_code,
            er.user_id,
            er.contact_name,
            er.contact_phone,
            er.message,
            er.location_text,
            er.status,
            er.assigned_to,
            au.full_name AS assigned_to_name,
            er.created_at,
            er.due_at,
            er.closed_at,
            CASE
                WHEN er.status <> 'closed' AND er.due_at IS NOT NULL AND er.due_at < NOW() THEN 1
                ELSE 0
            END AS is_overdue
         FROM emergency_requests er
         LEFT JOIN users au ON au.id = er.assigned_to
         WHERE er.id = ?
         LIMIT 1`,
        [requestId]
    );
    return rows[0] || null;
};

/**
 * Lấy lịch sử chuyển trạng thái của 1 yêu cầu SOS từ `emergency_status_logs` kết hợp `users`.
 * @param {number|string} requestId - ID yêu cầu SOS.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách nhật ký thay đổi trạng thái theo thứ tự thời gian tăng dần.
 */
export const listStatusLogsByRequestId = async (requestId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            esl.id,
            esl.old_status,
            esl.new_status,
            esl.changed_by,
            u.full_name AS changed_by_name,
            esl.note,
            esl.changed_at
         FROM emergency_status_logs esl
         LEFT JOIN users u ON u.id = esl.changed_by
         WHERE esl.request_id = ?
         ORDER BY esl.changed_at ASC, esl.id ASC`,
        [requestId]
    );
    return rows;
};
