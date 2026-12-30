/**
 * Tạo bản ghi mã OTP đặt lại mật khẩu mới (hiệu lực 10 phút) trong bảng password_reset_tokens
 */
export const create = async (executor, userId, tokenHash) => {
    const [result] = await executor.execute(
        `INSERT INTO password_reset_tokens
         (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
        [userId, tokenHash]
    );

    return result.insertId;
};

/**
 * Xóa các token OTP cũ khác của cùng người dùng sau khi gửi OTP mới thành công (bảng password_reset_tokens)
 */
export const deleteOtherTokens = async (executor, userId, tokenId) => {
    await executor.execute(
        `DELETE FROM password_reset_tokens
         WHERE user_id = ?
           AND id <> ?`,
        [userId, tokenId]
    );
};

/**
 * Xóa một bản ghi token OTP theo ID (dùng để dọn dẹp khi gửi email thất bại)
 */
export const deleteById = async (executor, tokenId) => {
    await executor.execute(
        `DELETE FROM password_reset_tokens
         WHERE id = ?`,
        [tokenId]
    );
};

/**
 * Tìm và khóa dòng OTP hợp lệ mới nhất của user (chưa hết hạn, chưa dùng, số lần thử < 5) bằng FOR UPDATE
 */
export const findLatestValidForUpdate = async (executor, userId) => {
    const [tokens] = await executor.execute(
        `SELECT id, token_hash, attempts
         FROM password_reset_tokens
         WHERE user_id = ?
           AND expires_at > NOW()
           AND used_at IS NULL
           AND attempts < 5
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [userId]
    );

    return tokens[0] || null;
};

/**
 * Tăng số lần nhập sai OTP; nếu đạt ngưỡng 5 lần thì vô hiệu hóa token bằng cách gán used_at = NOW()
 */
export const recordFailedAttempt = async (executor, tokenId) => {
    await executor.execute(
        `UPDATE password_reset_tokens
         SET attempts = attempts + 1,
             used_at = IF(attempts + 1 >= 5, NOW(), used_at)
         WHERE id = ?`,
        [tokenId]
    );
};

/**
 * Đánh dấu mã OTP đã được sử dụng thành công (bảng password_reset_tokens)
 */
export const markUsed = async (executor, tokenId) => {
    await executor.execute(
        `UPDATE password_reset_tokens
         SET used_at = NOW()
         WHERE id = ?`,
        [tokenId]
    );
};
