import pool from '../../config/database.js';

/**
 * Tìm đơn thuốc theo `record_id` trong bảng `prescriptions` (ràng buộc 1 hồ sơ khám có tối đa 1 đơn thuốc).
 * @param {number|string} recordId - ID hồ sơ khám bệnh.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Bản ghi đơn thuốc tóm tắt hoặc null.
 */
export const findByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, status FROM prescriptions WHERE record_id = ? LIMIT 1`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Lấy và khóa dòng đơn thuốc (`FOR UPDATE`) trong bảng `prescriptions` khi chạy transaction.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} executor - Kết nối transaction.
 * @returns {Promise<object|null>} Bản ghi đơn thuốc hoặc null.
 */
export const findByIdForUpdate = async (prescriptionId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            record_id,
            doctor_id,
            patient_id,
            status,
            note,
            allergy_override_reason,
            created_at
         FROM prescriptions
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [prescriptionId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách thuốc đang hoạt động từ `medicines` theo tập `medicineIds` để chụp giá bán chuẩn từ DB.
 * @param {Array<number>} medicineIds - Danh sách ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách thuốc hợp lệ.
 */
export const findActiveMedicinesByIds = async (medicineIds, executor = pool) => {
    if (!Array.isArray(medicineIds) || medicineIds.length === 0) return [];
    const placeholders = medicineIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT id, code, name, strength, dosage_form, sale_price
         FROM medicines
         WHERE id IN (${placeholders})
           AND is_active = 1
           AND deleted_at IS NULL`,
        medicineIds
    );
    return rows;
};

/**
 * Lấy toàn bộ đơn vị quy đổi từ `medicine_units` của danh sách `medicineIds`.
 * @param {Array<number>} medicineIds - Danh sách ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách đơn vị quy đổi.
 */
export const listUnitsByMedicineIds = async (medicineIds, executor = pool) => {
    if (!Array.isArray(medicineIds) || medicineIds.length === 0) return [];
    const placeholders = medicineIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT id, medicine_id, unit_name, conversion_factor, is_base_unit
         FROM medicine_units
         WHERE medicine_id IN (${placeholders})
         ORDER BY is_base_unit DESC, id ASC`,
        medicineIds
    );
    return rows;
};

/**
 * Lấy danh sách hoạt chất từ `medicine_ingredients` + `active_ingredients` của các thuốc trong đơn để kiểm tra dị ứng.
 * @param {Array<number>} medicineIds - Danh sách ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách hoạt chất tương ứng từng thuốc.
 */
export const listIngredientsByMedicineIds = async (medicineIds, executor = pool) => {
    if (!Array.isArray(medicineIds) || medicineIds.length === 0) return [];
    const placeholders = medicineIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            mi.medicine_id,
            mi.ingredient_id,
            ai.name AS ingredient_name,
            mi.strength,
            mi.strength_unit
         FROM medicine_ingredients mi
         JOIN active_ingredients ai ON ai.id = mi.ingredient_id
         WHERE mi.medicine_id IN (${placeholders})`,
        medicineIds
    );
    return rows;
};

/**
 * Tạo đơn thuốc mới trong bảng `prescriptions` (trạng thái ban đầu: `draft`).
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `recordId`, `doctorId`, `patientId`, `note`, `allergyOverrideReason`.
 * @returns {Promise<number>} ID đơn thuốc vừa tạo.
 */
export const createPrescription = async (
    executor,
    { recordId, doctorId, patientId, note = null, allergyOverrideReason = null }
) => {
    const [result] = await executor.execute(
        `INSERT INTO prescriptions
         (record_id, doctor_id, patient_id, status, note, allergy_override_reason)
         VALUES (?, ?, ?, 'draft', ?, ?)`,
        [recordId, doctorId, patientId, note, allergyOverrideReason]
    );
    return result.insertId;
};

