import express from 'express';
import { authenToken } from '../../middlewares/authMiddleware.js';
import {
    getMyNotifications,
    markOneAsRead,
    markAllAsRead
} from './notificationController.js';

const router = express.Router();

// Người dùng đã đăng nhập xem danh sách thông báo của chính mình
router.get('/', authenToken, getMyNotifications);

// Đánh dấu tất cả thông báo của mình là đã đọc
router.patch('/read-all', authenToken, markAllAsRead);

// Đánh dấu 1 thông báo cụ thể của mình là đã đọc
router.patch('/:id/read', authenToken, markOneAsRead);

export default router;
