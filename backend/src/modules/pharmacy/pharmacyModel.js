import pool from '../../config/database.js';

// =====================================================================
// 1. NHÀ CUNG CẤP (suppliers)
// =====================================================================

/**
 * Lấy danh sách nhà cung cấp thuốc từ bảng `suppliers` (lọc theo từ khóa và trạng thái hoạt động).
 * @param {object} [filters={}] - Tùy chọn lọc (`q`, `isActive`).
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách bản ghi nhà cung cấp.
 */
export const listSuppliers = async ({ q = null, isActive = null } = {}, executor = pool) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (isActive !== null) {
        conditions.push('is_active = ?');
        params.push(isActive ? 1 : 0);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(name LIKE ? OR phone LIKE ? OR address LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT id, name, phone, address, is_active
         FROM suppliers
         WHERE ${conditions.join(' AND ')}
         ORDER BY is_active DESC, name ASC`,
        params
    );
    return rows;
};

/**
 * Tìm nhà cung cấp theo ID trong bảng `suppliers`.
 * @param {number|string} supplierId - ID nhà cung cấp.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Bản ghi nhà cung cấp hoặc null.
 */
export const findSupplierById = async (supplierId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, name, phone, address, is_active
         FROM suppliers
         WHERE id = ?
         LIMIT 1`,
        [supplierId]
    );
    return rows[0] || null;
};

/**
 * Tạo nhà cung cấp mới trong bảng `suppliers`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @param {object} payload - Thông tin nhà cung cấp (`name`, `phone`, `address`, `isActive`).
 * @returns {Promise<number>} ID bản ghi vừa tạo.
 */
export const createSupplier = async (
    executor = pool,
    { name, phone = null, address = null, isActive = true }
) => {
    const [result] = await executor.execute(
        `INSERT INTO suppliers (name, phone, address, is_active)
         VALUES (?, ?, ?, ?)`,
        [name, phone, address, isActive ? 1 : 0]
    );
    return result.insertId;
};

/**
 * Cập nhật một phần thông tin nhà cung cấp theo ID trong bảng `suppliers`.
 * @param {number|string} supplierId - ID nhà cung cấp.
 * @param {object} fields - Các trường cần cập nhật.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 */
export const updateSupplierById = async (supplierId, fields, executor = pool) => {
    const columnMap = {
        name: 'name',
        phone: 'phone',
        address: 'address',
        isActive: 'is_active'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(field === 'isActive' ? (fields[field] ? 1 : 0) : fields[field]);
        }
    }

    if (setClauses.length === 0) return;

    params.push(supplierId);
    await executor.execute(
        `UPDATE suppliers SET ${setClauses.join(', ')} WHERE id = ?`,
        params
    );
};

// =====================================================================
// 2. DANH MỤC THUỐC, ĐƠN VỊ TÍNH, HOẠT CHẤT & LỊCH SỬ GIÁ
// =====================================================================

/**
 * Lấy danh sách thuốc từ bảng `medicines` kèm tồn kho khả dụng từ `medicine_batches` và đơn vị cơ sở từ `medicine_units`.
 * @param {object} [filters={}] - Bộ lọc tìm kiếm (`q`, `isActive`, `requiresPrescription`, `lowStockOnly`, `limit`).
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách thuốc kèm tổng hợp tồn kho.
 */
