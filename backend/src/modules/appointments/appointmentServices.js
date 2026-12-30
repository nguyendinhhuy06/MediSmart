import { randomInt } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed,
    genPatientCode
} from '../../shared/dbHelpers.js';
import * as appointmentModel from './appointmentModel.js';
import * as specialtyModel from '../specialties/specialtyModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as clinicSettingServices from '../clinic-settings/clinicSettingServices.js';
import { extractBookingDateTime } from './appointmentValidators.js';

// Danh sách các khung giờ khám tiêu chuẩn trong ngày tại phòng khám
export const STANDARD_SLOTS = [
    { start: '08:00', label: '08:00 - 09:00' },
    { start: '09:00', label: '09:00 - 10:00' },
    { start: '10:00', label: '10:00 - 11:00' },
    { start: '14:00', label: '14:00 - 15:00' },
    { start: '15:00', label: '15:00 - 16:00' },
    { start: '16:00', label: '16:00 - 17:00' },
    { start: '18:00', label: '18:00 - 19:00' }
];

/**
 * Sinh mã lịch hẹn duy nhất (VD: APT-8K3F4912)
 */
const genAppointmentCode = () =>
    `APT-${Date.now().toString(36).slice(-4).toUpperCase()}${randomInt(1000, 10000)}`;

/**
 * Chuyển chuỗi giờ HH:MM sang tổng số phút tính từ 00:00
 */
const toMinutes = (hhmm) => {
    const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
    return h * 60 + m;
};

/**
 * Lấy ngày hiện tại (YYYY-MM-DD) và số phút hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
 */
const getVnNowInfo = () => {
    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
    const timeParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    })
        .format(now)
        .split(':')
        .map(Number);
    const currentMinutes = (timeParts[0] === 24 ? 0 : timeParts[0]) * 60 + timeParts[1];
    return { todayStr, currentMinutes };
};

/**
 * Tính thứ trong tuần theo chuẩn ISO (1 = Thứ 2 ... 7 = Chủ nhật)
 */
const getWeekdayIso = (dateStr) => {
    const d = new Date(`${dateStr}T12:00:00+07:00`);
    const day = d.getUTCDay();
    return day === 0 ? 7 : day;
};

/**
 * Kiểm tra một bác sĩ có rảnh tại một khung giờ slot cụ thể hay không
 */
const isDoctorFreeForSlot = ({
    doctor,
    slotStartMin,
    fallbackSlotMinutes,
    weekday,
    workingWeekdays,
    customScheduleDocSet,
    schedules,
    exceptions,
    bookedAppts
}) => {
    const docId = Number(doctor.id);
    const duration = Number(doctor.default_slot_minutes) || fallbackSlotMinutes;
    const slotEndMin = slotStartMin + duration;

    // 1. Kiểm tra ngày nghỉ / ngoại lệ của bác sĩ
    const docExceptions = exceptions.filter((e) => Number(e.doctor_id) === docId);
    if (docExceptions.some((e) => !e.start_time && !e.end_time)) {
        return false;
    }
    const inPartialException = docExceptions.some((e) => {
        if (!e.start_time || !e.end_time) return false;
        return slotStartMin < toMinutes(e.end_time) && slotEndMin > toMinutes(e.start_time);
    });
    if (inPartialException) return false;

    // 2. Kiểm tra ngày làm việc chung của phòng khám (workingWeekdays từ clinic_settings)
    if (!workingWeekdays.includes(weekday)) {
        return false;
    }

    // 3. Nếu bác sĩ có cấu hình doctor_schedules riêng thì slot phải nằm trong ca làm việc đó
    if (customScheduleDocSet.has(docId)) {
        const docSchedules = schedules.filter((s) => Number(s.doctor_id) === docId);
        const withinShift = docSchedules.some(
            (s) => slotStartMin >= toMinutes(s.start_time) && slotEndMin <= toMinutes(s.end_time)
        );
        if (!withinShift) return false;
    }

    // 3. Kiểm tra giao thời gian với các lịch hẹn đã đặt
    const docBooked = bookedAppts.filter((b) => Number(b.doctor_id) === docId);
    const hasOverlap = docBooked.some(
        (b) => slotStartMin < toMinutes(b.end_time) && slotEndMin > toMinutes(b.start_time)
    );
    return !hasOverlap;
};

/**
 * Tính danh sách slot khám trong ngày (giữ nguyên format response cho GET /api/slots)
 */
export const getAvailableSlots = async ({
    doctorId = null,
    specialtyId = null,
    date,
    excludeAppointmentId = 0
}) => {
    const { todayStr, currentMinutes } = getVnNowInfo();
    const isPastDate = date < todayStr;
    const isToday = date === todayStr;

    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const workingWeekdays = clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6];
    const fallbackSlotMinutes = Number(clinicSettings.defaultSlotMinutes) || 20;

    let candidateDoctors = [];
    if (doctorId) {
        const doc = await appointmentModel.findActiveDoctorById(doctorId);
        if (doc && (!specialtyId || Number(doc.specialty_id) === Number(specialtyId))) {
            candidateDoctors = [doc];
        }
    } else if (specialtyId) {
        candidateDoctors = await appointmentModel.listActiveDoctorsBySpecialty(specialtyId);
    }

    const doctorIds = candidateDoctors.map((d) => Number(d.id));
    const weekday = getWeekdayIso(date);

    const [customScheduleDocIds, schedules, exceptions, bookedAppts] = await Promise.all([
        appointmentModel.listDoctorIdsWithCustomSchedule(doctorIds),
        appointmentModel.listSchedulesForDoctorsOnWeekday(doctorIds, weekday),
        appointmentModel.listExceptionsForDoctorsOnDate(doctorIds, date),
        appointmentModel.listActiveAppointmentsForDoctorsOnDate(
            doctorIds,
            date,
            excludeAppointmentId
        )
    ]);

    const customScheduleDocSet = new Set(customScheduleDocIds);

    return STANDARD_SLOTS.map((slot) => {
        const slotStartMin = toMinutes(slot.start);
        const isPastTimeToday = isToday && slotStartMin <= currentMinutes;

        if (isPastDate || isPastTimeToday || candidateDoctors.length === 0) {
            return {
                time: slot.start,
                label: slot.label,
                available: false,
                reason: isPastDate || isPastTimeToday ? 'past' : 'no_doctor'
            };
        }

        const freeDoctors = candidateDoctors.filter((doc) =>
            isDoctorFreeForSlot({
                doctor: doc,
                slotStartMin,
                fallbackSlotMinutes,
                weekday,
                workingWeekdays,
                customScheduleDocSet,
                schedules,
                exceptions,
                bookedAppts
            })
        );

        return {
            time: slot.start,
            label: slot.label,
            available: freeDoctors.length > 0,
            availableDoctorIds: freeDoctors.map((d) => Number(d.id)),
            reason: freeDoctors.length > 0 ? null : 'full'
        };
    });
};

/**
 * Xác định danh sách patient_id thuộc quyền của tài khoản patient đang đăng nhập
 */
const resolveAllowedPatientIdsForUser = async (userId, connection) => {
    const [myPatient, relations] = await Promise.all([
        patientModel.findByUserId(userId, connection),
        patientModel.listRelationsByAccountUserId(userId, connection)
    ]);

    if (!myPatient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }

    const allowed = new Set([Number(myPatient.id)]);
    for (const rel of relations) {
        allowed.add(Number(rel.patient_id));
    }
    return { myPatient, allowedPatientIds: Array.from(allowed) };
};

