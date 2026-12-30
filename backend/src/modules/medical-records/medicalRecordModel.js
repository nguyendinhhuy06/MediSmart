import pool from '../../config/database.js';

/**
 * Lấy danh sách hồ sơ khám bệnh ĐÃ XÁC NHẬN (status = 'confirmed') theo tập patient_id.
 * Bảng tác động: medical_records, patients, doctors, users, specialties, prescriptions, record_diagnoses, icd10_codes.
 */
export const listConfirmedByPatientIds = async (
    patientIds,
    { q = null } = {},
    executor = pool
) => {
    if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return [];
    }

    const placeholders = patientIds.map(() => '?').join(', ');
    const params = [...patientIds];
    let searchClause = '';

    // Bổ sung điều kiện tìm kiếm theo triệu chứng, kết luận, tên bác sĩ, chuyên khoa hoặc mã/tên bệnh ICD-10
    if (q) {
        const keyword = `%${q}%`;
        searchClause = `AND (
            mr.chief_complaint LIKE ?
            OR mr.conclusion LIKE ?
            OR du.full_name LIKE ?
            OR s.name LIKE ?
            OR EXISTS (
                SELECT 1
                FROM record_diagnoses rd
                JOIN icd10_codes icd ON icd.code = rd.icd10_code
                WHERE rd.record_id = mr.id
                  AND (rd.icd10_code LIKE ? OR icd.name LIKE ?)
            )
        )`;
        params.push(keyword, keyword, keyword, keyword, keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT
            mr.id,
            mr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender,
            p.phone AS patient_phone,
            mr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            mr.appointment_id,
            DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date,
            mr.chief_complaint,
            mr.symptoms,
            mr.vitals_json,
            mr.conclusion,
            mr.plan,
            DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
            mr.status,
            pr.id AS prescription_id,
            pr.status AS prescription_status
         FROM medical_records mr
         JOIN patients p ON p.id = mr.patient_id
         JOIN doctors d ON d.id = mr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         LEFT JOIN prescriptions pr ON pr.record_id = mr.id AND pr.status <> 'draft'
         WHERE mr.patient_id IN (${placeholders})
           AND mr.status = 'confirmed'
           AND mr.deleted_at IS NULL
           ${searchClause}
         ORDER BY mr.visit_date DESC, mr.id DESC`,
        params
    );

    return rows;
};

/**
 * Lấy danh sách chẩn đoán ICD-10 cho nhiều record_id trong 1 câu truy vấn (tránh N+1).
 * Bảng tác động: record_diagnoses, icd10_codes.
 */
export const listDiagnosesByRecordIds = async (recordIds, executor = pool) => {
    if (!Array.isArray(recordIds) || recordIds.length === 0) {
        return [];
    }

    const placeholders = recordIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            rd.id,
            rd.record_id,
            rd.icd10_code,
            icd.name AS icd10_name,
            rd.is_primary,
            rd.note
         FROM record_diagnoses rd
         JOIN icd10_codes icd ON icd.code = rd.icd10_code
         WHERE rd.record_id IN (${placeholders})
         ORDER BY rd.is_primary DESC, rd.id ASC`,
        recordIds
    );

    return rows;
};

/**
 * Lấy chi tiết 1 hồ sơ khám bệnh đã xác nhận theo ID.
 * Bảng tác động: medical_records, patients, doctors, users, specialties.
 */
export const findConfirmedById = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            mr.id,
            mr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender,
            mr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            mr.appointment_id,
            DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date,
            mr.chief_complaint,
            mr.symptoms,
            mr.vitals_json,
            mr.conclusion,
            mr.plan,
            DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
            mr.status
         FROM medical_records mr
         JOIN patients p ON p.id = mr.patient_id
         JOIN doctors d ON d.id = mr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE mr.id = ?
           AND mr.status = 'confirmed'
           AND mr.deleted_at IS NULL
         LIMIT 1`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách chỉ định và kết quả cận lâm sàng của 1 lần khám.
 * Bảng tác động: lab_orders, services.
 */
export const listLabOrdersByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            lo.id,
            lo.service_id,
            s.code AS service_code,
            s.name AS service_name,
            s.category,
            s.price AS service_price,
            lo.status,
            lo.result_text,
            lo.result_file,
            lo.ordered_at,
            lo.resulted_at
         FROM lab_orders lo
         JOIN services s ON s.id = lo.service_id
         WHERE lo.record_id = ?
         ORDER BY lo.id ASC`,
        [recordId]
    );
    return rows;
};

