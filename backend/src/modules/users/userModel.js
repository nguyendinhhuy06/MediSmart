/**
 * Tạo tài khoản người dùng mới trong bảng users
 * @param {Object} executor - Pool hoặc connection transaction để thực thi SQL
 * @param {Object} data - Thông tin tài khoản (roleId, username, email, phone, passwordHash, fullName, isActive, mustChangePassword)
 * @returns {Promise<number>} ID bản ghi user vừa tạo
 */
export const create = async (executor, {
    roleId,
    username,
    email,
    phone,
    passwordHash,
    fullName,
    isActive = 1,
    mustChangePassword = 0
}) => {
    const [result] = await executor.execute(
        `INSERT INTO users
         (role_id, username, email, phone, password_hash, full_name, is_active, must_change_password)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            roleId,
            username,
            email,
            phone,
            passwordHash,
            fullName,
            isActive ? 1 : 0,
            mustChangePassword ? 1 : 0
        ]
    );

    return result.insertId;
};

/**
 * Tìm tài khoản để đăng nhập theo username, email hoặc số điện thoại (khóa dòng FOR UPDATE)
 * Ưu tiên khớp chính xác username/email; nếu khớp theo SĐT và có >1 tài khoản trùng SĐT thì báo ambiguous
 */
export const findForLoginByIdentifierForUpdate = async (executor, identifier) => {
    const cleanPhone = String(identifier || '').replace(/[\s.-]/g, '');
    const [users] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.password_hash,
            u.full_name,
            u.is_active,
            u.must_change_password,
            u.failed_logins,
            u.locked_until,
            u.deleted_at,
            r.code AS role
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.username = ? OR u.email = ? OR u.phone = ?
         ORDER BY (u.username = ?) DESC, (u.email = ?) DESC, (u.deleted_at IS NULL) DESC, u.id ASC
         LIMIT 2
         FOR UPDATE`,
        [identifier, identifier, cleanPhone, identifier, identifier]
    );

    if (users.length === 0) return null;

    const first = users[0];
    const exactUsernameOrEmail =
        first.username === identifier ||
        (first.email && first.email.toLowerCase() === String(identifier).toLowerCase());

    if (!exactUsernameOrEmail && users.length > 1 && !users[1].deleted_at) {
        return { ambiguousPhone: true };
    }

    return first;
};

/**
 * Reset bộ đếm đăng nhập sai và mở khóa tạm thời cho tài khoản trên bảng users
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 */
export const resetFailedLogins = async (executor, userId) => {
    await executor.execute(
        `UPDATE users
         SET failed_logins = 0,
             locked_until = NULL
         WHERE id = ?`,
        [userId]
    );
};

/**
 * Cập nhật số lần đăng nhập thất bại và thời điểm hết khóa tạm thời trên bảng users
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 * @param {number} failedLogins - Tổng số lần đăng nhập sai liên tiếp
 * @param {Date|string|null} lockedUntil - Thời điểm mở khóa (hoặc null nếu chưa khóa)
 */
export const updateFailedLogins = async (executor, userId, failedLogins, lockedUntil) => {
    await executor.execute(
        `UPDATE users
         SET failed_logins = ?,
             locked_until = ?
         WHERE id = ?`,
        [failedLogins, lockedUntil, userId]
    );
};

/**
 * Ghi nhận đăng nhập thành công: reset failed_logins, xóa locked_until và cập nhật last_login_at
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 */
export const recordSuccessfulLogin = async (executor, userId) => {
    await executor.execute(
        `UPDATE users
         SET failed_logins = 0,
             locked_until = NULL,
             last_login_at = NOW()
         WHERE id = ?`,
        [userId]
    );
};

/**
 * Lấy thông tin cơ bản của tài khoản đang hoạt động (chưa xóa mềm, is_active = 1) theo ID
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 * @returns {Promise<Object|null>} Thông tin tài khoản kèm mã vai trò hoặc null
 */
