import * as specialtyServices from './specialtyServices.js';
import {
    validateCreateSpecialty,
    validateUpdateSpecialty
} from './specialtyValidators.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';

/**
 * Lấy danh sách chuyên khoa (GET /api/specialties)
 * Hỗ trợ query ?includeInactive=true để bao gồm cả chuyên khoa đang tạm ngừng hoạt động
 * @param {import('express').Request} req - Request từ client (có thể chứa query includeInactive)
 * @param {import('express').Response} res - Response trả về danh sách chuyên khoa
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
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
 * Lấy chi tiết một chuyên khoa theo ID (GET /api/specialties/:id)
 * @param {import('express').Request} req - Request chứa params.id là mã chuyên khoa
 * @param {import('express').Response} res - Response trả về thông tin chuyên khoa
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const getSpecialtyById = async (req, res, next) => {
    try {
        // Kiểm tra ID chuyên khoa phải là số nguyên dương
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
 * @param {import('express').Request} req - Request chứa thông tin chuyên khoa trong body và thông tin admin từ token
 * @param {import('express').Response} res - Response trả về HTTP 201 cùng dữ liệu vừa tạo
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const createSpecialty = async (req, res, next) => {
    try {
        // Kiểm tra tính hợp lệ của dữ liệu đầu vào trước khi gọi service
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
 * Admin cập nhật thông tin hoặc trạng thái hoạt động chuyên khoa (PATCH /api/specialties/:id)
 * @param {import('express').Request} req - Request chứa params.id và dữ liệu cần cập nhật trong body
 * @param {import('express').Response} res - Response trả về chuyên khoa sau khi cập nhật
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi
 */
export const updateSpecialty = async (req, res, next) => {
    try {
        // Xác thực mã chuyên khoa và dữ liệu cập nhật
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