/**
 * Lấy đơn thuốc đã phát hành (không lấy bản nháp draft) của 1 lần khám.
 * Bảng tác động: prescriptions.
 */
export const findIssuedPrescriptionByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, status, note, created_at
         FROM prescriptions
         WHERE record_id = ?
           AND status <> 'draft'
         LIMIT 1`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Lấy chi tiết các dòng thuốc trong đơn thuốc.
 * Bảng tác động: prescription_items, medicines, medicine_units.
 */
export const listPrescriptionItems = async (prescriptionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pi.id,
            pi.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            m.strength,
            m.dosage_form,
            pi.unit_id,
            mu.unit_name,
            pi.quantity,
            pi.quantity_base,
            pi.dosage,
            pi.days,
            pi.unit_price
         FROM prescription_items pi
         JOIN medicines m ON m.id = pi.medicine_id
         JOIN medicine_units mu ON mu.id = pi.unit_id
         WHERE pi.prescription_id = ?
         ORDER BY pi.id ASC`,
        [prescriptionId]
    );
    return rows;
};

/**
 * Lấy danh sách hóa đơn gắn với 1 lần khám.
 * Bảng tác động: invoices.
 */
export const listInvoicesByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            invoice_code,
            subtotal,
            discount,
            total,
            status,
            created_at
         FROM invoices
         WHERE record_id = ?
         ORDER BY id DESC`,
        [recordId]
    );
    return rows;
};

/**
 * Lấy chi tiết các dòng phí trong danh sách hóa đơn.
 * Bảng tác động: invoice_items.
 */
export const listInvoiceItemsByInvoiceIds = async (invoiceIds, executor = pool) => {
    if (!Array.isArray(invoiceIds) || invoiceIds.length === 0) {
        return [];
    }

    const placeholders = invoiceIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            id,
            invoice_id,
            item_type,
            service_id,
            medicine_id,
            description,
            quantity,
            unit_price,
            line_total
         FROM invoice_items
         WHERE invoice_id IN (${placeholders})
         ORDER BY id ASC`,
        invoiceIds
    );
    return rows;
};

// =====================================================================
// CỤM 6: KHÁM BỆNH, CHẨN ĐOÁN ICD-10, LỊCH SỬ CHỈNH SỬA & CẬN LÂM SÀNG
// =====================================================================

/**
 * Tra cứu danh mục mã bệnh ICD-10 theo mã hoặc tên bệnh (ưu tiên kết quả khớp tiền tố mã).
 * Bảng tác động: icd10_codes.
 */
export const searchIcd10Codes = async ({ q = null, limit = 30 } = {}, executor = pool) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    if (!q) {
        const [rows] = await executor.execute(
            `SELECT code, name
             FROM icd10_codes
             ORDER BY code ASC
             LIMIT ${safeLimit}`
        );
        return rows;
    }

    const prefix = `${q}%`;
    const keyword = `%${q}%`;
    const [rows] = await executor.execute(
        `SELECT code, name
         FROM icd10_codes
         WHERE code LIKE ? OR name LIKE ?
         ORDER BY CASE WHEN code LIKE ? THEN 0 ELSE 1 END, code ASC
         LIMIT ${safeLimit}`,
        [keyword, keyword, prefix]
    );
    return rows;
};

/**
 * Tìm một mã bệnh ICD-10 theo chính xác mã code.
 * Bảng tác động: icd10_codes.
 */
export const findIcd10ByCode = async (code, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT code, name FROM icd10_codes WHERE code = ? LIMIT 1`,
        [code]
    );
    return rows[0] || null;
};

/**
 * Tìm doctor_id gắn với user_id của tài khoản bác sĩ đang đăng nhập.
 * Bảng tác động: doctors.
 */
export const findDoctorIdByUserId = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id FROM doctors WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
        [userId]
    );
    return rows[0]?.id || null;
};

/**
 * Tìm bác sĩ đang hoạt động theo doctor_id.
 * Bảng tác động: doctors, users.
 */
export const findActiveDoctorById = async (doctorId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT d.id, d.user_id, d.specialty_id
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         WHERE d.id = ?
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
 * Kiểm tra hồ sơ khám đã tồn tại cho một appointment_id hay chưa (ràng buộc UNIQUE).
 * Bảng tác động: medical_records.
 */
export const findByAppointmentId = async (appointmentId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, status FROM medical_records WHERE appointment_id = ? AND deleted_at IS NULL LIMIT 1`,
        [appointmentId]
    );
    return rows[0] || null;
};

