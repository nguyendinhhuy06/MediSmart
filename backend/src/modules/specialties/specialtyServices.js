import pool from '../../config/database.js';
import * as specialtyModel from './specialtyModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

/**
 * Tạo đối tượng Error kèm HTTP statusCode để middleware xử lý lỗi trả về đúng mã trạng thái
 * @param {string} message - Thông báo lỗi
 * @param {number} statusCode - Mã trạng thái HTTP
 * @returns {Error}
 */
const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

/**
 * Chuẩn hóa bản ghi chuyên khoa từ DB (snake_case) sang định dạng trả về API (camelCase)
 * @param {Object} row - Bản ghi từ bảng specialties
 * @returns {Object} Đối tượng chuyên khoa đã định dạng
 */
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
 * @param {Object} [options] - Tùy chọn lọc
 * @param {boolean} [options.includeInactive=false] - Có bao gồm chuyên khoa đã ngừng không
 * @returns {Promise<Array>} Danh sách chuyên khoa đã chuẩn hóa
 */
export const listSpecialties = async ({ includeInactive = false } = {}) => {
    const rows = await specialtyModel.findAll({ includeInactive });
    return rows.map(formatSpecialty);
};

/**
 * Lấy chi tiết 1 chuyên khoa theo ID, ném lỗi 404 nếu không tồn tại
 * @param {number} specialtyId - Mã chuyên khoa
 * @returns {Promise<Object>} Chi tiết chuyên khoa
 */
export const getSpecialtyById = async (specialtyId) => {
    const row = await specialtyModel.findById(specialtyId);
    if (!row) {
        throw createHttpError('Không tìm thấy chuyên khoa', 404);
    }
    return formatSpecialty(row);
};

/**
 * Admin tạo chuyên khoa mới, xử lý trùng tên (409) và ghi nhật ký audit_logs
 * @param {Object} data - Dữ liệu chuyên khoa (name, description, isActive)
 * @param {Object} context - Ngữ cảnh thao tác (userId, ip)
 * @returns {Promise<Object>} Chuyên khoa vừa tạo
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
        // Trùng ràng buộc UNIQUE tên chuyên khoa
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Tên chuyên khoa đã tồn tại', 409);
        }
        throw error;
    }

    // Ghi nhật ký hệ thống phục vụ truy vết thao tác quản trị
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
 * Chặn ngừng hoạt động chuyên khoa nếu vẫn còn bác sĩ đang làm việc thuộc khoa đó
 * @param {number} specialtyId - Mã chuyên khoa cần cập nhật
 * @param {Object} data - Dữ liệu cập nhật (name, description, isActive, reason)
 * @param {Object} context - Ngữ cảnh thao tác (userId, ip)
 * @returns {Promise<Object>} Chuyên khoa sau cập nhật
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
        // Không cho phép vô hiệu hóa chuyên khoa khi còn bác sĩ đang hoạt động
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
