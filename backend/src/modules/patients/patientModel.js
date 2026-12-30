import pool from '../../config/database.js';

/**
 * Tạo mới hồ sơ bệnh nhân (dùng trong transaction đăng ký tài khoản hoặc lễ tân tạo hộ).
 * Bảng tác động: patients.
 */
export const create = async (executor, {
    patientCode,
    userId = null,
    fullName,
    dateOfBirth = null,
    gender = null,
    phone = null,
    address = null,
    note = null,
    createdBy = null
}) => {
    const [result] = await executor.execute(
        `INSERT INTO patients
         (patient_code, user_id, full_name, date_of_birth, gender, phone, address, note, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [patientCode, userId, fullName, dateOfBirth, gender, phone, address, note, createdBy]
    );
    return result.insertId;
};

/**
 * Tìm hồ sơ bệnh nhân đang hoạt động theo ID (LEFT JOIN users vì hồ sơ tại quầy có thể user_id = NULL).
 * Bảng tác động: patients, users.
 */
export const findById = async (patientId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            p.id,
            p.patient_code,
            p.user_id,
            u.username,
            u.email,
            p.full_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS date_of_birth,
            p.gender,
            p.phone,
            p.address,
            p.emergency_contact_name,
            p.emergency_contact_phone,
            p.note,
            p.created_at,
            p.updated_at
         FROM patients p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.id = ?
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [patientId]
    );
    return rows[0] || null;
};

/**
 * Nhân viên (receptionist / doctor / admin) tìm kiếm danh sách bệnh nhân theo mã BN, họ tên, SĐT.
 * Bảng tác động: patients, users, patient_allergies.
 */
export const listForStaff = async (
    { q = null, phone = null, limit = 50 } = {},
    executor = pool
) => {
    const conditions = ['p.deleted_at IS NULL'];
    const params = [];

    if (phone) {
        conditions.push('p.phone = ?');
        params.push(phone);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(p.patient_code LIKE ? OR p.full_name LIKE ? OR p.phone LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            p.id,
            p.patient_code,
            p.user_id,
            u.email,
            p.full_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS date_of_birth,
            p.gender,
            p.phone,
            p.address,
            p.note,
            p.created_at,
            (SELECT COUNT(*) FROM patient_allergies pa WHERE pa.patient_id = p.id AND pa.deleted_at IS NULL) AS allergy_count
         FROM patients p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY p.id DESC
         LIMIT ${safeLimit}`,
        params
    );

    return rows;
};

/**
 * Khách vãng lai đặt lịch: chỉ khớp lại hồ sơ cũ khi TRÙNG CẢ SĐT VÀ HỌ TÊN
 * (tránh gắn nhầm hồ sơ khi bố/mẹ dùng chung SĐT đặt lịch cho con).
 * Bảng tác động: patients.
 */
export const findByPhoneAndFullName = async (phone, fullName, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, patient_code, full_name, phone
         FROM patients
         WHERE phone = ?
           AND LOWER(TRIM(full_name)) = LOWER(TRIM(?))
           AND deleted_at IS NULL
         ORDER BY id ASC
         LIMIT 1`,
        [phone, fullName]
    );
    return rows[0] || null;
};

/**
 * Tìm hồ sơ bệnh nhân đang hoạt động theo user_id.
 * Bảng tác động: patients, users.
 */
export const findByUserId = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            p.id,
            p.patient_code,
            p.user_id,
            u.username,
            u.email,
            p.full_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS date_of_birth,
            p.gender,
            p.phone,
            p.address,
            p.emergency_contact_name,
            p.emergency_contact_phone,
            p.note,
            p.created_at,
            p.updated_at
         FROM patients p
         JOIN users u ON u.id = p.user_id
         WHERE p.user_id = ?
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách dị ứng còn hiệu lực của bệnh nhân.
 * Bảng tác động: patient_allergies.
 */
export const listAllergiesByPatientId = async (patientId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            allergen,
            active_ingredient_id,
            reaction,
            severity,
            created_by,
            created_at
         FROM patient_allergies
         WHERE patient_id = ?
           AND deleted_at IS NULL
         ORDER BY id DESC`,
        [patientId]
    );
    return rows;
};

/**
 * Lấy danh sách bệnh nền / tiền sử còn hiệu lực của bệnh nhân.
 * Bảng tác động: patient_conditions.
 */
