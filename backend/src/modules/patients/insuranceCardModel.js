import pool from '../../config/database.js';

/**
 * Lấy danh sách thẻ BHYT còn hiệu lực (chưa xóa mềm) của một bệnh nhân, ưu tiên thẻ đã xác nhận.
 * Bảng tác động: patient_insurance_cards, users.
 */
export const listByPatientId = async (patientId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.patient_id,
            c.card_number,
            c.benefit_code,
            DATE_FORMAT(c.valid_from, '%Y-%m-%d') AS valid_from,
            DATE_FORMAT(c.valid_to, '%Y-%m-%d') AS valid_to,
            c.initial_facility_code,
            c.initial_facility_name,
            c.verification_status,
            c.verified_by,
            u.full_name AS verified_by_name,
            c.verified_at,
            c.verification_note,
            c.created_by,
            c.created_at,
            c.updated_at
         FROM patient_insurance_cards c
         LEFT JOIN users u ON u.id = c.verified_by
         WHERE c.patient_id = ?
           AND c.deleted_at IS NULL
         ORDER BY
           FIELD(c.verification_status, 'verified', 'pending', 'rejected'),
           c.valid_to DESC,
           c.id DESC`,
        [patientId]
    );
    return rows;
};

/**
 * Tìm và khóa tất cả thẻ BHYT chưa xóa của bệnh nhân để kiểm tra trùng hạn an toàn trong transaction.
 * Bảng tác động: patient_insurance_cards.
 */
export const lockCardsByPatientId = async (patientId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_id,
            card_number,
            benefit_code,
            DATE_FORMAT(valid_from, '%Y-%m-%d') AS valid_from,
            DATE_FORMAT(valid_to, '%Y-%m-%d') AS valid_to,
            initial_facility_code,
            initial_facility_name,
            verification_status,
            verified_by,
            verified_at,
            verification_note,
            created_by,
            created_at,
            updated_at
         FROM patient_insurance_cards
         WHERE patient_id = ?
           AND deleted_at IS NULL
         FOR UPDATE`,
        [patientId]
    );
    return rows;
};

/**
 * Tìm chi tiết 1 thẻ BHYT theo ID kèm tên người xác minh.
 * Bảng tác động: patient_insurance_cards, users.
 */
export const findById = async (cardId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.patient_id,
            c.card_number,
            c.benefit_code,
            DATE_FORMAT(c.valid_from, '%Y-%m-%d') AS valid_from,
            DATE_FORMAT(c.valid_to, '%Y-%m-%d') AS valid_to,
            c.initial_facility_code,
            c.initial_facility_name,
            c.verification_status,
            c.verified_by,
            u.full_name AS verified_by_name,
            c.verified_at,
            c.verification_note,
            c.created_by,
            c.created_at,
            c.updated_at
         FROM patient_insurance_cards c
         LEFT JOIN users u ON u.id = c.verified_by
         WHERE c.id = ?
           AND c.deleted_at IS NULL
         LIMIT 1`,
        [cardId]
    );
    return rows[0] || null;
};

/**
 * Tìm thẻ BHYT đã xác nhận và còn hạn vào ngày khám visitDate (dùng khi lập hóa đơn).
 * Bảng tác động: patient_insurance_cards.
 */
export const findValidVerifiedCardForDate = async (patientId, visitDate, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_id,
            card_number,
            benefit_code,
            DATE_FORMAT(valid_from, '%Y-%m-%d') AS valid_from,
            DATE_FORMAT(valid_to, '%Y-%m-%d') AS valid_to,
            initial_facility_code,
            initial_facility_name,
            verification_status
         FROM patient_insurance_cards
         WHERE patient_id = ?
           AND deleted_at IS NULL
           AND verification_status = 'verified'
           AND valid_from <= ?
           AND valid_to >= ?
         ORDER BY valid_to DESC, id DESC
         LIMIT 1`,
        [patientId, visitDate, visitDate]
    );
    return rows[0] || null;
};

/**
 * Tạo bản ghi thẻ BHYT mới cho bệnh nhân.
 * Bảng tác động: patient_insurance_cards.
 */
export const create = async (
    executor,
    {
        patientId,
        cardNumber,
        benefitCode,
        validFrom,
        validTo,
        initialFacilityCode = null,
        initialFacilityName,
        verificationStatus = 'pending',
        verifiedBy = null,
        verifiedAt = null,
        verificationNote = null,
        createdBy = null
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO patient_insurance_cards
         (patient_id, card_number, benefit_code, valid_from, valid_to,
          initial_facility_code, initial_facility_name,
          verification_status, verified_by, verified_at, verification_note, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            patientId,
            cardNumber,
            benefitCode,
            validFrom,
            validTo,
            initialFacilityCode,
            initialFacilityName,
            verificationStatus,
            verifiedBy,
            verifiedAt,
            verificationNote,
            createdBy
        ]
    );
    return result.insertId;
};

/**
 * Cập nhật trạng thái xác minh thẻ BHYT (verified / rejected) cùng người và thời điểm xác minh.
 * Bảng tác động: patient_insurance_cards.
 */
export const updateVerification = async (
    executor,
    cardId,
    { verificationStatus, verifiedBy, verificationNote = null }
) => {
    await executor.execute(
        `UPDATE patient_insurance_cards
         SET verification_status = ?,
             verified_by = ?,
             verified_at = NOW(),
             verification_note = ?
         WHERE id = ?
           AND deleted_at IS NULL`,
        [verificationStatus, verifiedBy, verificationNote, cardId]
    );
};
