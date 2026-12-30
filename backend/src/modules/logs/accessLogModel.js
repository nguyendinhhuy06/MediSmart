import pool from '../../config/database.js';

/**
 * Ghi nhận lịch sử truy cập hồ sơ bệnh nhân / bệnh án vào bảng access_logs
 */
export const create = async (
    executor = pool,
    { userId, patientId, recordId = null, action = 'view' }
) => {
    await executor.execute(
        `INSERT INTO access_logs (user_id, patient_id, record_id, action)
         VALUES (?, ?, ?, ?)`,
        [userId, patientId, recordId, action]
    );
};

/**
 * Admin tra cứu lịch sử truy cập hồ sơ bệnh nhân / bệnh án
 */
export const listForAdmin = async (
    {
        userId = null,
        patientId = null,
        action = null,
        from = null,
        to = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (userId) {
        conditions.push('acl.user_id = ?');
        params.push(userId);
    }
    if (patientId) {
        conditions.push('acl.patient_id = ?');
        params.push(patientId);
    }
    if (action) {
        conditions.push('acl.action = ?');
        params.push(action);
    }
    if (from) {
        conditions.push('acl.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }
    if (to) {
        conditions.push('acl.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }

    // Giới hạn số bản ghi trả về trong khoảng [1, 200] để tránh quá tải truy vấn
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            acl.id,
            acl.user_id,
            u.username,
            u.full_name AS actor_name,
            r.code AS actor_role,
            acl.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            acl.record_id,
            acl.action,
            acl.created_at
         FROM access_logs acl
         JOIN users u ON u.id = acl.user_id
         JOIN roles r ON r.id = u.role_id
         JOIN patients p ON p.id = acl.patient_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY acl.created_at DESC, acl.id DESC
         LIMIT ${safeLimit}`,
        params
    );

    return rows;
};
