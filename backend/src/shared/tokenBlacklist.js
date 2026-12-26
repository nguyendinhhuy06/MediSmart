// Lưu tạm các JWT đã đăng xuất cho tới khi token tự hết hạn (exp)
const revokedTokens = new Map();

const pruneExpiredTokens = () => {
    const now = Date.now();
    for (const [token, expiresAt] of revokedTokens.entries()) {
        if (expiresAt <= now) {
            revokedTokens.delete(token);
        }
    }
};

/**
 * Đưa JWT vào danh sách thu hồi cho đến thời điểm exp (giây Unix)
 */
export const revokeToken = (token, expSeconds) => {
    if (!token) return;
    pruneExpiredTokens();
    const expiresAt = expSeconds ? expSeconds * 1000 : Date.now() + 60 * 60 * 1000;
    revokedTokens.set(token, expiresAt);
};

/**
 * Kiểm tra JWT đã bị thu hồi (do logout) hay chưa
 */
export const isTokenRevoked = (token) => {
    const expiresAt = revokedTokens.get(token);
    if (!expiresAt) return false;
    if (expiresAt <= Date.now()) {
        revokedTokens.delete(token);
        return false;
    }
    return true;
};
