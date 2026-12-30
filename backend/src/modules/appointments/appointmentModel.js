import pool from '../../config/database.js';

/**
 * Lấy danh sách lịch hẹn theo tập patient_id (bản thân bệnh nhân + người thân liên kết) từ bảng appointments
 */
export const listByPatientIds = async (
    patientIds,
    { status = null } = {},
    executor = pool
) => {
    if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return [];
    }

    const placeholders = patientIds.map(() => '?').join(', ');
    const params = [...patientIds];
    let statusClause = '';

    if (status) {
        statusClause = 'AND a.status = ?';
        params.push(status);
    }

    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            a.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
            DATE_FORMAT(a.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
            a.status,
            a.source,
            a.reason,
            a.cancel_reason,
            a.created_at,
            a.updated_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE a.patient_id IN (${placeholders})
           ${statusClause}
         ORDER BY a.start_time DESC, a.id DESC`,
        params
    );

    return rows;
};

/**
 * Lấy thông tin 1 lịch hẹn kèm khóa dòng (FOR UPDATE) và số phút còn lại tới giờ hẹn
 */
export const findByIdForUpdate = async (appointmentId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            a.doctor_id,
            a.status,
            DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
            DATE_FORMAT(a.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
            TIMESTAMPDIFF(MINUTE, NOW(), a.start_time) AS minutes_until_start
         FROM appointments a
         WHERE a.id = ?
         LIMIT 1
         FOR UPDATE`,
        [appointmentId]
    );
    return rows[0] || null;
};

/**
 * Lấy chi tiết đầy đủ 1 lịch hẹn theo ID
 */
export const findDetailById = async (appointmentId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            a.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
            DATE_FORMAT(a.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
            a.status,
            a.source,
            a.reason,
            a.cancel_reason,
            a.created_by,
            a.created_at,
            a.updated_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE a.id = ?
         LIMIT 1`,
        [appointmentId]
    );
    return rows[0] || null;
};

/**
 * Cập nhật trạng thái lịch hẹn sang cancelled và lưu lý do hủy
 */
export const markCancelled = async (appointmentId, cancelReason, executor) => {
    await executor.execute(
        `UPDATE appointments
         SET status = 'cancelled',
             cancel_reason = ?
         WHERE id = ?`,
        [cancelReason, appointmentId]
    );
};

/**
 * Ghi nhật ký thay đổi trạng thái/đổi lịch vào bảng appointment_status_logs
 * (changedBy có thể là NULL nếu khách vãng lai đặt lịch trực tuyến)
 */
export const createStatusLog = async (
    executor,
    {
        appointmentId,
        changedBy = null,
        oldStatus = null,
        newStatus,
        oldStartTime = null,
        newStartTime = null,
        oldDoctorId = null,
        newDoctorId = null,
        reason = null
    }
) => {
    await executor.execute(
        `INSERT INTO appointment_status_logs
         (appointment_id, changed_by, old_status, new_status, old_start_time, new_start_time, old_doctor_id, new_doctor_id, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            appointmentId,
            changedBy,
            oldStatus,
            newStatus,
            oldStartTime,
            newStartTime,
            oldDoctorId,
            newDoctorId,
            reason
        ]
    );
};

/**
 * Tìm bác sĩ đang hoạt động kèm thông tin chuyên khoa (không khóa dòng, dùng cho đọc/tính slot)
 */
