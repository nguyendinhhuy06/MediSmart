import express from 'express';
import { authenToken } from '../../middlewares/authMiddleware.js';
import {
    getMyNotifications,
    markOneAsRead,
    markAllAsRead
} from './notificationController.js';

const router = express.Router();

// GET /api/notifications | Quyền: Đã đăng nhập | Mục đích: lấy danh sách thông báo và số thông báo chưa đọc của chính mình
router.get('/', authenToken, getMyNotifications);

// PATCH /api/notifications/read-all | Quyền: Đã đăng nhập | Mục đích: đánh dấu tất cả thông báo của mình là đã đọc
router.patch('/read-all', authenToken, markAllAsRead);

// PATCH /api/notifications/:id/read | Quyền: Đã đăng nhập | Mục đích: đánh dấu 1 thông báo cụ thể của mình là đã đọc
router.patch('/:id/read', authenToken, markOneAsRead);

export default router;
