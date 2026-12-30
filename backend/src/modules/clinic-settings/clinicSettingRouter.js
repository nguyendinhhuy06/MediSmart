import express from 'express';
import { getClinicSettings, updateClinicSettings } from './clinicSettingController.js';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';

const router = express.Router();

// GET /api/clinic-settings (Public): Trả thông tin cấu hình phòng khám (tên, hotline, giờ trực SOS, chính sách hủy, BHYT)
router.get('/', getClinicSettings);

// PATCH /api/clinic-settings (Admin): Cập nhật một phần cấu hình phòng khám trong clinic_settings
router.patch('/', authenToken, authorizeRoles('admin'), updateClinicSettings);

export default router;
