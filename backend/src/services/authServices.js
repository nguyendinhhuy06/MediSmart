import pool from '../config/database.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomInt } from 'node:crypto';
import transporter from '../config/mailer.js';
import { checkPasswordStrength } from '../utils/passwordStrength.js';

const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

// Tạo mã bệnh nhân ngẫu nhiên (độ dài <= 20 ký tự theo VARCHAR(20))
const genPatientCode = () => {
    return `BN${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;
};

// Trích xuất tên index/constraint từ lỗi ER_DUP_ENTRY của MySQL
const getDuplicateConstraintMessage = (error) => {
    const rawMsg = String(error.message || '');
    const keyMatch = rawMsg.match(/key\s+['"`]([^'"`]+)['"`]/i);
    const fullKeyName = keyMatch ? keyMatch[1].toLowerCase() : '';
    const keyName = fullKeyName.includes('.') ? fullKeyName.split('.').pop() : fullKeyName;

    if (keyName === 'uq_users_username' || keyName === 'username') {
        return 'Username đã tồn tại';
    }
    if (keyName === 'uq_users_email' || keyName === 'email') {
        return 'Email đã được sử dụng cho tài khoản khác';
    }
    if (keyName === 'uq_patients_code' || keyName === 'patient_code') {
        return 'Mã bệnh nhân phát sinh bị trùng, vui lòng thử lại';
    }

    return 'Username hoặc email đã tồn tại';
};
const ensureStrongPassword = (password, userInputs = []) => {
    const strength = checkPasswordStrength(password, userInputs);

    if (!strength.isStrong) {
        throw createHttpError(
            'Mật khẩu chưa đủ mạnh. Vui lòng chọn mật khẩu khó đoán hơn.',
            400
        );
    }
};
export const register = async (data) => {
    const {
        username,
        email,
        phone,
        password,
        full_name,
        date_of_birth,
        gender,
        address
    } = data;

    const normalizedUsername = username.trim();
    const normalizedFullName = full_name.trim();
    const normalizedEmail = typeof email === 'string' && email.trim()
        ? email.trim().toLowerCase()
        : null;
    const normalizedPhone = typeof phone === 'string' && phone.trim()
        ? phone.trim()
        : null;
    // Kiểm tra độ mạnh mật khẩu
    ensureStrongPassword(password, [
        normalizedUsername,
        normalizedEmail,
        normalizedFullName
    ]);
        const normalizedAddress = typeof address === 'string' && address.trim()
        ? address.trim()
        : null;

    const connection = await pool.getConnection();
    let transactionFinished = false;

    try {
        await connection.beginTransaction();

        const [roles] = await connection.execute(
            `SELECT id FROM roles WHERE code = ? LIMIT 1`,
            ['patient']
        );

        if (roles.length === 0) {
            throw createHttpError('Không tìm thấy vai trò patient trong hệ thống', 500);
        }

        const roleId = roles[0].id;
        const passwordHash = await bcrypt.hash(password, 10);

        // Tạo bản ghi user
        const [userResult] = await connection.execute(
            `INSERT INTO users
            (role_id, username, email, phone, password_hash, full_name)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                roleId,
                normalizedUsername,
                normalizedEmail,
                normalizedPhone,
                passwordHash,
                normalizedFullName
            ]
        );

        const userId = userResult.insertId;
        const patientCode = genPatientCode();

        // Tạo hồ sơ bệnh nhân gắn với user
        await connection.execute(
            `INSERT INTO patients
            (patient_code, user_id, full_name, date_of_birth, gender, phone, address)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                patientCode,
                userId,
                normalizedFullName,
                date_of_birth,
                gender,
                normalizedPhone,
                normalizedAddress
            ]
        );

        await connection.commit();
        transactionFinished = true;

        return {
            userId,
            username: normalizedUsername,
            email: normalizedEmail,
            phone: normalizedPhone,
            full_name: normalizedFullName,
            patientCode
        };
    } catch (error) {
        if (!transactionFinished) {
            await connection.rollback();
        }

        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError(getDuplicateConstraintMessage(error), 409);
        }

        throw error;
    } finally {
        connection.release();
    }
};

