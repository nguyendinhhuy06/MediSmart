import pool from '../../config/database.js';

/**
 * Lấy toàn bộ cặp key-value cấu hình phòng khám trong bảng clinic_settings
 */
export const findAll = async (executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT setting_key, setting_value, description, updated_at
         FROM clinic_settings
         ORDER BY setting_key ASC`
    );
    return rows;
};

/**
 * Cập nhật nhiều cấu hình trong 1 câu lệnh (atomic: thành công hết hoặc không dòng nào đổi).
 * Key chưa có trong bảng sẽ được thêm mới, key đã có thì ghi đè giá trị.
 * @param {Array<[string, string]>} entries - Danh sách [setting_key, setting_value]
 * @param {number} updatedBy - ID người cập nhật (admin)
 */
export const upsertMany = async (entries, updatedBy, executor = pool) => {
    if (!entries.length) return;

    const rows = entries.map(([key, value]) => [key, value, updatedBy]);

    // Dùng query (không dùng execute) vì cú pháp "VALUES ?" với mảng lồng nhau chỉ query hỗ trợ
    await executor.query(
        `INSERT INTO clinic_settings (setting_key, setting_value, updated_by)
         VALUES ?
         ON DUPLICATE KEY UPDATE
             setting_value = VALUES(setting_value),
             updated_by    = VALUES(updated_by)`,
        [rows]
    );
};
