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

// =====================================================================
// NHÓM ROUTE LƯỢT KHÁM CHỜ LẬP HÓA ĐƠN (Quyền: receptionist, admin)
// =====================================================================
// GET /api/invoices/billable-records - Lấy danh sách lượt khám đã hoàn tất chưa có hóa đơn
router.get(
    '/billable-records',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    listBillableRecords
);
// GET /api/invoices/billable-records/:recordId/preview - Xem trước dịch vụ & thuốc thực cấp sẽ gom vào hóa đơn
router.get(
    '/billable-records/:recordId/preview',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getBillableRecordPreview
);

// =====================================================================
// NHÓM ROUTE QUẢN LÝ HÓA ĐƠN (Xem & Lập hóa đơn)
// =====================================================================
// GET /api/invoices - Tra cứu danh sách hóa đơn (Quyền: patient [của mình/người thân], receptionist, pharmacist, admin)
router.get(
    '/',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoices
);
// POST /api/invoices - Lập hóa đơn mới (Quyền: receptionist, admin)
router.post(
    '/',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createInvoice
);
// GET /api/invoices/:id - Xem chi tiết hóa đơn (Quyền: patient [của mình/người thân], receptionist, pharmacist, admin)
router.get(
    '/:id',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    getInvoiceById
);

// =====================================================================
// NHÓM ROUTE THANH TOÁN HÓA ĐƠN (Thu tiền mặt / chuyển khoản)
// =====================================================================
// GET /api/invoices/:id/payments - Xem lịch sử thanh toán của hóa đơn (Quyền: patient, receptionist, pharmacist, admin)
router.get(
    '/:id/payments',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoicePayments
);
// POST /api/invoices/:id/payments - Ghi nhận thanh toán cho hóa đơn (Quyền: receptionist, admin)
router.post(
    '/:id/payments',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    recordPayment
);

// =====================================================================
// NHÓM ROUTE ĐIỀU CHỈNH HÓA ĐƠN (Hủy, hoàn tiền, giảm giá, đối soát — không xóa hóa đơn)
// =====================================================================
// GET /api/invoices/:id/adjustments - Xem lịch sử điều chỉnh hóa đơn (Quyền: patient, receptionist, pharmacist, admin)
router.get(
    '/:id/adjustments',
    authenToken,
    authorizeRoles('patient', 'receptionist', 'pharmacist', 'admin'),
    listInvoiceAdjustments
);
// POST /api/invoices/:id/adjustments - Tạo bản ghi điều chỉnh hóa đơn (Quyền: receptionist, admin)
router.post(
    '/:id/adjustments',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createInvoiceAdjustment
);

// =====================================================================
// NHÓM ROUTE THANH TOÁN TRỰC TUYẾN VNPAY-QR & VIETQR (Quyền: receptionist, admin)
// =====================================================================
// POST /api/invoices/:id/vnpay/create-url - Tạo hoặc mở lại liên kết thanh toán VNPAY-QR
router.post(
    '/:id/vnpay/create-url',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    createVnpayUrl
);
// GET /api/invoices/:id/vnpay/status - Kiểm tra trạng thái giao dịch VNPAY-QR của hóa đơn
router.get(
    '/:id/vnpay/status',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getVnpayStatus
);
// GET /api/invoices/:id/vietqr - Lấy thông tin chuyển khoản và ảnh QR VietQR Quick Link
router.get(
    '/:id/vietqr',
    authenToken,
    authorizeRoles('receptionist', 'admin'),
    getVietQr
);

export default router;
