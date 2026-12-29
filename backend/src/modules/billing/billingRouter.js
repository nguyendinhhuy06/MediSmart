import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listInvoices,
    listBillableRecords,
    getBillableRecordPreview,
    createInvoice,
    getInvoiceById,
    recordPayment,
    listInvoicePayments,
    createInvoiceAdjustment,
    listInvoiceAdjustments,
    createVnpayUrl,
    getVnpayStatus,
    getVietQr
} from './billingController.js';

const router = express.Router();

// Danh sách lượt khám đã hoàn tất chưa lập hóa đơn (Lễ tân / Admin)
router.get(
    '/billable-records',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    listBillableRecords
);
router.get(
    '/billable-records/:recordId/preview',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getBillableRecordPreview
);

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

// Thanh toán qua cổng VNPAY-QR (Lễ tân / Admin)
router.post(
    '/:id/vnpay/create-url',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createVnpayUrl
);
router.get(
    '/:id/vnpay/status',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getVnpayStatus
);
router.get(
    '/:id/vietqr',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getVietQr
);

export default router;