export const login = async (data, metadata) => {
    const connection = await pool.getConnection();
    let transactionFinished = false;
    const { identifier, password } = data;

    try {
        await connection.beginTransaction();

        const [users] = await connection.execute(
            `SELECT
                u.id,
                u.username,
                u.email,
                u.phone,
                u.password_hash,
                u.full_name,
                u.is_active,
                u.failed_logins,
                u.locked_until,
                u.deleted_at,
                r.code AS role
             FROM users u
             JOIN roles r ON u.role_id = r.id
             WHERE u.username = ? OR u.email = ?
             LIMIT 1
             FOR UPDATE`,
            [identifier, identifier]
        );

        const user = users[0];

        if (!user) {
            await connection.execute(
                `INSERT INTO login_logs
                (user_id, username_attempted, status, ip_address, user_agent)
                VALUES (NULL, ?, 'failed', ?, ?)`,
                [identifier, metadata.ip, metadata.userAgent]
            );

            await connection.commit();
            transactionFinished = true;
            throw createHttpError('Sai tài khoản hoặc mật khẩu', 401);
        }

        const writeLoginLog = async (status) => {
            await connection.execute(
                `INSERT INTO login_logs
                (user_id, username_attempted, status, ip_address, user_agent)
                VALUES (?, ?, ?, ?, ?)`,
                [
                    user.id,
                    identifier,
                    status,
                    metadata.ip,
                    metadata.userAgent
                ]
            );
        };

        // Kiểm tra tài khoản bị xóa mềm hoặc bị vô hiệu hóa
        if (user.deleted_at || !user.is_active) {
            await writeLoginLog('failed');
            await connection.commit();
            transactionFinished = true;
            throw createHttpError('Tài khoản không tồn tại hoặc đã bị vô hiệu hóa', 403);
        }

        // Kiểm tra tài khoản đang bị khóa tạm thời
        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            await writeLoginLog('failed');
            await connection.commit();
            transactionFinished = true;
            throw createHttpError('Tài khoản bị khóa tạm thời. Vui lòng thử lại sau.', 403);
        }

        // Nếu đã hết thời gian khóa, đặt lại bộ đếm
        if (user.locked_until && new Date(user.locked_until) <= new Date()) {
            await connection.execute(
                `UPDATE users
                 SET failed_logins = 0,
                     locked_until = NULL
                 WHERE id = ?`,
                [user.id]
            );
            user.failed_logins = 0;
            user.locked_until = null;
        }

        const passwordMatch = await bcrypt.compare(password, user.password_hash);

        if (!passwordMatch) {
            const failedLogins = (user.failed_logins ?? 0) + 1;
            const shouldLock = failedLogins >= 5;

            await connection.execute(
                `UPDATE users
                 SET failed_logins = ?,
                     locked_until = ?
                 WHERE id = ?`,
                [
                    failedLogins,
                    shouldLock ? new Date(Date.now() + 5 * 60 * 1000) : null,
                    user.id
                ]
            );

            await writeLoginLog(shouldLock ? 'locked' : 'failed');
            await connection.commit();
            transactionFinished = true;

            throw createHttpError(
                shouldLock
                    ? 'Tài khoản đã bị khóa 5 phút do nhập sai mật khẩu quá nhiều lần'
                    : 'Sai tài khoản hoặc mật khẩu',
                401
            );
        }

        await connection.execute(
            `UPDATE users
             SET failed_logins = 0,
                 locked_until = NULL,
                 last_login_at = NOW()
             WHERE id = ?`,
            [user.id]
        );

        await writeLoginLog('success');

        const tokenPayload = jwt.sign(
            {
                sub: String(user.id),
                role: user.role
            },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
        );

        await connection.commit();
        transactionFinished = true;

        return {
            token: tokenPayload,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                phone: user.phone,
                full_name: user.full_name,
                role: user.role
            }
        };
    } catch (error) {
        if (!transactionFinished) {
            await connection.rollback();
        }
        throw error;
    } finally {
        connection.release();
    }
};

export const getUserById = async (userId) => {
    const [users] = await pool.execute(
        `SELECT
            u.id,
            u.username,
            u.email,
            u.phone,
            u.full_name,
            r.code AS role
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?
           AND u.deleted_at IS NULL
           AND u.is_active = 1
         LIMIT 1`,
        [userId]
    );
    return users[0] || null;
};

export const changePassword = async (userId, oldPassword, newPassword) => {
    const [users] = await pool.execute(
    `SELECT password_hash, username, email, full_name
     FROM users
     WHERE id = ?
       AND deleted_at IS NULL
       AND is_active = 1
     LIMIT 1`,
    [userId]
);

    if (users.length === 0) {
        throw createHttpError('Không tìm thấy tài khoản hoặc tài khoản đã bị vô hiệu hóa', 404);
    }

    const user = users[0];
    const passwordMatch = await bcrypt.compare(oldPassword, user.password_hash);

    if (!passwordMatch) {
        throw createHttpError('Mật khẩu cũ không đúng', 400);
    }
        // Kiểm tra độ mạnh mật khẩu mới
    ensureStrongPassword(newPassword, [
        user.username,
        user.email,
        user.full_name
    ]);

    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await pool.execute(
        `UPDATE users
         SET password_hash = ?
         WHERE id = ?`,
        [newPasswordHash, userId]
    );

    return { message: 'Đổi mật khẩu thành công' };
};

