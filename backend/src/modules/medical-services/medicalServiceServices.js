import { randomInt } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as serviceModel from './medicalServiceModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

/**
 * Sinh mã dịch vụ tự động theo mẫu DV-XXXXNNN khi người dùng không nhập mã code.
 */
const genServiceCode = () =>
    `DV-${Date.now().toString(36).slice(-4).toUpperCase()}${randomInt(100, 1000)}`;

/**
 * Chuẩn hóa bản ghi dịch vụ từ DB sang định dạng camelCase cho API.
 */
const formatService = (row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    bhytCovered: Boolean(row.bhyt_covered),
    bhytPrice: row.bhyt_price !== null && row.bhyt_price !== undefined ? Number(row.bhyt_price) : null,
    bhytPayRate: row.bhyt_pay_rate !== null && row.bhyt_pay_rate !== undefined ? Number(row.bhyt_pay_rate) : 100,
    isActive: Boolean(row.is_active)
});

/**
 * Lấy danh sách dịch vụ
 */
export const listServices = async (filters = {}) => {
    const rows = await serviceModel.findAll(filters);
    return rows.map(formatService);
};

/**
 * Lấy chi tiết dịch vụ kèm lịch sử điều chỉnh giá
 */
export const getServiceById = async (serviceId) => {
    const row = await serviceModel.findById(serviceId);
    if (!row) {
        throw createHttpError('Không tìm thấy dịch vụ', 404);
    }

    const history = await serviceModel.listPriceHistory(serviceId);
    return {
        ...formatService(row),
        priceHistory: history.map((h) => ({
            id: h.id,
            oldPrice: h.old_price !== null ? Number(h.old_price) : null,
            newPrice: Number(h.new_price),
            reason: h.reason,
            changedAt: h.changed_at,
            changedBy: h.changed_by,
            changedByName: h.changed_by_name
        }))
    };
};

/**
 * Admin tạo dịch vụ mới, ghi giá khởi tạo vào service_price_history và ghi audit_logs
 */
export const createService = async (data, { adminUserId, ip }) => {
    const code =
        typeof data.code === 'string' && data.code.trim()
            ? data.code.trim().toUpperCase()
            : genServiceCode();
    const name = data.name.trim();
    const category = data.category || 'consultation';
    const price = Math.round(Number(data.price) * 100) / 100;
    const bhytCovered = data.bhytCovered === true;
    const bhytPrice =
        data.bhytPrice !== undefined && data.bhytPrice !== null && data.bhytPrice !== ''
            ? Math.round(Number(data.bhytPrice) * 100) / 100
            : null;
    const bhytPayRate =
        data.bhytPayRate !== undefined && data.bhytPayRate !== null && data.bhytPayRate !== ''
            ? Math.round(Number(data.bhytPayRate) * 100) / 100
            : 100;
    // Kiểm tra ràng buộc đơn giá BHYT khi dịch vụ thuộc danh mục BHYT chi trả
    if (bhytCovered && bhytPrice === null) {
        throw createHttpError('Dịch vụ áp dụng BHYT bắt buộc phải có đơn giá BHYT (bhytPrice)', 400);
    }
    if (bhytPrice !== null && bhytPrice > price) {
        throw createHttpError('Đơn giá BHYT không được vượt quá giá bán của dịch vụ', 400);
    }
    const isActive = data.isActive !== undefined ? data.isActive : true;

    let serviceId;
    try {
        serviceId = await runInTransaction(async (connection) => {
            const createdId = await serviceModel.create(connection, {
                code,
                name,
                category,
                price,
                bhytCovered,
                bhytPrice,
                bhytPayRate,
                isActive
            });

            await serviceModel.createPriceHistory(connection, {
                serviceId: createdId,
                oldPrice: null,
                newPrice: price,
                changedBy: adminUserId,
                reason: 'Khởi tạo dịch vụ'
            });

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'create_service',
                entityType: 'service',
                entityId: createdId,
                detail: { code, name, category, price, bhytCovered, bhytPrice, bhytPayRate, isActive },
                ipAddress: ip
            });

            return createdId;
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Mã dịch vụ code đã tồn tại', 409);
        }
        throw error;
    }

    return getServiceById(serviceId);
};

