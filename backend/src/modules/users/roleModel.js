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