export const listMedicines = async (
    { q = null, isActive = null, requiresPrescription = null, lowStockOnly = false, limit = 100 } = {},
    executor = pool
) => {
    const conditions = ['m.deleted_at IS NULL'];
    const params = [];

    if (isActive !== null) {
        conditions.push('m.is_active = ?');
        params.push(isActive ? 1 : 0);
    }

    if (requiresPrescription !== null) {
        conditions.push('m.requires_prescription = ?');
        params.push(requiresPrescription ? 1 : 0);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(m.code LIKE ? OR m.name LIKE ? OR m.strength LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    const havingClause = lowStockOnly ? 'HAVING usable_stock <= m.min_stock' : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);

    const [rows] = await executor.execute(
        `SELECT
            m.id,
            m.code,
            m.name,
            m.strength,
            m.dosage_form,
            m.sale_price,
            m.bhyt_covered,
            m.bhyt_price,
            m.bhyt_pay_rate,
            m.min_stock,
            m.requires_prescription,
            m.is_active,
            (
                SELECT mu.unit_name
                FROM medicine_units mu
                WHERE mu.medicine_id = m.id AND mu.is_base_unit = 1
                LIMIT 1
            ) AS base_unit_name,
            COALESCE(SUM(IF(mb.expiry_date >= CURDATE(), mb.qty_remaining, 0)), 0) AS usable_stock,
            COALESCE(SUM(IF(mb.expiry_date < CURDATE(), mb.qty_remaining, 0)), 0) AS expired_stock
         FROM medicines m
         LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
         WHERE ${conditions.join(' AND ')}
         GROUP BY
            m.id, m.code, m.name, m.strength, m.dosage_form,
            m.sale_price, m.bhyt_covered, m.bhyt_price, m.bhyt_pay_rate, m.min_stock, m.requires_prescription, m.is_active
         ${havingClause}
         ORDER BY ${lowStockOnly ? 'usable_stock ASC, m.name ASC' : 'm.is_active DESC, m.name ASC'}
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Tìm thuốc theo mã `code` trong bảng `medicines` (kiểm tra trùng mã khi tạo mới hoặc cập nhật).
 * @param {string} code - Mã thuốc cần kiểm tra.
 * @param {number} [excludeId=0] - ID thuốc loại trừ khi cập nhật.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Bản ghi thuốc trùng mã hoặc null.
 */
export const findMedicineByCode = async (code, excludeId = 0, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, code FROM medicines WHERE code = ? AND id <> ? LIMIT 1`,
        [code, excludeId]
    );
    return rows[0] || null;
};

/**
 * Lấy và khóa dòng thuốc theo ID (`FOR UPDATE`) trong bảng `medicines` khi chạy transaction.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} executor - Kết nối transaction đang mở.
 * @returns {Promise<object|null>} Bản ghi thuốc hoặc null.
 */
export const findMedicineByIdForUpdate = async (medicineId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            code,
            name,
            strength,
            dosage_form,
            sale_price,
            bhyt_covered,
            bhyt_price,
            bhyt_pay_rate,
            min_stock,
            requires_prescription,
            is_active
         FROM medicines
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [medicineId]
    );
    return rows[0] || null;
};

/**
 * Lấy chi tiết 1 thuốc theo ID từ bảng `medicines` kèm tổng tồn kho khả dụng & hết hạn từ `medicine_batches`.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Chi tiết thuốc hoặc null.
 */
export const findMedicineDetailById = async (medicineId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            m.id,
            m.code,
            m.name,
            m.strength,
            m.dosage_form,
            m.sale_price,
            m.bhyt_covered,
            m.bhyt_price,
            m.bhyt_pay_rate,
            m.min_stock,
            m.requires_prescription,
            m.is_active,
            COALESCE(SUM(IF(mb.expiry_date >= CURDATE(), mb.qty_remaining, 0)), 0) AS usable_stock,
            COALESCE(SUM(IF(mb.expiry_date < CURDATE(), mb.qty_remaining, 0)), 0) AS expired_stock
         FROM medicines m
         LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
         WHERE m.id = ?
           AND m.deleted_at IS NULL
         GROUP BY
            m.id, m.code, m.name, m.strength, m.dosage_form,
            m.sale_price, m.bhyt_covered, m.bhyt_price, m.bhyt_pay_rate, m.min_stock, m.requires_prescription, m.is_active
         LIMIT 1`,
        [medicineId]
    );
    return rows[0] || null;
};

/**
 * Tạo thuốc mới trong bảng `medicines`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - Dữ liệu thuốc (mã, tên, giá bán, cấu hình BHYT, ngưỡng tồn, trạng thái).
 * @returns {Promise<number>} ID thuốc vừa tạo.
 */
export const createMedicine = async (
    executor,
    {
        code,
        name,
        strength = null,
        dosageForm = null,
        salePrice,
        bhytCovered = false,
        bhytPrice = null,
        bhytPayRate = 100,
        minStock = 0,
        requiresPrescription = true,
        isActive = true
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO medicines
         (code, name, strength, dosage_form, sale_price, bhyt_covered, bhyt_price, bhyt_pay_rate, min_stock, requires_prescription, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            code,
            name,
            strength,
            dosageForm,
            salePrice,
            bhytCovered ? 1 : 0,
            bhytPrice,
            bhytPayRate,
            minStock,
            requiresPrescription ? 1 : 0,
            isActive ? 1 : 0
        ]
    );
    return result.insertId;
};

/**
 * Cập nhật thông tin một thuốc theo ID trong bảng `medicines`.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} fields - Các trường được phép cập nhật.
 * @param {object} executor - Kết nối transaction.
 */
export const updateMedicineById = async (medicineId, fields, executor) => {
    const columnMap = {
        code: 'code',
        name: 'name',
        strength: 'strength',
        dosageForm: 'dosage_form',
        salePrice: 'sale_price',
        bhytCovered: 'bhyt_covered',
        bhytPrice: 'bhyt_price',
        bhytPayRate: 'bhyt_pay_rate',
        minStock: 'min_stock',
        requiresPrescription: 'requires_prescription',
        isActive: 'is_active'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            if (field === 'requiresPrescription' || field === 'isActive' || field === 'bhytCovered') {
                params.push(fields[field] ? 1 : 0);
            } else {
                params.push(fields[field]);
            }
        }
    }

    if (setClauses.length === 0) return;

    params.push(medicineId);
    await executor.execute(
        `UPDATE medicines SET ${setClauses.join(', ')} WHERE id = ?`,
        params
    );
};

/**
 * Lấy danh sách đơn vị tính & hệ số quy đổi của 1 thuốc trong bảng `medicine_units`.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách đơn vị tính (đơn vị cơ sở xếp đầu).
 */
export const listUnitsByMedicineId = async (medicineId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, medicine_id, unit_name, conversion_factor, is_base_unit
         FROM medicine_units
         WHERE medicine_id = ?
         ORDER BY is_base_unit DESC, conversion_factor ASC, id ASC`,
        [medicineId]
    );
    return rows;
};