/**
 * Đặt lịch hẹn thống nhất (POST /api/appointments):
 * - Khách vãng lai: chỉ khớp hồ sơ khi trùng CẢ SĐT + họ tên; không khớp thì tạo mới (date_of_birth/gender = NULL, created_by = NULL); không lộ hồ sơ cũ.
 * - Role patient: kiểm tra chặt quyền sở hữu patientId theo req.user.id.
 * - Role receptionist/admin: được chọn patientId bất kỳ hoặc tạo hồ sơ đặt hộ.
 * - Chống đặt trùng & deadlock: khóa dòng doctors (SELECT ... FOR UPDATE) theo thứ tự id ASC trước khi kiểm tra giao giờ & INSERT.
 */
export const createAppointment = async (body, currentUser = null) => {
    const hasExplicitPatientId =
        body.patientId !== undefined && body.patientId !== null && body.patientId !== '';

    // 1. Kiểm tra phân quyền trước khi mở transaction
    if (!currentUser && hasExplicitPatientId) {
        throw createHttpError(
            'Vui lòng đăng nhập để đặt lịch theo mã hồ sơ bệnh nhân.',
            403
        );
    }

    if (
        currentUser &&
        !['patient', 'receptionist', 'admin'].includes(currentUser.role)
    ) {
        throw createHttpError('Tài khoản của bạn không có quyền thực hiện đặt lịch.', 403);
    }

    const dt = extractBookingDateTime(body);
    const { todayStr, currentMinutes } = getVnNowInfo();
    if (dt.apptDate < todayStr) {
        throw createHttpError('Không thể đặt lịch cho ngày trong quá khứ.', 400);
    }
    if (dt.apptDate === todayStr && toMinutes(dt.slotStart) <= currentMinutes) {
        throw createHttpError('Khung giờ này đã qua, vui lòng chọn khung giờ khác.', 400);
    }

    const rawSpec = body.specialtyId ?? body.specialty_id;
    const requestedSpecialtyId =
        rawSpec !== undefined && rawSpec !== null && rawSpec !== '' ? Number(rawSpec) : null;
    const requestedDoctorId =
        body.doctorId !== undefined && body.doctorId !== null && body.doctorId !== ''
            ? Number(body.doctorId)
            : null;

    if (requestedSpecialtyId) {
        const specialty = await specialtyModel.findById(requestedSpecialtyId);
        if (!specialty || !specialty.is_active) {
            throw createHttpError(
                'Chuyên khoa không tồn tại hoặc đã ngừng hoạt động.',
                400
            );
        }
    }

    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const workingWeekdays = clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6];
    const fallbackSlotMinutes = Number(clinicSettings.defaultSlotMinutes) || 20;
    const reason = toNullableTrimmed(body.reason);

    return runInTransaction(async (connection) => {
        // 2. Xác định hồ sơ bệnh nhân (targetPatientId), createdBy và source
        let targetPatientId;
        let createdBy = null;
        let source = 'online';

        if (!currentUser) {
            const guestName = String(body.patientName || body.fullName || '').trim();
            const guestPhone = String(body.patientPhone || body.phone || '')
                .trim()
                .replace(/[\s.-]/g, '');

            const matched = await patientModel.findByPhoneAndFullName(
                guestPhone,
                guestName,
                connection
            );
            if (matched) {
                targetPatientId = Number(matched.id);
            } else {
                targetPatientId = await patientModel.create(connection, {
                    patientCode: genPatientCode(),
                    userId: null,
                    fullName: guestName,
                    dateOfBirth: toNullableTrimmed(body.dateOfBirth),
                    gender: toNullableTrimmed(body.gender),
                    phone: guestPhone,
                    note: 'Tạo tự động từ đặt lịch trực tuyến (khách vãng lai) - cần đối chiếu khi check-in',
                    createdBy: null
                });
            }
            createdBy = null;
            source = 'online';
        } else if (currentUser.role === 'patient') {
            const { myPatient, allowedPatientIds } = await resolveAllowedPatientIdsForUser(
                currentUser.id,
                connection
            );
            targetPatientId = hasExplicitPatientId
                ? Number(body.patientId)
                : Number(myPatient.id);

            if (!allowedPatientIds.includes(targetPatientId)) {
                throw createHttpError(
                    'Bạn không có quyền đặt lịch cho hồ sơ bệnh nhân này.',
                    403
                );
            }
            createdBy = currentUser.id;
            source = 'online';
        } else {
            // receptionist hoặc admin đặt hộ
            createdBy = currentUser.id;
            source = body.source === 'walk_in' ? 'walk_in' : 'receptionist';

            if (hasExplicitPatientId) {
                const existingPat = await patientModel.findById(
                    Number(body.patientId),
                    connection
                );
                if (!existingPat) {
                    throw createHttpError('Không tìm thấy hồ sơ bệnh nhân.', 404);
                }
                targetPatientId = Number(existingPat.id);
            } else {
                const patName = String(body.patientName || body.fullName || '').trim();
                const patPhone = String(body.patientPhone || body.phone || '')
                    .trim()
                    .replace(/[\s.-]/g, '');
                const matched = await patientModel.findByPhoneAndFullName(
                    patPhone,
                    patName,
                    connection
                );
                targetPatientId = matched
                    ? Number(matched.id)
                    : await patientModel.create(connection, {
                          patientCode: genPatientCode(),
                          userId: null,
                          fullName: patName,
                          dateOfBirth: toNullableTrimmed(body.dateOfBirth),
                          gender: toNullableTrimmed(body.gender),
                          phone: patPhone,
                          createdBy: currentUser.id
                      });
            }
        }

        // 3. Lấy danh sách bác sĩ ứng viên (luôn sắp xếp id tăng dần để tránh deadlock khi khóa)
        let candidateIds = [];
        if (requestedDoctorId) {
            const doc = await appointmentModel.findActiveDoctorById(
                requestedDoctorId,
                connection
            );
            if (!doc) {
                throw createHttpError('Bác sĩ không tồn tại hoặc đã ngừng hoạt động.', 400);
            }
            if (requestedSpecialtyId && Number(doc.specialty_id) !== requestedSpecialtyId) {
                throw createHttpError('Bác sĩ không thuộc chuyên khoa đã chọn.', 400);
            }
            candidateIds = [Number(doc.id)];
        } else {
            const docs = await appointmentModel.listActiveDoctorsBySpecialty(
                requestedSpecialtyId,
                connection
            );
            if (!docs.length) {
                throw createHttpError(
                    'Chuyên khoa này hiện chưa có bác sĩ sẵn sàng. Vui lòng chọn chuyên khoa khác hoặc liên hệ tổng đài.',
                    409
                );
            }
            candidateIds = docs.map((d) => Number(d.id)).sort((a, b) => a - b);
        }

        // 4. Khóa dòng bác sĩ (FOR UPDATE) -> kiểm tra ca làm / ngày nghỉ / giao giờ -> INSERT
        let lastConflictMessage = 'Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.';

        for (const candId of candidateIds) {
            const lockedDoc = await appointmentModel.lockDoctorForBooking(candId, connection);
            if (!lockedDoc) continue;

            const slotMinutes = Number(lockedDoc.default_slot_minutes) || fallbackSlotMinutes;
            const win = await appointmentModel.computeSlotWindow(
                dt.startTime,
                slotMinutes,
                connection
            );

            if (Number(win.minutes_from_now) <= 0) {
                throw createHttpError(
                    'Khung giờ này đã qua, vui lòng chọn khung giờ khác.',
                    400
                );
            }

            const patientOverlap = await appointmentModel.hasPatientTimeOverlap(
                targetPatientId,
                dt.startTime,
                win.end_time,
                0,
                connection
            );
            if (patientOverlap) {
                throw createHttpError(
                    'Người bệnh này đã có lịch hẹn vào khung giờ này.',
                    409
                );
            }

            const hasException = await appointmentModel.hasDoctorExceptionConflict(
                lockedDoc.id,
                win.appt_date,
                win.start_clock,
                win.end_clock,
                connection
            );
            if (hasException) {
                lastConflictMessage = 'Bác sĩ nghỉ làm việc vào khung giờ đã chọn.';
                continue;
            }

            const inSchedule = await appointmentModel.isWithinDoctorSchedule(
                lockedDoc.id,
                win.iso_weekday,
                win.start_clock,
                win.end_clock,
                connection,
                workingWeekdays
            );
            if (!inSchedule) {
                lastConflictMessage = 'Khung giờ đã chọn nằm ngoài ca làm việc của bác sĩ.';
                continue;
            }

            const doctorOverlap = await appointmentModel.hasDoctorTimeOverlap(
                lockedDoc.id,
                dt.startTime,
                win.end_time,
                0,
                connection
            );
            if (doctorOverlap) {
                lastConflictMessage = 'Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.';
                continue;
            }

            const appointmentCode = genAppointmentCode();
            try {
                const insertedId = await appointmentModel.create(connection, {
                    appointmentCode,
                    patientId: targetPatientId,
                    doctorId: lockedDoc.id,
                    startTime: dt.startTime,
                    endTime: win.end_time,
                    source,
                    reason,
                    createdBy
                });

                await appointmentModel.createStatusLog(connection, {
                    appointmentId: insertedId,
                    changedBy: createdBy,
                    oldStatus: null,
                    newStatus: 'pending',
                    newStartTime: dt.startTime,
                    newDoctorId: lockedDoc.id,
                    reason:
                        source === 'online'
                            ? 'Đặt lịch trực tuyến'
                            : 'Lễ tân đặt lịch hẹn'
                });

                // Không trả thông tin hồ sơ bệnh nhân cũ trong response để bảo mật quyền riêng tư
                return {
                    id: insertedId,
                    code: appointmentCode,
                    appointmentCode,
                    doctorId: Number(lockedDoc.id),
                    doctorName: lockedDoc.doctor_name,
                    specialtyId: Number(lockedDoc.specialty_id),
                    specialtyName: lockedDoc.specialty_name,
                    date: dt.apptDate,
                    slotStart: dt.slotStart,
                    startTime: dt.startTime,
                    endTime: win.end_time,
                    status: 'pending'
                };
            } catch (err) {
                if (err?.code === 'ER_DUP_ENTRY') {
                    const msg = String(err.message || '').toLowerCase();
                    if (msg.includes('uq_doctor_active_slot')) {
                        lastConflictMessage =
                            'Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.';
                        continue;
                    }
                }
                throw err;
            }
        }

        throw createHttpError(lastConflictMessage, 409);
    });
};