export const findActiveDoctorById = async (doctorId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            d.id,
            d.specialty_id,
            d.default_slot_minutes,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS doctor_name,
            s.name AS specialty_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE d.id = ?
           AND s.is_active = 1
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND u.is_active = 1
           AND u.deleted_at IS NULL
         LIMIT 1`,
        [doctorId]
    );
    return rows[0] || null;
};

/**
 * Khóa dòng bác sĩ (SELECT ... FOR UPDATE trên khóa chính doctors.id) trước khi kiểm tra giao giờ & INSERT.
 * Tránh gap-lock deadlock của InnoDB khi 2 request đồng thời cùng đặt vào khung giờ đang trống.
 */
export const lockDoctorForBooking = async (doctorId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            d.id,
            d.specialty_id,
            d.default_slot_minutes,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS doctor_name,
            s.name AS specialty_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE d.id = ?
           AND s.is_active = 1
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND u.is_active = 1
           AND u.deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [doctorId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách bác sĩ đang hoạt động thuộc một chuyên khoa đang mở (sắp xếp id ASC để khóa theo thứ tự cố định)
 */
export const listActiveDoctorsBySpecialty = async (specialtyId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            d.id,
            d.specialty_id,
            d.default_slot_minutes,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS doctor_name,
            s.name AS specialty_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE d.specialty_id = ?
           AND s.is_active = 1
           AND d.is_active = 1
           AND d.deleted_at IS NULL
           AND u.is_active = 1
           AND u.deleted_at IS NULL
         ORDER BY d.id ASC`,
        [specialtyId]
    );
    return rows;
};

/**
 * Tính end_time và số phút cách hiện tại của mốc start_time ngay trên MySQL
 */
export const computeSlotWindow = async (startTime, slotMinutes, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            DATE_FORMAT(DATE_ADD(?, INTERVAL ? MINUTE), '%Y-%m-%d %H:%i:%s') AS end_time,
            TIMESTAMPDIFF(MINUTE, NOW(), ?) AS minutes_from_now,
            WEEKDAY(?) + 1 AS iso_weekday,
            DATE_FORMAT(?, '%Y-%m-%d') AS appt_date,
            DATE_FORMAT(?, '%H:%i:%s') AS start_clock,
            DATE_FORMAT(DATE_ADD(?, INTERVAL ? MINUTE), '%H:%i:%s') AS end_clock`,
        [startTime, slotMinutes, startTime, startTime, startTime, startTime, startTime, slotMinutes]
    );
    return rows[0];
};

/**
 * Kiểm tra bác sĩ có lịch nghỉ (cả ngày hoặc trùng khoảng giờ) vào ngày khám không
 */
export const hasDoctorExceptionConflict = async (
    doctorId,
    apptDate,
    startClock,
    endClock,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM doctor_schedule_exceptions
         WHERE doctor_id = ?
           AND exception_date = ?
           AND (
               (start_time IS NULL AND end_time IS NULL)
               OR (? < end_time AND ? > start_time)
           )
         LIMIT 1`,
        [doctorId, apptDate, startClock, endClock]
    );
    return rows.length > 0;
};

/**
 * Kiểm tra khung giờ có nằm trong ca làm việc của bác sĩ không.
 * Nếu bác sĩ chưa có cấu hình riêng trong doctor_schedules: đối chiếu theo workingWeekdays của phòng khám.
 */
export const isWithinDoctorSchedule = async (
    doctorId,
    isoWeekday,
    startClock,
    endClock,
    executor = pool,
    workingWeekdays = [1, 2, 3, 4, 5, 6]
) => {
    const [anyRows] = await executor.execute(
        `SELECT id FROM doctor_schedules WHERE doctor_id = ? AND is_active = 1 LIMIT 1`,
        [doctorId]
    );

    if (anyRows.length === 0) {
        return workingWeekdays.includes(Number(isoWeekday));
    }

    const [matchRows] = await executor.execute(
        `SELECT id
         FROM doctor_schedules
         WHERE doctor_id = ?
           AND weekday = ?
           AND is_active = 1
           AND start_time <= ?
           AND end_time >= ?
         LIMIT 1`,
        [doctorId, isoWeekday, startClock, endClock]
    );
    return matchRows.length > 0;
};

/**
 * Kiểm tra bác sĩ đã có lịch hẹn khác (còn hiệu lực) giao với khoảng [startTime, endTime) chưa.
 * Gọi SAU khi đã lockDoctorForBooking(doctorId) trong transaction để tránh gap-lock deadlock.
 */
