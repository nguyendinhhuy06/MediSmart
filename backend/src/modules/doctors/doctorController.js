import * as doctorServices from './doctorServices.js';
import { parsePositiveIntId, isRealCalendarDate } from '../../shared/commonValidators.js';
import {
    validateCreateDoctor,
    validateUpdateDoctor,
    validateCreateSchedule,
    validateUpdateSchedule,
    validateCreateException,
    validateSyncSchedules,
    validateNotifyReschedule
} from './doctorValidators.js';

/**
 * Xem danh sách bác sĩ (GET /api/doctors)
 * Query hỗ trợ: ?specialtyId=1 (hoặc ?specialty_id=1), ?includeInactive=true, ?q=Lan
 */
export const listDoctors = async (req, res, next) => {
    try {
        // Hỗ trợ cả camelCase (specialtyId) và snake_case (specialty_id) trên query
        const rawSpec = req.query.specialtyId ?? req.query.specialty_id;
        let specialtyId = null;
        if (rawSpec !== undefined && rawSpec !== '') {
            specialtyId = parsePositiveIntId(rawSpec);
            if (!specialtyId) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số specialtyId không hợp lệ'
                });
            }
        }

        const includeInactive =
            req.query.includeInactive === 'true' || req.query.includeInactive === '1';
        const q =
            typeof req.query.q === 'string' && req.query.q.trim()
                ? req.query.q.trim()
                : null;

        const data = await doctorServices.listDoctors({ specialtyId, includeInactive, q });
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết hồ sơ bác sĩ kèm lịch làm việc (GET /api/doctors/:id)
 */
export const getDoctorById = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ không hợp lệ'
            });
        }

        const data = await doctorServices.getDoctorById(doctorId);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin tạo hồ sơ bác sĩ mới (POST /api/doctors)
 */
export const createDoctor = async (req, res, next) => {
    try {
        const errors = validateCreateDoctor(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await doctorServices.createDoctor(req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(201).json({
            success: true,
            message: 'Tạo hồ sơ bác sĩ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin cập nhật hồ sơ bác sĩ (PATCH /api/doctors/:id)
 */
export const updateDoctor = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ không hợp lệ'
            });
        }

        const errors = validateUpdateDoctor(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await doctorServices.updateDoctor(doctorId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });

        return res.status(200).json({
            success: true,
            message: 'Cập nhật hồ sơ bác sĩ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem lịch làm việc theo thứ của bác sĩ (GET /api/doctors/:id/schedules)
 */
export const listDoctorSchedules = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ không hợp lệ'
            });
        }

        const includeInactive =
            req.query.includeInactive === 'true' || req.query.includeInactive === '1';
        const data = await doctorServices.listDoctorSchedules(doctorId, { includeInactive });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin thêm ca làm việc cho bác sĩ (POST /api/doctors/:id/schedules)
 */
export const createDoctorSchedule = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        const errors = validateCreateSchedule(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await doctorServices.createDoctorSchedule(doctorId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(201).json({
            success: true,
            message: 'Thêm ca làm việc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin sửa ca làm việc của bác sĩ (PATCH /api/doctors/:id/schedules/:scheduleId)
 */
export const updateDoctorSchedule = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        const scheduleId = parsePositiveIntId(req.params.scheduleId);
        if (!doctorId || !scheduleId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ hoặc mã ca làm việc không hợp lệ'
            });
        }

        const errors = validateUpdateSchedule(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await doctorServices.updateDoctorSchedule(doctorId, scheduleId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Cập nhật ca làm việc thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xóa ca làm việc của bác sĩ (DELETE /api/doctors/:id/schedules/:scheduleId)
 */
export const deleteDoctorSchedule = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        const scheduleId = parsePositiveIntId(req.params.scheduleId);
        if (!doctorId || !scheduleId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ hoặc mã ca làm việc không hợp lệ'
            });
        }

        await doctorServices.deleteDoctorSchedule(doctorId, scheduleId, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Xóa ca làm việc thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem danh sách ngày nghỉ / ngoại lệ của bác sĩ (GET /api/doctors/:id/exceptions)
 */
export const listDoctorExceptions = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        let from = null;
        if (req.query.from !== undefined && req.query.from !== '') {
            if (!isRealCalendarDate(req.query.from)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số from phải là ngày hợp lệ YYYY-MM-DD'
                });
            }
            from = req.query.from.trim();
        }

        let to = null;
        if (req.query.to !== undefined && req.query.to !== '') {
            if (!isRealCalendarDate(req.query.to)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số to phải là ngày hợp lệ YYYY-MM-DD'
                });
            }
            to = req.query.to.trim();
        }

        const data = await doctorServices.listDoctorExceptions(doctorId, { from, to });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin thêm ngày nghỉ / ngoại lệ cho bác sĩ (POST /api/doctors/:id/exceptions)
 */
export const createDoctorException = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        const errors = validateCreateException(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await doctorServices.createDoctorException(doctorId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(201).json({
            success: true,
            message: 'Thêm lịch nghỉ / ngoại lệ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin xóa ngày nghỉ / ngoại lệ của bác sĩ (DELETE /api/doctors/:id/exceptions/:exceptionId)
 */
export const deleteDoctorException = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        const exceptionId = parsePositiveIntId(req.params.exceptionId);
        if (!doctorId || !exceptionId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bác sĩ hoặc mã lịch nghỉ không hợp lệ'
            });
        }

        await doctorServices.deleteDoctorException(doctorId, exceptionId, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Xóa lịch nghỉ thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin đồng bộ toàn bộ lịch làm việc tuần của bác sĩ (PUT /api/doctors/:id/schedules)
 */
export const syncDoctorSchedules = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        const errors = validateSyncSchedules(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await doctorServices.syncDoctorSchedules(doctorId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Đã lưu lịch làm việc tuần thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin kiểm tra danh sách lịch hẹn bị ảnh hưởng (GET /api/doctors/:id/affected-appointments)
 */
export const listAffectedAppointments = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        let startDate = null;
        if (req.query.startDate !== undefined && req.query.startDate !== '') {
            if (!isRealCalendarDate(req.query.startDate)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số startDate phải là ngày hợp lệ YYYY-MM-DD'
                });
            }
            startDate = req.query.startDate.trim();
        }

        let endDate = null;
        if (req.query.endDate !== undefined && req.query.endDate !== '') {
            if (!isRealCalendarDate(req.query.endDate)) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số endDate phải là ngày hợp lệ YYYY-MM-DD'
                });
            }
            endDate = req.query.endDate.trim();
        }

        // Tham số checkSchedule=1 giúp lọc chỉ các lịch hẹn rơi ra ngoài lịch làm việc tuần hiện tại
        const checkSchedule =
            req.query.checkSchedule === '1' || req.query.checkSchedule === 'true';

        const data = await doctorServices.listAffectedAppointments(doctorId, {
            startDate,
            endDate,
            checkSchedule
        });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Admin gửi thông báo cần đổi giờ cho bệnh nhân (POST /api/doctors/:id/notify-reschedule)
 */
export const notifyRescheduleAppointments = async (req, res, next) => {
    try {
        const doctorId = parsePositiveIntId(req.params.id);
        if (!doctorId) {
            return res.status(400).json({ success: false, message: 'Mã bác sĩ không hợp lệ' });
        }

        const errors = validateNotifyReschedule(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await doctorServices.notifyRescheduleAppointments(doctorId, req.body, {
            adminUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: `Đã gửi thông báo cần đổi giờ cho ${data.notifiedCount}/${data.matchedAppointments} lịch hẹn`,
            data
        });
    } catch (error) {
        return next(error);
    }
};