/**
 * Chuẩn hóa đối tượng lịch hẹn trả về cho nhân viên / bệnh nhân
 */
const formatAppointmentRow = (row) => ({
    id: row.id,
    appointmentCode: row.appointment_code,
    code: row.appointment_code,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone ?? null,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyId: row.specialty_id,
    specialtyName: row.specialty_name,
    startTime: row.start_time,
    endTime: row.end_time,
    date: row.start_time ? String(row.start_time).slice(0, 10) : null,
    slotStart: row.start_time ? String(row.start_time).slice(11, 16) : null,
    status: row.status,
    source: row.source,
    reason: row.reason,
    cancelReason: row.cancel_reason,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

/**
 * Bảng chuyển trạng thái hợp lệ cho lịch hẹn
 */
const ALLOWED_STATUS_TRANSITIONS = {
    pending: ['confirmed', 'checked_in', 'cancelled', 'no_show'],
    confirmed: ['checked_in', 'cancelled', 'no_show'],
    checked_in: ['in_progress', 'cancelled', 'no_show'],
    in_progress: ['completed'],
    completed: [],
    cancelled: [],
    no_show: []
};

/**
 * Tra cứu danh sách lịch hẹn theo vai trò:
 * - patient: chỉ xem lịch thuộc các hồ sơ của mình (bản thân + người thân)
 * - doctor: mặc định lọc theo bác sĩ đó nếu không truyền doctorId/patientId
 * - receptionist / admin: xem toàn bộ theo bộ lọc
 */
export const listAppointments = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    if (currentUser.role === 'patient') {
        const { allowedPatientIds } = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (queryFilters.patientId) {
            if (!allowedPatientIds.includes(Number(queryFilters.patientId))) {
                throw createHttpError('Bạn không có quyền xem lịch hẹn của hồ sơ này', 403);
            }
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        } else {
            queryFilters.patientIds = allowedPatientIds;
        }
    } else if (currentUser.role === 'doctor') {
        if (!queryFilters.doctorId && !queryFilters.patientId) {
            const myDocId = await appointmentModel.findDoctorIdByUserId(currentUser.id);
            if (!myDocId) return [];
            queryFilters.doctorId = myDocId;
        }
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        }
    } else if (['receptionist', 'admin'].includes(currentUser.role)) {
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        }
    } else {
        throw createHttpError('Bạn không có quyền xem danh sách lịch hẹn', 403);
    }

    const rows = await appointmentModel.listAppointments(queryFilters);
    return rows.map(formatAppointmentRow);
};

/**
 * Xem chi tiết 1 lịch hẹn kèm lịch sử chuyển trạng thái & đổi lịch (appointment_status_logs)
 */
export const getAppointmentById = async (appointmentId, currentUser) => {
    const row = await appointmentModel.findDetailById(appointmentId);
    if (!row) {
        throw createHttpError('Không tìm thấy lịch hẹn', 404);
    }

    if (currentUser.role === 'patient') {
        const { allowedPatientIds } = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(row.patient_id))) {
            throw createHttpError('Không tìm thấy lịch hẹn', 404);
        }
    } else if (!['receptionist', 'doctor', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem lịch hẹn này', 403);
    }

    const logs = await appointmentModel.listStatusLogsByAppointmentId(appointmentId);
    return {
        ...formatAppointmentRow(row),
        statusLogs: logs.map((l) => ({
            id: l.id,
            oldStatus: l.old_status,
            newStatus: l.new_status,
            oldStartTime: l.old_start_time,
            newStartTime: l.new_start_time,
            oldDoctorId: l.old_doctor_id,
            newDoctorId: l.new_doctor_id,
            reason: l.reason,
            changedBy: l.changed_by,
            changedByName: l.changed_by_name,
            createdAt: l.created_at
        }))
    };
};

/**
 * Lễ tân / Admin đổi giờ hoặc đổi bác sĩ cho lịch hẹn (không bị chặn bởi cancel_before_hours)
 * Vẫn khóa dòng bác sĩ (FOR UPDATE), kiểm tra ca làm / ngày nghỉ / giao giờ và ghi appointment_status_logs
 */
