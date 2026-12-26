export const create = async (executor, userId, tokenHash) => {
    const [result] = await executor.execute(
        `INSERT INTO password_reset_tokens
         (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
        [userId, tokenHash]
    );

    return result.insertId;
};

export const deleteOtherTokens = async (executor, userId, tokenId) => {
    await executor.execute(
        `DELETE FROM password_reset_tokens
         WHERE user_id = ?
           AND id <> ?`,
        [userId, tokenId]
    );
};

export const deleteById = async (executor, tokenId) => {
    await executor.execute(
        `DELETE FROM password_reset_tokens
         WHERE id = ?`,
        [tokenId]
    );
};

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

export const recordFailedAttempt = async (executor, tokenId) => {
    await executor.execute(
        `UPDATE password_reset_tokens
         SET attempts = attempts + 1,
             used_at = IF(attempts + 1 >= 5, NOW(), used_at)
         WHERE id = ?`,
        [tokenId]
    );
};

export const markUsed = async (executor, tokenId) => {
    await executor.execute(
        `UPDATE password_reset_tokens
         SET used_at = NOW()
         WHERE id = ?`,
        [tokenId]
    );
};