export const findActiveById = async (executor, userId) => {
    const [users] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.full_name,
            u.must_change_password,
            r.code AS role
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?
           AND u.deleted_at IS NULL
           AND u.is_active = 1
         LIMIT 1`,
        [userId]
    );

    return users[0] || null;
};

/**
 * Lấy password_hash và thông tin cơ bản của tài khoản đang hoạt động theo ID (khóa FOR UPDATE để đổi mật khẩu)
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 * @returns {Promise<Object|null>} Bản ghi chứa password_hash, username, email, full_name hoặc null
 */
export const findActivePasswordById = async (executor, userId) => {
    const [users] = await executor.execute(
        `SELECT password_hash, username, email, full_name
         FROM users
         WHERE id = ?
           AND deleted_at IS NULL
           AND is_active = 1
         LIMIT 1
         FOR UPDATE`,
        [userId]
    );

    return users[0] || null;
};

/**
 * Cập nhật mật khẩu mới cho tài khoản trên bảng users và tắt cờ must_change_password
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 * @param {string} passwordHash - Chuỗi mật khẩu đã băm bằng bcrypt
 */
export const updatePassword = async (executor, userId, passwordHash) => {
    await executor.execute(
        `UPDATE users
         SET password_hash = ?,
             must_change_password = 0
         WHERE id = ?`,
        [passwordHash, userId]
    );
};

/**
 * Tìm tài khoản đang hoạt động theo email (dùng cho luồng quên mật khẩu / OTP)
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {string} email - Địa chỉ email cần tra cứu
 * @returns {Promise<Object|null>} Thông tin user hoặc null
 */
export const findActiveByEmail = async (executor, email) => {
    const [users] = await executor.execute(
        `SELECT id, username, email, full_name
         FROM users
         WHERE email = ?
           AND deleted_at IS NULL
           AND is_active = 1
         LIMIT 1`,
        [email]
    );

    return users[0] || null;
};

/**
 * Cập nhật mật khẩu mới, đặt trạng thái bắt buộc đổi mật khẩu (nếu có) và reset khóa đăng nhập sai
 * @param {Object} executor - Pool hoặc connection transaction
 * @param {number} userId - Mã tài khoản
 * @param {string} passwordHash - Mật khẩu đã băm
 * @param {Object} [options] - Tùy chọn
 * @param {boolean} [options.mustChangePassword=false] - Có ép đổi mật khẩu ở lần đăng nhập kế tiếp không
 */
export const updatePasswordAndResetLogin = async (
    executor,
    userId,
    passwordHash,
    { mustChangePassword = false } = {}
) => {
    await executor.execute(
        `UPDATE users
         SET password_hash = ?,
             must_change_password = ?,
             failed_logins = 0,
             locked_until = NULL
         WHERE id = ?`,
        [passwordHash, mustChangePassword ? 1 : 0, userId]
    );
};

/**
 * Kiểm tra trùng username / email / phone trên bảng users (chưa xóa mềm)
 */
export const findConflictsForProvision = async (executor, { username, email = null, phone = null }) => {
    const clauses = [];
    const params = [];

    if (username) {
        clauses.push('u.username = ?');
        params.push(username);
    }
    if (email) {
        clauses.push('LOWER(u.email) = LOWER(?)');
        params.push(email);
    }
    if (phone) {
        clauses.push('u.phone = ?');
        params.push(phone);
    }
    if (clauses.length === 0) return [];

    const [rows] = await executor.execute(
        `SELECT u.id, u.username, u.email, u.phone, u.full_name, r.code AS role
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.deleted_at IS NULL
           AND (${clauses.join(' OR ')})`,
        params
    );
    return rows;
};

/**
 * Tìm tài khoản bệnh nhân đang hoạt động theo ID, username, email hoặc SĐT (khóa FOR UPDATE khi cần)
 */
export const findActivePatientUserByIdentifier = async (executor, identifier, { forUpdate = false } = {}) => {
    const raw = String(identifier ?? '').trim();
    if (!raw) return null;

    const isNumericId = /^\d+$/.test(raw) && raw.length <= 10 && !raw.startsWith('0');
    const cleanPhone = raw.replace(/[\s.-]/g, '');

    const where = isNumericId
        ? '(u.id = ? OR u.username = ? OR u.phone = ?)'
        : '(u.username = ? OR LOWER(u.email) = LOWER(?) OR u.phone = ?)';
    const params = isNumericId ? [Number(raw), raw, cleanPhone] : [raw, raw, cleanPhone];

    const [rows] = await executor.execute(
        `SELECT u.id, u.username, u.email, u.phone, u.full_name, r.code AS role
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.deleted_at IS NULL
           AND u.is_active = 1
           AND r.code = 'patient'
           AND ${where}
         ORDER BY u.id ASC
         LIMIT 2
         ${forUpdate ? 'FOR UPDATE' : ''}`,
        params
    );
    if (rows.length === 0) return null;
    if (rows.length > 1) return { ambiguous: true };
    return rows[0];
};

/**
 * Đồng bộ các trường thông tin cơ bản (full_name, email, phone) trên bảng users
 */
export const updateProfileFields = async (executor, userId, fields) => {
    const columnMap = {
        fullName: 'full_name',
        email: 'email',
        phone: 'phone'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(fields[field]);
        }
    }

    if (setClauses.length === 0) return;

    params.push(userId);
    await executor.execute(
        `UPDATE users
         SET ${setClauses.join(', ')}
         WHERE id = ?`,
        params
    );
};

/**
 * Admin lấy danh sách tài khoản (không bao gồm password_hash), hỗ trợ lọc theo role, isActive và từ khóa
 */
export const listAllForAdmin = async (
    executor,
    { role = null, isActive = null, q = null } = {}
) => {
    const conditions = ['u.deleted_at IS NULL'];
    const params = [];

    if (role) {
        conditions.push('r.code = ?');
        params.push(role);
    }

    if (isActive !== null) {
        conditions.push('u.is_active = ?');
        params.push(isActive ? 1 : 0);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(u.username LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.full_name,
            u.is_active,
            u.must_change_password,
            u.failed_logins,
            u.locked_until,
            u.last_login_at,
            u.created_at,
            u.updated_at,
            r.code AS role,
            r.name AS role_name,
            (SELECT d.id FROM doctors d WHERE d.user_id = u.id AND d.deleted_at IS NULL LIMIT 1) AS linked_doctor_id,
            (
                u.last_login_at IS NOT NULL
                OR EXISTS (SELECT 1 FROM doctors d WHERE d.user_id = u.id AND d.deleted_at IS NULL)
                OR EXISTS (SELECT 1 FROM patients p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
                OR EXISTS (SELECT 1 FROM appointments a WHERE a.created_by = u.id)
                OR EXISTS (SELECT 1 FROM audit_logs al WHERE al.user_id = u.id)
            ) AS has_activity
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY u.id DESC`,
        params
    );

    return rows;
};