export const rescheduleAppointmentByStaff = async (appointmentId, body, currentUser) => {
    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const workingWeekdays = clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6];
    const fallbackSlotMinutes = Number(clinicSettings.defaultSlotMinutes) || 20;

    const parsedDt = extractBookingDateTime(body);

    await runInTransaction(async (connection) => {
        const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
        if (!appt) {
            throw createHttpError('Không tìm thấy lịch hẹn', 404);
        }

        if (!['pending', 'confirmed'].includes(appt.status)) {
            throw createHttpError(
                'Chỉ có thể đổi lịch hẹn khi đang ở trạng thái chờ xác nhận hoặc đã xác nhận',
                400
            );
        }

        const nextDoctorId =
            body.doctorId !== undefined ? Number(body.doctorId) : Number(appt.doctor_id);
        const nextStartTime = parsedDt ? parsedDt.startTime : appt.start_time;
        const nextReason =
            body.reason !== undefined ? toNullableTrimmed(body.reason) : undefined;

        const slotChanged =
            nextDoctorId !== Number(appt.doctor_id) || nextStartTime !== appt.start_time;

        let nextEndTime = appt.end_time;
        if (slotChanged) {
            const lockedDoc = await appointmentModel.lockDoctorForBooking(
                nextDoctorId,
                connection
            );
            if (!lockedDoc) {
                throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng nhận lịch', 400);
            }

            const slotMinutes = Number(lockedDoc.default_slot_minutes) || fallbackSlotMinutes;
            const win = await appointmentModel.computeSlotWindow(
                nextStartTime,
                slotMinutes,
                connection
            );

            if (Number(win.minutes_from_now) <= 0) {
                throw createHttpError('Thời gian hẹn mới phải lớn hơn thời điểm hiện tại', 400);
            }

            nextEndTime = win.end_time;

            if (
                await appointmentModel.hasDoctorExceptionConflict(
                    nextDoctorId,
                    win.appt_date,
                    win.start_clock,
                    win.end_clock,
                    connection
                )
            ) {
                throw createHttpError('Bác sĩ nghỉ làm việc vào khung giờ đã chọn', 409);
            }

            if (
                !(await appointmentModel.isWithinDoctorSchedule(
                    nextDoctorId,
                    win.iso_weekday,
                    win.start_clock,
                    win.end_clock,
                    connection,
                    workingWeekdays
                ))
            ) {
                throw createHttpError('Khung giờ đã chọn nằm ngoài ca làm việc của bác sĩ', 409);
            }

            if (
                await appointmentModel.hasDoctorTimeOverlap(
                    nextDoctorId,
                    nextStartTime,
                    nextEndTime,
                    appointmentId,
                    connection
                )
            ) {
                throw createHttpError('Bác sĩ đã có lịch hẹn vào khung giờ này', 409);
            }

            if (
                await appointmentModel.hasPatientTimeOverlap(
                    appt.patient_id,
                    nextStartTime,
                    nextEndTime,
                    appointmentId,
                    connection
                )
            ) {
                throw createHttpError('Bệnh nhân đã có lịch hẹn khác trùng khung giờ', 409);
            }
        }

        await appointmentModel.updateReschedule(
            appointmentId,
            {
                doctorId: nextDoctorId,
                startTime: nextStartTime,
                endTime: nextEndTime,
                status: appt.status,
                reason: nextReason
            },
            connection
        );

        if (slotChanged) {
            await appointmentModel.createStatusLog(connection, {
                appointmentId,
                changedBy: currentUser.id,
                oldStatus: appt.status,
                newStatus: appt.status,
                oldStartTime: appt.start_time,
                newStartTime: nextStartTime,
                oldDoctorId: Number(appt.doctor_id),
                newDoctorId: nextDoctorId,
                reason:
                    toNullableTrimmed(body.rescheduleReason) ||
                    'Nhân viên điều chỉnh lịch hẹn'
            });

            const pat = await patientModel.findById(appt.patient_id, connection);
            if (pat?.user_id) {
                await notificationModel.create(connection, {
                    userId: pat.user_id,
                    type: 'appointment_rescheduled',
                    title: 'Lịch hẹn khám đã được cập nhật',
                    body: `Lịch hẹn ${appt.appointment_code} đã được chuyển sang ${nextStartTime.slice(0, 16)}.`
                });
            }
        }
    });

    return getAppointmentById(appointmentId, currentUser);
};

/**
 * Nhân viên chuyển trạng thái lịch hẹn (confirmed, checked_in, in_progress, completed, cancelled, no_show)
 * Kiểm tra chặt state machine, tự ghi appointment_status_logs và gửi thông báo cho bệnh nhân nếu có tài khoản
 */
export const updateAppointmentStatus = async (appointmentId, body, currentUser) => {
    const nextStatus = body.status;
    const reason = toNullableTrimmed(body.reason ?? body.cancelReason);

    await runInTransaction(async (connection) => {
        const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
        if (!appt) {
            throw createHttpError('Không tìm thấy lịch hẹn', 404);
        }

        if (appt.status === nextStatus) {
            return;
        }

        const allowedNext = ALLOWED_STATUS_TRANSITIONS[appt.status] || [];
        if (!allowedNext.includes(nextStatus)) {
            throw createHttpError(
                `Không thể chuyển trạng thái lịch hẹn từ '${appt.status}' sang '${nextStatus}'`,
                400
            );
        }

        await appointmentModel.updateStatus(appointmentId, nextStatus, reason, connection);
        await appointmentModel.createStatusLog(connection, {
            appointmentId,
            changedBy: currentUser.id,
            oldStatus: appt.status,
            newStatus: nextStatus,
            reason
        });

        if (['confirmed', 'cancelled'].includes(nextStatus)) {
            const pat = await patientModel.findById(appt.patient_id, connection);
            if (pat?.user_id) {
                await notificationModel.create(connection, {
                    userId: pat.user_id,
                    type:
                        nextStatus === 'confirmed'
                            ? 'appointment_confirmed'
                            : 'appointment_cancelled',
                    title:
                        nextStatus === 'confirmed'
                            ? 'Lịch hẹn khám đã được xác nhận'
                            : 'Lịch hẹn khám đã bị hủy',
                    body:
                        nextStatus === 'confirmed'
                            ? `Lịch hẹn ${appt.appointment_code} lúc ${appt.start_time.slice(0, 16)} đã được phòng khám xác nhận.`
                            : `Lịch hẹn ${appt.appointment_code} đã hủy. Lý do: ${reason || 'Theo điều phối phòng khám'}.`
                });
            }
        }
    });

    return getAppointmentById(appointmentId, currentUser);
};

/**
 * Hủy lịch hẹn dùng chung (POST /api/appointments/:id/cancel):
 * - Nếu là patient: kiểm tra quyền sở hữu + chính sách cancel_before_hours
 * - Nếu là receptionist / admin: hủy trực tiếp tại quầy và thông báo cho bệnh nhân
 */
