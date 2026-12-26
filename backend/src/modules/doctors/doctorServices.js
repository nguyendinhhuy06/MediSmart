import pool from '../../config/database.js';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as doctorModel from './doctorModel.js';
import * as userModel from '../users/userModel.js';
import * as specialtyModel from '../specialties/specialtyModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';
import { toMinutes } from './doctorValidators.js';

const formatDoctor = (row) => ({
    id: row.id,
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    name: row.display_name,
    displayName: row.display_name,
    email: row.email,
    phone: row.phone,
    specialtyId: row.specialty_id,
    specialtyName: row.specialty_name,
    licenseNo: row.license_no,
    title: row.title,
    bio: row.bio,
    defaultSlotMinutes: row.default_slot_minutes,
    isActive: Boolean(row.is_active) && Boolean(row.user_is_active)
});

const formatSchedule = (row) => ({
    id: row.id,
    doctorId: row.doctor_id,
    weekday: row.weekday,
    startTime: row.start_time,
    endTime: row.end_time,
    slotMinutes: row.slot_minutes,
    isActive: Boolean(row.is_active)
});

const formatException = (row) => ({
    id: row.id,
    doctorId: row.doctor_id,
    exceptionDate: row.exception_date,
    startTime: row.start_time,
    endTime: row.end_time,
    isFullDay: !row.start_time && !row.end_time,
    reason: row.reason,
    createdBy: row.created_by,
    createdAt: row.created_at
});

const ensureDoctorExists = async (doctorId) => {
    const doctor = await doctorModel.findById(doctorId);
    if (!doctor) {
        throw createHttpError('Không tìm thấy hồ sơ bác sĩ', 404);
    }
    return doctor;
};

/**
 * Lấy danh sách bác sĩ (hỗ trợ lọc theo specialtyId, includeInactive, q)
 */
export const listDoctors = async (filters = {}) => {
    const rows = await doctorModel.findAll(filters);
    return rows.map(formatDoctor);
};

/**
 * Lấy chi tiết 1 bác sĩ kèm danh sách ca làm việc trong tuần
 */
export const getDoctorById = async (doctorId) => {
    const row = await ensureDoctorExists(doctorId);
    const schedules = await doctorModel.listSchedulesByDoctorId(doctorId, {
        includeInactive: true
    });

    return {
        ...formatDoctor(row),
        schedules: schedules.map(formatSchedule)
    };
};

/**
 * Admin tạo hồ sơ bác sĩ gắn với tài khoản user có role = 'doctor'
 */
export const createDoctor = async (data, { adminUserId, ip }) => {
    const userId = Number(data.userId);
    const specialtyId = Number(data.specialtyId);

    const [user, specialty] = await Promise.all([
        userModel.findDetailByIdForAdmin(pool, userId),
        specialtyModel.findById(specialtyId)
    ]);

    if (!user) {
        throw createHttpError('Không tìm thấy tài khoản người dùng để gắn hồ sơ bác sĩ', 404);
    }
    if (user.role !== 'doctor') {
        throw createHttpError('Tài khoản được chọn phải có vai trò là doctor', 400);
    }
    if (!specialty) {
        throw createHttpError('Chuyên khoa không tồn tại', 404);
    }

    let doctorId;
    try {
        doctorId = await runInTransaction(async (connection) => {
            const createdId = await doctorModel.create(connection, {
                userId,
                specialtyId,
                licenseNo: toNullableTrimmed(data.licenseNo),
                title: toNullableTrimmed(data.title),
                bio: toNullableTrimmed(data.bio),
                defaultSlotMinutes:
                    data.defaultSlotMinutes !== undefined
                        ? Number(data.defaultSlotMinutes)
                        : 20,
                isActive: data.isActive !== undefined ? data.isActive : true
            });

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'create_doctor',
                entityType: 'doctor',
                entityId: createdId,
                detail: { userId, specialtyId },
                ipAddress: ip
            });

            return createdId;
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Tài khoản này đã được gắn với một hồ sơ bác sĩ khác', 409);
        }
        throw error;
    }

    return getDoctorById(doctorId);
};

/**
 * Admin cập nhật hồ sơ bác sĩ (và đồng bộ thông tin liên hệ trên bảng users nếu gửi kèm)
 */