export const hasDoctorTimeOverlap = async (
    doctorId,
    startTime,
    endTime,
    excludeAppointmentId,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM appointments
         WHERE doctor_id = ?
           AND id <> ?
           AND status NOT IN ('cancelled', 'no_show')
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`,
        [doctorId, excludeAppointmentId, endTime, startTime]
    );
    return rows.length > 0;
};

/**
 * Kiểm tra bệnh nhân đã có lịch hẹn khác (còn hiệu lực) giao với khoảng [startTime, endTime) chưa
 */
export const hasPatientTimeOverlap = async (
    patientId,
    startTime,
    endTime,
    excludeAppointmentId,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM appointments
         WHERE patient_id = ?
           AND id <> ?
           AND status NOT IN ('cancelled', 'no_show')
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`,
        [patientId, excludeAppointmentId, endTime, startTime]
    );
    return rows.length > 0;
};

/**
 * Batch: danh sách doctor_id đã có ít nhất 1 ca làm việc cấu hình riêng trong doctor_schedules
 */
export const listDoctorIdsWithCustomSchedule = async (doctorIds, executor = pool) => {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT DISTINCT doctor_id
         FROM doctor_schedules
         WHERE doctor_id IN (${placeholders})
           AND is_active = 1`,
        doctorIds
    );
    return rows.map((r) => Number(r.doctor_id));
};

/**
 * Batch: lấy các ca làm việc trong thứ isoWeekday của danh sách bác sĩ
 */
export const listSchedulesForDoctorsOnWeekday = async (doctorIds, weekday, executor = pool) => {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            doctor_id,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time,
            slot_minutes
         FROM doctor_schedules
         WHERE doctor_id IN (${placeholders})
           AND weekday = ?
           AND is_active = 1`,
        [...doctorIds, weekday]
    );
    return rows;
};

/**
 * Batch: lấy danh sách ngày nghỉ / ngoại lệ của các bác sĩ trong ngày date
 */
export const listExceptionsForDoctorsOnDate = async (doctorIds, date, executor = pool) => {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            doctor_id,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time
         FROM doctor_schedule_exceptions
         WHERE doctor_id IN (${placeholders})
           AND exception_date = ?`,
        [...doctorIds, date]
    );
    return rows;
};

/**
 * Batch: lấy các lịch hẹn còn hiệu lực của danh sách bác sĩ trong ngày date (chuẩn schema.sql)
 */
export const listActiveAppointmentsForDoctorsOnDate = async (
    doctorIds,
    date,
    excludeAppointmentId = 0,
    executor = pool
) => {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(', ');
    const dayStart = `${date} 00:00:00`;
    const dayEnd = `${date} 23:59:59`;

    const [rows] = await executor.execute(
        `SELECT
            doctor_id,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time
         FROM appointments
         WHERE doctor_id IN (${placeholders})
           AND id <> ?
           AND status NOT IN ('cancelled', 'no_show')
           AND start_time <= ?
           AND end_time >= ?`,
        [...doctorIds, excludeAppointmentId, dayEnd, dayStart]
    );
    return rows;
};

/**
 * Cập nhật giờ khám / bác sĩ / lý do khám khi đổi lịch hẹn
 */
export const updateReschedule = async (
    appointmentId,
    { doctorId, startTime, endTime, status, reason },
    executor
) => {
    const setClauses = ['doctor_id = ?', 'start_time = ?', 'end_time = ?', 'status = ?'];
    const params = [doctorId, startTime, endTime, status];

    if (reason !== undefined) {
        setClauses.push('reason = ?');
        params.push(reason);
    }

    params.push(appointmentId);
    await executor.execute(
        `UPDATE appointments
         SET ${setClauses.join(', ')}
         WHERE id = ?`,
        params
    );
};

/**
 * Lấy danh sách lịch hẹn sắp tới (pending/confirmed, start_time >= NOW()) của bệnh nhân và người thân
 */
export const listUpcomingByPatientIds = async (patientIds, executor = pool) => {
    if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return [];
    }

    const placeholders = patientIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            a.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
            DATE_FORMAT(a.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
            a.status,
            a.source,
            a.reason,
            a.cancel_reason,
            a.created_at,
            a.updated_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE a.patient_id IN (${placeholders})
           AND a.status IN ('pending', 'confirmed')
           AND a.start_time >= NOW()
         ORDER BY a.start_time ASC, a.id ASC`,
        patientIds
    );
    return rows;
};

