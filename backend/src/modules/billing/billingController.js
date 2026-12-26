import * as billingServices from './billingServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    validateListInvoicesQuery,
    validateCreateInvoice,
    validateCreatePayment,
    validateCreateAdjustment
} from './billingValidators.js';

/**
 * Lấy danh sách hóa đơn theo vai trò và bộ lọc (GET /api/invoices)
 */
export const listInvoices = async (req, res, next) => {
    try {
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
