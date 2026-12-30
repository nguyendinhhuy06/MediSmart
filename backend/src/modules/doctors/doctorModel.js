import pool from '../../config/database.js';

/**
 * Lấy danh sách bác sĩ (mặc định chỉ lấy bác sĩ & tài khoản đang hoạt động)
 */
export const findAll = async (
    { specialtyId = null, includeInactive = false, q = null } = {},
    executor = pool
) => {
    const conditions = ['d.deleted_at IS NULL', 'u.deleted_at IS NULL'];
    const params = [];

    // Mặc định chỉ hiển thị bác sĩ có hồ sơ, tài khoản và chuyên khoa đều đang hoạt động
    if (!includeInactive) {
        conditions.push('d.is_active = 1', 'u.is_active = 1', 's.is_active = 1');
    }

    if (specialtyId !== null) {
        conditions.push('d.specialty_id = ?');
        params.push(specialtyId);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(u.full_name LIKE ? OR d.title LIKE ? OR d.license_no LIKE ? OR s.name LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT
            d.id,
            d.user_id,
            u.username,
            u.full_name,
            u.email,
            u.phone,
            u.is_active AS user_is_active,
            d.specialty_id,
            s.name AS specialty_name,
            d.license_no,
            d.title,
            d.bio,
            d.default_slot_minutes,
            d.is_active,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS display_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY d.id ASC`,
        params
    );

    return rows;
};

/**
 * Lấy chi tiết 1 bác sĩ theo ID
 */
export const findById = async (doctorId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            d.id,
            d.user_id,
            u.username,
            u.full_name,
            u.email,
            u.phone,
            u.is_active AS user_is_active,
            d.specialty_id,
            s.name AS specialty_name,
            d.license_no,
            d.title,
            d.bio,
            d.default_slot_minutes,
            d.is_active,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS display_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE d.id = ?
           AND d.deleted_at IS NULL
           AND u.deleted_at IS NULL
         LIMIT 1`,
        [doctorId]
    );

    return rows[0] || null;
};

/**
 * Lấy lịch làm việc theo thứ trong tuần của 1 bác sĩ
 */
export const listSchedulesByDoctorId = async (
    doctorId,
    { includeInactive = false } = {},
    executor = pool
) => {
    const activeClause = includeInactive ? '' : 'AND is_active = 1';
    const [rows] = await executor.execute(
        `SELECT
            id,
            doctor_id,
            weekday,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time,
            slot_minutes,
            is_active
         FROM doctor_schedules
         WHERE doctor_id = ?
           ${activeClause}
         ORDER BY weekday ASC, start_time ASC`,
        [doctorId]
    );
    return rows;
};

/**
 * Tạo mới hồ sơ bác sĩ gắn với user_id
 */
export const create = async (
    executor,
    {
        userId,
        specialtyId,
        licenseNo = null,
        title = null,
        bio = null,
        defaultSlotMinutes = 20,
        isActive = true
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO doctors
         (user_id, specialty_id, license_no, title, bio, default_slot_minutes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            userId,
            specialtyId,
            licenseNo,
            title,
            bio,
            defaultSlotMinutes,
            isActive ? 1 : 0
        ]
    );
    return result.insertId;
};

/**
 * Cập nhật một phần thông tin hồ sơ bác sĩ theo ID
 */
export const updateById = async (executor, doctorId, fields) => {
    const columnMap = {
        specialtyId: 'specialty_id',
        licenseNo: 'license_no',
        title: 'title',
        bio: 'bio',
        defaultSlotMinutes: 'default_slot_minutes'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(fields[field]);
        }
    }

    if (fields.isActive !== undefined) {
        setClauses.push('is_active = ?');
        params.push(fields.isActive ? 1 : 0);
    }

    if (setClauses.length === 0) return;

    params.push(doctorId);
    await executor.execute(
        `UPDATE doctors
         SET ${setClauses.join(', ')}
         WHERE id = ?
           AND deleted_at IS NULL`,
        params
    );
};

/**
 * Tìm 1 ca làm việc theo scheduleId và doctorId
 */
