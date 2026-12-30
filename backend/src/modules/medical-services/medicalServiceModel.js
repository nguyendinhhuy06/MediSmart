import pool from '../../config/database.js';

/**
 * Lấy danh sách dịch vụ khám & cận lâm sàng.
 * Bảng tác động: services.
 */
export const findAll = async (
    { category = null, includeInactive = false, q = null } = {},
    executor = pool
) => {
    const conditions = ['deleted_at IS NULL'];
    const params = [];

    if (!includeInactive) {
        conditions.push('is_active = 1');
    }

    if (category) {
        conditions.push('category = ?');
        params.push(category);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(code LIKE ? OR name LIKE ?)');
        params.push(keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT id, code, name, category, price, bhyt_covered, bhyt_price, bhyt_pay_rate, is_active
         FROM services
         WHERE ${conditions.join(' AND ')}
         ORDER BY id ASC`,
        params
    );

    return rows;
};

/**
 * Tìm chi tiết dịch vụ theo ID (hỗ trợ FOR UPDATE khi cần đổi giá trong transaction).
 * Bảng tác động: services.
 */
export const findById = async (serviceId, executor = pool, forUpdate = false) => {
    const lockClause = forUpdate ? 'FOR UPDATE' : '';
    const [rows] = await executor.execute(
        `SELECT id, code, name, category, price, bhyt_covered, bhyt_price, bhyt_pay_rate, is_active
         FROM services
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1
         ${lockClause}`,
        [serviceId]
    );
    return rows[0] || null;
};

/**
 * Lấy lịch sử thay đổi giá của 1 dịch vụ (mới nhất xếp trước).
 * Bảng tác động: service_price_history, users.
 */
export const listPriceHistory = async (serviceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            sph.id,
            sph.old_price,
            sph.new_price,
            sph.reason,
            sph.changed_at,
            sph.changed_by,
            u.full_name AS changed_by_name
         FROM service_price_history sph
         JOIN users u ON u.id = sph.changed_by
         WHERE sph.service_id = ?
         ORDER BY sph.changed_at DESC, sph.id DESC`,
        [serviceId]
    );
    return rows;
};

/**
 * Tạo dịch vụ mới kèm cấu hình BHYT và trạng thái hoạt động.
 * Bảng tác động: services.
 */
export const create = async (
    executor,
    {
        code,
        name,
        category = 'consultation',
        price = 0,
        bhytCovered = false,
        bhytPrice = null,
        bhytPayRate = 100,
        isActive = true
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO services (code, name, category, price, bhyt_covered, bhyt_price, bhyt_pay_rate, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [code, name, category, price, bhytCovered ? 1 : 0, bhytPrice, bhytPayRate, isActive ? 1 : 0]
    );
    return result.insertId;
};

/**
 * Cập nhật thông tin / giá dịch vụ và các cờ BHYT theo danh sách trường được truyền.
 * Bảng tác động: services.
 */
export const updateById = async (executor, serviceId, fields) => {
    const columnMap = {
        code: 'code',
        name: 'name',
        category: 'category',
        price: 'price',
        bhytPrice: 'bhyt_price',
        bhytPayRate: 'bhyt_pay_rate'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(fields[field]);
        }
    }

    if (fields.bhytCovered !== undefined) {
        setClauses.push('bhyt_covered = ?');
        params.push(fields.bhytCovered ? 1 : 0);
    }

    if (fields.isActive !== undefined) {
        setClauses.push('is_active = ?');
        params.push(fields.isActive ? 1 : 0);
    }

    if (setClauses.length === 0) return;

    params.push(serviceId);
    await executor.execute(
        `UPDATE services
         SET ${setClauses.join(', ')}
         WHERE id = ?
           AND deleted_at IS NULL`,
        params
    );
};

/**
 * Ghi nhận lịch sử thay đổi giá dịch vụ (bảng append-only không cho sửa/xóa bởi trigger).
 * Bảng tác động: service_price_history.
 */
export const createPriceHistory = async (
    executor,
    { serviceId, oldPrice = null, newPrice, changedBy, reason = null }
) => {
    await executor.execute(
        `INSERT INTO service_price_history
         (service_id, old_price, new_price, changed_by, reason)
         VALUES (?, ?, ?, ?, ?)`,
        [serviceId, oldPrice, newPrice, changedBy, reason]
    );
};

/**
 * Xóa mềm dịch vụ (gán deleted_at và is_active = 0) để bảo toàn dữ liệu lịch sử khám và hóa đơn cũ.
 * Bảng tác động: services.
 */
export const softDeleteById = async (executor, serviceId) => {
    const [result] = await executor.execute(
        `UPDATE services
         SET deleted_at = NOW(),
             is_active = 0
         WHERE id = ?
           AND deleted_at IS NULL`,
        [serviceId]
    );
    return result.affectedRows > 0;
};
