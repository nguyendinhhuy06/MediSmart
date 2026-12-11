import pool from '../config/database.js';

/**
 * Lấy danh sách chuyên khoa đang hoạt động
 */
export async function listActiveSpecialties() {
    const [rows] = await pool.query(
        `SELECT id, name, description
         FROM specialties
         WHERE is_active = 1
         ORDER BY id ASC`
    );
    return rows;
}

/**
 * Lấy danh sách bác sĩ theo specialty_id (lọc theo khóa ngoại, không so sánh chuỗi)
 */
export async function listDoctorsBySpecialty(specialtyId) {
    const params = [];
    let where = 'WHERE d.is_active = 1 AND d.deleted_at IS NULL';
    if (specialtyId !== null && specialtyId !== undefined && specialtyId !== '') {
        where += ' AND d.specialty_id = ?';
        params.push(Number(specialtyId));
    }
    const [rows] = await pool.query(
        `SELECT d.id,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name, CONCAT('Bác sĩ #', d.id)) AS name,
                d.specialty_id,
                s.name AS specialty_name
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         ${where}
         ORDER BY d.id ASC`,
        params
    );
    return rows;
}

export async function findDoctorById(doctorId) {
    const [rows] = await pool.query(
        `SELECT d.id,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name, CONCAT('Bác sĩ #', d.id)) AS name,
                d.specialty_id,
                d.is_active,
                d.deleted_at
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         WHERE d.id = ?
         LIMIT 1`,
        [Number(doctorId)]
    );
    return rows[0] || null;
}

export async function findSpecialtyById(specialtyId) {
    const [rows] = await pool.query(
        `SELECT id, name, is_active FROM specialties WHERE id = ? LIMIT 1`,
        [Number(specialtyId)]
    );
    return rows[0] || null;
}

/**
 * Lấy lịch làm việc theo thứ (1=Thứ 2 ... 7=CN) của danh sách bác sĩ
 */
export async function getSchedulesForDoctors(doctorIds, weekday) {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(',');
    const [rows] = await pool.query(
        `SELECT doctor_id, start_time, end_time, slot_minutes
         FROM doctor_schedules
         WHERE doctor_id IN (${placeholders})
           AND weekday = ?
           AND is_active = 1`,
        [...doctorIds, weekday]
    );
    return rows;
}

/**
 * Lấy ngày nghỉ / ngoại lệ của danh sách bác sĩ vào ngày date
 */
export async function getExceptionsForDoctors(doctorIds, date) {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(',');
    const [rows] = await pool.query(
        `SELECT doctor_id, start_time, end_time
         FROM doctor_schedule_exceptions
         WHERE doctor_id IN (${placeholders})
           AND exception_date = ?`,
        [...doctorIds, date]
    );
    return rows;
}

/**
 * Lấy các khung giờ đã có lịch (status <> 'cancelled') của danh sách bác sĩ trong ngày
 */
export async function getBookedSlotsForDoctors(doctorIds, date) {
    if (!doctorIds.length) return [];
    const placeholders = doctorIds.map(() => '?').join(',');
    const [rows] = await pool.query(
        `SELECT doctor_id, slot_start
         FROM appointments
         WHERE doctor_id IN (${placeholders})
           AND appt_date = ?
           AND status <> 'cancelled'`,
        [...doctorIds, date]
    );
    return rows;
}

/**
 * Kiểm tra cùng 1 SĐT đã có lịch trùng ngày + giờ chưa (kể cả khác bác sĩ)
 */
export async function hasPhoneConflict(phone, date, slotStart) {
    const [rows] = await pool.query(
        `SELECT id
         FROM appointments
         WHERE patient_phone = ?
           AND appt_date = ?
           AND slot_start = ?
           AND status <> 'cancelled'
         LIMIT 1`,
        [phone, date, slotStart]
    );
    return rows.length > 0;
}

/**
 * Chèn lịch hẹn mới; bảng appointments có UNIQUE KEY uq_appointments_active_key
 * trên cột generated active_key = IF(status='cancelled', NULL, CONCAT(doctor_id,'|',appt_date,'|',slot_start)).
 * Nếu trùng bác sĩ + ngày + giờ, MySQL ném ER_DUP_ENTRY.
 */
export async function insertAppointment({
    appointmentCode,
    patientName,
    patientPhone,
    specialtyId,
    doctorId,
    apptDate,
    slotStart,
    reason
}) {
    const [result] = await pool.query(
        `INSERT INTO appointments
            (appointment_code, patient_name, patient_phone, specialty_id, doctor_id, appt_date, slot_start, status, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [appointmentCode, patientName, patientPhone, Number(specialtyId), Number(doctorId), apptDate, slotStart, reason || null]
    );
    return result.insertId;
}
