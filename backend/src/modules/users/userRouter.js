import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listUsers,
    getUserDetailById,
    createUser,
    updateUser,
    updateUserStatus,
    resetUserPassword,
    deleteUser
} from './userController.js';

const router = express.Router();

// Toàn bộ /api/users chỉ dành cho Admin
router.use(authenToken, authorizeRoles('admin'));

router.get('/', listUsers);
router.get('/:id', getUserDetailById);
router.post('/', createUser);
router.post('/:id/reset-password', resetUserPassword);
router.patch('/:id/status', updateUserStatus);
router.patch('/:id', updateUser);
router.delete('/:id', deleteUser);

export default router;
