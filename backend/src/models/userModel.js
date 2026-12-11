export const create = async (executor, {
    roleId,
    username,
    email,
    phone,
    passwordHash,
    fullName
}) => {
    const [result] = await executor.execute(
        `INSERT INTO users
         (role_id, username, email, phone, password_hash, full_name)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [roleId, username, email, phone, passwordHash, fullName]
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