export const listConditionsByPatientId = async (patientId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            condition_name,
            note,
            created_by,
            created_at
         FROM patient_conditions
         WHERE patient_id = ?
           AND deleted_at IS NULL
         ORDER BY id DESC`,
        [patientId]
    );
    return rows;
};

/**
 * Tìm dị ứng còn hiệu lực trùng tên của bệnh nhân (chống khai báo trùng).
 * Bảng tác động: patient_allergies.
 */
export const findActiveAllergyByName = async (patientId, allergen, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM patient_allergies
         WHERE patient_id = ?
           AND LOWER(allergen) = LOWER(?)
           AND deleted_at IS NULL
         LIMIT 1`,
        [patientId, allergen]
    );
    return rows[0] || null;
};

/**
 * Thêm một dị ứng cho bệnh nhân.
 * Bảng tác động: patient_allergies.
 */
export const createAllergy = async (executor, {
    patientId,
    allergen,
    activeIngredientId,
    reaction,
    severity,
    createdBy
}) => {
    const [result] = await executor.execute(
        `INSERT INTO patient_allergies
         (patient_id, allergen, active_ingredient_id, reaction, severity, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [patientId, allergen, activeIngredientId, reaction, severity, createdBy]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết một dị ứng theo ID.
 * Bảng tác động: patient_allergies.
 */
export const findAllergyById = async (allergyId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, patient_id, allergen, active_ingredient_id, reaction, severity, created_by, created_at
         FROM patient_allergies
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1`,
        [allergyId]
    );
    return rows[0] || null;
};

/**
 * Cập nhật thông tin một dị ứng thuộc đúng hồ sơ bệnh nhân.
 * Bảng tác động: patient_allergies.
 */
export const updateAllergy = async (patientId, allergyId, fields, executor = pool) => {
    const columnMap = {
        allergen: 'allergen',
        activeIngredientId: 'active_ingredient_id',
        reaction: 'reaction',
        severity: 'severity'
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

    params.push(allergyId, patientId);
    await executor.execute(
        `UPDATE patient_allergies
         SET ${setClauses.join(', ')}
         WHERE id = ?
           AND patient_id = ?
           AND deleted_at IS NULL`,
        params
    );
};

/**
 * Xóa mềm một dị ứng thuộc đúng hồ sơ bệnh nhân (chống xóa nhầm dị ứng của người khác).
 * Bảng tác động: patient_allergies.
 */
export const softDeleteAllergy = async (patientId, allergyId, executor = pool) => {
    const [result] = await executor.execute(
        `UPDATE patient_allergies
         SET deleted_at = NOW()
         WHERE id = ?
           AND patient_id = ?
           AND deleted_at IS NULL`,
        [allergyId, patientId]
    );
    return result.affectedRows > 0;
};

/**
 * Tìm bệnh nền còn hiệu lực trùng tên của bệnh nhân (chống khai báo trùng).
 * Bảng tác động: patient_conditions.
 */
export const findActiveConditionByName = async (patientId, conditionName, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id
         FROM patient_conditions
         WHERE patient_id = ?
           AND LOWER(condition_name) = LOWER(?)
           AND deleted_at IS NULL
         LIMIT 1`,
        [patientId, conditionName]
    );
    return rows[0] || null;
};

/**
 * Thêm một bệnh nền / tiền sử bệnh cho bệnh nhân.
 * Bảng tác động: patient_conditions.
 */
export const createCondition = async (executor, {
    patientId,
    conditionName,
    note,
    createdBy
}) => {
    const [result] = await executor.execute(
        `INSERT INTO patient_conditions
         (patient_id, condition_name, note, created_by)
         VALUES (?, ?, ?, ?)`,
        [patientId, conditionName, note, createdBy]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết một bệnh nền theo ID.
 * Bảng tác động: patient_conditions.
 */
export const findConditionById = async (conditionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, patient_id, condition_name, note, created_by, created_at
         FROM patient_conditions
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1`,
        [conditionId]
    );
    return rows[0] || null;
};

/**
 * Xóa mềm một bệnh nền thuộc đúng hồ sơ bệnh nhân (chống xóa nhầm bệnh nền của người khác).
 * Bảng tác động: patient_conditions.
 */
export const softDeleteCondition = async (patientId, conditionId, executor = pool) => {
    const [result] = await executor.execute(
        `UPDATE patient_conditions
         SET deleted_at = NOW()
         WHERE id = ?
           AND patient_id = ?
           AND deleted_at IS NULL`,
        [conditionId, patientId]
    );
    return result.affectedRows > 0;
};

/**
 * Lấy danh sách hồ sơ người thân đang gắn với tài khoản chủ (account_user_id).
 * Bảng tác động: patient_relations, patients.
 */
