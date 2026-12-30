import * as logServices from './logServices.js';
import { parsePositiveIntId, isRealCalendarDate } from '../../shared/commonValidators.js';

/** Các loại hành động hợp lệ khi lọc nhật ký truy cập hồ sơ bệnh nhân */
const ACCESS_ACTIONS = ['view', 'create', 'update', 'print'];
/** Các trạng thái hợp lệ khi lọc nhật ký đăng nhập */
const LOGIN_STATUSES = ['success', 'failed', 'locked'];

/**
 * Kiểm tra và chuẩn hóa bộ tham số lọc chung cho các API nhật ký (userId, from, to, limit, q)
 */
const parseCommonLogQuery = (query) => {
    let userId = null;
    if (query.userId !== undefined && query.userId !== '') {
        userId = parsePositiveIntId(query.userId);
        if (!userId) return { error: 'Tham số userId không hợp lệ' };
    }

    let from = null;
    if (query.from !== undefined && query.from !== '') {
        if (!isRealCalendarDate(query.from)) {
            return { error: 'Tham số from phải là ngày hợp lệ YYYY-MM-DD' };
        }
        from = query.from.trim();
    }

    let to = null;
    if (query.to !== undefined && query.to !== '') {
        if (!isRealCalendarDate(query.to)) {
            return { error: 'Tham số to phải là ngày hợp lệ YYYY-MM-DD' };
        }
        to = query.to.trim();
    }

    let limit = 50;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    return { userId, from, to, limit, q };
};

/**
 * Admin xem nhật ký thao tác hệ thống (GET /api/audit-logs)
 */
export const listAuditLogs = async (req, res, next) => {
    try {
        const base = parseCommonLogQuery(req.query);
        if (base.error) {
            return res.status(400).json({ success: false, message: base.error });
        }

        const action =
            typeof req.query.action === 'string' && req.query.action.trim()
                ? req.query.action.trim()
                : null;
        const entityType =
            typeof req.query.entityType === 'string' && req.query.entityType.trim()
                ? req.query.entityType.trim()
                : null;

        const data = await logServices.listAuditLogs({ ...base, action, entityType });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xem nhật ký truy cập hồ sơ bệnh nhân (GET /api/access-logs)
 */
export const listAccessLogs = async (req, res, next) => {
    try {
        const base = parseCommonLogQuery(req.query);
        if (base.error) {
            return res.status(400).json({ success: false, message: base.error });
        }

        let patientId = null;
        if (req.query.patientId !== undefined && req.query.patientId !== '') {
            patientId = parsePositiveIntId(req.query.patientId);
            if (!patientId) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số patientId không hợp lệ'
                });
            }
        }

        let action = null;
        if (req.query.action !== undefined && req.query.action !== '') {
            const rawAction = String(req.query.action).trim().toLowerCase();
            if (!ACCESS_ACTIONS.includes(rawAction)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số action phải thuộc: view, create, update, print'
                });
            }
            action = rawAction;
        }

        const data = await logServices.listAccessLogs({ ...base, patientId, action });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xem nhật ký đăng nhập & khóa tài khoản (GET /api/login-logs)
 */
export const listLoginLogs = async (req, res, next) => {
    try {
        const base = parseCommonLogQuery(req.query);
        if (base.error) {
            return res.status(400).json({ success: false, message: base.error });
        }

        let status = null;
        if (req.query.status !== undefined && req.query.status !== '') {
            const rawStatus = String(req.query.status).trim().toLowerCase();
            if (!LOGIN_STATUSES.includes(rawStatus)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số status phải thuộc: success, failed, locked'
                });
            }
            status = rawStatus;
        }

        const data = await logServices.listLoginLogs({ ...base, status });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};
