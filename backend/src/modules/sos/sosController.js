import * as sosServices from './sosServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    validateCreateSosRequest,
    validateListSosQuery,
    validateUpdateSosStatus
} from './sosValidators.js';

/**
 * Gửi yêu cầu cấp cứu SOS (POST /api/emergency-requests — hỗ trợ khách vãng lai & người dùng đăng nhập).
 * @param {import('express').Request} req - Request chứa thông tin liên hệ và vị trí khẩn cấp.
 * @param {import('express').Response} res - Response HTTP 201 kèm mã SOS và thông tin đường dây nóng.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const createSosRequest = async (req, res, next) => {
    try {
        const errors = validateCreateSosRequest(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await sosServices.createSosRequest(req.body, req.user);
        return res.status(201).json({
            success: true,
            message:
                'Đã tiếp nhận yêu cầu SOS. Nhân viên y tế sẽ liên hệ ngay. Nếu nguy kịch hãy gọi 115.',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem danh sách yêu cầu SOS theo vai trò và bộ lọc (GET /api/emergency-requests).
 * @param {import('express').Request} req - Request chứa bộ lọc truy vấn và `req.user`.
 * @param {import('express').Response} res - Response JSON danh sách yêu cầu SOS kèm thống kê `meta.summary`.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const listSosRequests = async (req, res, next) => {
    try {
        const parsed = validateListSosQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const { items, meta } = await sosServices.listSosRequests(parsed, req.user);
        return res.status(200).json({
            success: true,
            data: items,
            meta
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 yêu cầu SOS kèm lịch sử chuyển trạng thái (GET /api/emergency-requests/:id).
 * @param {import('express').Request} req - Request chứa `params.id` là mã yêu cầu SOS.
 * @param {import('express').Response} res - Response JSON chi tiết yêu cầu SOS và `statusLogs`.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getSosRequestById = async (req, res, next) => {
    try {
        const requestId = parsePositiveIntId(req.params.id);
        if (!requestId) {
            return res.status(400).json({ success: false, message: 'Mã yêu cầu SOS không hợp lệ' });
        }

        const data = await sosServices.getSosRequestById(requestId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên trực cập nhật trạng thái và phân công xử lý SOS (PATCH /api/emergency-requests/:id/status).
 * @param {import('express').Request} req - Request chứa `params.id`, `status`, `assignedTo`, `note`.
 * @param {import('express').Response} res - Response JSON chi tiết yêu cầu SOS sau khi cập nhật.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const updateSosRequestStatus = async (req, res, next) => {
    try {
        const requestId = parsePositiveIntId(req.params.id);
        if (!requestId) {
            return res.status(400).json({ success: false, message: 'Mã yêu cầu SOS không hợp lệ' });
        }

        const errors = validateUpdateSosStatus(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await sosServices.updateSosRequestStatus(
            requestId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật trạng thái yêu cầu SOS thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