export const updateDoctor = async (doctorId, data, { adminUserId, ip }) => {
    const existing = await ensureDoctorExists(doctorId);

    if (data.specialtyId !== undefined) {
        const specialty = await specialtyModel.findById(Number(data.specialtyId));
        if (!specialty) {
            throw createHttpError('Chuyên khoa không tồn tại', 404);
        }
    }

    const doctorUpdates = {};
    if (data.specialtyId !== undefined) doctorUpdates.specialtyId = Number(data.specialtyId);
    if (data.licenseNo !== undefined) doctorUpdates.licenseNo = toNullableTrimmed(data.licenseNo);
    if (data.title !== undefined) doctorUpdates.title = toNullableTrimmed(data.title);
    if (data.bio !== undefined) doctorUpdates.bio = toNullableTrimmed(data.bio);
    if (data.defaultSlotMinutes !== undefined) {
        doctorUpdates.defaultSlotMinutes = Number(data.defaultSlotMinutes);
    }
    if (data.isActive !== undefined) doctorUpdates.isActive = data.isActive;

    const userUpdates = {};
    if (data.fullName !== undefined) userUpdates.fullName = data.fullName.trim();
    if (data.email !== undefined) userUpdates.email = toNullableTrimmed(data.email, true);
    if (data.phone !== undefined) userUpdates.phone = toNullableTrimmed(data.phone);

    try {
        await runInTransaction(async (connection) => {
            if (Object.keys(doctorUpdates).length > 0) {
                await doctorModel.updateById(connection, doctorId, doctorUpdates);
            }
            if (Object.keys(userUpdates).length > 0) {
                await userModel.updateProfileFields(connection, existing.user_id, userUpdates);
            }

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'update_doctor',
                entityType: 'doctor',
                entityId: doctorId,
                detail: { ...doctorUpdates, ...userUpdates },
                ipAddress: ip
            });
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Email đã được sử dụng cho tài khoản khác', 409);
        }
        throw error;
    }

    return getDoctorById(doctorId);
};

/**
 * Xem lịch làm việc theo tuần của bác sĩ (GET /api/doctors/:id/schedules)
 */
export const listDoctorSchedules = async (doctorId, { includeInactive = false } = {}) => {
    await ensureDoctorExists(doctorId);
    const rows = await doctorModel.listSchedulesByDoctorId(doctorId, { includeInactive });
    return rows.map(formatSchedule);
};

/**
 * Admin thêm ca làm việc cho bác sĩ (POST /api/doctors/:id/schedules)
 */
export const createDoctorSchedule = async (doctorId, data, { adminUserId, ip }) => {
    const doctor = await ensureDoctorExists(doctorId);

    const weekday = Number(data.weekday);
    const startTime = data.startTime.trim();
    const endTime = data.endTime.trim();
    const slotMinutes =
        data.slotMinutes !== undefined
            ? Number(data.slotMinutes)
            : Number(doctor.default_slot_minutes) || 20;
    const isActive = data.isActive !== undefined ? data.isActive : true;

    if (isActive) {
        const overlapped = await doctorModel.hasOverlappingSchedule(
            doctorId,
            weekday,
            startTime,
            endTime,
            0
        );
        if (overlapped) {
            throw createHttpError(
                'Ca làm việc này bị trùng hoặc giao thời gian với ca khác cùng thứ',
                409
            );
        }
    }

    const scheduleId = await runInTransaction(async (connection) => {
        const createdId = await doctorModel.createSchedule(connection, {
            doctorId,
            weekday,
            startTime,
            endTime,
            slotMinutes,
            isActive
        });

        await auditLogModel.create(connection, {
            userId: adminUserId,
            action: 'create_doctor_schedule',
            entityType: 'doctor_schedule',
            entityId: createdId,
            detail: { doctorId, weekday, startTime, endTime, isActive },
            ipAddress: ip
        });

        return createdId;
    });

    const created = await doctorModel.findScheduleByIdAndDoctor(scheduleId, doctorId);
    return formatSchedule(created);
};

/**
 * Admin sửa ca làm việc của bác sĩ (PATCH /api/doctors/:id/schedules/:scheduleId)
 */
