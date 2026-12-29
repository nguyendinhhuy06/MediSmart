import express from 'express';
import { vnpayIpn, vnpayReturn } from './billingController.js';

const router = express.Router();

// VNPay Server-to-Server IPN & Browser Return URL (xác thực bằng HMAC-SHA512)
router.get('/ipn', vnpayIpn);
router.get('/return', vnpayReturn);

export default router;
