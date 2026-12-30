import * as notificationModel from './notificationModel.js';

/**
 * Tạo đối tượng lỗi HTTP kèm statusCode để errorMiddleware trả về đúng mã trạng thái.
 */
const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

/**
 * Lấy danh sách thông báo và số lượng chưa đọc của người dùng đang đăng nhập
 */
export const getMyNotifications = async (userId, { unreadOnly = false, limit = 50 } = {}) => {
    const [rows, unreadCount] = await Promise.all([
        notificationModel.listByUserId(userId, { unreadOnly, limit }),
        notificationModel.countUnreadByUserId(userId)
    ]);

    return {
        unreadCount,
        items: rows.map((row) => ({
            id: row.id,
            channel: row.channel,
            type: row.type,
            title: row.title,
            body: row.body,
            isRead: Boolean(row.is_read),
            deliveryStatus: row.delivery_status,
            createdAt: row.created_at
        }))
    };
};

/**
 * Đánh dấu 1 thông báo của mình là đã đọc và trả về số lượng chưa đọc còn lại
 */
export const markOneAsRead = async (userId, notificationId) => {
    const notif = await notificationModel.findByIdAndUserId(notificationId, userId);
    if (!notif) {
        throw createHttpError('Không tìm thấy thông báo', 404);
    }

    // Chỉ cập nhật DB nếu thông báo hiện tại chưa được đánh dấu đã đọc
    if (!notif.is_read) {
        await notificationModel.markOneAsRead(notificationId, userId);
    }

    const unreadCount = await notificationModel.countUnreadByUserId(userId);
    return { id: notificationId, isRead: true, unreadCount };
};

/**
 * Đánh dấu toàn bộ thông báo của mình là đã đọc
 */
export const markAllAsRead = async (userId) => {
    const updatedCount = await notificationModel.markAllAsRead(userId);
    return { updatedCount, unreadCount: 0 };
};