export const cancelAppointment = async (appointmentId, body, currentUser) => {
    const cancelReason = String(body.reason ?? body.cancelReason).trim();

    if (currentUser.role === 'patient') {
        const [{ allowedPatientIds }, clinicSettings] = await Promise.all([
            resolveAllowedPatientIdsForUser(currentUser.id),
            clinicSettingServices.getClinicSettings()
        ]);
        const minCancelHours = Number(clinicSettings.minCancelHours ?? 2);

        await runInTransaction(async (connection) => {
            const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
            if (!appt || !allowedPatientIds.includes(Number(appt.patient_id))) {
                throw createHttpError('Không tìm thấy lịch hẹn', 404);
            }
            if (appt.status === 'cancelled') {
                throw createHttpError('Lịch hẹn này đã được hủy trước đó', 400);
            }
            if (!['pending', 'confirmed'].includes(appt.status)) {
                throw createHttpError('Không thể hủy lịch hẹn ở trạng thái hiện tại', 400);
            }
            const mins = Number(appt.minutes_until_start);
            if (mins <= 0) {
                throw createHttpError('Không thể hủy lịch hẹn đã qua giờ khám', 400);
            }
            if (mins < minCancelHours * 60) {
                throw createHttpError(
                    `Chỉ được hủy lịch trước giờ hẹn tối thiểu ${minCancelHours} giờ. Vui lòng liên hệ hotline phòng khám.`,
                    400
                );
            }

            await appointmentModel.markCancelled(appointmentId, cancelReason, connection);
            await appointmentModel.createStatusLog(connection, {
                appointmentId,
                changedBy: currentUser.id,
                oldStatus: appt.status,
                newStatus: 'cancelled',
                reason: cancelReason
            });
        });

        return getAppointmentById(appointmentId, currentUser);
    }

    if (['receptionist', 'admin'].includes(currentUser.role)) {
        return updateAppointmentStatus(
            appointmentId,
            { status: 'cancelled', reason: cancelReason },
            currentUser
        );
    }

    throw createHttpError('Bạn không có quyền hủy lịch hẹn này', 403);
};

/**
 * Chuẩn hóa đối tượng danh sách chờ (waitlist_entries)
 */
const formatWaitlistRow = (row) => ({
    id: row.id,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyName: row.specialty_name,
    desiredDate: row.desired_date,
    status: row.status,
    createdAt: row.created_at
});

/**
 * Đăng ký vào danh sách chờ khi bác sĩ kín lịch (POST /api/waitlist)
 */
export const createWaitlistEntry = async (body, currentUser) => {
    const doctorId = Number(body.doctorId);
    const desiredDate = body.desiredDate.trim();
    const { todayStr } = getVnNowInfo();

    if (desiredDate < todayStr) {
        throw createHttpError('Ngày đăng ký danh sách chờ không được ở trong quá khứ', 400);
    }

    const doctor = await appointmentModel.findActiveDoctorById(doctorId);
    if (!doctor) {
        throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng nhận lịch', 404);
    }

    let targetPatientId;
    if (currentUser.role === 'patient') {
        const { myPatient, allowedPatientIds } = await resolveAllowedPatientIdsForUser(
            currentUser.id
        );
        targetPatientId =
            body.patientId !== undefined && body.patientId !== null && body.patientId !== ''
                ? Number(body.patientId)
                : Number(myPatient.id);
        if (!allowedPatientIds.includes(targetPatientId)) {
            throw createHttpError(
                'Bạn không có quyền đăng ký danh sách chờ cho hồ sơ bệnh nhân này',
                403
            );
        }
    } else if (['receptionist', 'admin'].includes(currentUser.role)) {
        const pat = await patientModel.findById(Number(body.patientId));
        if (!pat) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }
        targetPatientId = Number(pat.id);
    } else {
        throw createHttpError('Bạn không có quyền thao tác danh sách chờ', 403);
    }

    const dup = await appointmentModel.findActiveWaitlistDuplicate(
        targetPatientId,
        doctorId,
        desiredDate
    );
    if (dup) {
        throw createHttpError(
            'Bệnh nhân đã có trong danh sách chờ của bác sĩ này vào ngày đã chọn',
            409
        );
    }

    const waitlistId = await appointmentModel.createWaitlistEntry(undefined, {
        patientId: targetPatientId,
        doctorId,
        desiredDate
    });

    const created = await appointmentModel.findWaitlistById(waitlistId);
    return formatWaitlistRow(created);
};

/**
 * Xem danh sách chờ khám (GET /api/waitlist)
 */
export const listWaitlistEntries = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    if (currentUser.role === 'patient') {
        const { allowedPatientIds } = await resolveAllowedPatientIdsForUser(currentUser.id);
        queryFilters.patientIds = allowedPatientIds;
    } else if (!['receptionist', 'doctor', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem danh sách chờ', 403);
    }

    const rows = await appointmentModel.listWaitlistEntries(queryFilters);
    return rows.map(formatWaitlistRow);
};

/**
 * Lễ tân / Admin cập nhật trạng thái danh sách chờ (offered / booked / expired) và báo thông báo cho bệnh nhân
 */
export const updateWaitlistStatus = async (waitlistId, nextStatus) => {
    const existing = await appointmentModel.findWaitlistById(waitlistId);
    if (!existing) {
        throw createHttpError('Không tìm thấy bản ghi danh sách chờ', 404);
    }

    await runInTransaction(async (connection) => {
        await appointmentModel.updateWaitlistStatus(waitlistId, nextStatus, connection);

        if (nextStatus === 'offered' && existing.patient_user_id) {
            await notificationModel.create(connection, {
                userId: existing.patient_user_id,
                type: 'waitlist_offered',
                title: 'Đã có khung giờ khám trống cho bạn',
                body: `Bác sĩ ${existing.doctor_name} đã có slot trống vào ngày ${existing.desired_date}. Vui lòng đặt lịch hoặc liên hệ lễ tân.`
            });
        }
    });

    const updated = await appointmentModel.findWaitlistById(waitlistId);
    return formatWaitlistRow(updated);
};

// =====================================================================
// CỤM 3: HÀNG CHỜ KHÁM TRONG NGÀY (queue_tickets & queue_status_logs)
// =====================================================================

/**
 * Bảng chuyển trạng thái hợp lệ cho phiếu hàng chờ khám trong ngày
 */
const QUEUE_ALLOWED_TRANSITIONS = {
    waiting: ['called', 'in_progress', 'skipped', 'cancelled'],
    called: ['in_progress', 'waiting', 'skipped', 'cancelled'],
    skipped: ['waiting', 'called', 'cancelled'],
    in_progress: ['done', 'cancelled'],
    done: [],
    cancelled: []
};

/**
 * Định dạng mã số thứ tự hiển thị (VD: 5 -> "Q-005")
 */
const formatTicketCode = (ticketNumber) =>
    `Q-${String(Number(ticketNumber) || 0).padStart(3, '0')}`;

/**
 * Che bớt họ đệm tên bệnh nhân trên màn hình TV công cộng để bảo vệ quyền riêng tư
 * (VD: "Nguyễn Đình Huy" -> "Nguyễn Đ. Huy", "Trần Mai" -> "T. Mai")
 */
const maskPatientNameForDisplay = (fullName) => {
    const parts = String(fullName || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (parts.length === 0) return 'Bệnh nhân';
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) {
        return `${parts[0].charAt(0).toUpperCase()}. ${parts[1]}`;
    }
    const first = parts[0];
    const last = parts[parts.length - 1];
    const middles = parts
        .slice(1, -1)
        .map((w) => `${w.charAt(0).toUpperCase()}.`)
        .join(' ');
    return `${first} ${middles} ${last}`;
};

/**
 * Chuẩn hóa đối tượng phiếu hàng chờ trả về cho API nội bộ / cổng bệnh nhân
 */
