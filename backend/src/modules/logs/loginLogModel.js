import pool from '../../config/database.js';

/**
 * Ghi nhận một sự kiện đăng nhập (thành công, thất bại hoặc bị khóa) vào bảng login_logs
 */
export const create = async (
    executor,
    { userId, usernameAttempted, status, ipAddress, userAgent }
) => {
    await executor.execute(
        `INSERT INTO login_logs
         (user_id, username_attempted, status, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, usernameAttempted, status, ipAddress, userAgent]
    );
};

/**
 * Admin tra cứu nhật ký đăng nhập và các lần sai/khóa tài khoản
 */
export const listForAdmin = async (
    {
        userId = null,
        status = null,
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
        conditions.push('ll.user_id = ?');
        params.push(userId);
    }
    if (status) {
        conditions.push('ll.status = ?');
        params.push(status);
    }
    if (from) {
        conditions.push('ll.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }
    if (to) {
        conditions.push('ll.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }
    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(ll.username_attempted LIKE ? OR ll.ip_address LIKE ? OR u.full_name LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    // Giới hạn số bản ghi trả về trong khoảng [1, 200]
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            ll.id,
            ll.user_id,
            u.full_name,
            r.code AS user_role,
            ll.username_attempted,
            ll.status,
            ll.ip_address,
            ll.user_agent,
            ll.created_at
         FROM login_logs ll
         LEFT JOIN users u ON u.id = ll.user_id
         LEFT JOIN roles r ON r.id = u.role_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY ll.created_at DESC, ll.id DESC
         LIMIT ${safeLimit}`,
        params
    );

    return rows;
};
