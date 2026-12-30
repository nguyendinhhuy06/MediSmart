import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listSpecialties,
    getSpecialtyById,
    createSpecialty,
    updateSpecialty
} from './specialtyController.js';

const router = express.Router();

// Nhóm route công khai (Public): không yêu cầu đăng nhập
// GET /api/specialties - Lấy danh sách chuyên khoa (hỗ trợ ?includeInactive=true)
// GET /api/specialties/:id - Xem chi tiết một chuyên khoa
router.get('/', listSpecialties);
router.get('/:id', getSpecialtyById);

// Nhóm route quản trị (Chỉ Admin): yêu cầu JWT hợp lệ và vai trò 'admin'
// POST /api/specialties - Tạo chuyên khoa mới
// PATCH /api/specialties/:id - Cập nhật thông tin hoặc bật/tắt trạng thái chuyên khoa
router.post('/', authenToken, authorizeRoles('admin'), createSpecialty);
router.patch('/:id', authenToken, authorizeRoles('admin'), updateSpecialty);

export default router;
