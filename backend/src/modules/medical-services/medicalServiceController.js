/**
 * Controller xử lý các request HTTP cho module Dịch vụ y tế & Bảng giá (medical-services).
 */
import * as serviceServices from './medicalServiceServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    SERVICE_CATEGORIES,
    validateCreateService,
    validateUpdateService
} from './medicalServiceValidators.js';

/**
 * Xem danh sách dịch vụ (GET /api/services)
 * Query hỗ trợ: ?category=lab&includeInactive=true&q=xét nghiệm
 */
export const listServices = async (req, res, next) => {
    try {
        // Kiểm tra bộ lọc nhóm dịch vụ (consultation, lab, procedure, other)
        let category = null;
        if (req.query.category !== undefined && req.query.category !== '') {
            const rawCat = String(req.query.category).trim().toLowerCase();
            if (!SERVICE_CATEGORIES.includes(rawCat)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số category không hợp lệ'
                });
            }
            category = rawCat;
        }

        // Cho phép lọc kèm dịch vụ ngừng hoạt động và tìm theo từ khóa tên/mã
        const includeInactive =
            req.query.includeInactive === 'true' || req.query.includeInactive === '1';
        const q =
            typeof req.query.q === 'string' && req.query.q.trim()
                ? req.query.q.trim()
                : null;

        const data = await serviceServices.listServices({ category, includeInactive, q });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết dịch vụ và lịch sử đổi giá (GET /api/services/:id)
 */
export const getServiceById = async (req, res, next) => {
    try {
        const serviceId = parsePositiveIntId(req.params.id);
        if (!serviceId) {
            return res.status(400).json({ success: false, message: 'Mã dịch vụ không hợp lệ' });
        }

        const data = await serviceServices.getServiceById(serviceId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin thêm dịch vụ mới (POST /api/services)
 */
export const createService = async (req, res, next) => {
    try {
        // Kiểm tra dữ liệu tạo mới dịch vụ và thông tin BHYT
        const errors = validateCreateService(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await serviceServices.createService(req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(201).json({
            success: true,
            message: 'Tạo dịch vụ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật dịch vụ / bảng giá (PATCH /api/services/:id)
 */
export const updateService = async (req, res, next) => {
    try {
        // Kiểm tra ID dịch vụ và payload cập nhật thông tin / bảng giá
        const serviceId = parsePositiveIntId(req.params.id);
        if (!serviceId) {
            return res.status(400).json({ success: false, message: 'Mã dịch vụ không hợp lệ' });
        }

        const errors = validateUpdateService(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await serviceServices.updateService(serviceId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Cập nhật dịch vụ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xóa mềm dịch vụ (DELETE /api/services/:id)
 */
export const deleteService = async (req, res, next) => {
    try {
        const serviceId = parsePositiveIntId(req.params.id);
        if (!serviceId) {
            return res.status(400).json({ success: false, message: 'Mã dịch vụ không hợp lệ' });
        }

        await serviceServices.deleteService(serviceId, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Đã xóa dịch vụ'
        });
    } catch (error) {
        return next(error);
    }
};
