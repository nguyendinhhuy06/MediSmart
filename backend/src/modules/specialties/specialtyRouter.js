import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listSpecialties,
    getSpecialtyById,
    createSpecialty,
    updateSpecialty
} from './specialtyController.js';

const router = express.Router();

// Public: xem danh sách chuyên khoa và chi tiết chuyên khoa
router.get('/', listSpecialties);
router.get('/:id', getSpecialtyById);

// Chỉ admin: thêm hoặc sửa/bật tắt chuyên khoa
router.post('/', authenToken, authorizeRoles('admin'), createSpecialty);
router.patch('/:id', authenToken, authorizeRoles('admin'), updateSpecialty);

export default router;