export const listRelationsByAccountUserId = async (accountUserId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pr.id,
            pr.relationship,
            pr.created_at,
            p.id AS patient_id,
            p.patient_code,
            p.full_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS date_of_birth,
            p.gender,
            p.phone,
            p.address
         FROM patient_relations pr
         JOIN patients p ON p.id = pr.patient_id
         WHERE pr.account_user_id = ?
           AND p.deleted_at IS NULL
         ORDER BY pr.id DESC`,
        [accountUserId]
    );
    return rows;
};

/**
 * Kiểm tra tài khoản này đã có người thân trùng họ tên + ngày sinh chưa (chống tạo trùng).
 * Bảng tác động: patient_relations, patients.
 */
export const findLinkedRelativeByNameAndDob = async (
    accountUserId,
    fullName,
    dateOfBirth,
    executor = pool
) => {
    const [rows] = await executor.execute(
        `SELECT pr.id
         FROM patient_relations pr
         JOIN patients p ON p.id = pr.patient_id
         WHERE pr.account_user_id = ?
           AND LOWER(p.full_name) = LOWER(?)
           AND p.date_of_birth = ?
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [accountUserId, fullName, dateOfBirth]
    );
    return rows[0] || null;
};

/**
 * Tạo liên kết giữa tài khoản chủ và hồ sơ người thân.
 * Bảng tác động: patient_relations.
 */
export const createRelation = async (executor, { accountUserId, patientId, relationship }) => {
    const [result] = await executor.execute(
        `INSERT INTO patient_relations (account_user_id, patient_id, relationship)
         VALUES (?, ?, ?)`,
        [accountUserId, patientId, relationship]
    );
    return result.insertId;
};

/**
 * Lấy chi tiết một liên kết người thân theo ID.
 * Bảng tác động: patient_relations, patients.
 */
export const findRelationById = async (relationId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pr.id,
            pr.account_user_id,
            pr.relationship,
            pr.created_at,
            p.id AS patient_id,
            p.patient_code,
            p.full_name,
            DATE_FORMAT(p.date_of_birth, '%Y-%m-%d') AS date_of_birth,
            p.gender,
            p.phone,
            p.address
         FROM patient_relations pr
         JOIN patients p ON p.id = pr.patient_id
         WHERE pr.id = ?
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [relationId]
    );
    return rows[0] || null;
};

/**
 * Gỡ liên kết người thân thuộc đúng tài khoản chủ (giữ nguyên hồ sơ y tế trong bảng patients).
 * Bảng tác động: patient_relations.
 */
export const deleteRelationByIdAndUser = async (relationId, accountUserId, executor = pool) => {
    const [result] = await executor.execute(
        `DELETE FROM patient_relations
         WHERE id = ?
           AND account_user_id = ?`,
        [relationId, accountUserId]
    );
    return result.affectedRows > 0;
};

/**
 * Cập nhật một phần thông tin hồ sơ bệnh nhân theo ID.
 * Bảng tác động: patients.
 */
