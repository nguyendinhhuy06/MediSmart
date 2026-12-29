import * as clinicSettingServices from './clinicSettingServices.js';
import { validateUpdateClinicSettings } from './clinicSettingValidators.js';

/**
 * Lấy cấu hình chung của phòng khám (GET /api/clinic-settings)
 */
export const getClinicSettings = async (req, res, next) => {
    try {
        const data = await clinicSettingServices.getClinicSettings();
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật cấu hình phòng khám (PATCH /api/clinic-settings)
 */
export const updateClinicSettings = async (req, res, next) => {
    try {
        const errors = validateUpdateClinicSettings(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await clinicSettingServices.updateClinicSettings(req.body, req.user.id, req.ip || null);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật cấu hình phòng khám thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
