import * as billingServices from './billingServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import { extractClientIp } from './vnpayHelper.js';
import {
    validateListInvoicesQuery,
    validateCreateInvoice,
    validateCreatePayment,
    validateCreateAdjustment
} from './billingValidators.js';

/**
 * Lấy danh sách hóa đơn theo vai trò và bộ lọc (GET /api/invoices)
 * Bệnh nhân chỉ xem được hóa đơn của mình và người thân; nhân viên xem theo bộ lọc.
 */
export const listInvoices = async (req, res, next) => {
    try {
        // Kiểm tra và chuẩn hóa các tham số lọc từ query string
        const parsed = validateListInvoicesQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await billingServices.listInvoices(parsed, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy danh sách lượt khám đã hoàn tất chưa lập hóa đơn (GET /api/invoices/billable-records)
 */
export const listBillableRecords = async (req, res, next) => {
    try {
        const patientId = req.query.patientId ? parsePositiveIntId(req.query.patientId) : null;
        if (req.query.patientId && !patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const data = await billingServices.listBillableRecords({ patientId });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem trước dịch vụ & thuốc thực cấp sẽ tự động gom vào hóa đơn (GET /api/invoices/billable-records/:recordId/preview)
 */
export const getBillableRecordPreview = async (req, res, next) => {
    try {
        const recordId = parsePositiveIntId(req.params.recordId);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }
        const data = await billingServices.getBillableRecordPreview(recordId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lập hóa đơn mới từ dịch vụ/thuốc hoặc hồ sơ khám (POST /api/invoices)
 */
export const createInvoice = async (req, res, next) => {
    try {
        const errors = validateCreateInvoice(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await billingServices.createInvoice(req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Lập hóa đơn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết hóa đơn kèm danh sách dòng hàng, thanh toán và điều chỉnh (GET /api/invoices/:id)
 */
export const getInvoiceById = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }

        const data = await billingServices.getInvoiceById(invoiceId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Ghi nhận thanh toán tiền mặt hoặc chuyển khoản cho hóa đơn (POST /api/invoices/:id/payments)
 */
export const recordPayment = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }

        const errors = validateCreatePayment(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await billingServices.recordPayment(invoiceId, req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Ghi nhận thanh toán thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy lịch sử thanh toán của một hóa đơn (GET /api/invoices/:id/payments)
 */
export const listInvoicePayments = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }

        const data = await billingServices.listInvoicePayments(invoiceId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Hủy, hoàn tiền, giảm giá bổ sung hoặc điều chỉnh hóa đơn kèm lý do (POST /api/invoices/:id/adjustments)
 */
export const createInvoiceAdjustment = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }

        const errors = validateCreateAdjustment(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await billingServices.createInvoiceAdjustment(
            invoiceId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(201).json({
            success: true,
            message: 'Ghi nhận điều chỉnh hóa đơn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy lịch sử điều chỉnh của một hóa đơn (GET /api/invoices/:id/adjustments)
 */
export const listInvoiceAdjustments = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }

        const data = await billingServices.listInvoiceAdjustments(invoiceId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo hoặc mở lại link thanh toán VNPAY-QR (POST /api/invoices/:id/vnpay/create-url)
 * Trích xuất IP thực của client để gửi sang cổng VNPay theo yêu cầu chữ ký.
 */
export const createVnpayUrl = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }
        // Lấy IPv4 của client (ưu tiên X-Forwarded-For nếu chạy qua proxy/tunnel)
        const ipAddr = extractClientIp(req);
        const data = await billingServices.createVnpayPaymentUrl(invoiceId, req.user, {
            ipAddr,
            ipAddress: req.ip
        });
        // Trả mã 200 nếu tái sử dụng link cũ còn hạn, 201 nếu tạo giao dịch mới
        return res.status(data.reused ? 200 : 201).json({
            success: true,
            message: data.reused
                ? 'Đang có giao dịch VNPAY-QR chờ thanh toán, mở lại liên kết cũ'
                : 'Đã tạo liên kết thanh toán VNPAY-QR',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Kiểm tra trạng thái giao dịch VNPAY-QR của hóa đơn (GET /api/invoices/:id/vnpay/status)
 */
export const getVnpayStatus = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }
        const txnRef = typeof req.query.txnRef === 'string' && req.query.txnRef.trim() ? req.query.txnRef.trim() : null;
        const data = await billingServices.getVnpayStatusForInvoice(invoiceId, txnRef);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy thông tin + link ảnh VietQR cho hóa đơn (GET /api/invoices/:id/vietqr)
 */
export const getVietQr = async (req, res, next) => {
    try {
        const invoiceId = parsePositiveIntId(req.params.id);
        if (!invoiceId) {
            return res.status(400).json({ success: false, message: 'Mã hóa đơn không hợp lệ' });
        }
        const data = await billingServices.getVietQrForInvoice(invoiceId, req.query.amount);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * IPN callback từ VNPay (GET /api/payments/vnpay/ipn)
 */
export const vnpayIpn = async (req, res) => {
    const result = await billingServices.handleVnpayIpn(req.query);
    return res.status(200).json(result);
};

/**
 * Return URL từ VNPay (GET /api/payments/vnpay/return) - chỉ hiển thị, không ghi tiền.
 * Tiền thanh toán chỉ được ghi nhận qua IPN server-to-server để chống giả mạo.
 */
export const vnpayReturn = async (req, res) => {
    const info = await billingServices.handleVnpayReturn(req.query);
    // Đóng gói kết quả kiểm tra chữ ký và mã phản hồi về trang hóa đơn lễ tân
    const qs = new URLSearchParams({
        vnpay_return: '1',
        validSig: info.validSig ? '1' : '0',
        txnRef: info.txnRef || '',
        rspCode: info.responseCode || ''
    }).toString();
    return res.redirect(`/pages/reception/invoices.html?${qs}`);
};
