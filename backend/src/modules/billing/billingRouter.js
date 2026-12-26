import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listInvoices,
    createInvoice,
    getInvoiceById,
    recordPayment,
    listInvoicePayments,
    createInvoiceAdjustment,
    listInvoiceAdjustments
} from './billingController.js';

const router = express.Router();

// Xem danh sách & chi tiết hóa đơn (bệnh nhân chỉ xem của mình + người thân)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoices
);
router.post(
    '/',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createInvoice
);
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    getInvoiceById
);

// Thanh toán hóa đơn (thu tiền mặt / chuyển khoản)
router.get(
    '/:id/payments',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoicePayments
);
router.post(
    '/:id/payments',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    recordPayment
);

// Điều chỉnh hóa đơn (hủy, hoàn tiền, giảm giá, đối soát — không xóa hóa đơn)
router.get(
    '/:id/adjustments',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoiceAdjustments
);
router.post(
    '/:id/adjustments',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createInvoiceAdjustment
);

export default router;