/**
 * Tạo mới một hồ sơ khám bệnh ở trạng thái bản nháp (draft).
 * Bảng tác động: medical_records.
 */
export const createRecord = async (
    executor,
    {
        patientId,
        doctorId,
        appointmentId = null,
        chiefComplaint = null,
        symptoms = null,
        vitalsJson = null,
        conclusion = null,
        plan = null,
        followUpDate = null
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO medical_records
         (patient_id, doctor_id, appointment_id, chief_complaint, symptoms, vitals_json, conclusion, plan, follow_up_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`,
        [
            patientId,
            doctorId,
            appointmentId,
            chiefComplaint,
            symptoms,
            vitalsJson,
            conclusion,
            plan,
            followUpDate
        ]
    );
    return result.insertId;
};

/**
 * Lấy và khóa dòng hồ sơ khám bệnh (FOR UPDATE) trong transaction.
 * Bảng tác động: medical_records.
 */
export const findByIdForUpdate = async (recordId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_id,
            doctor_id,
            appointment_id,
            DATE_FORMAT(visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date,
            chief_complaint,
            symptoms,
            vitals_json,
            conclusion,
            plan,
            DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up_date,
            status
         FROM medical_records
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Lấy chi tiết đầy đủ 1 hồ sơ khám bệnh (cả draft và confirmed) theo ID.
 * Bảng tác động: medical_records, patients, doctors, users, specialties, appointments.
 */
export const findDetailById = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            mr.id,
            mr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            mr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            mr.appointment_id,
            a.appointment_code,
            DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date,
            mr.chief_complaint,
            mr.symptoms,
            mr.vitals_json,
            mr.conclusion,
            mr.plan,
            DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
            mr.status,
            mr.created_at,
            mr.updated_at
         FROM medical_records mr
         JOIN patients p ON p.id = mr.patient_id
         JOIN doctors d ON d.id = mr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         LEFT JOIN appointments a ON a.id = mr.appointment_id
         WHERE mr.id = ?
           AND mr.deleted_at IS NULL
         LIMIT 1`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Tra cứu danh sách hồ sơ khám đa điều kiện cho Bác sĩ / Admin / Bệnh nhân.
 * Bảng tác động: medical_records, patients, doctors, users, specialties, record_diagnoses, icd10_codes.
 */
export const listRecords = async (
    {
        patientIds = null,
        doctorId = null,
        viewerDoctorId = null,
        appointmentId = null,
        status = null,
        from = null,
        to = null,
        q = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['mr.deleted_at IS NULL'];
    const params = [];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`mr.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (doctorId) {
        conditions.push('mr.doctor_id = ?');
        params.push(doctorId);
    }

    // Khi bác sĩ xem lịch sử bệnh nhân: chỉ thấy hồ sơ đã xác nhận hoặc bản nháp của chính bác sĩ đó
    if (viewerDoctorId) {
        conditions.push("(mr.status = 'confirmed' OR mr.doctor_id = ?)");
        params.push(viewerDoctorId);
    }

    if (appointmentId) {
        conditions.push('mr.appointment_id = ?');
        params.push(appointmentId);
    }

    if (status) {
        conditions.push('mr.status = ?');
        params.push(status);
    }

    if (from) {
        conditions.push('mr.visit_date >= ?');
        params.push(`${from} 00:00:00`);
    }

    if (to) {
        conditions.push('mr.visit_date <= ?');
        params.push(`${to} 23:59:59`);
    }

    // Bổ sung điều kiện tìm kiếm theo triệu chứng, kết luận, tên bác sĩ, chuyên khoa hoặc mã/tên bệnh ICD-10
    if (q) {
        const keyword = `%${q}%`;
        conditions.push(`(
            p.full_name LIKE ?
            OR p.patient_code LIKE ?
            OR p.phone LIKE ?
            OR mr.chief_complaint LIKE ?
            OR mr.conclusion LIKE ?
            OR EXISTS (
                SELECT 1
                FROM record_diagnoses rd
                JOIN icd10_codes icd ON icd.code = rd.icd10_code
                WHERE rd.record_id = mr.id
                  AND (rd.icd10_code LIKE ? OR icd.name LIKE ?)
            )
        )`);
        params.push(keyword, keyword, keyword, keyword, keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            mr.id,
            mr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender,
            p.phone AS patient_phone,
            mr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            d.specialty_id,
            s.name AS specialty_name,
            mr.appointment_id,
            DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date,
            mr.chief_complaint,
            mr.symptoms,
            mr.vitals_json,
            mr.conclusion,
            mr.plan,
            DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
            mr.status,
            mr.created_at,
            mr.updated_at
         FROM medical_records mr
         JOIN patients p ON p.id = mr.patient_id
         JOIN doctors d ON d.id = mr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY mr.visit_date DESC, mr.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Cập nhật một phần thông tin chuyên môn của hồ sơ khám bệnh.
 * Bảng tác động: medical_records.
 */
export const updateRecordById = async (recordId, fields, executor) => {
    const columnMap = {
        chiefComplaint: 'chief_complaint',
        symptoms: 'symptoms',
        vitalsJson: 'vitals_json',
        conclusion: 'conclusion',
        plan: 'plan',
        followUpDate: 'follow_up_date',
        status: 'status'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(fields[field]);
        }
    }

    if (setClauses.length === 0) return;

    params.push(recordId);
    await executor.execute(
        `UPDATE medical_records
         SET ${setClauses.join(', ')}
         WHERE id = ?`,
        params
    );
};

/**
 * Ghi bản ghi lịch sử chỉnh sửa bệnh án đã xác nhận vào bảng bất biến record_revisions.
 * Bảng tác động: record_revisions.
 */
export const createRevision = async (
    executor,
    { recordId, changedBy, beforeObj, afterObj, reason }
) => {
    const [result] = await executor.execute(
        `INSERT INTO record_revisions
         (record_id, changed_by, before_json, after_json, reason)
         VALUES (?, ?, ?, ?, ?)`,
        [
            recordId,
            changedBy,
            beforeObj ? JSON.stringify(beforeObj) : null,
            afterObj ? JSON.stringify(afterObj) : null,
            reason
        ]
    );
    return result.insertId;
};

/**
 * Lấy danh sách lịch sử chỉnh sửa (record_revisions) của một hồ sơ khám.
 * Bảng tác động: record_revisions, users.
 */
export const listRevisionsByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            rr.id,
            rr.record_id,
            rr.changed_by,
            u.full_name AS changed_by_name,
            rr.changed_at,
            rr.before_json,
            rr.after_json,
            rr.reason
         FROM record_revisions rr
         JOIN users u ON u.id = rr.changed_by
         WHERE rr.record_id = ?
         ORDER BY rr.changed_at ASC, rr.id ASC`,
        [recordId]
    );
    return rows;
};

/**
 * Hạ cờ is_primary = 0 cho các chẩn đoán khác trong hồ sơ trước khi đặt chẩn đoán chính mới.
 * Bảng tác động: record_diagnoses.
 */
export const clearPrimaryDiagnosis = async (recordId, executor) => {
    await executor.execute(
        `UPDATE record_diagnoses SET is_primary = 0 WHERE record_id = ? AND is_primary = 1`,
        [recordId]
    );
};

/**
 * Thêm 1 dòng chẩn đoán ICD-10 vào bảng record_diagnoses.
 * Bảng tác động: record_diagnoses.
 */
export const addDiagnosis = async (
    executor,
    { recordId, icd10Code, isPrimary = false, note = null }
) => {
    const [result] = await executor.execute(
        `INSERT INTO record_diagnoses (record_id, icd10_code, is_primary, note)
         VALUES (?, ?, ?, ?)`,
        [recordId, icd10Code, isPrimary ? 1 : 0, note]
    );
    return result.insertId;
};

/**
 * Tìm một dòng chẩn đoán theo ID (kèm thông tin hồ sơ khám cha để kiểm tra quyền & trạng thái).
 * Bảng tác động: record_diagnoses, medical_records.
 */
export const findDiagnosisById = async (diagnosisId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            rd.id,
            rd.record_id,
            rd.icd10_code,
            rd.is_primary,
            rd.note,
            mr.doctor_id,
            mr.patient_id,
            mr.status AS record_status
         FROM record_diagnoses rd
         JOIN medical_records mr ON mr.id = rd.record_id
         WHERE rd.id = ?
           AND mr.deleted_at IS NULL
         LIMIT 1`,
        [diagnosisId]
    );
    return rows[0] || null;
};

/**
 * Xóa một dòng chẩn đoán ICD-10 khỏi hồ sơ đang ở trạng thái nháp (draft).
 * Bảng tác động: record_diagnoses.
 */
export const deleteDiagnosisById = async (diagnosisId, executor) => {
    await executor.execute(`DELETE FROM record_diagnoses WHERE id = ?`, [diagnosisId]);
};

/**
 * Đếm số chẩn đoán ICD-10 hiện có trong một hồ sơ khám.
 * Bảng tác động: record_diagnoses.
 */
export const countDiagnosesByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT COUNT(*) AS cnt FROM record_diagnoses WHERE record_id = ?`,
        [recordId]
    );
    return Number(rows[0]?.cnt || 0);
};

/**
 * Tìm dịch vụ đang hoạt động theo service_id để kiểm tra khi tạo chỉ định cận lâm sàng.
 * Bảng tác động: services.
 */
export const findActiveServiceById = async (serviceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, code, name, category, price
         FROM services
         WHERE id = ?
           AND is_active = 1
           AND deleted_at IS NULL
         LIMIT 1`,
        [serviceId]
    );
    return rows[0] || null;
};

/**
 * Tạo chỉ định cận lâm sàng mới trong bảng lab_orders với trạng thái 'ordered'.
 * Bảng tác động: lab_orders.
 */
export const createLabOrder = async (executor, { recordId, serviceId }) => {
    const [result] = await executor.execute(
        `INSERT INTO lab_orders (record_id, service_id, status)
         VALUES (?, ?, 'ordered')`,
        [recordId, serviceId]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết 1 chỉ định cận lâm sàng theo ID kèm thông tin hồ sơ khám cha.
 * Bảng tác động: lab_orders, services, medical_records.
 */
export const findLabOrderById = async (labOrderId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            lo.id,
            lo.record_id,
            lo.service_id,
            s.code AS service_code,
            s.name AS service_name,
            s.category,
            s.price AS service_price,
            lo.status,
            lo.result_text,
            lo.result_file,
            lo.ordered_at,
            lo.resulted_at,
            mr.patient_id,
            mr.doctor_id,
            mr.status AS record_status
         FROM lab_orders lo
         JOIN services s ON s.id = lo.service_id
         JOIN medical_records mr ON mr.id = lo.record_id
         WHERE lo.id = ?
           AND mr.deleted_at IS NULL
         LIMIT 1`,
        [labOrderId]
    );
    return rows[0] || null;
};

/**
 * Cập nhật kết quả và trạng thái chỉ định cận lâm sàng (tự gán resulted_at = NOW() khi done).
 * Bảng tác động: lab_orders.
 */
export const updateLabOrderResult = async (
    labOrderId,
    { status, resultText = null, resultFile = null },
    executor
) => {
    if (status === 'done') {
        await executor.execute(
            `UPDATE lab_orders
             SET status = 'done',
                 result_text = ?,
                 result_file = ?,
                 resulted_at = NOW()
             WHERE id = ?`,
            [resultText, resultFile, labOrderId]
        );
    } else {
        await executor.execute(
            `UPDATE lab_orders
             SET status = ?,
                 result_text = COALESCE(?, result_text),
                 result_file = COALESCE(?, result_file)
             WHERE id = ?`,
            [status, resultText, resultFile, labOrderId]
        );
    }
};

/**
 * Lấy đơn thuốc gần nhất (không tính hủy/nháp) của bệnh nhân phục vụ Tóm tắt lâm sàng cho bác sĩ.
 * Bảng tác động: prescriptions, doctors, users.
 */
export const findLatestPrescriptionByPatientId = async (patientId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pr.id,
            pr.record_id,
            pr.status,
            pr.note,
            pr.created_at,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name
         FROM prescriptions pr
         JOIN doctors d ON d.id = pr.doctor_id
         JOIN users du ON du.id = d.user_id
         WHERE pr.patient_id = ?
           AND pr.status IN ('issued', 'partially_dispensed', 'dispensed')
         ORDER BY pr.created_at DESC, pr.id DESC
         LIMIT 1`,
        [patientId]
    );
    return rows[0] || null;
};