/**
 * Thêm 1 đơn vị tính vào bảng `medicine_units`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - Thông tin đơn vị (`medicineId`, `unitName`, `conversionFactor`, `isBaseUnit`).
 * @returns {Promise<number>} ID đơn vị tính vừa tạo.
 */
export const createMedicineUnit = async (
    executor,
    { medicineId, unitName, conversionFactor = 1, isBaseUnit = false }
) => {
    const [result] = await executor.execute(
        `INSERT INTO medicine_units (medicine_id, unit_name, conversion_factor, is_base_unit)
         VALUES (?, ?, ?, ?)`,
        [medicineId, unitName, conversionFactor, isBaseUnit ? 1 : 0]
    );
    return result.insertId;
};

/**
 * Cập nhật tên đơn vị hoặc hệ số quy đổi của một dòng `medicine_units` hiện có.
 * @param {number|string} unitId - ID đơn vị tính.
 * @param {object} payload - `unitName` và `conversionFactor`.
 * @param {object} executor - Kết nối transaction.
 */
export const updateMedicineUnitById = async (
    unitId,
    { unitName, conversionFactor },
    executor
) => {
    await executor.execute(
        `UPDATE medicine_units
         SET unit_name = ?,
             conversion_factor = ?
         WHERE id = ?`,
        [unitName, conversionFactor, unitId]
    );
};

/**
 * Lấy danh sách hoạt chất gắn với 1 thuốc từ `medicine_ingredients` kết hợp `active_ingredients`.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách hoạt chất và hàm lượng.
 */
export const listIngredientsByMedicineId = async (medicineId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            mi.ingredient_id,
            ai.name AS ingredient_name,
            mi.strength,
            mi.strength_unit
         FROM medicine_ingredients mi
         JOIN active_ingredients ai ON ai.id = mi.ingredient_id
         WHERE mi.medicine_id = ?
         ORDER BY ai.name ASC`,
        [medicineId]
    );
    return rows;
};

/**
 * Xóa toàn bộ liên kết hoạt chất cũ của 1 thuốc trong bảng `medicine_ingredients` trước khi ghi danh sách mới.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} executor - Kết nối transaction.
 */
export const deleteIngredientsByMedicineId = async (medicineId, executor) => {
    await executor.execute(`DELETE FROM medicine_ingredients WHERE medicine_id = ?`, [medicineId]);
};

/**
 * Gắn 1 hoạt chất vào thuốc trong bảng `medicine_ingredients`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `medicineId`, `ingredientId`, `strength`, `strengthUnit`.
 */
export const addMedicineIngredient = async (
    executor,
    { medicineId, ingredientId, strength = null, strengthUnit = null }
) => {
    await executor.execute(
        `INSERT INTO medicine_ingredients (medicine_id, ingredient_id, strength, strength_unit)
         VALUES (?, ?, ?, ?)`,
        [medicineId, ingredientId, strength, strengthUnit]
    );
};

/**
 * Ghi lịch sử thay đổi giá bán thuốc vào bảng bất biến `medicine_price_history`.
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `medicineId`, `oldPrice`, `newPrice`, `changedBy`, `reason`.
 */
export const createPriceHistory = async (
    executor,
    { medicineId, oldPrice = null, newPrice, changedBy, reason = null }
) => {
    await executor.execute(
        `INSERT INTO medicine_price_history
         (medicine_id, old_price, new_price, changed_by, reason)
         VALUES (?, ?, ?, ?, ?)`,
        [medicineId, oldPrice, newPrice, changedBy, reason]
    );
};

/**
 * Lấy lịch sử thay đổi giá bán của 1 thuốc từ `medicine_price_history` kết hợp `users`.
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách các lần thay đổi giá mới nhất trước.
 */
export const listPriceHistoryByMedicineId = async (medicineId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            mph.id,
            mph.old_price,
            mph.new_price,
            mph.changed_by,
            u.full_name AS changed_by_name,
            mph.reason,
            mph.changed_at
         FROM medicine_price_history mph
         JOIN users u ON u.id = mph.changed_by
         WHERE mph.medicine_id = ?
         ORDER BY mph.changed_at DESC, mph.id DESC`,
        [medicineId]
    );
    return rows;
};