/**
 * Thêm 1 dòng thuốc vào bảng `prescription_items`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - Thông tin dòng thuốc kê đơn và đơn giá đã chụp.
 * @returns {Promise<number>} ID dòng đơn thuốc vừa tạo.
 */
export const createPrescriptionItem = async (
    executor,
    { prescriptionId, medicineId, unitId, quantity, quantityBase, dosage, days = null, unitPrice }
) => {
    const [result] = await executor.execute(
        `INSERT INTO prescription_items
         (prescription_id, medicine_id, unit_id, quantity, quantity_base, dosage, days, unit_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [prescriptionId, medicineId, unitId, quantity, quantityBase, dosage, days, unitPrice]
    );
    return result.insertId;
};

/**
 * Xóa toàn bộ dòng thuốc cũ của đơn nháp trong `prescription_items` trước khi ghi lại danh sách mới khi bác sĩ chỉnh sửa đơn.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} executor - Kết nối transaction.
 */
export const deleteItemsByPrescriptionId = async (prescriptionId, executor) => {
    await executor.execute(`DELETE FROM prescription_items WHERE prescription_id = ?`, [
        prescriptionId
    ]);
};

/**
 * Cập nhật ghi chú / lý do vượt cảnh báo dị ứng / trạng thái của đơn thuốc trong bảng `prescriptions`.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} fields - Các trường cần cập nhật (`status`, `note`, `allergyOverrideReason`).
 * @param {object} executor - Kết nối transaction.
 */
export const updatePrescription = async (prescriptionId, fields, executor) => {
    const columnMap = {
        status: 'status',
        note: 'note',
        allergyOverrideReason: 'allergy_override_reason'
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

    params.push(prescriptionId);
    await executor.execute(
        `UPDATE prescriptions SET ${setClauses.join(', ')} WHERE id = ?`,
        params
    );
};

/**
 * Đếm số dòng thuốc hiện có trong bảng `prescription_items` của 1 đơn thuốc.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<number>} Số dòng thuốc trong đơn.
 */
export const countItemsByPrescriptionId = async (prescriptionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT COUNT(*) AS cnt FROM prescription_items WHERE prescription_id = ?`,
        [prescriptionId]
    );
    return Number(rows[0]?.cnt || 0);
};

/**
 * Lấy thông tin chi tiết 1 đơn thuốc theo ID từ `prescriptions` kết hợp `patients`, `doctors`, `users`, `specialties`.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Chi tiết đơn thuốc hoặc null.
 */
