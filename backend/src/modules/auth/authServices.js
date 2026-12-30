import pool from '../../config/database.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomInt } from 'node:crypto';
import transporter from '../../config/mailer.js';
import { checkPasswordStrength } from '../../shared/passwordStrength.js';
import { revokeToken } from '../../shared/tokenBlacklist.js';
import * as userModel from '../users/userModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as roleModel from '../users/roleModel.js';
import * as loginLogModel from '../logs/loginLogModel.js';
import * as passwordResetTokenModel from './passwordResetTokenModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

/**
 * Helper tạo đối tượng Error kèm HTTP statusCode để global error handler xử lý
 */
const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

/**
 * Thực thi nghiệp vụ trong MySQL transaction; tự động commit hoặc rollback
 */
const runInTransaction = async (operation) => {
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
 * Sinh mã bệnh nhân duy nhất dạng BN + timestamp base36 + 3 byte ngẫu nhiên
 */
const genPatientCode = () =>
    `BN${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;

/**
 * Phân tích tên constraint từ lỗi ER_DUP_ENTRY của MySQL để trả thông báo trùng đúng trường
 */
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

/**
 * Kiểm tra độ mạnh mật khẩu bằng zxcvbn, loại trừ trường hợp trùng thông tin cá nhân
 */
const ensureStrongPassword = (password, userInputs = []) => {
    const strength = checkPasswordStrength(password, userInputs);

    if (!strength.isStrong) {
        throw createHttpError(
            'Mật khẩu chưa đủ mạnh. Vui lòng chọn mật khẩu khó đoán hơn.',
            400
        );
    }
};

/**
 * Đăng ký tài khoản bệnh nhân: tạo bản ghi users (role patient) và patients trong cùng transaction
 */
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
    const normalizedAddress = typeof address === 'string' && address.trim()
        ? address.trim()
        : null;

    ensureStrongPassword(password, [
        normalizedUsername,
        normalizedEmail,
        normalizedFullName
    ]);

    try {
        return await runInTransaction(async (connection) => {
            const role = await roleModel.findIdByCode(connection, 'patient');

            if (!role) {
                throw createHttpError('Không tìm thấy vai trò patient trong hệ thống', 500);
            }

            const passwordHash = await bcrypt.hash(password, 10);
            const userId = await userModel.create(connection, {
                roleId: role.id,
                username: normalizedUsername,
                email: normalizedEmail,
                phone: normalizedPhone,
                passwordHash,
                fullName: normalizedFullName
            });
            const patientCode = genPatientCode();

            await patientModel.create(connection, {
                patientCode,
                userId,
                fullName: normalizedFullName,
                dateOfBirth: date_of_birth,
                gender,
                phone: normalizedPhone,
                address: normalizedAddress
            });

            return {
                userId,
                username: normalizedUsername,
                email: normalizedEmail,
                phone: normalizedPhone,
                full_name: normalizedFullName,
                patientCode
            };
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError(getDuplicateConstraintMessage(error), 409);
        }

        throw error;
    }
};

/**
 * Đăng nhập: khóa dòng user (FOR UPDATE) để chống race condition khi đếm số lần sai & khóa tạm 5 phút
 */
export const login = async (data, metadata) => {
    const { identifier, password } = data;

    const result = await runInTransaction(async (connection) => {
        const user = await userModel.findForLoginByIdentifierForUpdate(connection, identifier);
        const writeLoginLog = (status, userId = null) => loginLogModel.create(connection, {
            userId,
            usernameAttempted: identifier,
            status,
            ipAddress: metadata.ip,
            userAgent: metadata.userAgent
        });

        if (!user) {
            await writeLoginLog('failed');
            return { error: createHttpError('Sai tài khoản hoặc mật khẩu', 401) };
        }

        if (user.ambiguousPhone) {
            await writeLoginLog('failed');
            return {
                error: createHttpError(
                    'Số điện thoại này đang gắn với nhiều tài khoản. Vui lòng đăng nhập bằng username hoặc email.',
                    409
                )
            };
        }

        if (user.deleted_at || !user.is_active) {
            await writeLoginLog('failed', user.id);
            return {
                error: createHttpError('Tài khoản không tồn tại hoặc đã bị vô hiệu hóa', 403)
            };
        }

        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            await writeLoginLog('failed', user.id);
            return {
                error: createHttpError('Tài khoản bị khóa tạm thời. Vui lòng thử lại sau.', 403)
            };
        }

        // Tự động mở khóa nếu đã hết thời gian phạt 5 phút
        if (user.locked_until && new Date(user.locked_until) <= new Date()) {
            await userModel.resetFailedLogins(connection, user.id);
            user.failed_logins = 0;
            user.locked_until = null;
        }

        const passwordMatch = await bcrypt.compare(password, user.password_hash);

        if (!passwordMatch) {
            // Tăng bộ đếm sai mật khẩu; đạt 5 lần sẽ khóa tạm 5 phút và ghi log tương ứng
            const failedLogins = (user.failed_logins ?? 0) + 1;
            const shouldLock = failedLogins >= 5;

            await userModel.updateFailedLogins(
                connection,
                user.id,
                failedLogins,
                shouldLock ? new Date(Date.now() + 5 * 60 * 1000) : null
            );
            await writeLoginLog(shouldLock ? 'locked' : 'failed', user.id);

            return {
                error: createHttpError(
                    shouldLock
                        ? 'Tài khoản đã bị khóa 5 phút do nhập sai mật khẩu quá nhiều lần'
                        : 'Sai tài khoản hoặc mật khẩu',
                    401
                )
            };
        }

        await userModel.recordSuccessfulLogin(connection, user.id);
        await writeLoginLog('success', user.id);

        return {
            value: {
                token: jwt.sign(
                    {
                        sub: String(user.id),
                        role: user.role
                    },
                    process.env.JWT_SECRET,
                    { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
                ),
                user: {
                    id: user.id,
                    username: user.username,
                    email: user.email,
                    phone: user.phone,
                    full_name: user.full_name,
                    role: user.role,
                    mustChangePassword: Boolean(user.must_change_password)
                }
            }
        };
    });

    if (result.error) {
        throw result.error;
    }

    return result.value;
};

/**
 * Lấy thông tin user đang hoạt động theo ID
 */
export const getUserById = async (userId) => {
    const user = await userModel.findActiveById(pool, userId);
    if (!user) return null;
    return {
        id: user.id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        full_name: user.full_name,
        role: user.role,
        mustChangePassword: Boolean(user.must_change_password)
    };
};

/**
 * Đăng xuất: thu hồi JWT hiện tại và ghi nhật ký vào audit_logs
 */
export const logout = async ({ userId, token, exp, ip }) => {
    revokeToken(token, exp);
    await auditLogModel.create(pool, {
        userId,
        action: 'logout',
        entityType: 'user',
        entityId: userId,
        ipAddress: ip
    });

    return { message: 'Đăng xuất thành công' };
};

/**
 * Đổi mật khẩu: kiểm tra mật khẩu cũ, tránh trùng mật khẩu cũ và kiểm tra độ mạnh mật khẩu mới
 */
export const changePassword = async (userId, oldPassword, newPassword) => {
    await runInTransaction(async (connection) => {
        const user = await userModel.findActivePasswordById(connection, userId);

        if (!user) {
            throw createHttpError(
                'Không tìm thấy tài khoản hoặc tài khoản đã bị vô hiệu hóa',
                404
            );
        }

        const passwordMatch = await bcrypt.compare(oldPassword, user.password_hash);

        if (!passwordMatch) {
            throw createHttpError('Mật khẩu cũ không đúng', 400);
        }

        if (oldPassword === newPassword) {
            throw createHttpError('Mật khẩu mới không được trùng với mật khẩu cũ', 400);
        }

        ensureStrongPassword(newPassword, [
            user.username,
            user.email,
            user.full_name
        ]);

        const newPasswordHash = await bcrypt.hash(newPassword, 10);
        await userModel.updatePassword(connection, userId, newPasswordHash);
    });

    return { message: 'Đổi mật khẩu thành công' };
};

/**
 * Tạo OTP 6 số (hạn 10 phút), gửi email và thu hồi các OTP cũ nếu gửi thành công
 */
export const forgotPassword = async (email) => {
    const { user, tokenId, otp } = await runInTransaction(async (connection) => {
        const user = await userModel.findActiveByEmail(connection, email);

        if (!user) {
            throw createHttpError('Không tìm thấy tài khoản hoạt động với email này', 404);
        }

        const otp = randomInt(100000, 1000000).toString();
        const otpHash = await bcrypt.hash(otp, 10);
        const tokenId = await passwordResetTokenModel.create(connection, user.id, otpHash);

        return { user, tokenId, otp };
    });

    try {
        await transporter.sendMail({
            from: process.env.MAIL_USER,
            to: user.email,
            subject: 'MediSmart - Mã xác minh đặt lại mật khẩu',
            text: `Mã OTP của bạn là: ${otp}. Mã có hiệu lực trong 10 phút.`
        });
    } catch (error) {
        // Xóa token vừa tạo nếu gửi mail thất bại để tránh tồn đọng token rác
        await runInTransaction((connection) =>
            passwordResetTokenModel.deleteById(connection, tokenId)
        );
        throw createHttpError('Lỗi khi gửi email xác minh', 500);
    }

    // Xóa các OTP cũ khác sau khi email mới đã gửi thành công
    await runInTransaction((connection) =>
        passwordResetTokenModel.deleteOtherTokens(connection, user.id, tokenId)
    );

    return {
        success: true,
        message: 'Đã gửi mã OTP đến email của bạn'
    };
};

/**
 * Helper dùng chung: tìm OTP hợp lệ mới nhất (FOR UPDATE) và ghi nhận số lần nhập sai
 */
const verifyOtpForEmail = async (connection, email, otp) => {
    const user = await userModel.findActiveByEmail(connection, email);

    if (!user) {
        throw createHttpError('Không tìm thấy tài khoản hoạt động với email này', 404);
    }

    const token = await passwordResetTokenModel.findLatestValidForUpdate(
        connection,
        user.id
    );

    if (!token) {
        throw createHttpError('Không tìm thấy mã OTP hợp lệ hoặc mã đã hết hạn', 400);
    }

    const isMatch = await bcrypt.compare(otp, token.token_hash);

    if (!isMatch) {
        await passwordResetTokenModel.recordFailedAttempt(connection, token.id);
        return { error: createHttpError('Mã OTP không chính xác', 400) };
    }

    return { user, token };
};

/**
 * Xác thực OTP (chỉ kiểm tra, chưa đánh dấu đã sử dụng)
 */
export const verifyOTP = async (email, otp) => {
    const result = await runInTransaction(async (connection) => {
        const check = await verifyOtpForEmail(connection, email, otp);
        if (check.error) {
            return { error: check.error };
        }

        return {
            value: {
                success: true,
                message: 'Mã OTP hợp lệ'
            }
        };
    });

    if (result.error) {
        throw result.error;
    }

    return result.value;
};

/**
 * Đặt lại mật khẩu mới, mở khóa tài khoản nếu đang bị khóa và đánh dấu OTP đã dùng
 */
export const resetPassword = async (email, otp, newPassword) => {
    const result = await runInTransaction(async (connection) => {
        const check = await verifyOtpForEmail(connection, email, otp);
        if (check.error) {
            return { error: check.error };
        }

        const { user, token } = check;

        ensureStrongPassword(newPassword, [
            user.username,
            user.email,
            user.full_name
        ]);

        const newPasswordHash = await bcrypt.hash(newPassword, 10);
        await userModel.updatePasswordAndResetLogin(
            connection,
            user.id,
            newPasswordHash
        );
        await passwordResetTokenModel.markUsed(connection, token.id);

        return {
            value: {
                success: true,
                message: 'Đặt lại mật khẩu thành công'
            }
        };
    });

    if (result.error) {
        throw result.error;
    }

    return result.value;
};