const formatQueueTicketRow = (row) => ({
    id: row.id,
    ticketNumber: Number(row.ticket_number),
    ticketCode: formatTicketCode(row.ticket_number),
    queueDate: row.queue_date,
    status: row.status,
    priority: Number(row.priority || 0),
    peopleAhead: Number(row.people_ahead || 0),
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyId: row.specialty_id,
    specialtyName: row.specialty_name,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone ?? null,
    appointmentId: row.appointment_id ?? null,
    appointmentCode: row.appointment_code ?? null,
    checkedInAt: row.checked_in_at,
    calledAt: row.called_at,
    finishedAt: row.finished_at,
    createdBy: row.created_by ?? null
});

/**
 * Tính thống kê nhanh số lượng phiếu theo từng trạng thái trên bảng hàng chờ
 */
const buildQueueSummary = (rows) => {
    const summary = {
        total: rows.length,
        waiting: 0,
        called: 0,
        in_progress: 0,
        done: 0,
        skipped: 0,
        cancelled: 0
    };
    for (const r of rows) {
        if (summary[r.status] !== undefined) {
            summary[r.status] += 1;
        }
    }
    return summary;
};

/**
 * Check-in cấp phiếu hàng chờ trong ngày (POST /api/queues):
 * - Nếu có appointmentId: khóa lịch hẹn, kiểm tra đúng ngày hôm nay, tự chuyển lịch hẹn sang 'checked_in' + ghi appointment_status_logs.
 * - Nếu là khách walk-in: khớp cả SĐT + họ tên hoặc tạo hồ sơ bệnh nhân mới, chặn cấp trùng phiếu đang chờ cùng bác sĩ.
 * - Khóa dòng bác sĩ (FOR UPDATE) trước khi sinh MAX(ticket_number) + 1 để chống trùng số khi nhiều quầy lễ tân bấm cùng lúc.
 */
export const createQueueTicket = async (body, currentUser) => {
    const { todayStr } = getVnNowInfo();
    const priority =
        body.priority !== undefined && body.priority !== null && body.priority !== ''
            ? Number(body.priority)
            : 0;
    const customReason = toNullableTrimmed(body.reason);

    const hasApptId =
        body.appointmentId !== undefined &&
        body.appointmentId !== null &&
        body.appointmentId !== '';

    const createdTicketId = await runInTransaction(async (connection) => {
        let targetDoctorId;
        let targetPatientId;
        let linkedAppointmentId = null;
        let logReason = customReason;

        if (hasApptId) {
            const appointmentId = Number(body.appointmentId);
            const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
            if (!appt) {
                throw createHttpError('Không tìm thấy lịch hẹn cần check-in', 404);
            }

            const existingTicket = await appointmentModel.findQueueTicketByAppointmentId(
                appointmentId,
                connection
            );
            if (existingTicket) {
                throw createHttpError(
                    `Lịch hẹn này đã được cấp số thứ tự #${existingTicket.ticket_number}`,
                    409
                );
            }

            const apptDate = String(appt.start_time).slice(0, 10);
            if (apptDate !== todayStr) {
                throw createHttpError(
                    `Chỉ có thể check-in cấp số cho lịch hẹn trong ngày hôm nay (${todayStr})`,
                    400
                );
            }

            if (!['pending', 'confirmed', 'checked_in'].includes(appt.status)) {
                throw createHttpError(
                    `Không thể check-in lịch hẹn đang ở trạng thái '${appt.status}'`,
                    400
                );
            }

            targetDoctorId =
                body.doctorId !== undefined && body.doctorId !== null && body.doctorId !== ''
                    ? Number(body.doctorId)
                    : Number(appt.doctor_id);
            targetPatientId = Number(appt.patient_id);
            linkedAppointmentId = appointmentId;

            if (appt.status !== 'checked_in') {
                await appointmentModel.updateStatus(appointmentId, 'checked_in', null, connection);
                await appointmentModel.createStatusLog(connection, {
                    appointmentId,
                    changedBy: currentUser.id,
                    oldStatus: appt.status,
                    newStatus: 'checked_in',
                    reason: customReason || 'Bệnh nhân check-in nhận số thứ tự khám'
                });
            }

            logReason = logReason || `Check-in từ lịch hẹn ${appt.appointment_code}`;
        } else {
            targetDoctorId = Number(body.doctorId);

            const hasPatientId =
                body.patientId !== undefined && body.patientId !== null && body.patientId !== '';
            if (hasPatientId) {
                const pat = await patientModel.findById(Number(body.patientId), connection);
                if (!pat) {
                    throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
                }
                targetPatientId = Number(pat.id);
            } else {
                const patName = String(body.patientName || body.fullName || '').trim();
                const patPhone = String(body.patientPhone || body.phone || '')
                    .trim()
                    .replace(/[\s.-]/g, '');

                const matched = await patientModel.findByPhoneAndFullName(
                    patPhone,
                    patName,
                    connection
                );
                if (matched) {
                    targetPatientId = Number(matched.id);
                } else {
                    targetPatientId = await patientModel.create(connection, {
                        patientCode: genPatientCode(),
                        userId: null,
                        fullName: patName,
                        dateOfBirth: toNullableTrimmed(body.dateOfBirth),
                        gender: toNullableTrimmed(body.gender),
                        phone: patPhone,
                        note: 'Tiếp nhận khám trực tiếp tại quầy (walk-in)',
                        createdBy: currentUser.id
                    });
                }
            }

            logReason = logReason || 'Tiếp nhận khám trực tiếp tại quầy (walk-in)';
        }

        // Bổ sung ngày sinh / giới tính tại quầy check-in nếu hồ sơ khách đặt online trước đó còn để NULL
        const patRecord = await patientModel.findById(targetPatientId, connection);
        if (patRecord) {
            const patchFields = {};
            if (!patRecord.date_of_birth && body.dateOfBirth) {
                patchFields.dateOfBirth = String(body.dateOfBirth).trim();
            }
            if (!patRecord.gender && body.gender) {
                patchFields.gender = String(body.gender).trim();
            }
            if (Object.keys(patchFields).length > 0) {
                await patientModel.updateById(connection, targetPatientId, patchFields);
            }
        }

        // Khóa dòng bác sĩ trước khi kiểm tra trùng phiếu & lấy số thứ tự tiếp theo
        const lockedDoc = await appointmentModel.lockDoctorForBooking(targetDoctorId, connection);
        if (!lockedDoc) {
            throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng hoạt động', 400);
        }

        // Với khách đến trực tiếp (walk-in), kiểm tra phòng khám & bác sĩ có làm việc hôm nay không
        if (!hasApptId) {
            const clinicSettings = await clinicSettingServices.getClinicSettings();
            const workingWeekdays = clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6];
            const todayIsoWeekday = getWeekdayIso(todayStr);
            if (!workingWeekdays.includes(todayIsoWeekday)) {
                throw createHttpError(
                    'Hôm nay là ngày nghỉ của phòng khám, không tiếp nhận khách khám trực tiếp',
                    400
                );
            }

            const todayExceptions = await appointmentModel.listExceptionsForDoctorsOnDate(
                [targetDoctorId],
                todayStr,
                connection
            );
            if (todayExceptions.some((e) => !e.start_time && !e.end_time)) {
                throw createHttpError(
                    'Bác sĩ đang nghỉ phép hôm nay, vui lòng chọn bác sĩ khác',
                    400
                );
            }
        }

        const activeDup = await appointmentModel.findActiveQueueDuplicateToday(
            targetPatientId,
            targetDoctorId,
            todayStr,
            connection
        );
        if (activeDup) {
            throw createHttpError(
                `Bệnh nhân đang có phiếu chờ khám #${activeDup.ticket_number} (${activeDup.status}) tại phòng bác sĩ này`,
                409
            );
        }

        const nextNumber = await appointmentModel.getNextQueueTicketNumber(
            targetDoctorId,
            todayStr,
            connection
        );

        const ticketId = await appointmentModel.createQueueTicket(connection, {
            doctorId: targetDoctorId,
            patientId: targetPatientId,
            appointmentId: linkedAppointmentId,
            queueDate: todayStr,
            ticketNumber: nextNumber,
            priority,
            createdBy: currentUser.id
        });

        await appointmentModel.createQueueStatusLog(connection, {
            ticketId,
            changedBy: currentUser.id,
            oldStatus: null,
            newStatus: 'waiting',
            oldNumber: null,
            newNumber: nextNumber,
            reason: logReason
        });

        if (patRecord?.user_id) {
            await notificationModel.create(connection, {
                userId: patRecord.user_id,
                type: 'queue_checked_in',
                title: `Đã cấp số thứ tự ${formatTicketCode(nextNumber)}`,
                body: `Bạn đã check-in khám cùng ${lockedDoc.doctor_name} (${lockedDoc.specialty_name}). Số thứ tự của bạn là #${nextNumber}.`
            });
        }

        return ticketId;
    });

    return getQueueTicketById(createdTicketId, currentUser);
};