export const findScheduleByIdAndDoctor = async (scheduleId, doctorId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            doctor_id,
            weekday,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time,
            slot_minutes,
            is_active
         FROM doctor_schedules
         WHERE id = ?
           AND doctor_id = ?
         LIMIT 1`,
        [scheduleId, doctorId]
    );
    return rows[0] || null;
};

/**
 * Kiểm tra ca làm việc đang hoạt động có bị giao thời gian với ca khác cùng thứ của bác sĩ không
 */
export const hasOverlappingSchedule = async (
    doctorId,
    weekday,
    startTime,
    endTime,
    excludeScheduleId = 0,
    executor = pool
) => {
    // Điều kiện giao khoảng thời gian: start_time < newEnd AND end_time > newStart
    const [rows] = await executor.execute(
        `SELECT id
         FROM doctor_schedules
         WHERE doctor_id = ?
           AND weekday = ?
           AND is_active = 1
           AND id <> ?
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`,
        [doctorId, weekday, excludeScheduleId, `${endTime}:00`, `${startTime}:00`]
    );
    return rows.length > 0;
};

/**
 * Thêm ca làm việc mới cho bác sĩ
 */
export const createSchedule = async (
    executor,
    { doctorId, weekday, startTime, endTime, slotMinutes = 20, isActive = true }
) => {
    const [result] = await executor.execute(
        `INSERT INTO doctor_schedules
         (doctor_id, weekday, start_time, end_time, slot_minutes, is_active)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [doctorId, weekday, `${startTime}:00`, `${endTime}:00`, slotMinutes, isActive ? 1 : 0]
    );
    return result.insertId;
};

/**
 * Cập nhật ca làm việc của bác sĩ
 */
export const updateSchedule = async (
    executor,
    scheduleId,
    doctorId,
    { weekday, startTime, endTime, slotMinutes, isActive }
) => {
    await executor.execute(
        `UPDATE doctor_schedules
         SET weekday = ?,
             start_time = ?,
             end_time = ?,
             slot_minutes = ?,
             is_active = ?
         WHERE id = ?
           AND doctor_id = ?`,
        [
            weekday,
            `${startTime}:00`,
            `${endTime}:00`,
            slotMinutes,
            isActive ? 1 : 0,
            scheduleId,
            doctorId
        ]
    );
};

/**
 * Xóa một ca làm việc của bác sĩ
 */
export const deleteSchedule = async (scheduleId, doctorId, executor = pool) => {
    const [result] = await executor.execute(
        `DELETE FROM doctor_schedules WHERE id = ? AND doctor_id = ?`,
        [scheduleId, doctorId]
    );
    return result.affectedRows > 0;
};

/**
 * Lấy danh sách ngày nghỉ / ngoại lệ lịch làm việc của bác sĩ
 */
export const listExceptionsByDoctorId = async (
    doctorId,
    { from = null, to = null } = {},
    executor = pool
) => {
    const conditions = ['doctor_id = ?'];
    const params = [doctorId];

    if (from) {
        conditions.push('exception_date >= ?');
        params.push(from);
    }
    if (to) {
        conditions.push('exception_date <= ?');
        params.push(to);
    }

    const [rows] = await executor.execute(
        `SELECT
            id,
            doctor_id,
            DATE_FORMAT(exception_date, '%Y-%m-%d') AS exception_date,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time,
            reason,
            created_by,
            created_at
         FROM doctor_schedule_exceptions
         WHERE ${conditions.join(' AND ')}
         ORDER BY exception_date ASC, start_time ASC, id ASC`,
        params
    );
    return rows;
};

/**
 * Kiểm tra ngoại lệ ngày nghỉ có bị trùng ngày/khoảng giờ với ngoại lệ đã tạo không
 */
export const hasOverlappingException = async (
    doctorId,
    exceptionDate,
    startTime = null,
    endTime = null,
    executor = pool
) => {
    if (!startTime || !endTime) {
        // Nghỉ cả ngày: bị trùng nếu ngày đó đã có bất kỳ ngoại lệ nào
        const [rows] = await executor.execute(
            `SELECT id FROM doctor_schedule_exceptions
             WHERE doctor_id = ? AND exception_date = ? LIMIT 1`,
            [doctorId, exceptionDate]
        );
        return rows.length > 0;
    }

    // Nghỉ theo khung giờ: trùng nếu ngày đó đã nghỉ cả ngày hoặc giao khung giờ
    const [rows] = await executor.execute(
        `SELECT id FROM doctor_schedule_exceptions
         WHERE doctor_id = ?
           AND exception_date = ?
           AND (
               (start_time IS NULL AND end_time IS NULL)
               OR (start_time < ? AND end_time > ?)
           )
         LIMIT 1`,
        [doctorId, exceptionDate, `${endTime}:00`, `${startTime}:00`]
    );
    return rows.length > 0;
};

