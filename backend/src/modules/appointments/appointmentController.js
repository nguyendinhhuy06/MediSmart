import * as appointmentServices from './appointmentServices.js';
import {
    parsePositiveIntId,
    isRealCalendarDate
} from '../../shared/commonValidators.js';
import {
    WAITLIST_STATUSES,
    validateSlotsQuery,
    validateCreateAppointment,
    validateListAppointmentsQuery,
    validateStaffReschedule,
    validateUpdateAppointmentStatus,
    validateCancelReason,
    validateCreateWaitlist,
    validateUpdateWaitlistStatus,
    validateCreateQueueTicket,
    validateQueueTodayQuery,
    validateQueueDisplayQuery,
    validateUpdateQueueStatus,
    validateUpdateQueueNumber
} from './appointmentValidators.js';

/**
 * Lấy danh sách khung giờ trống trong ngày (GET /api/slots & GET /api/appointments/available-slots)
 */
export const getSlots = async (req, res, next) => {
    try {
        const parsed = validateSlotsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({
                success: false,
                message: parsed.error
            });
        }

        const slots = await appointmentServices.getAvailableSlots(parsed);
        return res.status(200).json({
            success: true,
            data: slots.map(({ time, label, available, reason }) => ({
                time,
                label,
                available,
                reason
            }))
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Đặt lịch khám (POST /api/appointments — hỗ trợ khách vãng lai, bệnh nhân đăng nhập và lễ tân/admin)
 */
export const createAppointment = async (req, res, next) => {
    try {
        const errors = validateCreateAppointment(req.body, req.user);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await appointmentServices.createAppointment(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Đặt lịch thành công.',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem danh sách lịch hẹn theo vai trò và bộ lọc (GET /api/appointments)
 */
export const listAppointments = async (req, res, next) => {
    try {
        const parsed = validateListAppointmentsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await appointmentServices.listAppointments(parsed, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 lịch hẹn kèm lịch sử trạng thái (GET /api/appointments/:id)
 */
export const getAppointmentById = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({ success: false, message: 'Mã lịch hẹn không hợp lệ' });
        }

        const data = await appointmentServices.getAppointmentById(appointmentId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin đổi giờ hoặc bác sĩ cho lịch hẹn (PATCH /api/appointments/:id)
 */
export const rescheduleAppointmentByStaff = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({ success: false, message: 'Mã lịch hẹn không hợp lệ' });
        }

        const errors = validateStaffReschedule(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.rescheduleAppointmentByStaff(
            appointmentId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên đổi trạng thái lịch hẹn (PATCH /api/appointments/:id/status)
 */
export const updateAppointmentStatus = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({ success: false, message: 'Mã lịch hẹn không hợp lệ' });
        }

        const errors = validateUpdateAppointmentStatus(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.updateAppointmentStatus(
            appointmentId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật trạng thái lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Hủy lịch hẹn kèm lý do (POST /api/appointments/:id/cancel)
 */
export const cancelAppointment = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({ success: false, message: 'Mã lịch hẹn không hợp lệ' });
        }

        const errors = validateCancelReason(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.cancelAppointment(
            appointmentId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Hủy lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Thêm bệnh nhân vào danh sách chờ khi bác sĩ kín lịch (POST /api/waitlist)
 */
export const createWaitlistEntry = async (req, res, next) => {
    try {
        const errors = validateCreateWaitlist(req.body, req.user);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.createWaitlistEntry(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Đã thêm vào danh sách chờ khám',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem danh sách chờ khám theo bác sĩ / ngày / trạng thái (GET /api/waitlist)
 */
export const listWaitlistEntries = async (req, res, next) => {
    try {
        // Kiểm tra và chuẩn hóa từng tham số lọc tùy chọn từ query string
        let doctorId = null;
        if (req.query.doctorId !== undefined && req.query.doctorId !== '') {
            doctorId = parsePositiveIntId(req.query.doctorId);
            if (!doctorId) {
                return res.status(400).json({ success: false, message: 'doctorId không hợp lệ' });
            }
        }

        let desiredDate = null;
        if (req.query.desiredDate !== undefined && req.query.desiredDate !== '') {
            if (!isRealCalendarDate(req.query.desiredDate)) {
                return res.status(400).json({
                    success: false,
                    message: 'desiredDate phải là ngày hợp lệ YYYY-MM-DD'
                });
            }
            desiredDate = req.query.desiredDate.trim();
        }

        let status = null;
        if (req.query.status !== undefined && req.query.status !== '') {
            const rawStatus = String(req.query.status).trim();
            if (!WAITLIST_STATUSES.includes(rawStatus)) {
                return res.status(400).json({
                    success: false,
                    message: 'Trạng thái waitlist không hợp lệ'
                });
            }
            status = rawStatus;
        }

        const data = await appointmentServices.listWaitlistEntries(
            { doctorId, desiredDate, status },
            req.user
        );
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin đổi trạng thái danh sách chờ (PATCH /api/waitlist/:id/status)
 */
export const updateWaitlistStatus = async (req, res, next) => {
    try {
        const waitlistId = parsePositiveIntId(req.params.id);
        if (!waitlistId) {
            return res.status(400).json({ success: false, message: 'Mã waitlist không hợp lệ' });
        }

        const errors = validateUpdateWaitlistStatus(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.updateWaitlistStatus(waitlistId, req.body.status);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật danh sách chờ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

// =====================================================================
// CỤM 3: CONTROLLERS CHO HÀNG CHỜ KHÁM TRONG NGÀY (queue_tickets)
// =====================================================================

/**
 * Check-in cấp phiếu thứ tự hàng chờ từ lịch hẹn hoặc khách walk-in (POST /api/queues)
 */
export const createQueueTicket = async (req, res, next) => {
    try {
        const errors = validateCreateQueueTicket(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await appointmentServices.createQueueTicket(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Check-in cấp số thứ tự thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy bảng hàng chờ khám trong ngày theo vai trò (GET /api/queues/today)
 */
export const listTodayQueues = async (req, res, next) => {
    try {
        const parsed = validateQueueTodayQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const { items, meta } = await appointmentServices.listTodayQueues(parsed, req.user);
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
 * Lấy bảng hiển thị màn hình TV hàng chờ công cộng tại sảnh (GET /api/queues/display)
 */
export const listPublicQueueDisplay = async (req, res, next) => {
    try {
        const parsed = validateQueueDisplayQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const { items, meta } = await appointmentServices.listPublicQueueDisplay(parsed);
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
 * Xem chi tiết 1 phiếu hàng chờ kèm lịch sử trạng thái (GET /api/queues/:id)
 */
export const getQueueTicketById = async (req, res, next) => {
    try {
        const ticketId = parsePositiveIntId(req.params.id);
        if (!ticketId) {
            return res.status(400).json({ success: false, message: 'Mã phiếu hàng chờ không hợp lệ' });
        }

        const data = await appointmentServices.getQueueTicketById(ticketId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Gọi số, bắt đầu khám, hoàn tất, bỏ qua hoặc hủy phiếu hàng chờ (PATCH /api/queues/:id/status)
 */
export const updateQueueTicketStatus = async (req, res, next) => {
    try {
        const ticketId = parsePositiveIntId(req.params.id);
        if (!ticketId) {
            return res.status(400).json({ success: false, message: 'Mã phiếu hàng chờ không hợp lệ' });
        }

        const errors = validateUpdateQueueStatus(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.updateQueueTicketStatus(
            ticketId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật trạng thái phiếu hàng chờ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Điều chỉnh số thứ tự hoặc mức ưu tiên của phiếu hàng chờ (PATCH /api/queues/:id/number)
 */
export const updateQueueTicketNumber = async (req, res, next) => {
    try {
        const ticketId = parsePositiveIntId(req.params.id);
        if (!ticketId) {
            return res.status(400).json({ success: false, message: 'Mã phiếu hàng chờ không hợp lệ' });
        }

        const errors = validateUpdateQueueNumber(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await appointmentServices.updateQueueTicketNumber(
            ticketId,
            req.body,
            req.user
        );
        return res.status(200).json({
            success: true,
            message: 'Điều chỉnh thứ tự hàng chờ thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
