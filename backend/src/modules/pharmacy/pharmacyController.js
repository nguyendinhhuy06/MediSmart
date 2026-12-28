import * as pharmacyServices from './pharmacyServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    validateCreateSupplier,
    validateUpdateSupplier,
    validateCreateActiveIngredient,
    validateListMedicinesQuery,
    validateCreateMedicine,
    validateUpdateMedicine,
    validateCreateBatch,
    validateListStockTransactionsQuery,
    validateCreateStockTransaction
} from './pharmacyValidators.js';

/**
 * Tra cứu danh sách nhà cung cấp (GET /api/suppliers)
 */
export const listSuppliers = async (req, res, next) => {
    try {
        const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : null;
        let isActive = null;
        if (req.query.isActive !== undefined && req.query.isActive !== '') {
            const raw = String(req.query.isActive).toLowerCase();
            if (!['true', 'false', '1', '0'].includes(raw)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số isActive phải là true hoặc false'
                });
            }
            isActive = raw === 'true' || raw === '1';
        }

        const data = await pharmacyServices.listSuppliers({ q, isActive });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo nhà cung cấp thuốc mới (POST /api/suppliers)
 */
export const createSupplier = async (req, res, next) => {
    try {
        const errors = validateCreateSupplier(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.createSupplier(req.body);
        return res.status(201).json({
            success: true,
            message: 'Tạo nhà cung cấp thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Cập nhật thông tin nhà cung cấp thuốc (PATCH /api/suppliers/:id)
 */
export const updateSupplier = async (req, res, next) => {
    try {
        const supplierId = parsePositiveIntId(req.params.id);
        if (!supplierId) {
            return res.status(400).json({ success: false, message: 'Mã nhà cung cấp không hợp lệ' });
        }

        const errors = validateUpdateSupplier(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.updateSupplier(supplierId, req.body);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật nhà cung cấp thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tra cứu danh mục hoạt chất (GET /api/active-ingredients)
 */
export const listActiveIngredients = async (req, res, next) => {
    try {
        const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : null;
        const data = await pharmacyServices.listActiveIngredients({ q });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Thêm mới hoạt chất vào danh mục (POST /api/active-ingredients)
 */
export const createActiveIngredient = async (req, res, next) => {
    try {
        const errors = validateCreateActiveIngredient(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.createActiveIngredient(req.body);
        return res.status(201).json({
            success: true,
            message: 'Thêm hoạt chất thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tra cứu danh mục thuốc kèm tổng tồn khả dụng (GET /api/medicines)
 */
export const listMedicines = async (req, res, next) => {
    try {
        const parsed = validateListMedicinesQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await pharmacyServices.listMedicines(parsed);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy danh sách thuốc tồn thấp <= ngưỡng min_stock (GET /api/medicines/low-stock)
 */
export const listLowStockMedicines = async (req, res, next) => {
    try {
        const data = await pharmacyServices.listLowStockMedicines();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 thuốc gồm đơn vị tính, hoạt chất, lịch sử giá và lô tồn (GET /api/medicines/:id)
 */
export const getMedicineById = async (req, res, next) => {
    try {
        const medicineId = parsePositiveIntId(req.params.id);
        if (!medicineId) {
            return res.status(400).json({ success: false, message: 'Mã thuốc không hợp lệ' });
        }

        const data = await pharmacyServices.getMedicineById(medicineId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo thuốc mới kèm đơn vị tính & hoạt chất (POST /api/medicines)
 */
export const createMedicine = async (req, res, next) => {
    try {
        const errors = validateCreateMedicine(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.createMedicine(req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Tạo thuốc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Cập nhật thông tin thuốc & ghi lịch sử giá nếu đổi salePrice (PATCH /api/medicines/:id)
 */
export const updateMedicine = async (req, res, next) => {
    try {
        const medicineId = parsePositiveIntId(req.params.id);
        if (!medicineId) {
            return res.status(400).json({ success: false, message: 'Mã thuốc không hợp lệ' });
        }

        const errors = validateUpdateMedicine(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.updateMedicine(medicineId, req.body, req.user, req.ip);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật thuốc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

// =====================================================================
// CỤM D2: CONTROLLERS CHO LÔ THUỐC & SỔ KHO
// =====================================================================

const ALLOWED_BATCH_STATUSES = [
    'expired',
    'expiring_30',
    'expiring_60',
    'low_stock',
    'out_of_stock',
    'active'
];

/**
 * Lấy danh sách toàn bộ lô thuốc toàn kho theo thứ tự FEFO (GET /api/medicine-batches)
 */
export const listAllMedicineBatches = async (req, res, next) => {
    try {
        const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : null;

        let medicineId = null;
        if (req.query.medicineId !== undefined && req.query.medicineId !== '') {
            medicineId = parsePositiveIntId(req.query.medicineId);
            if (!medicineId) {
                return res.status(400).json({ success: false, message: 'Tham số medicineId không hợp lệ' });
            }
        }

        let supplierId = null;
        if (req.query.supplierId !== undefined && req.query.supplierId !== '') {
            supplierId = parsePositiveIntId(req.query.supplierId);
            if (!supplierId) {
                return res.status(400).json({ success: false, message: 'Tham số supplierId không hợp lệ' });
            }
        }

        let status = null;
        if (req.query.status !== undefined && req.query.status !== '') {
            const rawStatus = String(req.query.status).trim().toLowerCase();
            if (!ALLOWED_BATCH_STATUSES.includes(rawStatus)) {
                return res.status(400).json({ success: false, message: 'Tham số status không hợp lệ' });
            }
            status = rawStatus;
        }

        const result = await pharmacyServices.listAllBatches({ q, medicineId, supplierId, status });
        return res.status(200).json({
            success: true,
            data: result.data,
            summary: result.summary
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy danh sách lô thuốc của 1 thuốc (GET /api/medicines/:id/batches)
 */
export const listMedicineBatches = async (req, res, next) => {
    try {
        const medicineId = parsePositiveIntId(req.params.id);
        if (!medicineId) {
            return res.status(400).json({ success: false, message: 'Mã thuốc không hợp lệ' });
        }

        const onlyInStock = ['true', '1'].includes(String(req.query.onlyInStock || '').toLowerCase());
        const data = await pharmacyServices.listMedicineBatches(medicineId, { onlyInStock });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhập lô thuốc mới và tự động ghi giao dịch nhập vào sổ kho (POST /api/medicine-batches)
 */
export const createMedicineBatch = async (req, res, next) => {
    try {
        const errors = validateCreateBatch(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.createMedicineBatch(req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Nhập lô thuốc vào kho thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tra cứu sổ kho theo thuốc, lô, loại giao dịch và khoảng thời gian (GET /api/stock-transactions)
 */
export const listStockTransactions = async (req, res, next) => {
    try {
        const parsed = validateListStockTransactionsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await pharmacyServices.listStockTransactions(parsed);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Ghi nhận giao dịch kho thủ công: nhập bổ sung / kiểm kê điều chỉnh / hủy lô (POST /api/stock-transactions)
 */
export const createStockTransaction = async (req, res, next) => {
    try {
        const errors = validateCreateStockTransaction(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await pharmacyServices.createStockTransaction(req.body, req.user, req.ip);
        return res.status(201).json({
            success: true,
            message: 'Ghi nhận giao dịch kho thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