/**
 * Tạo ngày nghỉ / ngoại lệ lịch làm việc mới cho bác sĩ
 */
export const createException = async (
    executor,
    { doctorId, exceptionDate, startTime = null, endTime = null, reason = null, createdBy }
) => {
    const [result] = await executor.execute(
        `INSERT INTO doctor_schedule_exceptions
         (doctor_id, exception_date, start_time, end_time, reason, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            doctorId,
            exceptionDate,
            startTime ? `${startTime}:00` : null,
            endTime ? `${endTime}:00` : null,
            reason,
            createdBy
        ]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết 1 ngoại lệ lịch làm việc theo ID
 */
export const findExceptionByIdAndDoctor = async (exceptionId, doctorId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            doctor_id,
            DATE_FORMAT(exception_date, '%Y-%m-%d') AS exception_date,
            DATE_FORMAT(start_time, '%H:%i') AS start_time,
            DATE_FORMAT(end_time, '%H:%i') AS end_time,
            reason,
            created_by,
            created_at
         FROM doctor_schedule_exceptions
         WHERE id = ?
           AND doctor_id = ?
         LIMIT 1`,
        [exceptionId, doctorId]
    );
    return rows[0] || null;
};

/**
 * Xóa một ngoại lệ ngày nghỉ của bác sĩ
 */
export const deleteException = async (exceptionId, doctorId, executor = pool) => {
    const [result] = await executor.execute(
        `DELETE FROM doctor_schedule_exceptions WHERE id = ? AND doctor_id = ?`,
        [exceptionId, doctorId]
    );
    return result.affectedRows > 0;
};

/**
 * Thay thế toàn bộ lịch làm việc theo tuần của bác sĩ trong transaction
 */
export const replaceSchedules = async (executor, doctorId, schedules = []) => {
    // Xóa toàn bộ ca cũ rồi chèn lại danh sách mới để đảm bảo đồng bộ trong cùng transaction
    await executor.execute(`DELETE FROM doctor_schedules WHERE doctor_id = ?`, [doctorId]);

    for (const item of schedules) {
        await executor.execute(
            `INSERT INTO doctor_schedules
             (doctor_id, weekday, start_time, end_time, slot_minutes, is_active)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                doctorId,
                item.weekday,
                `${item.startTime}:00`,
                `${item.endTime}:00`,
                item.slotMinutes,
                item.isActive ? 1 : 0
            ]
        );
    }
};

/**
 * Tìm các lịch hẹn pending/confirmed tương lai của bác sĩ (có thể lọc theo khoảng ngày)
 */
export const findUpcomingPendingOrConfirmedAppointments = async (
    doctorId,
    { startDate = null, endDate = null } = {},
    executor = pool
) => {
    const conditions = [
        'a.doctor_id = ?',
        "a.status IN ('pending', 'confirmed')",
        'DATE(a.start_time) >= CURDATE()'
    ];
    const params = [doctorId];

    if (startDate) {
        conditions.push('DATE(a.start_time) >= ?');
        params.push(startDate);
    }
    if (endDate) {
        conditions.push('DATE(a.start_time) <= ?');
        params.push(endDate);
    }

    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            DATE_FORMAT(a.start_time, '%Y-%m-%d') AS appointment_date,
            DATE_FORMAT(a.start_time, '%H:%i') AS start_time,
            DATE_FORMAT(a.end_time, '%H:%i') AS end_time,
            a.status
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.start_time ASC`,
        params
    );
    return rows;
};

/**
 * Lấy danh sách lịch hẹn theo ID thuộc đúng bác sĩ kèm user_id của bệnh nhân để gửi thông báo
 */
export const findAppointmentsForRescheduleNotice = async (
    doctorId,
    appointmentIds,
    executor = pool
) => {
    if (!Array.isArray(appointmentIds) || appointmentIds.length === 0) return [];
    const placeholders = appointmentIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            a.id,
            a.appointment_code,
            a.patient_id,
            p.full_name AS patient_name,
            p.user_id AS patient_user_id,
            DATE_FORMAT(a.start_time, '%Y-%m-%d') AS appointment_date,
            DATE_FORMAT(a.start_time, '%H:%i') AS start_time
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.doctor_id = ?
           AND a.id IN (${placeholders})
           AND a.status IN ('pending', 'confirmed')`,
        [doctorId, ...appointmentIds]
    );
    return rows;
};