export const findDetailById = async (prescriptionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pr.id,
            pr.record_id,
            pr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            pr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            pr.status,
            pr.note,
            pr.allergy_override_reason,
            pr.created_at
         FROM prescriptions pr
         JOIN patients p ON p.id = pr.patient_id
         JOIN doctors d ON d.id = pr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE pr.id = ?
         LIMIT 1`,
        [prescriptionId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách các dòng thuốc của 1 đơn thuốc từ `prescription_items` kết hợp `medicines`, `medicine_units` và tổng số lượng đã cấp phát từ `dispensing_items`/`medicine_dispensing`.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách dòng thuốc kèm `dispensed_base`.
 */
export const listItemsByPrescriptionId = async (prescriptionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pi.id,
            pi.prescription_id,
            pi.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            m.strength,
            m.dosage_form,
            pi.unit_id,
            mu.unit_name,
            mu.conversion_factor,
            pi.quantity,
            pi.quantity_base,
            pi.dosage,
            pi.days,
            pi.unit_price,
            COALESCE((
                SELECT SUM(di.quantity_base)
                FROM dispensing_items di
                JOIN medicine_dispensing md ON md.id = di.dispensing_id
                WHERE di.prescription_item_id = pi.id
                  AND md.status = 'completed'
            ), 0) AS dispensed_base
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
 * Tra cứu danh sách đơn thuốc đa điều kiện theo vai trò từ `prescriptions`, `patients`, `doctors`, `users`, `specialties`.
 * @param {object} [filters={}] - Bộ lọc phân quyền và tìm kiếm.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách đơn thuốc khớp điều kiện.
 */
export const listPrescriptions = async (
    {
        patientIds = null,
        doctorId = null,
        viewerDoctorId = null,
        recordId = null,
        status = null,
        excludeDraft = false,
        q = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`pr.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (doctorId) {
        conditions.push('pr.doctor_id = ?');
        params.push(doctorId);
    }

    if (viewerDoctorId) {
        conditions.push("(pr.status <> 'draft' OR pr.doctor_id = ?)");
        params.push(viewerDoctorId);
    }

    if (excludeDraft) {
        conditions.push("pr.status <> 'draft'");
    }

    if (recordId) {
        conditions.push('pr.record_id = ?');
        params.push(recordId);
    }

    if (status) {
        conditions.push('pr.status = ?');
        params.push(status);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            pr.id,
            pr.record_id,
            pr.doctor_id,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            pr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            pr.status,
            pr.note,
            pr.allergy_override_reason,
            pr.created_at,
            (SELECT COUNT(*) FROM prescription_items pi WHERE pi.prescription_id = pr.id) AS item_count
         FROM prescriptions pr
         JOIN patients p ON p.id = pr.patient_id
         JOIN doctors d ON d.id = pr.doctor_id
         JOIN users du ON du.id = d.user_id
         JOIN specialties s ON s.id = d.specialty_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY pr.created_at DESC, pr.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

// =====================================================================
// CỤM D3: CẤP PHÁT ĐƠN THUỐC THEO LÔ FEFO (medicine_dispensing & dispensing_items)
// =====================================================================

/**
 * Lấy và khóa các lô khả dụng (còn hạn >= hôm nay, `qty_remaining > 0`) của 1 thuốc trong `medicine_batches` theo thứ tự FEFO (`FOR UPDATE`).
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} executor - Kết nối transaction.
 * @returns {Promise<Array<object>>} Danh sách lô khả dụng ưu tiên hết hạn sớm nhất trước.
 */
export const listAvailableBatchesFefoForUpdate = async (medicineId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            medicine_id,
            batch_no,
            DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date,
            qty_remaining
         FROM medicine_batches
         WHERE medicine_id = ?
           AND expiry_date >= CURDATE()
           AND qty_remaining > 0
         ORDER BY expiry_date ASC, id ASC
         FOR UPDATE`,
        [medicineId]
    );
    return rows;
};

/**
 * Tạo phiếu cấp phát thuốc mới trong bảng `medicine_dispensing` với trạng thái `completed`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `prescriptionId`, `note`, `dispensedBy`.
 * @returns {Promise<number>} ID phiếu cấp phát vừa tạo.
 */
export const createDispensing = async (
    executor,
    { prescriptionId, note = null, dispensedBy }
) => {
    const [result] = await executor.execute(
        `INSERT INTO medicine_dispensing (prescription_id, status, note, dispensed_by)
         VALUES (?, 'completed', ?, ?)`,
        [prescriptionId, note, dispensedBy]
    );
    return result.insertId;
};

/**
 * Thêm 1 dòng chi tiết lô thuốc đã cấp phát vào bảng `dispensing_items`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `dispensingId`, `prescriptionItemId`, `batchId`, `quantityBase`, `unitPrice`.
 * @returns {Promise<number>} ID dòng chi tiết cấp phát vừa tạo.
 */
export const createDispensingItem = async (
    executor,
    { dispensingId, prescriptionItemId, batchId, quantityBase, unitPrice }
) => {
    const [result] = await executor.execute(
        `INSERT INTO dispensing_items
         (dispensing_id, prescription_item_id, batch_id, quantity_base, unit_price)
         VALUES (?, ?, ?, ?, ?)`,
        [dispensingId, prescriptionItemId, batchId, quantityBase, unitPrice]
    );
    return result.insertId;
};

/**
 * Lấy và khóa dòng phiếu cấp phát (`FOR UPDATE`) trong `medicine_dispensing` khi thực hiện hủy phiếu.
 * @param {number|string} dispensingId - ID phiếu cấp phát.
 * @param {object} executor - Kết nối transaction.
 * @returns {Promise<object|null>} Bản ghi phiếu cấp phát hoặc null.
 */
export const findDispensingByIdForUpdate = async (dispensingId, executor) => {
    const [rows] = await executor.execute(
        `SELECT id, prescription_id, status, note, dispensed_by, dispensed_at
         FROM medicine_dispensing
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [dispensingId]
    );
    return rows[0] || null;
};

/**
 * Đánh dấu phiếu cấp phát đã hủy (`cancelled`) kèm ghi chú lý do trong bảng `medicine_dispensing`.
 * @param {number|string} dispensingId - ID phiếu cấp phát.
 * @param {string} note - Ghi chú cập nhật lý do hủy.
 * @param {object} executor - Kết nối transaction.
 */
export const markDispensingCancelled = async (dispensingId, note, executor) => {
    await executor.execute(
        `UPDATE medicine_dispensing
         SET status = 'cancelled',
             note = ?
         WHERE id = ?`,
        [note, dispensingId]
    );
};

/**
 * Lấy chi tiết 1 phiếu cấp phát theo ID từ `medicine_dispensing` kết hợp `prescriptions`, `patients`, `users`.
 * @param {number|string} dispensingId - ID phiếu cấp phát.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Chi tiết phiếu cấp phát hoặc null.
 */
export const findDispensingDetailById = async (dispensingId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            md.id,
            md.prescription_id,
            pr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            md.status,
            md.note,
            md.dispensed_by,
            u.full_name AS dispensed_by_name,
            md.dispensed_at
         FROM medicine_dispensing md
         JOIN prescriptions pr ON pr.id = md.prescription_id
         JOIN patients p ON p.id = pr.patient_id
         JOIN users u ON u.id = md.dispensed_by
         WHERE md.id = ?
         LIMIT 1`,
        [dispensingId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách lịch sử các lần cấp phát của 1 đơn thuốc từ `medicine_dispensing` kết hợp `users`.
 * @param {number|string} prescriptionId - ID đơn thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách các phiếu cấp phát mới nhất trước.
 */
export const listDispensingsByPrescriptionId = async (prescriptionId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            md.id,
            md.prescription_id,
            md.status,
            md.note,
            md.dispensed_by,
            u.full_name AS dispensed_by_name,
            md.dispensed_at
         FROM medicine_dispensing md
         JOIN users u ON u.id = md.dispensed_by
         WHERE md.prescription_id = ?
         ORDER BY md.dispensed_at DESC, md.id DESC`,
        [prescriptionId]
    );
    return rows;
};

/**
 * Lấy danh sách các dòng lô thuốc đã cấp phát từ `dispensing_items`, `medicine_batches`, `medicines` cho tập `dispensingIds` (tránh truy vấn N+1).
 * @param {Array<number>} dispensingIds - Danh sách ID phiếu cấp phát.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách dòng chi tiết lô đã xuất.
 */
export const listDispensingItemsByDispensingIds = async (dispensingIds, executor = pool) => {
    if (!Array.isArray(dispensingIds) || dispensingIds.length === 0) return [];
    const placeholders = dispensingIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT
            di.id,
            di.dispensing_id,
            di.prescription_item_id,
            di.batch_id,
            mb.batch_no,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            mb.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            m.strength,
            di.quantity_base,
            di.unit_price
         FROM dispensing_items di
         JOIN medicine_batches mb ON mb.id = di.batch_id
         JOIN medicines m ON m.id = mb.medicine_id
         WHERE di.dispensing_id IN (${placeholders})
         ORDER BY di.id ASC`,
        dispensingIds
    );
    return rows;
};
