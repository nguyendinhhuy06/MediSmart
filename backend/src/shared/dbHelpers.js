import { randomBytes } from 'node:crypto';
import pool from '../config/database.js';

/**
 * Tạo Error kèm HTTP statusCode để global error handler trả về đúng mã lỗi
 */
export const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

/**
 * Thực thi hàm nghiệp vụ trong 1 MySQL transaction (tự commit hoặc rollback)
 */
export const runInTransaction = async (operation) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const result = await operation(connection);
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Chuẩn hóa chuỗi tùy chọn: rỗng/null chuyển về null, ngược lại trim (và lowercase nếu cần)
 */
export const toNullableTrimmed = (value, lowercase = false) => {
    if (value === null || value === undefined || value === '') return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return lowercase ? trimmed.toLowerCase() : trimmed;
};

/**
 * Sinh mã bệnh nhân duy nhất dạng BN...
 */
export const genPatientCode = () =>
    `BN${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;