export const updateById = async (executor, patientId, fields) => {
    const columnMap = {
        fullName: 'full_name',
        dateOfBirth: 'date_of_birth',
        gender: 'gender',
        phone: 'phone',
        address: 'address',
        emergencyContactName: 'emergency_contact_name',
        emergencyContactPhone: 'emergency_contact_phone',
        note: 'note'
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

    params.push(patientId);
    await executor.execute(
        `UPDATE patients
         SET ${setClauses.join(', ')}
         WHERE id = ?
           AND deleted_at IS NULL`,
        params
    );
};

/**
 * Tìm hồ sơ bệnh nhân nghi trùng theo (họ tên + ngày sinh) hoặc (SĐT + họ tên).
 * Bảng tác động: patients.
 */
export const findPotentialDuplicates = async (
    { fullName = null, dateOfBirth = null, phone = null } = {},
    executor = pool
) => {
    const orClauses = [];
    const params = [];

    if (fullName && dateOfBirth) {
        orClauses.push('(LOWER(TRIM(full_name)) = LOWER(TRIM(?)) AND date_of_birth = ?)');
        params.push(fullName, dateOfBirth);
    }

    if (phone && fullName) {
        orClauses.push('(phone = ? AND LOWER(TRIM(full_name)) = LOWER(TRIM(?)))');
        params.push(phone, fullName);
    } else if (phone) {
        orClauses.push('phone = ?');
        params.push(phone);
    }

    if (orClauses.length === 0) return [];

    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_code,
            user_id,
            full_name,
            DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth,
            gender,
            phone,
            address
         FROM patients
         WHERE deleted_at IS NULL
           AND (${orClauses.join(' OR ')})
         ORDER BY id ASC
         LIMIT 20`,
        params
    );
    return rows;
};

/**
 * Khóa dòng hồ sơ bệnh nhân theo ID (FOR UPDATE) trong transaction để tránh cấp tài khoản trùng.
 * Bảng tác động: patients.
 */
export const findByIdForUpdate = async (executor, patientId) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_code,
            user_id,
            full_name,
            DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth,
            gender,
            phone,
            address
         FROM patients
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [patientId]
    );
    return rows[0] || null;
};

/**
 * Khóa dòng hồ sơ bệnh nhân theo user_id (FOR UPDATE) trong transaction.
 * Bảng tác động: patients.
 */
export const findByUserIdForUpdate = async (executor, userId) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            patient_code,
            user_id,
            full_name,
            DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth,
            gender,
            phone,
            address
         FROM patients
         WHERE user_id = ?
           AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [userId]
    );
    return rows[0] || null;
};

/**
 * Đếm dữ liệu phát sinh gắn với 1 hồ sơ bệnh nhân (chỉ cho chuyển liên kết khi tổng = 0).
 * Bảng tác động: appointments, queue_tickets, medical_records, prescriptions, invoices, patient_allergies, patient_conditions, patient_relations.
 */
export const countPatientActivity = async (executor, patientId) => {
    const [rows] = await executor.execute(
        `SELECT
            (SELECT COUNT(*) FROM appointments WHERE patient_id = ?) AS appointments,
            (SELECT COUNT(*) FROM queue_tickets WHERE patient_id = ?) AS queue_tickets,
            (SELECT COUNT(*) FROM medical_records WHERE patient_id = ?) AS medical_records,
            (SELECT COUNT(*) FROM prescriptions WHERE patient_id = ?) AS prescriptions,
            (SELECT COUNT(*) FROM invoices WHERE patient_id = ?) AS invoices,
            (SELECT COUNT(*) FROM patient_allergies WHERE patient_id = ? AND deleted_at IS NULL) AS allergies,
            (SELECT COUNT(*) FROM patient_conditions WHERE patient_id = ? AND deleted_at IS NULL) AS conditions,
            (SELECT COUNT(*) FROM patient_relations WHERE patient_id = ?) AS relations`,
        [patientId, patientId, patientId, patientId, patientId, patientId, patientId, patientId]
    );
    const r = rows[0] || {};
    const total =
        Number(r.appointments || 0) +
        Number(r.queue_tickets || 0) +
        Number(r.medical_records || 0) +
        Number(r.prescriptions || 0) +
        Number(r.invoices || 0) +
        Number(r.allergies || 0) +
        Number(r.conditions || 0) +
        Number(r.relations || 0);
    return { total, breakdown: r };
};

/**
 * Gỡ user_id và xóa mềm hồ sơ trống mới đăng ký (thực hiện TRƯỚC khi gán user_id sang hồ sơ cũ vì uq_patients_user).
 * Bảng tác động: patients.
 */
export const unlinkAndSoftDeleteEmptyProfile = async (executor, patientId) => {
    await executor.execute(
        `UPDATE patients
         SET user_id = NULL,
             deleted_at = NOW()
         WHERE id = ?
           AND deleted_at IS NULL`,
        [patientId]
    );
};

/**
 * Gán user_id cho hồ sơ bệnh nhân (đã kiểm tra user_id IS NULL với FOR UPDATE).
 * Bảng tác động: patients.
 */
export const assignUserId = async (executor, patientId, userId) => {
    const [result] = await executor.execute(
        `UPDATE patients
         SET user_id = ?
         WHERE id = ?
           AND user_id IS NULL
           AND deleted_at IS NULL`,
        [userId, patientId]
    );
    return result.affectedRows > 0;
};

/**
 * Kiểm tra đã tồn tại liên kết người thân giữa tài khoản và hồ sơ bệnh nhân chưa.
 * Bảng tác động: patient_relations.
 */
export const existsRelation = async (executor, accountUserId, patientId) => {
    const [rows] = await executor.execute(
        `SELECT id, relationship
         FROM patient_relations
         WHERE account_user_id = ?
           AND patient_id = ?
         LIMIT 1`,
        [accountUserId, patientId]
    );
    return rows[0] || null;
};

/**
 * Tạo liên kết người thân trong bảng patient_relations.
 * Bảng tác động: patient_relations.
 */
export const createRelationLink = async (executor, { accountUserId, patientId, relationship }) => {
    const [result] = await executor.execute(
        `INSERT INTO patient_relations (account_user_id, patient_id, relationship)
         VALUES (?, ?, ?)`,
        [accountUserId, patientId, relationship]
    );
    return result.insertId;
};