/**
 * Xem bảng hàng chờ khám trong ngày (GET /api/queues/today)
 * - patient: chỉ xem phiếu của mình & người thân trong ngày
 * - doctor: mặc định lọc theo bác sĩ đang đăng nhập nếu không truyền doctorId
 * - receptionist / admin: xem toàn bộ theo bộ lọc
 */
export const listTodayQueues = async (filters, currentUser) => {
    const { todayStr } = getVnNowInfo();
    const targetDate = filters.date || todayStr;
    const queryFilters = {
        queueDate: targetDate,
        doctorId: filters.doctorId || null,
        specialtyId: filters.specialtyId || null,
        status: filters.status || null,
        patientIds: null
    };

    if (currentUser.role === 'patient') {
        const { allowedPatientIds } = await resolveAllowedPatientIdsForUser(currentUser.id);
        queryFilters.patientIds = allowedPatientIds;
        queryFilters.queueDate = todayStr;
    } else if (currentUser.role === 'doctor') {
        if (!queryFilters.doctorId) {
            const myDocId = await appointmentModel.findDoctorIdByUserId(currentUser.id);
            if (!myDocId) {
                return {
                    items: [],
                    meta: { date: targetDate, summary: buildQueueSummary([]) }
                };
            }
            queryFilters.doctorId = myDocId;
        }
    } else if (!['receptionist', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem hàng chờ khám', 403);
    }

    const rows = await appointmentModel.listQueueTickets(queryFilters);
    return {
        items: rows.map(formatQueueTicketRow),
        meta: {
            date: queryFilters.queueDate,
            summary: buildQueueSummary(rows)
        }
    };
};

/**
 * Dữ liệu màn hình TV hiển thị hàng chờ công cộng tại sảnh (GET /api/queues/display)
 * Chỉ hiển thị số thứ tự, họ tên đã che bớt và tên phòng/bác sĩ (không lộ SĐT, mã hồ sơ hay bệnh lý)
 */
export const listPublicQueueDisplay = async (filters) => {
    const { todayStr } = getVnNowInfo();
    const rows = await appointmentModel.listPublicDisplayQueueTickets({
        queueDate: todayStr,
        doctorId: filters.doctorId || null,
        specialtyId: filters.specialtyId || null
    });

    const items = rows.map((row) => ({
        id: row.id,
        ticketNumber: Number(row.ticket_number),
        ticketCode: formatTicketCode(row.ticket_number),
        displayPatientName: maskPatientNameForDisplay(row.patient_name),
        doctorId: row.doctor_id,
        doctorName: row.doctor_name,
        specialtyId: row.specialty_id,
        specialtyName: row.specialty_name,
        status: row.status,
        priority: Number(row.priority || 0),
        calledAt: row.called_at,
        callCount: Number(row.call_count || 0)
    }));

    return {
        items,
        meta: {
            date: todayStr,
            currentlyServing: items.filter((i) => ['in_progress', 'called'].includes(i.status)),
            waitingCount: items.filter((i) => i.status === 'waiting').length
        }
    };
};

/**
 * Xem chi tiết 1 phiếu thứ tự kèm lịch sử queue_status_logs (GET /api/queues/:id)
 */
export const getQueueTicketById = async (ticketId, currentUser) => {
    const row = await appointmentModel.findQueueTicketDetailById(ticketId);
    if (!row) {
        throw createHttpError('Không tìm thấy phiếu hàng chờ', 404);
    }

    if (currentUser.role === 'patient') {
        const { allowedPatientIds } = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(row.patient_id))) {
            throw createHttpError('Không tìm thấy phiếu hàng chờ', 404);
        }
    } else if (!['receptionist', 'doctor', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem phiếu hàng chờ này', 403);
    }

    const logs = await appointmentModel.listQueueStatusLogsByTicketId(ticketId);
    return {
        ...formatQueueTicketRow(row),
        statusLogs: logs.map((l) => ({
            id: l.id,
            oldStatus: l.old_status,
            newStatus: l.new_status,
            oldNumber: l.old_number,
            newNumber: l.new_number,
            reason: l.reason,
            changedBy: l.changed_by,
            changedByName: l.changed_by_name,
            createdAt: l.created_at
        }))
    };
};

/**
 * Gọi số / Bắt đầu khám / Hoàn tất / Bỏ qua / Hủy phiếu hàng chờ (PATCH /api/queues/:id/status)
 * Tự động ghi queue_status_logs, đồng bộ trạng thái lịch hẹn liên kết và gửi thông báo đẩy khi gọi số
 */
