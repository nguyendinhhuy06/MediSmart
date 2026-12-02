import express from 'express';
import {register, login, me, changePassword} from '../controllers/authController.js';
import {authenToken} from '../middlewares/authMiddleware.js';
const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', authenToken, me);
router.patch('/change-password', authenToken, changePassword);
export default router;