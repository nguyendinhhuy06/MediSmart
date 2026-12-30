/**
 * Tìm ID vai trò trong bảng roles theo mã code (admin, doctor, receptionist, pharmacist, patient)
 * @param {Object} executor - Pool hoặc connection transaction để thực thi SQL
 * @param {string} code - Mã vai trò cần tra cứu
 * @returns {Promise<{id: number}|null>} Đối tượng chứa id vai trò hoặc null nếu không tồn tại
 */
export const findIdByCode = async (executor, code) => {
    const [roles] = await executor.execute(
        `SELECT id
         FROM roles
         WHERE code = ?
         LIMIT 1`,
        [code]
    );

    return roles[0] || null;
};