export const updateDoctorSchedule = async (
    doctorId,
    scheduleId,
    data,
    { adminUserId, ip }
) => {
    await ensureDoctorExists(doctorId);
    const existing = await doctorModel.findScheduleByIdAndDoctor(scheduleId, doctorId);
    if (!existing) {
        throw createHttpError('Không tìm thấy ca làm việc của bác sĩ này', 404);
    }

    const weekday = data.weekday !== undefined ? Number(data.weekday) : existing.weekday;
    const startTime = data.startTime !== undefined ? data.startTime.trim() : existing.start_time;
    const endTime = data.endTime !== undefined ? data.endTime.trim() : existing.end_time;
    const slotMinutes =
        data.slotMinutes !== undefined ? Number(data.slotMinutes) : existing.slot_minutes;
    const isActive =
        data.isActive !== undefined ? data.isActive : Boolean(existing.is_active);

    if (toMinutes(startTime) >= toMinutes(endTime)) {
        throw createHttpError('Giờ bắt đầu ca làm việc phải nhỏ hơn giờ kết thúc', 400);
    }

    if (isActive) {
        const overlapped = await doctorModel.hasOverlappingSchedule(
            doctorId,
            weekday,
            startTime,
            endTime,
            scheduleId
        );
        if (overlapped) {
            throw createHttpError(
                'Ca làm việc sau khi sửa bị trùng hoặc giao thời gian với ca khác cùng thứ',
                409
            );
        }
    }

    await runInTransaction(async (connection) => {
        await doctorModel.updateSchedule(connection, scheduleId, doctorId, {
            weekday,
            startTime,
            endTime,
            slotMinutes,
            isActive
        });

        await auditLogModel.create(connection, {
            userId: adminUserId,
            action: 'update_doctor_schedule',
            entityType: 'doctor_schedule',
            entityId: scheduleId,
            detail: { doctorId, weekday, startTime, endTime, isActive },
            ipAddress: ip
        });
    });

    const updated = await doctorModel.findScheduleByIdAndDoctor(scheduleId, doctorId);
    return formatSchedule(updated);
};

/**
 * Admin xóa ca làm việc của bác sĩ (DELETE /api/doctors/:id/schedules/:scheduleId)
 */
export const deleteDoctorSchedule = async (doctorId, scheduleId, { adminUserId, ip }) => {
    await ensureDoctorExists(doctorId);
    const deleted = await doctorModel.deleteSchedule(scheduleId, doctorId);
    if (!deleted) {
        throw createHttpError('Không tìm thấy ca làm việc cần xóa', 404);
    }

    await auditLogModel.create(pool, {
        userId: adminUserId,
        action: 'delete_doctor_schedule',
        entityType: 'doctor_schedule',
        entityId: scheduleId,
        detail: { doctorId },
        ipAddress: ip
    });
};

/**
 * Xem danh sách ngày nghỉ / ngoại lệ của bác sĩ (GET /api/doctors/:id/exceptions)
 */
export const listDoctorExceptions = async (doctorId, filters = {}) => {
    await ensureDoctorExists(doctorId);
    const rows = await doctorModel.listExceptionsByDoctorId(doctorId, filters);
    return rows.map(formatException);
};

/**
 * Admin thêm ngày nghỉ / ngoại lệ cho bác sĩ (POST /api/doctors/:id/exceptions)
 */
export const createDoctorException = async (doctorId, data, { adminUserId, ip }) => {
    await ensureDoctorExists(doctorId);

    const exceptionDate = data.exceptionDate.trim();
    const startTime =
        typeof data.startTime === 'string' && data.startTime.trim()
            ? data.startTime.trim()
            : null;
    const endTime =
        typeof data.endTime === 'string' && data.endTime.trim() ? data.endTime.trim() : null;
    const reason = toNullableTrimmed(data.reason);

    const overlapped = await doctorModel.hasOverlappingException(
        doctorId,
        exceptionDate,
        startTime,
        endTime
    );
    if (overlapped) {
        throw createHttpError('Bác sĩ đã có lịch nghỉ trùng ngày/khung giờ này', 409);
    }

    const exceptionId = await runInTransaction(async (connection) => {
        const createdId = await doctorModel.createException(connection, {
            doctorId,
            exceptionDate,
            startTime,
            endTime,
            reason,
            createdBy: adminUserId
        });

        await auditLogModel.create(connection, {
            userId: adminUserId,
            action: 'create_doctor_exception',
            entityType: 'doctor_schedule_exception',
            entityId: createdId,
            detail: { doctorId, exceptionDate, startTime, endTime },
            ipAddress: ip
        });

        return createdId;
    });

    const created = await doctorModel.findExceptionByIdAndDoctor(exceptionId, doctorId);
    return formatException(created);
};

/**
 * Admin xóa ngày nghỉ / ngoại lệ của bác sĩ (DELETE /api/doctors/:id/exceptions/:exceptionId)
 */
export const deleteDoctorException = async (doctorId, exceptionId, { adminUserId, ip }) => {
    await ensureDoctorExists(doctorId);
    const deleted = await doctorModel.deleteException(exceptionId, doctorId);
    if (!deleted) {
        throw createHttpError('Không tìm thấy lịch nghỉ cần xóa', 404);
    }

    await auditLogModel.create(pool, {
        userId: adminUserId,
        action: 'delete_doctor_exception',
        entityType: 'doctor_schedule_exception',
        entityId: exceptionId,
        detail: { doctorId },
        ipAddress: ip
    });
};
