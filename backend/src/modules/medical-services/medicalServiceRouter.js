import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listServices,
    getServiceById,
    createService,
    updateService,
    deleteService
} from './medicalServiceController.js';

const router = express.Router();

// Public: xem bảng giá dịch vụ và chi tiết dịch vụ
// GET /api/services | Quyền: Public | Mục đích: lấy danh sách dịch vụ y tế theo bộ lọc category, includeInactive, q
router.get('/', listServices);
// GET /api/services/:id | Quyền: Public | Mục đích: xem chi tiết dịch vụ kèm lịch sử thay đổi giá
router.get('/:id', getServiceById);

// Chỉ Admin: thêm, sửa bảng giá, xóa mềm dịch vụ
// POST /api/services | Quyền: admin | Mục đích: tạo mới dịch vụ và ghi lịch sử giá khởi tạo
router.post('/', authenToken, authorizeRoles('admin'), createService);
// PATCH /api/services/:id | Quyền: admin | Mục đích: cập nhật thông tin dịch vụ / điều chỉnh bảng giá
router.patch('/:id', authenToken, authorizeRoles('admin'), updateService);
// DELETE /api/services/:id | Quyền: admin | Mục đích: xóa mềm dịch vụ y tế
router.delete('/:id', authenToken, authorizeRoles('admin'), deleteService);

export default router;
