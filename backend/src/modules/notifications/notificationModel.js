import pool from '../../config/database.js';

/**
 * Tạo mới 1 thông báo đẩy vào bảng notifications cho người dùng.
 * Bảng tác động: notifications.
 */
export const create = async (
    executor = pool,
    { userId, channel = 'web', type, title, body = null, deliveryStatus = 'sent' }
) => {
    if (!userId) return null;
    const [result] = await executor.execute(
        `INSERT INTO notifications
         (user_id, channel, type, title, body, is_read, delivery_status)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [userId, channel, type, title, body, deliveryStatus]
    );
    return result.insertId;
};

/**
 * Lấy danh sách thông báo của người dùng theo user_id (mới nhất xếp trước).
 * Bảng tác động: notifications.
 */
export const listByUserId = async (
    userId,
    { unreadOnly = false, limit = 50 } = {},
    executor = pool
) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const unreadClause = unreadOnly ? 'AND is_read = 0' : '';

    // MySQL prepared statement trên một số phiên bản không nhận placeholder cho LIMIT nên ép số nguyên an toàn
    const [rows] = await executor.execute(
        `SELECT
            id,
            channel,
            type,
            title,
            body,
            is_read,
            delivery_status,
            created_at
         FROM notifications
         WHERE user_id = ?
           ${unreadClause}
         ORDER BY created_at DESC, id DESC
         LIMIT ${safeLimit}`,
        [userId]
    );
    return rows;
};

/**
 * Đếm tổng số thông báo chưa đọc của người dùng.
 * Bảng tác động: notifications.
 */
export const countUnreadByUserId = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT COUNT(*) AS unread_count
         FROM notifications
         WHERE user_id = ?
           AND is_read = 0`,
        [userId]
    );
    return Number(rows[0]?.unread_count || 0);
};

/**
 * Kiểm tra thông báo có tồn tại và thuộc về đúng người dùng hay không.
 * Bảng tác động: notifications.
 */
export const findByIdAndUserId = async (notificationId, userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, is_read
         FROM notifications
         WHERE id = ?
           AND user_id = ?
         LIMIT 1`,
        [notificationId, userId]
    );
    return rows[0] || null;
};

/**
 * Đánh dấu 1 thông báo của người dùng là đã đọc.
 * Bảng tác động: notifications.
 */
export const markOneAsRead = async (notificationId, userId, executor = pool) => {
    await executor.execute(
        `UPDATE notifications
         SET is_read = 1
         WHERE id = ?
           AND user_id = ?
           AND is_read = 0`,
        [notificationId, userId]
    );
};

/**
 * Đánh dấu toàn bộ thông báo chưa đọc của người dùng thành đã đọc.
 * Bảng tác động: notifications.
 */
export const markAllAsRead = async (userId, executor = pool) => {
    const [result] = await executor.execute(
        `UPDATE notifications
         SET is_read = 1
         WHERE user_id = ?
           AND is_read = 0`,
        [userId]
    );
    return result.affectedRows;
};
