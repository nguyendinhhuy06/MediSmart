import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listUsers,
    getUserDetailById,
    createUser,
    updateUser,
    updateUserStatus
} from './userController.js';

const router = express.Router();

// Toàn bộ /api/users chỉ dành cho Admin
router.use(authenToken, authorizeRoles('admin'));

router.get('/', listUsers);
router.get('/:id', getUserDetailById);
router.post('/', createUser);
router.patch('/:id/status', updateUserStatus);
router.patch('/:id', updateUser);

export default router;