/**
 * Lấy danh sách lô thuốc của 1 thuốc từ `medicine_batches` kết hợp `suppliers` (sắp xếp theo hạn dùng gần nhất trước — FEFO).
 * @param {number|string} medicineId - ID thuốc.
 * @param {object} [options={}] - Tùy chọn `{ onlyInStock }` chỉ lấy lô còn tồn > 0.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách lô thuốc.
 */
export const listBatchesByMedicineId = async (
    medicineId,
    { onlyInStock = false } = {},
    executor = pool
) => {
    const stockClause = onlyInStock ? 'AND mb.qty_remaining > 0' : '';
    const [rows] = await executor.execute(
        `SELECT
            mb.id,
            mb.medicine_id,
            mb.supplier_id,
            sup.name AS supplier_name,
            mb.batch_no,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            DATEDIFF(mb.expiry_date, CURDATE()) AS days_left,
            mb.qty_received,
            mb.qty_remaining,
            mb.import_price,
            mb.received_at
         FROM medicine_batches mb
         LEFT JOIN suppliers sup ON sup.id = mb.supplier_id
         WHERE mb.medicine_id = ?
           ${stockClause}
         ORDER BY mb.expiry_date ASC, mb.id ASC`,
        [medicineId]
    );
    return rows;
};

/**
 * Lấy danh sách toàn bộ lô thuốc toàn kho từ `medicine_batches`, `medicines`, `suppliers` (sắp xếp FEFO: còn tồn & còn hạn xếp trước theo HSD tăng dần).
 * @param {object} [filters={}] - Bộ lọc `q`, `medicineId`, `supplierId`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách lô thuốc toàn kho.
 */
export const listAllBatches = async (
    { q = null, medicineId = null, supplierId = null } = {},
    executor = pool
) => {
    const conditions = ['m.deleted_at IS NULL'];
    const params = [];

    if (medicineId) {
        conditions.push('mb.medicine_id = ?');
        params.push(medicineId);
    }
    if (supplierId) {
        conditions.push('mb.supplier_id = ?');
        params.push(supplierId);
    }
    if (q) {
        const kw = `%${q}%`;
        conditions.push('(mb.batch_no LIKE ? OR m.code LIKE ? OR m.name LIKE ? OR sup.name LIKE ?)');
        params.push(kw, kw, kw, kw);
    }

    const [rows] = await executor.execute(
        `SELECT
            mb.id,
            mb.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            m.min_stock,
            (
                SELECT mu.unit_name
                FROM medicine_units mu
                WHERE mu.medicine_id = m.id
                  AND mu.is_base_unit = 1
                LIMIT 1
            ) AS base_unit_name,
            mb.supplier_id,
            sup.name AS supplier_name,
            mb.batch_no,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            DATEDIFF(mb.expiry_date, CURDATE()) AS days_left,
            mb.qty_received,
            mb.qty_remaining,
            mb.import_price,
            mb.received_at
         FROM medicine_batches mb
         JOIN medicines m ON m.id = mb.medicine_id
         LEFT JOIN suppliers sup ON sup.id = mb.supplier_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
            (mb.qty_remaining > 0 AND mb.expiry_date >= CURDATE()) DESC,
            mb.expiry_date ASC,
            mb.id ASC`,
        params
    );
    return rows;
};

// =====================================================================
// 3. LÔ THUỐC & SỔ KHO (medicine_batches & stock_transactions)
// =====================================================================

/**
 * Tạo lô thuốc mới trong `medicine_batches` với `qty_remaining = 0` (tồn kho sẽ do trigger `trg_stock_txn_apply` cập nhật khi ghi giao dịch `import`).
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - Thông tin lô thuốc nhập kho.
 * @returns {Promise<number>} ID lô thuốc vừa tạo.
 */