/**
 * Admin cập nhật dịch vụ; nếu thay đổi giá bắt buộc ghi service_price_history trong cùng transaction
 */
export const updateService = async (serviceId, data, { adminUserId, ip }) => {
    try {
        await runInTransaction(async (connection) => {
            const existing = await serviceModel.findById(serviceId, connection, true);
            if (!existing) {
                throw createHttpError('Không tìm thấy dịch vụ', 404);
            }

            const updates = {};
            if (data.code !== undefined) updates.code = data.code.trim().toUpperCase();
            if (data.name !== undefined) updates.name = data.name.trim();
            if (data.category !== undefined) updates.category = data.category;
            if (data.isActive !== undefined) updates.isActive = data.isActive;

            const oldPrice = Number(existing.price);
            let priceChanged = false;
            let nextPrice = oldPrice;

            if (data.price !== undefined) {
                nextPrice = Math.round(Number(data.price) * 100) / 100;
                if (nextPrice !== oldPrice) {
                    updates.price = nextPrice;
                    priceChanged = true;
                }
            }

            // Kiểm tra chéo giữa trạng thái BHYT, đơn giá BHYT và giá bán dịch vụ sau cập nhật
            const nextBhytCovered = data.bhytCovered !== undefined ? data.bhytCovered : Boolean(existing.bhyt_covered);
            const nextBhytPrice = data.bhytPrice !== undefined
                ? (data.bhytPrice === null || data.bhytPrice === '' ? null : Math.round(Number(data.bhytPrice) * 100) / 100)
                : (existing.bhyt_price !== null ? Number(existing.bhyt_price) : null);
            const nextBhytPayRate = data.bhytPayRate !== undefined && data.bhytPayRate !== null && data.bhytPayRate !== ''
                ? Math.round(Number(data.bhytPayRate) * 100) / 100
                : Number(existing.bhyt_pay_rate || 100);

            if (nextBhytCovered && nextBhytPrice === null) {
                throw createHttpError('Dịch vụ áp dụng BHYT bắt buộc phải có đơn giá BHYT (bhytPrice)', 400);
            }
            if (nextBhytPrice !== null && nextBhytPrice > nextPrice) {
                throw createHttpError('Đơn giá BHYT không được vượt quá giá bán của dịch vụ', 400);
            }

            if (data.bhytCovered !== undefined) updates.bhytCovered = nextBhytCovered;
            if (data.bhytPrice !== undefined) updates.bhytPrice = nextBhytPrice;
            if (data.bhytPayRate !== undefined) updates.bhytPayRate = nextBhytPayRate;

            await serviceModel.updateById(connection, serviceId, updates);

            // Nếu có thay đổi đơn giá bán, ghi nhận bản ghi lịch sử đổi giá bất biến
            if (priceChanged) {
                await serviceModel.createPriceHistory(connection, {
                    serviceId,
                    oldPrice,
                    newPrice: nextPrice,
                    changedBy: adminUserId,
                    reason:
                        toNullableTrimmed(data.priceChangeReason) ||
                        'Điều chỉnh bảng giá dịch vụ'
                });
            }

            await auditLogModel.create(connection, {
                userId: adminUserId,
                action: 'update_service',
                entityType: 'service',
                entityId: serviceId,
                detail: {
                    ...updates,
                    ...(priceChanged ? { oldPrice, newPrice: nextPrice } : {})
                },
                ipAddress: ip
            });
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Mã dịch vụ code đã tồn tại', 409);
        }
        throw error;
    }

    return getServiceById(serviceId);
};

/**
 * Admin xóa mềm dịch vụ và ghi audit_logs
 */
export const deleteService = async (serviceId, { adminUserId, ip }) => {
    await runInTransaction(async (connection) => {
        const deleted = await serviceModel.softDeleteById(connection, serviceId);
        if (!deleted) {
            throw createHttpError('Không tìm thấy dịch vụ cần xóa', 404);
        }

        await auditLogModel.create(connection, {
            userId: adminUserId,
            action: 'delete_service',
            entityType: 'service',
            entityId: serviceId,
            ipAddress: ip
        });
    });
};