/**
 * Admin lấy chi tiết 1 tài khoản theo ID (không trả password_hash)
 */
export const findDetailByIdForAdmin = async (executor, userId) => {
    const [rows] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.full_name,
            u.is_active,
            u.must_change_password,
            u.failed_logins,
            u.locked_until,
            u.last_login_at,
            u.created_at,
            u.updated_at,
            r.code AS role,
            r.name AS role_name,
            (SELECT d.id FROM doctors d WHERE d.user_id = u.id AND d.deleted_at IS NULL LIMIT 1) AS linked_doctor_id,
            (
                u.last_login_at IS NOT NULL
                OR EXISTS (SELECT 1 FROM doctors d WHERE d.user_id = u.id AND d.deleted_at IS NULL)
                OR EXISTS (SELECT 1 FROM patients p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
                OR EXISTS (SELECT 1 FROM appointments a WHERE a.created_by = u.id)
                OR EXISTS (SELECT 1 FROM audit_logs al WHERE al.user_id = u.id)
            ) AS has_activity
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?
           AND u.deleted_at IS NULL
         LIMIT 1`,
        [userId]
    );

    return rows[0] || null;
};

/**
 * Cập nhật vai trò (role_id) của tài khoản
 */
export const updateRole = async (executor, userId, roleId) => {
    await executor.execute(
        `UPDATE users SET role_id = ? WHERE id = ? AND deleted_at IS NULL`,
        [roleId, userId]
    );
};

/**
 * Khóa hoặc mở khóa tài khoản (khi mở khóa tự reset luôn failed_logins & locked_until)
 */
export const updateActiveStatus = async (executor, userId, isActive) => {
    await executor.execute(
        `UPDATE users
         SET is_active = ?,
             failed_logins = IF(? = 1, 0, failed_logins),
             locked_until = IF(? = 1, NULL, locked_until)
         WHERE id = ?
           AND deleted_at IS NULL`,
        [isActive ? 1 : 0, isActive ? 1 : 0, isActive ? 1 : 0, userId]
    );
};

/**
 * Xóa mềm tài khoản chưa phát sinh hoạt động
 */
export const softDeleteById = async (executor, userId) => {
    const [result] = await executor.execute(
        `UPDATE users
         SET deleted_at = NOW(),
             is_active = 0
         WHERE id = ?
           AND deleted_at IS NULL`,
        [userId]
    );
    return result.affectedRows > 0;
};
