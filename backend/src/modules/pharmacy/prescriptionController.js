import * as prescriptionServices from './prescriptionServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    validateListPrescriptionsQuery,
    validateCreatePrescription,
    validateUpdatePrescription,
    validateCreateDispensing,
    validateCancelDispensing
} from './prescriptionValidators.js';

/**
 * Tra cứu danh sách đơn thuốc theo vai trò (GET /api/prescriptions)
 */
export const listPrescriptions = async (req, res, next) => {
    try {
        const parsed = validateListPrescriptionsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await prescriptionServices.listPrescriptions(parsed, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 đơn thuốc (GET /api/prescriptions/:id)
 */
export const getPrescriptionById = async (req, res, next) => {
    try {
        const prescriptionId = parsePositiveIntId(req.params.id);
        if (!prescriptionId) {
            return res.status(400).json({ success: false, message: 'Mã đơn thuốc không hợp lệ' });
        }

        const data = await prescriptionServices.getPrescriptionById(prescriptionId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bác sĩ kê đơn thuốc mới từ hồ sơ khám (POST /api/prescriptions)
 */
export const createPrescription = async (req, res, next) => {
    try {
        const errors = validateCreatePrescription(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await prescriptionServices.createPrescription(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Kê đơn thuốc thành công',
            data
        });
    } catch (error) {
        if (error.allergyWarnings) {
            return res.status(error.statusCode || 409).json({
                success: false,
                message: error.message,
                allergyWarnings: error.allergyWarnings
            });
        }
        return next(error);
    }
};

/**
 * Chỉnh sửa đơn thuốc khi đang ở trạng thái nháp draft (PATCH /api/prescriptions/:id)
 */
export const updatePrescription = async (req, res, next) => {
    try {
        const prescriptionId = parsePositiveIntId(req.params.id);
        if (!prescriptionId) {
            return res.status(400).json({ success: false, message: 'Mã đơn thuốc không hợp lệ' });
        }

        const errors = validateUpdatePrescription(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await prescriptionServices.updatePrescription(
            prescriptionId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật đơn thuốc nháp thành công',
            data
        });
    } catch (error) {
        if (error.allergyWarnings) {
            return res.status(error.statusCode || 409).json({
                success: false,
                message: error.message,
                allergyWarnings: error.allergyWarnings
            });
        }
        return next(error);
    }
};

/**
 * Phát hành đơn thuốc chính thức (POST /api/prescriptions/:id/issue)
 */
export const issuePrescription = async (req, res, next) => {
    try {
        const prescriptionId = parsePositiveIntId(req.params.id);
        if (!prescriptionId) {
            return res.status(400).json({ success: false, message: 'Mã đơn thuốc không hợp lệ' });
        }

        const data = await prescriptionServices.issuePrescription(
            prescriptionId,
            req.user,
            req.ip
        );
        return res.status(200).json({
            success: true,
            message: 'Phát hành đơn thuốc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

// =====================================================================
// CỤM D3: CONTROLLERS CHO CẤP PHÁT ĐƠN THUỐC & HỦY PHIẾU CẤP PHÁT
// =====================================================================

/**
 * Tạo phiếu cấp phát thuốc theo lô FEFO (POST /api/prescriptions/:id/dispensings)
 */
export const createDispensing = async (req, res, next) => {
    try {
        const prescriptionId = parsePositiveIntId(req.params.id);
        if (!prescriptionId) {
            return res.status(400).json({ success: false, message: 'Mã đơn thuốc không hợp lệ' });
        }

        const errors = validateCreateDispensing(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await prescriptionServices.createDispensing(
            prescriptionId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(201).json({
            success: true,
            message: 'Cấp phát thuốc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy lịch sử các lần cấp phát của 1 đơn thuốc (GET /api/prescriptions/:id/dispensings)
 */
export const listDispensingsByPrescriptionId = async (req, res, next) => {
    try {
        const prescriptionId = parsePositiveIntId(req.params.id);
        if (!prescriptionId) {
            return res.status(400).json({ success: false, message: 'Mã đơn thuốc không hợp lệ' });
        }

        const data = await prescriptionServices.listDispensingsByPrescriptionId(
            prescriptionId,
            req.user
        );
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 phiếu cấp phát thuốc gồm các lô đã xuất (GET /api/dispensings/:id)
 */
export const getDispensingById = async (req, res, next) => {
    try {
        const dispensingId = parsePositiveIntId(req.params.id);
        if (!dispensingId) {
            return res.status(400).json({ success: false, message: 'Mã phiếu cấp phát không hợp lệ' });
        }

        const data = await prescriptionServices.getDispensingById(dispensingId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Hủy phiếu cấp phát kèm lý do và tự động hoàn trả tồn kho qua bút toán đối ứng (POST /api/dispensings/:id/cancel)
 */
export const cancelDispensing = async (req, res, next) => {
    try {
        const dispensingId = parsePositiveIntId(req.params.id);
        if (!dispensingId) {
            return res.status(400).json({ success: false, message: 'Mã phiếu cấp phát không hợp lệ' });
        }

        const errors = validateCancelDispensing(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await prescriptionServices.cancelDispensing(
            dispensingId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(200).json({
            success: true,
            message: 'Đã hủy phiếu cấp phát và hoàn tồn kho',
            data
        });
    } catch (error) {
        return next(error);
    }
};