/**
 * Lấy phiếu thứ tự khám đang hoạt động trong ngày hôm nay (nếu bệnh nhân đã check-in tại phòng khám)
 */
export const findActiveQueueTicketTodayByPatientIds = async (patientIds, executor = pool) => {
    if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return null;
    }

    const placeholders = patientIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            qt.id,
            qt.patient_id,
            p.full_name AS patient_name,
            qt.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            DATE_FORMAT(qt.queue_date, '%Y-%m-%d') AS queue_date,
            qt.ticket_number,
            qt.status,
            qt.priority,
            qt.checked_in_at,
            (
                SELECT COUNT(*)
                FROM queue_tickets q2
                WHERE q2.doctor_id = qt.doctor_id
                  AND q2.queue_date = qt.queue_date
                  AND q2.status = 'waiting'
                  AND (
                      q2.priority > qt.priority
                      OR (q2.priority = qt.priority AND q2.ticket_number < qt.ticket_number)
                  )
            ) AS people_ahead
         FROM queue_tickets qt
         JOIN patients p ON p.id = qt.patient_id
         JOIN doctors d ON d.id = qt.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE qt.patient_id IN (${placeholders})
           AND qt.queue_date = CURDATE()
           AND qt.status IN ('waiting', 'called', 'in_progress')
         ORDER BY FIELD(qt.status, 'in_progress', 'called', 'waiting'), qt.ticket_number ASC
         LIMIT 1`,
        patientIds
    );
    return rows[0] || null;
};

/**
 * Tạo lịch hẹn mới chuẩn theo schema.sql (createdBy = NULL khi khách vãng lai đặt trực tuyến)
 */
export const create = async (
    executor,
    {
        appointmentCode,
        patientId,
        doctorId,
        startTime,
        endTime,
        source = 'online',
        reason = null,
        createdBy = null
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO appointments
         (appointment_code, patient_id, doctor_id, start_time, end_time, status, source, reason, created_by)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        [appointmentCode, patientId, doctorId, startTime, endTime, source, reason, createdBy]
    );
    return result.insertId;
};

/**
 * Tìm doctor_id gắn với user_id của tài khoản bác sĩ đang đăng nhập
 */
export const findDoctorIdByUserId = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id FROM doctors WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
        [userId]
    );
    return rows[0]?.id || null;
};

/**
 * Lấy danh sách lịch hẹn đa điều kiện cho Lễ tân / Bác sĩ / Admin / Bệnh nhân (bảng appointments)
 */
export const listAppointments = async (
    {
        patientIds = null,
        doctorId = null,
        specialtyId = null,
        status = null,
        source = null,
        date = null,
        from = null,
        to = null,
        q = null,
        limit = 100
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`a.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (doctorId) {
        conditions.push('a.doctor_id = ?');
        params.push(doctorId);
    }

    if (specialtyId) {
        conditions.push('d.specialty_id = ?');
        params.push(specialtyId);
    }

    if (status) {
        conditions.push('a.status = ?');
        params.push(status);
    }

    if (source) {
        conditions.push('a.source = ?');
        params.push(source);
    }

    if (date) {
        conditions.push('a.start_time BETWEEN ? AND ?');
        params.push(`${date} 00:00:00`, `${date} 23:59:59`);
    } else {
        if (from) {
            conditions.push('a.start_time >= ?');
            params.push(`${from} 00:00:00`);
        }
        if (to) {
            conditions.push('a.start_time <= ?');
            params.push(`${to} 23:59:59`);
        }
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(a.appointment_code LIKE ? OR p.full_name LIKE ? OR p.phone LIKE ? OR p.patient_code LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            a.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
            DATE_FORMAT(a.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
            a.status,
            a.source,
            a.reason,
            a.cancel_reason,
            a.created_by,
            a.created_at,
            a.updated_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.start_time DESC, a.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Lấy lịch sử thay đổi trạng thái và đổi lịch của 1 lịch hẹn
 */
export const listStatusLogsByAppointmentId = async (appointmentId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            asl.id,
            asl.old_status,
            asl.new_status,
            DATE_FORMAT(asl.old_start_time, '%Y-%m-%d %H:%i:%s') AS old_start_time,
            DATE_FORMAT(asl.new_start_time, '%Y-%m-%d %H:%i:%s') AS new_start_time,
            asl.old_doctor_id,
            asl.new_doctor_id,
            asl.reason,
            asl.changed_by,
            u.full_name AS changed_by_name,
            asl.created_at
         FROM appointment_status_logs asl
         LEFT JOIN users u ON u.id = asl.changed_by
         WHERE asl.appointment_id = ?
         ORDER BY asl.created_at ASC, asl.id ASC`,
        [appointmentId]
    );
    return rows;
};

/**
 * Cập nhật trạng thái bất kỳ của lịch hẹn (kèm cancel_reason nếu status = 'cancelled')
 */
export const updateStatus = async (
    appointmentId,
    newStatus,
    cancelReason = null,
    executor = pool
) => {
    if (newStatus === 'cancelled') {
        await executor.execute(
            `UPDATE appointments SET status = 'cancelled', cancel_reason = ? WHERE id = ?`,
            [cancelReason, appointmentId]
        );
    } else {
        await executor.execute(
            `UPDATE appointments SET status = ? WHERE id = ?`,
            [newStatus, appointmentId]
        );
    }
};

/**
 * Kiểm tra bệnh nhân đã đăng ký danh sách chờ còn hiệu lực cùng bác sĩ & ngày chưa
 */
export const findActiveWaitlistDuplicate = async (
    patientId,
    doctorId,
    desiredDate,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM waitlist_entries
         WHERE patient_id = ?
           AND doctor_id = ?
           AND desired_date = ?
           AND status IN ('waiting', 'offered')
         LIMIT 1`,
        [patientId, doctorId, desiredDate]
    );
    return rows[0] || null;
};

/**
 * Thêm một lượt vào danh sách chờ (waitlist_entries)
 */
export const createWaitlistEntry = async (
    executor = pool,
    { patientId, doctorId, desiredDate }
) => {
    const [result] = await executor.execute(
        `INSERT INTO waitlist_entries (patient_id, doctor_id, desired_date, status)
         VALUES (?, ?, ?, 'waiting')`,
        [patientId, doctorId, desiredDate]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết 1 dòng danh sách chờ theo ID
 */
export const findWaitlistById = async (waitlistId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            w.id,
            w.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            w.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            DATE_FORMAT(w.desired_date, '%Y-%m-%d') AS desired_date,
            w.status,
            w.created_at
         FROM waitlist_entries w
         JOIN patients p ON p.id = w.patient_id
         JOIN doctors d ON d.id = w.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE w.id = ?
         LIMIT 1`,
        [waitlistId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách chờ khám theo bộ lọc (bác sĩ, ngày mong muốn, trạng thái, hoặc tập patientIds)
 */
export const listWaitlistEntries = async (
    { patientIds = null, doctorId = null, desiredDate = null, status = null } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`w.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (doctorId) {
        conditions.push('w.doctor_id = ?');
        params.push(doctorId);
    }

    if (desiredDate) {
        conditions.push('w.desired_date = ?');
        params.push(desiredDate);
    }

    if (status) {
        conditions.push('w.status = ?');
        params.push(status);
    }

    const [rows] = await executor.execute(
        `SELECT
            w.id,
            w.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            w.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            DATE_FORMAT(w.desired_date, '%Y-%m-%d') AS desired_date,
            w.status,
            w.created_at
         FROM waitlist_entries w
         JOIN patients p ON p.id = w.patient_id
         JOIN doctors d ON d.id = w.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY w.desired_date ASC, w.created_at ASC, w.id ASC`,
        params
    );
    return rows;
};

/**
 * Cập nhật trạng thái dòng danh sách chờ
 */
export const updateWaitlistStatus = async (waitlistId, status, executor = pool) => {
    await executor.execute(
        `UPDATE waitlist_entries SET status = ? WHERE id = ?`,
        [status, waitlistId]
    );
};

// =====================================================================
// CỤM 3: HÀNG CHỜ KHÁM TRONG NGÀY (queue_tickets & queue_status_logs)
// =====================================================================

/**
 * Kiểm tra lịch hẹn đã được check-in cấp phiếu hàng chờ chưa
 */
export const findQueueTicketByAppointmentId = async (appointmentId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, ticket_number, status
         FROM queue_tickets
         WHERE appointment_id = ?
         LIMIT 1`,
        [appointmentId]
    );
    return rows[0] || null;
};

/**
 * Kiểm tra bệnh nhân đã có phiếu hàng chờ đang hoạt động (waiting/called/in_progress) ở cùng bác sĩ trong ngày chưa
 */
export const findActiveQueueDuplicateToday = async (
    patientId,
    doctorId,
    queueDate,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT id, ticket_number, status
         FROM queue_tickets
         WHERE patient_id = ?
           AND doctor_id = ?
           AND queue_date = ?
           AND status IN ('waiting', 'called', 'in_progress')
         LIMIT 1`,
        [patientId, doctorId, queueDate]
    );
    return rows[0] || null;
};

/**
 * Tính số thứ tự tiếp theo của bác sĩ trong ngày (GỌI SAU khi đã lockDoctorForBooking trong transaction)
 */
export const getNextQueueTicketNumber = async (doctorId, queueDate, executor) => {
    const [rows] = await executor.execute(
        `SELECT COALESCE(MAX(ticket_number), 0) + 1 AS next_number
         FROM queue_tickets
         WHERE doctor_id = ?
           AND queue_date = ?`,
        [doctorId, queueDate]
    );
    return Number(rows[0]?.next_number || 1);
};

/**
 * Tạo phiếu thứ tự hàng chờ mới vào bảng queue_tickets
 */
export const createQueueTicket = async (
    executor,
    {
        doctorId,
        patientId,
        appointmentId = null,
        queueDate,
        ticketNumber,
        priority = 0,
        createdBy = null
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO queue_tickets
         (doctor_id, patient_id, appointment_id, queue_date, ticket_number, status, priority, created_by)
         VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?)`,
        [doctorId, patientId, appointmentId, queueDate, ticketNumber, priority, createdBy]
    );
    return result.insertId;
};

/**
 * Ghi nhật ký thay đổi trạng thái / điều chỉnh số thứ tự vào bảng bất biến queue_status_logs
 */
export const createQueueStatusLog = async (
    executor,
    {
        ticketId,
        changedBy = null,
        oldStatus = null,
        newStatus,
        oldNumber = null,
        newNumber = null,
        reason = null
    }
) => {
    await executor.execute(
        `INSERT INTO queue_status_logs
         (ticket_id, changed_by, old_status, new_status, old_number, new_number, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [ticketId, changedBy, oldStatus, newStatus, oldNumber, newNumber, reason]
    );
};

/**
 * Lấy và khóa dòng phiếu hàng chờ theo ID (FOR UPDATE) trong transaction
 */
export const findQueueTicketByIdForUpdate = async (ticketId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            doctor_id,
            patient_id,
            appointment_id,
            DATE_FORMAT(queue_date, '%Y-%m-%d') AS queue_date,
            ticket_number,
            status,
            priority,
            called_at,
            finished_at
         FROM queue_tickets
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [ticketId]
    );
    return rows[0] || null;
};

/**
 * Tìm và khóa dòng phiếu hàng chờ đang giữ một ticket_number cụ thể của bác sĩ trong ngày (FOR UPDATE)
 */
export const findQueueTicketByNumberForUpdate = async (
    doctorId,
    queueDate,
    ticketNumber,
    executor
) => {
    const [rows] = await executor.execute(
        `SELECT id, ticket_number, status, priority
         FROM queue_tickets
         WHERE doctor_id = ?
           AND queue_date = ?
           AND ticket_number = ?
         LIMIT 1
         FOR UPDATE`,
        [doctorId, queueDate, ticketNumber]
    );
    return rows[0] || null;
};

/**
 * Lấy thông tin chi tiết 1 phiếu hàng chờ kèm số người đang chờ phía trước
 */
export const findQueueTicketDetailById = async (ticketId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            qt.id,
            qt.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            qt.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            qt.appointment_id,
            a.appointment_code,
            DATE_FORMAT(qt.queue_date, '%Y-%m-%d') AS queue_date,
            qt.ticket_number,
            qt.status,
            qt.priority,
            qt.checked_in_at,
            qt.called_at,
            qt.finished_at,
            qt.created_by,
            CASE
                WHEN qt.status = 'waiting' THEN (
                    SELECT COUNT(*)
                    FROM queue_tickets q2
                    WHERE q2.doctor_id = qt.doctor_id
                      AND q2.queue_date = qt.queue_date
                      AND q2.status = 'waiting'
                      AND (
                          q2.priority > qt.priority
                          OR (q2.priority = qt.priority AND q2.ticket_number < qt.ticket_number)
                      )
                )
                ELSE 0
            END AS people_ahead
         FROM queue_tickets qt
         JOIN patients p ON p.id = qt.patient_id
         JOIN doctors d ON d.id = qt.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         LEFT JOIN appointments a ON a.id = qt.appointment_id
         WHERE qt.id = ?
         LIMIT 1`,
        [ticketId]
    );
    return rows[0] || null;
};

/**
 * Lấy lịch sử thay đổi trạng thái và điều chỉnh thứ tự của một phiếu hàng chờ
 */
export const listQueueStatusLogsByTicketId = async (ticketId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            qsl.id,
            qsl.old_status,
            qsl.new_status,
            qsl.old_number,
            qsl.new_number,
            qsl.reason,
            qsl.changed_by,
            u.full_name AS changed_by_name,
            qsl.created_at
         FROM queue_status_logs qsl
         LEFT JOIN users u ON u.id = qsl.changed_by
         WHERE qsl.ticket_id = ?
         ORDER BY qsl.created_at ASC, qsl.id ASC`,
        [ticketId]
    );
    return rows;
};

/**
 * Lấy bảng hàng chờ khám trong ngày theo bộ lọc (bác sĩ, chuyên khoa, trạng thái, hoặc tập patientIds)
 */
export const listQueueTickets = async (
    {
        queueDate,
        doctorId = null,
        specialtyId = null,
        status = null,
        patientIds = null
    },
    executor = pool
) => {
    const conditions = ['qt.queue_date = ?'];
    const params = [queueDate];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`qt.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (doctorId) {
        conditions.push('qt.doctor_id = ?');
        params.push(doctorId);
    }

    if (specialtyId) {
        conditions.push('d.specialty_id = ?');
        params.push(specialtyId);
    }

    if (status) {
        conditions.push('qt.status = ?');
        params.push(status);
    }

    const [rows] = await executor.execute(
        `SELECT
            qt.id,
            qt.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            qt.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            qt.appointment_id,
            a.appointment_code,
            DATE_FORMAT(qt.queue_date, '%Y-%m-%d') AS queue_date,
            qt.ticket_number,
            qt.status,
            qt.priority,
            qt.checked_in_at,
            qt.called_at,
            qt.finished_at,
            qt.created_by,
            CASE
                WHEN qt.status = 'waiting' THEN (
                    SELECT COUNT(*)
                    FROM queue_tickets q2
                    WHERE q2.doctor_id = qt.doctor_id
                      AND q2.queue_date = qt.queue_date
                      AND q2.status = 'waiting'
                      AND (
                          q2.priority > qt.priority
                          OR (q2.priority = qt.priority AND q2.ticket_number < qt.ticket_number)
                      )
                )
                ELSE 0
            END AS people_ahead
         FROM queue_tickets qt
         JOIN patients p ON p.id = qt.patient_id
         JOIN doctors d ON d.id = qt.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         LEFT JOIN appointments a ON a.id = qt.appointment_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
            FIELD(qt.status, 'in_progress', 'called', 'waiting', 'skipped', 'done', 'cancelled'),
            qt.priority DESC,
            qt.ticket_number ASC`,
        params
    );
    return rows;
};

/**
 * Lấy danh sách phiếu hàng chờ đang hoạt động cho màn hình TV công cộng tại sảnh (chỉ lấy trường tối thiểu)
 */
export const listPublicDisplayQueueTickets = async (
    { queueDate, doctorId = null, specialtyId = null },
    executor = pool
) => {
    const conditions = [
        'qt.queue_date = ?',
        "qt.status IN ('in_progress', 'called', 'waiting')"
    ];
    const params = [queueDate];

    if (doctorId) {
        conditions.push('qt.doctor_id = ?');
        params.push(doctorId);
    }

    if (specialtyId) {
        conditions.push('d.specialty_id = ?');
        params.push(specialtyId);
    }

    const [rows] = await executor.execute(
        `SELECT
            qt.id,
            qt.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            p.full_name AS patient_name,
            DATE_FORMAT(qt.queue_date, '%Y-%m-%d') AS queue_date,
            qt.ticket_number,
            qt.status,
            qt.priority,
            qt.called_at,
            (
                SELECT COUNT(*)
                FROM queue_status_logs qsl
                WHERE qsl.ticket_id = qt.id AND qsl.new_status = 'called'
            ) AS call_count
         FROM queue_tickets qt
         JOIN patients p ON p.id = qt.patient_id
         JOIN doctors d ON d.id = qt.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
            qt.doctor_id ASC,
            FIELD(qt.status, 'in_progress', 'called', 'waiting'),
            qt.priority DESC,
            qt.ticket_number ASC`,
        params
    );
    return rows;
};

/**
 * Cập nhật trạng thái phiếu hàng chờ và tự động đóng dấu thời gian called_at / finished_at
 */
export const updateQueueTicketStatus = async (ticketId, nextStatus, executor) => {
    if (nextStatus === 'called') {
        await executor.execute(
            `UPDATE queue_tickets
             SET status = 'called',
                 called_at = NOW()
             WHERE id = ?`,
            [ticketId]
        );
    } else if (nextStatus === 'in_progress') {
        await executor.execute(
            `UPDATE queue_tickets
             SET status = 'in_progress',
                 called_at = COALESCE(called_at, NOW())
             WHERE id = ?`,
            [ticketId]
        );
    } else if (['done', 'cancelled'].includes(nextStatus)) {
        await executor.execute(
            `UPDATE queue_tickets
             SET status = ?,
                 finished_at = NOW()
             WHERE id = ?`,
            [nextStatus, ticketId]
        );
    } else {
        await executor.execute(
            `UPDATE queue_tickets
             SET status = ?
             WHERE id = ?`,
            [nextStatus, ticketId]
        );
    }
};

/**
 * Cập nhật số thứ tự (ticket_number) và/hoặc mức ưu tiên (priority) của phiếu hàng chờ
 */
export const updateQueueTicketNumberAndPriority = async (
    ticketId,
    { ticketNumber, priority },
    executor
) => {
    await executor.execute(
        `UPDATE queue_tickets
         SET ticket_number = ?,
             priority = ?
         WHERE id = ?`,
        [ticketNumber, priority, ticketId]
    );
};
