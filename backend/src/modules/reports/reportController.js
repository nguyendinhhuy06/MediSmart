import * as reportServices from './reportServices.js';
import { isRealCalendarDate, parsePositiveIntId } from '../../shared/commonValidators.js';

/**
 * Giải quyết khoảng ngày lọc báo cáo từ query (`from`, `to`).
 * Trả về khoảng mặc định 30 ngày gần nhất theo múi giờ Việt Nam nếu không truyền tham số.
 * @param {object} query - Query parameters từ request.
 * @returns {{ from?: string, to?: string, error?: string }} Khoảng ngày hợp lệ hoặc thông báo lỗi.
 */
const resolveDateRange = (query) => {
    const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });
    const now = new Date();
    const defaultTo = fmt.format(now);
    const defaultFrom = fmt.format(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000));

    let from = defaultFrom;
    if (query.from !== undefined && query.from !== '') {
        if (!isRealCalendarDate(query.from)) {
            return { error: 'Tham số from phải là ngày hợp lệ YYYY-MM-DD' };
        }
        from = query.from.trim();
    }

    let to = defaultTo;
    if (query.to !== undefined && query.to !== '') {
        if (!isRealCalendarDate(query.to)) {
            return { error: 'Tham số to phải là ngày hợp lệ YYYY-MM-DD' };
        }
        to = query.to.trim();
    }

    if (from > to) {
        return { error: 'Ngày bắt đầu from không được lớn hơn ngày kết thúc to' };
    }

    return { from, to };
};

/**
 * Dashboard tổng quan Admin (GET /api/dashboard/overview).
 * @param {import('express').Request} req - Request HTTP.
 * @param {import('express').Response} res - Response JSON chứa KPIs, cảnh báo và hoạt động gần nhất.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getAdminDashboardOverview = async (req, res, next) => {
    try {
        const data = await reportServices.getAdminDashboardOverview();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Dashboard tổng quan Lễ tân / Thu ngân (GET /api/dashboard/receptionist).
 * @param {import('express').Request} req - Request HTTP.
 * @param {import('express').Response} res - Response JSON dữ liệu vận hành quầy lễ tân trong ngày.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getReceptionistDashboardOverview = async (req, res, next) => {
    try {
        const data = await reportServices.getReceptionistDashboardOverview();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Dashboard tổng quan ca khám trong ngày của Bác sĩ (GET /api/doctor/dashboard).
 * @param {import('express').Request} req - Request có thể truyền `query.doctorId` (nếu là Admin).
 * @param {import('express').Response} res - Response JSON thống kê ca khám và hàng chờ bác sĩ.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getDoctorDashboardOverview = async (req, res, next) => {
    try {
        let requestedDoctorId = null;
        if (req.query.doctorId !== undefined && req.query.doctorId !== '') {
            requestedDoctorId = parsePositiveIntId(req.query.doctorId);
            if (!requestedDoctorId) {
                return res.status(400).json({ success: false, message: 'Tham số doctorId không hợp lệ' });
            }
        }

        const data = await reportServices.getDoctorDashboardOverview(req.user, requestedDoctorId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Dashboard tổng quan Dược sĩ (GET /api/pharmacist/dashboard).
 * @param {import('express').Request} req - Request HTTP.
 * @param {import('express').Response} res - Response JSON đơn chờ cấp phát và cảnh báo tồn kho.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getPharmacistDashboardOverview = async (req, res, next) => {
    try {
        const data = await reportServices.getPharmacistDashboardOverview();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Báo cáo lượt khám (GET /api/reports/visits?from=...&to=...).
 * @param {import('express').Request} req - Request chứa khoảng ngày `from`, `to`.
 * @param {import('express').Response} res - Response JSON thống kê lượt khám theo ngày, chuyên khoa, bác sĩ.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getVisitsReport = async (req, res, next) => {
    try {
        const range = resolveDateRange(req.query);
        if (range.error) {
            return res.status(400).json({ success: false, message: range.error });
        }

        const data = await reportServices.getVisitsReport(range);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Báo cáo lịch hẹn (GET /api/reports/appointments?from=...&to=...).
 * @param {import('express').Request} req - Request chứa khoảng ngày `from`, `to`.
 * @param {import('express').Response} res - Response JSON thống kê lịch hẹn và tỷ lệ hủy.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getAppointmentsReport = async (req, res, next) => {
    try {
        const range = resolveDateRange(req.query);
        if (range.error) {
            return res.status(400).json({ success: false, message: range.error });
        }

        const data = await reportServices.getAppointmentsReport(range);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Báo cáo doanh thu (GET /api/reports/revenue?from=...&to=...).
 * @param {import('express').Request} req - Request chứa khoảng ngày `from`, `to`.
 * @param {import('express').Response} res - Response JSON doanh thu thực thu, hoàn tiền và BHYT.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getRevenueReport = async (req, res, next) => {
    try {
        const range = resolveDateRange(req.query);
        if (range.error) {
            return res.status(400).json({ success: false, message: range.error });
        }

        const data = await reportServices.getRevenueReport(range);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Báo cáo tồn kho dược & lô hạn dùng (GET /api/reports/inventory).
 * @param {import('express').Request} req - Request HTTP.
 * @param {import('express').Response} res - Response JSON thuốc tồn thấp, giá trị tồn và lô sắp/đã hết hạn.
 * @param {import('express').NextFunction} next - Middleware chuyển tiếp lỗi.
 */
export const getInventoryReport = async (req, res, next) => {
    try {
        const data = await reportServices.getInventoryReport();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};