export const forgotPassword = async (email) => {
    const [users] = await pool.execute(
        `SELECT id, email
         FROM users
         WHERE email = ?
           AND deleted_at IS NULL
           AND is_active = 1
         LIMIT 1`,
        [email]
    );

    if (users.length === 0) {
        throw createHttpError('Không tìm thấy tài khoản hoạt động với email này', 404);
    }

    const user = users[0];
    const otp = randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(otp, 10);

    // Bước 1: Lưu OTP mới vào database
    const [result] = await pool.execute(
        `INSERT INTO password_reset_tokens
         (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
        [user.id, otpHash]
    );

    try {
        // Bước 2: Gửi OTP mới qua email
        await transporter.sendMail({
            from: process.env.MAIL_USER,
            to: user.email,
            subject: 'MediSmart - Mã xác minh đặt lại mật khẩu',
            text: `Mã OTP của bạn là: ${otp}. Mã có hiệu lực trong 10 phút.`
        });

        // Bước 3: Gửi thành công thì xóa các OTP cũ
        await pool.execute(
            `DELETE FROM password_reset_tokens
             WHERE user_id = ?
               AND id <> ?`,
            [user.id, result.insertId]
        );

        return {
            success: true,
            message: 'Đã gửi mã OTP đến email của bạn'
        };
    } catch (error) {
        // Bước 4: Gửi thất bại thì xóa OTP mới tạo
        await pool.execute(
            `DELETE FROM password_reset_tokens
             WHERE id = ?`,
            [result.insertId]
        );

        throw createHttpError('Lỗi khi gửi email xác minh', 500);
    }
};

export const verifyOTP = async (email, otp) => {
    const connection = await pool.getConnection();
    let transactionFinished = false;

    try {
        await connection.beginTransaction();

        const [users] = await connection.execute(
            `SELECT id
             FROM users
             WHERE email = ?
               AND deleted_at IS NULL
               AND is_active = 1
             LIMIT 1`,
            [email]
        );

        if (users.length === 0) {
            await connection.rollback();
            transactionFinished = true;
            throw createHttpError('Không tìm thấy tài khoản hoạt động với email này', 404);
        }

        const user = users[0];

        const [tokens] = await connection.execute(
            `SELECT id, token_hash, attempts
             FROM password_reset_tokens
             WHERE user_id = ?
               AND expires_at > NOW()
               AND used_at IS NULL
               AND attempts < 5
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [user.id]
        );

        if (tokens.length === 0) {
            await connection.rollback();
            transactionFinished = true;
            throw createHttpError('Không tìm thấy mã OTP hợp lệ hoặc mã đã hết hạn', 400);
        }

        const token = tokens[0];
        const isMatch = await bcrypt.compare(otp, token.token_hash);

        if (!isMatch) {
            await connection.execute(
                `UPDATE password_reset_tokens
                 SET attempts = attempts + 1,
                     used_at = IF(attempts + 1 >= 5, NOW(), used_at)
                 WHERE id = ?`,
                [token.id]
            );

            await connection.commit();
            transactionFinished = true;
            throw createHttpError('Mã OTP không chính xác', 400);
        }

        await connection.commit();
        transactionFinished = true;

        return {
            success: true,
            message: 'Mã OTP hợp lệ'
        };
    } catch (error) {
        if (!transactionFinished) {
            await connection.rollback();
        }
        throw error;
    } finally {
        connection.release();
    }
};

export const resetPassword = async (email, otp, newPassword) => {
    const connection = await pool.getConnection();
    let transactionFinished = false;

    try {
        await connection.beginTransaction();

        const [users] = await connection.execute(
            `SELECT id, username, email, full_name
            FROM users
            WHERE email = ?
            AND deleted_at IS NULL
            AND is_active = 1
            LIMIT 1`,
            [email]
        );

        if (users.length === 0) {
            await connection.rollback();
            transactionFinished = true;
            throw createHttpError('Không tìm thấy tài khoản hoạt động với email này', 404);
        }

        const user = users[0];

        const [tokens] = await connection.execute(
            `SELECT id, token_hash, attempts
             FROM password_reset_tokens
             WHERE user_id = ?
               AND expires_at > NOW()
               AND used_at IS NULL
               AND attempts < 5
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [user.id]
        );

        if (tokens.length === 0) {
            await connection.rollback();
            transactionFinished = true;
            throw createHttpError('Không tìm thấy mã OTP hợp lệ hoặc mã đã hết hạn', 400);
        }

        const token = tokens[0];
        const isMatch = await bcrypt.compare(otp, token.token_hash);

        if (!isMatch) {
            await connection.execute(
                `UPDATE password_reset_tokens
                 SET attempts = attempts + 1,
                     used_at = IF(attempts + 1 >= 5, NOW(), used_at)
                 WHERE id = ?`,
                [token.id]
            );

            await connection.commit();
            transactionFinished = true;
            throw createHttpError('Mã OTP không chính xác', 400);
        }
                // Kiểm tra độ mạnh mật khẩu mới
        ensureStrongPassword(newPassword, [
            user.username,
            user.email,
            user.full_name
        ]);
        const newPasswordHash = await bcrypt.hash(newPassword, 10);

        await connection.execute(
            `UPDATE users
             SET password_hash = ?,
                 failed_logins = 0,
                 locked_until = NULL
             WHERE id = ?`,
            [newPasswordHash, user.id]
        );

        await connection.execute(
            `UPDATE password_reset_tokens
             SET used_at = NOW()
             WHERE id = ?`,
            [token.id]
        );

        await connection.commit();
        transactionFinished = true;

        return {
            success: true,
            message: 'Đặt lại mật khẩu thành công'
        };
    } catch (error) {
        if (!transactionFinished) {
            await connection.rollback();
        }
        throw error;
    } finally {
        connection.release();
    }
};
