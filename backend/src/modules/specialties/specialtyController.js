import * as specialtyServices from './specialtyServices.js';
import {
    validateCreateSpecialty,
    validateUpdateSpecialty
} from './specialtyValidators.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';

/**
 * Lấy danh sách chuyên khoa (GET /api/specialties)
 * Hỗ trợ ?includeInactive=true để lấy cả chuyên khoa đang tạm ngừng
 */
export const listSpecialties = async (req, res, next) => {
    try {
        const includeInactive =
            req.query.includeInactive === 'true' || req.query.includeInactive === '1';
        const data = await specialtyServices.listSpecialties({ includeInactive });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy chi tiết một chuyên khoa (GET /api/specialties/:id)
 */
export const getSpecialtyById = async (req, res, next) => {
    try {
        const specialtyId = parsePositiveIntId(req.params.id);
        if (!specialtyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã chuyên khoa không hợp lệ'
            });
        }

        const data = await specialtyServices.getSpecialtyById(specialtyId);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin tạo mới chuyên khoa (POST /api/specialties)
 */
export const createSpecialty = async (req, res, next) => {
    try {
        const errors = validateCreateSpecialty(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await specialtyServices.createSpecialty(req.body, {
            userId: req.user.id,
            ip: req.ip
        });

        return res.status(201).json({
            success: true,
            message: 'Tạo chuyên khoa thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật thông tin hoặc trạng thái chuyên khoa (PATCH /api/specialties/:id)
 */
export const updateSpecialty = async (req, res, next) => {
    try {
        const specialtyId = parsePositiveIntId(req.params.id);
        if (!specialtyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã chuyên khoa không hợp lệ'
            });
        }

        const errors = validateUpdateSpecialty(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await specialtyServices.updateSpecialty(specialtyId, req.body, {
            userId: req.user.id,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: 'Cập nhật chuyên khoa thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
