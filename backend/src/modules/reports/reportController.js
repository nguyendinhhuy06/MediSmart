import * as reportServices from './reportServices.js';
import { isRealCalendarDate, parsePositiveIntId } from '../../shared/commonValidators.js';

// Trả về khoảng ngày mặc định 30 ngày gần nhất theo múi giờ Việt Nam nếu không truyền from/to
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
 * Dashboard tổng quan Admin (GET /api/dashboard/overview)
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
 * Dashboard tổng quan Lễ tân / Thu ngân (GET /api/dashboard/receptionist)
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
 * Dashboard tổng quan ca khám trong ngày của Bác sĩ (GET /api/doctor/dashboard)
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
 * Dashboard tổng quan Dược sĩ (GET /api/pharmacist/dashboard)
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
 * Báo cáo lượt khám (GET /api/reports/visits?from=...&to=...)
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
 * Báo cáo lịch hẹn (GET /api/reports/appointments?from=...&to=...)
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
 * Báo cáo doanh thu (GET /api/reports/revenue?from=...&to=...)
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
 * Báo cáo tồn kho dược & lô hạn dùng (GET /api/reports/inventory)
 */
export const getInventoryReport = async (req, res, next) => {
    try {
        const data = await reportServices.getInventoryReport();
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};
