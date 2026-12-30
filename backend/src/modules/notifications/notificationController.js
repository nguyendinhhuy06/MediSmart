/**
 * Controller xử lý các request HTTP cho module Thông báo (notifications).
 */
import * as notificationServices from './notificationServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';

/**
 * Lấy danh sách thông báo của tài khoản đang đăng nhập (GET /api/notifications)
 * Query hỗ trợ: ?unreadOnly=true&limit=50
 */
export const getMyNotifications = async (req, res, next) => {
    try {
        // Đọc tùy chọn chỉ lấy thông báo chưa đọc và giới hạn số lượng trả về
        const unreadOnly = req.query.unreadOnly === 'true' || req.query.unreadOnly === '1';

        let limit = 50;
        if (req.query.limit !== undefined && req.query.limit !== '') {
            const parsed = Number(req.query.limit);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số limit phải là số nguyên từ 1 đến 100'
                });
            }
            limit = parsed;
        }

        const data = await notificationServices.getMyNotifications(req.user.id, {
            unreadOnly,
            limit
        });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Đánh dấu 1 thông báo là đã đọc (PATCH /api/notifications/:id/read)
 */
export const markOneAsRead = async (req, res, next) => {
    try {
        const notificationId = parsePositiveIntId(req.params.id);
        if (!notificationId) {
            return res.status(400).json({
                success: false,
                message: 'Mã thông báo không hợp lệ'
            });
        }

        const data = await notificationServices.markOneAsRead(req.user.id, notificationId);
        return res.status(200).json({
            success: true,
            message: 'Đã đánh dấu thông báo là đã đọc',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Đánh dấu tất cả thông báo là đã đọc (PATCH /api/notifications/read-all)
 */
export const markAllAsRead = async (req, res, next) => {
    try {
        const data = await notificationServices.markAllAsRead(req.user.id);
        return res.status(200).json({
            success: true,
            message: 'Đã đánh dấu tất cả thông báo là đã đọc',
            data
        });
    } catch (error) {
        return next(error);
    }
};
