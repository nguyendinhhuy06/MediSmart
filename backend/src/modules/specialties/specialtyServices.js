import pool from '../../config/database.js';
import * as specialtyModel from './specialtyModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

const formatSpecialty = (row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: Boolean(row.is_active),
    doctorCount: Number(row.doctor_count || 0),
    activeDoctorCount: Number(row.active_doctor_count || 0)
});

/**
 * Lấy danh sách chuyên khoa (mặc định chỉ lấy chuyên khoa đang hoạt động)
 */
export const listSpecialties = async ({ includeInactive = false } = {}) => {
    const rows = await specialtyModel.findAll({ includeInactive });
    return rows.map(formatSpecialty);
};

/**
 * Lấy chi tiết 1 chuyên khoa theo ID
 */
export const getSpecialtyById = async (specialtyId) => {
    const row = await specialtyModel.findById(specialtyId);
    if (!row) {
        throw createHttpError('Không tìm thấy chuyên khoa', 404);
    }
    return formatSpecialty(row);
};

/**
 * Admin tạo chuyên khoa mới và ghi audit_logs
 */
export const createSpecialty = async (data, { userId, ip }) => {
    const name = data.name.trim();
    const description =
        typeof data.description === 'string' && data.description.trim()
            ? data.description.trim()
            : null;
    const isActive = data.isActive !== undefined ? data.isActive : true;

    let specialtyId;
    try {
        specialtyId = await specialtyModel.create({ name, description, isActive });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Tên chuyên khoa đã tồn tại', 409);
        }
        throw error;
    }

    await auditLogModel.create(pool, {
        userId,
        action: 'create_specialty',
        entityType: 'specialty',
        entityId: specialtyId,
        detail: { name, isActive },
        ipAddress: ip
    });

    const created = await specialtyModel.findById(specialtyId);
    return formatSpecialty(created);
};

/**
 * Admin cập nhật thông tin / trạng thái chuyên khoa và ghi audit_logs
 */
export const updateSpecialty = async (specialtyId, data, { userId, ip }) => {
    const existing = await specialtyModel.findById(specialtyId);
    if (!existing) {
        throw createHttpError('Không tìm thấy chuyên khoa', 404);
    }

    const updates = {};
    if (data.name !== undefined) {
        updates.name = data.name.trim();
    }
    if (data.description !== undefined) {
        updates.description =
            typeof data.description === 'string' && data.description.trim()
                ? data.description.trim()
                : null;
    }
    if (data.isActive !== undefined) {
        if (data.isActive === false && Number(existing.active_doctor_count || 0) > 0) {
            throw createHttpError(
                `Không thể ngừng chuyên khoa khi vẫn còn ${existing.active_doctor_count} bác sĩ đang hoạt động`,
                409
            );
        }
        updates.isActive = data.isActive;
    }

    try {
        await specialtyModel.updateById(specialtyId, updates);
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Tên chuyên khoa đã tồn tại', 409);
        }
        throw error;
    }

    const reason =
        typeof data.reason === 'string' && data.reason.trim() ? data.reason.trim() : null;

    await auditLogModel.create(pool, {
        userId,
        action: 'update_specialty',
        entityType: 'specialty',
        entityId: specialtyId,
        detail: reason ? { ...updates, reason } : updates,
        ipAddress: ip
    });

    const updated = await specialtyModel.findById(specialtyId);
    return formatSpecialty(updated);
};
