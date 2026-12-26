import express from 'express';
import { getClinicSettings, updateClinicSettings } from './clinicSettingController.js';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';

const router = express.Router();

// Public: trả thông tin phòng khám (tên, hotline, giờ trực SOS, chính sách hủy)
router.get('/', getClinicSettings);

// Chỉ admin: cập nhật cấu hình phòng khám
router.patch('/', authenToken, authorizeRoles('admin'), updateClinicSettings);

export default router;
