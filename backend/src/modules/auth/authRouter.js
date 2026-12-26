
import express from 'express';
import * as authController from './authController.js';
import { authenToken } from '../../middlewares/authMiddleware.js';

const router = express.Router();

// Các chức năng không yêu cầu đăng nhập
router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.post('/verify-otp', authController.verifyOTP);
router.post('/reset-password', authController.resetPassword);

// Các chức năng yêu cầu đăng nhập
router.get('/me', authenToken, authController.me);
router.post('/logout', authenToken, authController.logout);
router.patch('/change-password', authenToken, authController.changePassword);

export default router;
