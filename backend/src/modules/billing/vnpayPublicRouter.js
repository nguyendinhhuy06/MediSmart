import express from 'express';
import { vnpayIpn, vnpayReturn } from './billingController.js';

const router = express.Router();

// =====================================================================
// NHÓM ROUTE CÔNG KHAI CALLBACK VNPAY (Không yêu cầu JWT; xác thực bằng chữ ký HMAC-SHA512)
// =====================================================================
// GET /api/payments/vnpay/ipn - Webhook Server-to-Server từ VNPay dùng để ghi nhận thanh toán thực tế
router.get('/ipn', vnpayIpn);
// GET /api/payments/vnpay/return - URL trình duyệt người dùng quay về sau khi thao tác trên cổng VNPay
router.get('/return', vnpayReturn);

export default router;
