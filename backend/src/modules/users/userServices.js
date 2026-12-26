import bcrypt from 'bcryptjs';
import pool from '../../config/database.js';
import { checkPasswordStrength } from '../../shared/passwordStrength.js';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed,
    genPatientCode
} from '../../shared/dbHelpers.js';
import * as userModel from './userModel.js';
import * as roleModel from './roleModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

const getDuplicateUserMessage = (error) => {
    const rawMsg = String(error.message || '').toLowerCase();
    if (rawMsg.includes('uq_users_username') || rawMsg.includes('.username')) {
        return 'Username đã tồn tại';
    }
    if (rawMsg.includes('uq_users_email') || rawMsg.includes('.email')) {
        return 'Email đã được sử dụng cho tài khoản khác';
    }
    return 'Username hoặc email đã tồn tại';
};

const formatAdminUser = (row) => ({
    id: row.id,
    username: row.username,
    email: row.email,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
    roleName: row.role_name,
    isActive: Boolean(row.is_active),
    failedLogins: row.failed_logins,
    lockedUntil: row.locked_until,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

/**
 * Admin lấy danh sách người dùng kèm bộ lọc role, isActive, q
 */
export const listUsers = async (filters = {}) => {
    const rows = await userModel.listAllForAdmin(pool, filters);
    return rows.map(formatAdminUser);
};

/**
 * Admin lấy chi tiết 1 người dùng theo ID
 */
export const getUserDetailById = async (userId) => {
    const row = await userModel.findDetailByIdForAdmin(pool, userId);
    if (!row) {
        throw createHttpError('Không tìm thấy tài khoản người dùng', 404);
    }
    return formatAdminUser(row);
};

/**
 * Admin tạo tài khoản nhân sự hoặc bệnh nhân mới (nếu role = patient tự tạo luôn hồ sơ patients)
 */
export const createUser = async (data, { adminUserId, ip }) => {
    const username = data.username.trim();
    const fullName = data.fullName.trim();
    const roleCode = data.role.trim().toLowerCase();
    const email = toNullableTrimmed(data.email, true);
    const phone = toNullableTrimmed(data.phone);
    const isActive = data.isActive !== undefined ? data.isActive : true;

    const strength = checkPasswordStrength(data.password, [username, email, fullName]);
    if (!strength.isStrong) {
        throw createHttpError(
            'Mật khẩu chưa đủ mạnh. Vui lòng chọn mật khẩu khó đoán hơn.',
            400
        );
    }

    let createdUserId;
    try {
        createdUserId = await runInTransaction(async (connection) => {
            const role = await roleModel.findIdByCode(connection, roleCode);
            if (!role) {
                throw createHttpError(`Không tìm thấy vai trò ${roleCode} trong hệ thống`, 500);
            }

            const passwordHash = await bcrypt.hash(data.password, 10);
            const userId = await userModel.create(connection, {
                roleId: role.id,
                username,
                email,
                phone,
                passwordHash,
                fullName,
                isActive
            });

            if (roleCode === 'patient') {
                await patientModel.create(connection, {
                    patientCode: genPatientCode(),
                    userId,
                    fullName,
                    dateOfBirth: data.dateOfBirth,
                    gender: data.gender,
                    phone,
                    address: toNullableTrimmed(data.address),
                    createdBy: adminUserId
                });
            }

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'create_user',
                entityType: 'user',
                entityId: userId,
                detail: { username, role: roleCode, isActive },
                ipAddress: ip
            });

            return userId;
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError(getDuplicateUserMessage(error), 409);
        }
        throw error;
    }

    return getUserDetailById(createdUserId);
};

/**
 * Admin cập nhật thông tin tài khoản (fullName, email, phone, role, hoặc đặt lại password)
 */
export const updateUser = async (targetUserId, data, { adminUserId, ip }) => {
    const existing = await userModel.findDetailByIdForAdmin(pool, targetUserId);
    if (!existing) {
        throw createHttpError('Không tìm thấy tài khoản người dùng', 404);
    }

    const nextRoleCode =
        data.role !== undefined ? data.role.trim().toLowerCase() : existing.role;

    if (Number(targetUserId) === Number(adminUserId) && nextRoleCode !== 'admin') {
        throw createHttpError('Không thể tự hạ quyền tài khoản Admin của chính mình', 400);
    }

    const profileUpdates = {};
    if (data.fullName !== undefined) profileUpdates.fullName = data.fullName.trim();
    if (data.email !== undefined) profileUpdates.email = toNullableTrimmed(data.email, true);
    if (data.phone !== undefined) profileUpdates.phone = toNullableTrimmed(data.phone);

    let newPasswordHash = null;
    if (data.password !== undefined) {
        const strength = checkPasswordStrength(data.password, [
            existing.username,
            profileUpdates.email ?? existing.email,
            profileUpdates.fullName ?? existing.full_name
        ]);
        if (!strength.isStrong) {
            throw createHttpError(
                'Mật khẩu mới chưa đủ mạnh. Vui lòng chọn mật khẩu khó đoán hơn.',
                400
            );
        }
        newPasswordHash = await bcrypt.hash(data.password, 10);
    }

    try {
        await runInTransaction(async (connection) => {
            if (Object.keys(profileUpdates).length > 0) {
                await userModel.updateProfileFields(connection, targetUserId, profileUpdates);

                // Nếu user này có gắn hồ sơ bệnh nhân thì đồng bộ luôn fullName / phone
                const linkedPatient = await patientModel.findByUserId(targetUserId, connection);
                if (linkedPatient) {
                    await patientModel.updateById(connection, linkedPatient.id, profileUpdates);
                }
            }

            if (data.role !== undefined && nextRoleCode !== existing.role) {
                const role = await roleModel.findIdByCode(connection, nextRoleCode);
                if (!role) {
                    throw createHttpError(`Không tìm thấy vai trò ${nextRoleCode}`, 500);
                }
                await userModel.updateRole(connection, targetUserId, role.id);
            }

            if (newPasswordHash) {
                await userModel.updatePasswordAndResetLogin(
                    connection,
                    targetUserId,
                    newPasswordHash
                );
            }

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'update_user',
                entityType: 'user',
                entityId: targetUserId,
                detail: {
                    updatedFields: Object.keys(data).filter((k) => k !== 'password'),
                    passwordReset: Boolean(newPasswordHash)
                },
                ipAddress: ip
            });
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError(getDuplicateUserMessage(error), 409);
        }
        throw error;
    }

    return getUserDetailById(targetUserId);
};

/**
 * Admin khóa hoặc mở khóa tài khoản (PATCH /api/users/:id/status)
 */
export const updateUserStatus = async (targetUserId, isActive, { adminUserId, ip }) => {
    if (Number(targetUserId) === Number(adminUserId) && !isActive) {
        throw createHttpError('Không thể tự khóa tài khoản của chính mình', 400);
    }

    const existing = await userModel.findDetailByIdForAdmin(pool, targetUserId);
    if (!existing) {
        throw createHttpError('Không tìm thấy tài khoản người dùng', 404);
    }

    await runInTransaction(async (connection) => {
        await userModel.updateActiveStatus(connection, targetUserId, isActive);
        await auditLogModel.create(connection, {
            userId: adminUserId,
            action: isActive ? 'activate_user' : 'deactivate_user',
            entityType: 'user',
            entityId: targetUserId,
            detail: { username: existing.username, isActive },
            ipAddress: ip
        });
    });

    return getUserDetailById(targetUserId);
};