export const updateQueueTicketStatus = async (ticketId, body, currentUser) => {
    const nextStatus = body.status;
    const reason = toNullableTrimmed(body.reason);

    let doctorRestrictionId = null;
    if (currentUser.role === 'doctor') {
        doctorRestrictionId = await appointmentModel.findDoctorIdByUserId(currentUser.id);
        if (!doctorRestrictionId) {
            throw createHttpError('Tài khoản bác sĩ chưa gắn hồ sơ bác sĩ hợp lệ', 403);
        }
    }

    await runInTransaction(async (connection) => {
        const ticket = await appointmentModel.findQueueTicketByIdForUpdate(ticketId, connection);
        if (!ticket) {
            throw createHttpError('Không tìm thấy phiếu hàng chờ', 404);
        }

        if (
            doctorRestrictionId &&
            Number(ticket.doctor_id) !== Number(doctorRestrictionId)
        ) {
            throw createHttpError(
                'Bác sĩ chỉ được phép điều phối phiếu hàng chờ thuộc phòng khám của mình',
                403
            );
        }

        const isRecall = ticket.status === 'called' && nextStatus === 'called';
        if (ticket.status === nextStatus && !isRecall) {
            return;
        }

        if (!isRecall) {
            const allowedNext = QUEUE_ALLOWED_TRANSITIONS[ticket.status] || [];
            if (!allowedNext.includes(nextStatus)) {
                throw createHttpError(
                    `Không thể chuyển trạng thái phiếu hàng chờ từ '${ticket.status}' sang '${nextStatus}'`,
                    400
                );
            }
        }

        await appointmentModel.updateQueueTicketStatus(ticketId, nextStatus, connection);
        await appointmentModel.createQueueStatusLog(connection, {
            ticketId,
            changedBy: currentUser.id,
            oldStatus: ticket.status,
            newStatus: nextStatus,
            reason: isRecall ? reason || 'Gọi lại bệnh nhân' : reason
        });

        // Đồng bộ trạng thái sang bảng appointments nếu phiếu được check-in từ lịch hẹn
        if (ticket.appointment_id) {
            const appt = await appointmentModel.findByIdForUpdate(
                ticket.appointment_id,
                connection
            );
            if (appt) {
                let targetApptStatus = null;
                if (
                    nextStatus === 'in_progress' &&
                    ['pending', 'confirmed', 'checked_in'].includes(appt.status)
                ) {
                    targetApptStatus = 'in_progress';
                } else if (
                    nextStatus === 'done' &&
                    ['checked_in', 'in_progress'].includes(appt.status)
                ) {
                    targetApptStatus = 'completed';
                } else if (
                    nextStatus === 'cancelled' &&
                    ['pending', 'confirmed', 'checked_in'].includes(appt.status)
                ) {
                    targetApptStatus = 'cancelled';
                }

                if (targetApptStatus && appt.status !== targetApptStatus) {
                    await appointmentModel.updateStatus(
                        appt.id,
                        targetApptStatus,
                        targetApptStatus === 'cancelled'
                            ? reason || 'Hủy phiếu chờ khám tại phòng khám'
                            : null,
                        connection
                    );
                    await appointmentModel.createStatusLog(connection, {
                        appointmentId: appt.id,
                        changedBy: currentUser.id,
                        oldStatus: appt.status,
                        newStatus: targetApptStatus,
                        reason:
                            reason ||
                            `Đồng bộ tự động từ phiếu hàng chờ #${ticket.ticket_number} (${nextStatus})`
                    });
                }
            }
        }

        // Gửi thông báo cho bệnh nhân khi đến lượt gọi vào phòng khám
        if (nextStatus === 'called') {
            const detail = await appointmentModel.findQueueTicketDetailById(ticketId, connection);
            if (detail?.patient_user_id) {
                await notificationModel.create(connection, {
                    userId: detail.patient_user_id,
                    type: 'queue_called',
                    title: `Mời số thứ tự ${formatTicketCode(ticket.ticket_number)} vào khám`,
                    body: `Đã đến lượt khám của bạn cùng ${detail.doctor_name} (${detail.specialty_name}). Vui lòng di chuyển vào phòng khám.`
                });
            }
        }
    });

    return getQueueTicketById(ticketId, currentUser);
};

/**
 * Lễ tân / Admin điều chỉnh số thứ tự (ticketNumber) hoặc mức ưu tiên (priority) (PATCH /api/queues/:id/number)
 * Hỗ trợ hoán đổi vị trí an toàn (swap: true) với một phiếu đang chờ khác mà không vi phạm UNIQUE KEY uq_queue_number
 */
export const updateQueueTicketNumber = async (ticketId, body, currentUser) => {
    const reason = body.reason.trim();
    const allowSwap = body.swap === true;

    await runInTransaction(async (connection) => {
        const ticket = await appointmentModel.findQueueTicketByIdForUpdate(ticketId, connection);
        if (!ticket) {
            throw createHttpError('Không tìm thấy phiếu hàng chờ', 404);
        }

        if (!['waiting', 'called', 'skipped'].includes(ticket.status)) {
            throw createHttpError(
                'Chỉ có thể điều chỉnh thứ tự cho phiếu đang chờ, vừa gọi hoặc tạm bỏ qua',
                400
            );
        }

        // Khóa dòng bác sĩ để tuần tự hóa mọi thao tác đổi số trong cùng phòng khám bác sĩ đó
        await appointmentModel.lockDoctorForBooking(ticket.doctor_id, connection);

        const oldNumber = Number(ticket.ticket_number);
        const oldPriority = Number(ticket.priority || 0);
        const nextNumber =
            body.ticketNumber !== undefined && body.ticketNumber !== null && body.ticketNumber !== ''
                ? Number(body.ticketNumber)
                : oldNumber;
        const nextPriority =
            body.priority !== undefined && body.priority !== null && body.priority !== ''
                ? Number(body.priority)
                : oldPriority;

        if (nextNumber === oldNumber && nextPriority === oldPriority) {
            return;
        }

        if (nextNumber !== oldNumber) {
            const conflicting = await appointmentModel.findQueueTicketByNumberForUpdate(
                ticket.doctor_id,
                ticket.queue_date,
                nextNumber,
                connection
            );

            if (conflicting && Number(conflicting.id) !== Number(ticket.id)) {
                if (!allowSwap) {
                    throw createHttpError(
                        `Số thứ tự #${nextNumber} đã tồn tại trong hàng chờ hôm nay của bác sĩ này (truyền "swap": true nếu muốn hoán đổi 2 phiếu đang chờ)`,
                        409
                    );
                }

                if (!['waiting', 'skipped'].includes(conflicting.status)) {
                    throw createHttpError(
                        `Không thể hoán đổi với số thứ tự #${nextNumber} vì phiếu đó đang ở trạng thái '${conflicting.status}'`,
                        409
                    );
                }

                // Hoán đổi qua số tạm 0 để không đụng UNIQUE KEY (doctor_id, queue_date, ticket_number)
                await appointmentModel.updateQueueTicketNumberAndPriority(
                    ticket.id,
                    { ticketNumber: 0, priority: nextPriority },
                    connection
                );
                await appointmentModel.updateQueueTicketNumberAndPriority(
                    conflicting.id,
                    {
                        ticketNumber: oldNumber,
                        priority: Number(conflicting.priority || 0)
                    },
                    connection
                );
                await appointmentModel.updateQueueTicketNumberAndPriority(
                    ticket.id,
                    { ticketNumber: nextNumber, priority: nextPriority },
                    connection
                );

                await appointmentModel.createQueueStatusLog(connection, {
                    ticketId: conflicting.id,
                    changedBy: currentUser.id,
                    oldStatus: conflicting.status,
                    newStatus: conflicting.status,
                    oldNumber: nextNumber,
                    newNumber: oldNumber,
                    reason: `Hoán đổi số thứ tự với phiếu #${oldNumber}: ${reason}`
                });
            } else {
                await appointmentModel.updateQueueTicketNumberAndPriority(
                    ticket.id,
                    { ticketNumber: nextNumber, priority: nextPriority },
                    connection
                );
            }
        } else {
            await appointmentModel.updateQueueTicketNumberAndPriority(
                ticket.id,
                { ticketNumber: nextNumber, priority: nextPriority },
                connection
            );
        }

        await appointmentModel.createQueueStatusLog(connection, {
            ticketId: ticket.id,
            changedBy: currentUser.id,
            oldStatus: ticket.status,
            newStatus: ticket.status,
            oldNumber,
            newNumber: nextNumber,
            reason:
                nextPriority !== oldPriority && nextNumber === oldNumber
                    ? `[Ưu tiên ${oldPriority} -> ${nextPriority}] ${reason}`
                    : reason
        });
    });

    return getQueueTicketById(ticketId, currentUser);
};
