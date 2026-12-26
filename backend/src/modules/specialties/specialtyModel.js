import pool from '../../config/database.js';

/**
 * Lấy danh sách chuyên khoa (mặc định chỉ lấy chuyên khoa đang hoạt động)
 */
export const findAll = async ({ includeInactive = false } = {}, executor = pool) => {
    const whereClause = includeInactive ? '' : 'WHERE is_active = 1';
    const [rows] = await executor.execute(
        `SELECT id, name, description, is_active
         FROM specialties
         ${whereClause}
         ORDER BY id ASC`
    );
    return rows;
};

/**
 * Tìm chuyên khoa theo ID
 */
export const findById = async (id, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, name, description, is_active
         FROM specialties
         WHERE id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

/**
 * Tạo chuyên khoa mới
 */
export const create = async ({ name, description, isActive = 1 }, executor = pool) => {
    const [result] = await executor.execute(
        `INSERT INTO specialties (name, description, is_active)
         VALUES (?, ?, ?)`,
        [name, description, isActive ? 1 : 0]
    );
    return result.insertId;
};

/**
 * Cập nhật một phần thông tin chuyên khoa theo ID
 */
export const updateById = async (id, fields, executor = pool) => {
    const setClauses = [];
    const params = [];

    if (fields.name !== undefined) {
        setClauses.push('name = ?');
        params.push(fields.name);
    }
    if (fields.description !== undefined) {
        setClauses.push('description = ?');
        params.push(fields.description);
    }
    if (fields.isActive !== undefined) {
        setClauses.push('is_active = ?');
        params.push(fields.isActive ? 1 : 0);
    }

    if (setClauses.length === 0) return;

    params.push(id);
    await executor.execute(
        `UPDATE specialties
         SET ${setClauses.join(', ')}
         WHERE id = ?`,
        params
    );
};
