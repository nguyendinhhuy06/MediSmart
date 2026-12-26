import pool from '../../config/database.js';

/**
 * Tìm hoạt chất theo ID
 */
export const findById = async (id, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, name FROM active_ingredients WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

/**
 * Tìm hoạt chất theo tên (so khớp không phân biệt hoa thường theo collation mặc định)
 */
export const findByName = async (name, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, name FROM active_ingredients WHERE name = ? LIMIT 1`,
        [name]
    );
    return rows[0] || null;
};

/**
 * Tra cứu danh mục hoạt chất theo từ khóa
 */
export const list = async ({ q = null, limit = 100 } = {}, executor = pool) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
    if (!q) {
        const [rows] = await executor.execute(
            `SELECT id, name FROM active_ingredients ORDER BY name ASC LIMIT ${safeLimit}`
        );
        return rows;
    }

    const keyword = `%${q}%`;
    const [rows] = await executor.execute(
        `SELECT id, name
         FROM active_ingredients
         WHERE name LIKE ?
         ORDER BY name ASC
         LIMIT ${safeLimit}`,
        [keyword]
    );
    return rows;
};

/**
 * Tạo mới một hoạt chất trong bảng active_ingredients
 */
export const create = async (executor = pool, name) => {
    const [result] = await executor.execute(
        `INSERT INTO active_ingredients (name) VALUES (?)`,
        [name]
    );
    return result.insertId;
};
