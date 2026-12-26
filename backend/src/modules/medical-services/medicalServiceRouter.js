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
router.get('/', listServices);
router.get('/:id', getServiceById);

// Chỉ Admin: thêm, sửa bảng giá, xóa mềm dịch vụ
router.post('/', authenToken, authorizeRoles('admin'), createService);
router.patch('/:id', authenToken, authorizeRoles('admin'), updateService);
router.delete('/:id', authenToken, authorizeRoles('admin'), deleteService);

export default router;
