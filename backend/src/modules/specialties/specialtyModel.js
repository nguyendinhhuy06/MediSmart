import pool from '../../config/database.js';

/**
 * Lấy danh sách chuyên khoa từ bảng specialties kèm tổng số bác sĩ và bác sĩ đang hoạt động
 * (mặc định chỉ lấy chuyên khoa có is_active = 1)
 * @param {Object} [options] - Tùy chọn lọc
 * @param {boolean} [options.includeInactive=false] - Có bao gồm chuyên khoa đang ngừng hoạt động không
 * @param {Object} [executor=pool] - Pool hoặc connection transaction để thực thi SQL
 * @returns {Promise<Array>} Danh sách bản ghi chuyên khoa từ DB
 */
export const findAll = async ({ includeInactive = false } = {}, executor = pool) => {
    const whereClause = includeInactive ? '' : 'WHERE s.is_active = 1';
    const [rows] = await executor.execute(
        `SELECT
            s.id,
            s.name,
            s.description,
            s.is_active,
            (
                SELECT COUNT(*)
                FROM doctors d
                JOIN users u ON u.id = d.user_id
                WHERE d.specialty_id = s.id
                  AND d.deleted_at IS NULL
                  AND u.deleted_at IS NULL
            ) AS doctor_count,
            (
                SELECT COUNT(*)
                FROM doctors d
                JOIN users u ON u.id = d.user_id
                WHERE d.specialty_id = s.id
                  AND d.deleted_at IS NULL
                  AND u.deleted_at IS NULL
                  AND d.is_active = 1
                  AND u.is_active = 1
            ) AS active_doctor_count
         FROM specialties s
         ${whereClause}
         ORDER BY s.id ASC`
    );
    return rows;
};

/**
 * Tìm một chuyên khoa theo ID trên bảng specialties (kèm số lượng bác sĩ thuộc khoa)
 * @param {number} id - Mã chuyên khoa
 * @param {Object} [executor=pool] - Pool hoặc connection transaction để thực thi SQL
 * @returns {Promise<Object|null>} Bản ghi chuyên khoa hoặc null nếu không tìm thấy
 */
export const findById = async (id, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            s.id,
            s.name,
            s.description,
            s.is_active,
            (
                SELECT COUNT(*)
                FROM doctors d
                JOIN users u ON u.id = d.user_id
                WHERE d.specialty_id = s.id
                  AND d.deleted_at IS NULL
                  AND u.deleted_at IS NULL
            ) AS doctor_count,
            (
                SELECT COUNT(*)
                FROM doctors d
                JOIN users u ON u.id = d.user_id
                WHERE d.specialty_id = s.id
                  AND d.deleted_at IS NULL
                  AND u.deleted_at IS NULL
                  AND d.is_active = 1
                  AND u.is_active = 1
            ) AS active_doctor_count
         FROM specialties s
         WHERE s.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

/**
 * Thêm mới một bản ghi chuyên khoa vào bảng specialties
 * @param {Object} payload - Dữ liệu chuyên khoa
 * @param {string} payload.name - Tên chuyên khoa
 * @param {string|null} payload.description - Mô tả chuyên khoa
 * @param {boolean|number} [payload.isActive=1] - Trạng thái hoạt động
 * @param {Object} [executor=pool] - Pool hoặc connection transaction để thực thi SQL
 * @returns {Promise<number>} ID chuyên khoa vừa được chèn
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
 * Cập nhật động một phần thông tin chuyên khoa theo ID trên bảng specialties
 * @param {number} id - Mã chuyên khoa cần cập nhật
 * @param {Object} fields - Tập trường thay đổi (name, description, isActive)
 * @param {Object} [executor=pool] - Pool hoặc connection transaction để thực thi SQL
 */
export const updateById = async (id, fields, executor = pool) => {
    // Xây dựng danh sách cột cần SET động theo các trường được truyền vào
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