export const createMedicineBatch = async (
    executor,
    {
        medicineId,
        supplierId = null,
        batchNo,
        expiryDate,
        qtyReceived,
        importPrice = 0,
        createdBy = null
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO medicine_batches
         (medicine_id, supplier_id, batch_no, expiry_date, qty_received, qty_remaining, import_price, created_by)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [medicineId, supplierId, batchNo, expiryDate, qtyReceived, importPrice, createdBy]
    );
    return result.insertId;
};

/**
 * Lấy và khóa dòng lô thuốc theo ID (`FOR UPDATE`) trong `medicine_batches` để kiểm soát tồn kho an toàn trong transaction.
 * @param {number|string} batchId - ID lô thuốc.
 * @param {object} executor - Kết nối transaction.
 * @returns {Promise<object|null>} Bản ghi lô thuốc hoặc null.
 */
export const findBatchByIdForUpdate = async (batchId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            mb.id,
            mb.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            mb.supplier_id,
            mb.batch_no,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            mb.qty_received,
            mb.qty_remaining,
            mb.import_price
         FROM medicine_batches mb
         JOIN medicines m ON m.id = mb.medicine_id
         WHERE mb.id = ?
         LIMIT 1
         FOR UPDATE`,
        [batchId]
    );
    return rows[0] || null;
};

/**
 * Lấy chi tiết 1 lô thuốc theo ID từ `medicine_batches` (kèm tên thuốc từ `medicines`, nhà cung cấp từ `suppliers` và số ngày còn hạn).
 * @param {number|string} batchId - ID lô thuốc.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object|null>} Chi tiết lô thuốc hoặc null.
 */
export const findBatchDetailById = async (batchId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            mb.id,
            mb.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            mb.supplier_id,
            sup.name AS supplier_name,
            mb.batch_no,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            DATEDIFF(mb.expiry_date, CURDATE()) AS days_left,
            mb.qty_received,
            mb.qty_remaining,
            mb.import_price,
            mb.received_at,
            mb.created_by
         FROM medicine_batches mb
         JOIN medicines m ON m.id = mb.medicine_id
         LEFT JOIN suppliers sup ON sup.id = mb.supplier_id
         WHERE mb.id = ?
         LIMIT 1`,
        [batchId]
    );
    return rows[0] || null;
};

/**
 * Ghi 1 dòng sổ kho vào bảng bất biến `stock_transactions` (trigger `trg_stock_txn_apply` tự cập nhật `medicine_batches.qty_remaining`).
 * @param {object} executor - Kết nối transaction.
 * @param {object} payload - `batchId`, `txnType`, `qtyDelta`, `dispensingItemId`, `reason`, `createdBy`.
 * @returns {Promise<number>} ID giao dịch sổ kho vừa ghi.
 */
export const createStockTransaction = async (
    executor,
    {
        batchId,
        txnType,
        qtyDelta,
        dispensingItemId = null,
        reason = null,
        createdBy
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO stock_transactions
         (batch_id, txn_type, qty_delta, dispensing_item_id, reason, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [batchId, txnType, qtyDelta, dispensingItemId, reason, createdBy]
    );
    return result.insertId;
};

/**
 * Tra cứu sổ kho từ `stock_transactions` kết hợp `medicine_batches`, `medicines`, `users` theo thuốc, lô, loại giao dịch và khoảng thời gian.
 * @param {object} [filters={}] - Bộ lọc `medicineId`, `batchId`, `txnType`, `from`, `to`, `limit`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<Array<object>>} Danh sách giao dịch kho mới nhất trước.
 */
export const listStockTransactions = async (
    {
        medicineId = null,
        batchId = null,
        txnType = null,
        from = null,
        to = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (medicineId) {
        conditions.push('mb.medicine_id = ?');
        params.push(medicineId);
    }

    if (batchId) {
        conditions.push('st.batch_id = ?');
        params.push(batchId);
    }

    if (txnType) {
        conditions.push('st.txn_type = ?');
        params.push(txnType);
    }

    if (from) {
        conditions.push('st.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }

    if (to) {
        conditions.push('st.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            st.id,
            st.batch_id,
            mb.batch_no,
            mb.medicine_id,
            m.code AS medicine_code,
            m.name AS medicine_name,
            DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
            st.txn_type,
            st.qty_delta,
            st.dispensing_item_id,
            st.reason,
            st.created_by,
            u.full_name AS created_by_name,
            st.created_at
         FROM stock_transactions st
         JOIN medicine_batches mb ON mb.id = st.batch_id
         JOIN medicines m ON m.id = mb.medicine_id
         JOIN users u ON u.id = st.created_by
         WHERE ${conditions.join(' AND ')}
         ORDER BY st.created_at DESC, st.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};
