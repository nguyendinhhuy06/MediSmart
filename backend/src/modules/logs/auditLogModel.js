import pool from '../../config/database.js';

/**
 * Ghi nhật ký thao tác hệ thống vào bảng audit_logs (không lưu mật khẩu/token)
 */
export const create = async (executor = pool, {
    userId = null,
    action,
    entityType = null,
    entityId = null,
    detail = null,
    ipAddress = null
}) => {
    // Chuyển chi tiết thao tác sang chuỗi JSON để lưu cột detail_json (hoặc NULL nếu không có)
    const detailJson = detail ? JSON.stringify(detail) : null;
    await executor.execute(
        `INSERT INTO audit_logs
         (user_id, action, entity_type, entity_id, detail_json, ip_address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, action, entityType, entityId, detailJson, ipAddress]
    );
};

/**
 * Admin tra cứu nhật ký thao tác hệ thống
 */
export const listForAdmin = async (
    {
        userId = null,
        action = null,
        entityType = null,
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
        conditions.push('al.user_id = ?');
        params.push(userId);
    }
    if (action) {
        conditions.push('al.action = ?');
        params.push(action);
    }
    if (entityType) {
        conditions.push('al.entity_type = ?');
        params.push(entityType);
    }
    if (from) {
        conditions.push('al.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }
    if (to) {
        conditions.push('al.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }
    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(al.action LIKE ? OR al.entity_type LIKE ? OR u.username LIKE ? OR u.full_name LIKE ?)');
        params.push(keyword, keyword, keyword, keyword);
    }

    // Giới hạn số bản ghi trả về trong khoảng [1, 200]
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            al.id,
            al.user_id,
            u.username,
            u.full_name,
            r.code AS user_role,
            al.action,
            al.entity_type,
            al.entity_id,
            al.detail_json,
            al.ip_address,
            al.created_at
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         LEFT JOIN roles r ON r.id = u.role_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT ${safeLimit}`,
        params
    );

    return rows;
};
