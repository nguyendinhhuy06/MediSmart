export const create = async (executor, {
    roleId,
    username,
    email,
    phone,
    passwordHash,
    fullName,
    isActive = 1
}) => {
    const [result] = await executor.execute(
        `INSERT INTO users
         (role_id, username, email, phone, password_hash, full_name, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [roleId, username, email, phone, passwordHash, fullName, isActive ? 1 : 0]
    );

    return result.insertId;
};

export const findForLoginByIdentifierForUpdate = async (executor, identifier) => {
    const [users] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.password_hash,
            u.full_name,
            u.is_active,
            u.failed_logins,
            u.locked_until,
            u.deleted_at,
            r.code AS role
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.username = ? OR u.email = ?
         LIMIT 1
         FOR UPDATE`,
        [identifier, identifier]
    );

    return users[0] || null;
};

export const resetFailedLogins = async (executor, userId) => {
    await executor.execute(
        `UPDATE users
         SET failed_logins = 0,
             locked_until = NULL
         WHERE id = ?`,
        [userId]
    );
};

export const updateFailedLogins = async (executor, userId, failedLogins, lockedUntil) => {
    await executor.execute(
        `UPDATE users
         SET failed_logins = ?,
             locked_until = ?
         WHERE id = ?`,
        [failedLogins, lockedUntil, userId]
    );
};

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

export const findActiveById = async (executor, userId) => {
    const [users] = await executor.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.full_name,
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

export const updatePassword = async (executor, userId, passwordHash) => {
    await executor.execute(
        `UPDATE users
         SET password_hash = ?
         WHERE id = ?`,
        [passwordHash, userId]
    );
};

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

export const updatePasswordAndResetLogin = async (executor, userId, passwordHash) => {
    await executor.execute(
        `UPDATE users
         SET password_hash = ?,
             failed_logins = 0,
             locked_until = NULL
         WHERE id = ?`,
        [passwordHash, userId]
    );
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
            u.failed_logins,
            u.locked_until,
            u.last_login_at,
            u.created_at,
            u.updated_at,
            r.code AS role,
            r.name AS role_name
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
            u.failed_logins,
            u.locked_until,
            u.last_login_at,
            u.created_at,
            u.updated_at,
            r.code AS role,
            r.name AS role_name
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
