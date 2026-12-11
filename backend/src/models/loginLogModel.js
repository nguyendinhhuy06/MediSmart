export const create = async (executor, {
    userId,
    usernameAttempted,
    status,
    ipAddress,
    userAgent
}) => {
    await executor.execute(
        `INSERT INTO login_logs
         (user_id, username_attempted, status, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, usernameAttempted, status, ipAddress, userAgent]
    );
};
