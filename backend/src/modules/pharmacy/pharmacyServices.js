import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as pharmacyModel from './pharmacyModel.js';
import * as activeIngredientModel from './activeIngredientModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

/**
 * Chuẩn hóa đối tượng nhà cung cấp trả về cho API.
 * @param {object} row - Bản ghi từ bảng `suppliers`.
 * @returns {object} Đối tượng nhà cung cấp dạng camelCase.
 */
const formatSupplierRow = (row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    isActive: Boolean(row.is_active)
});

/**
 * Chuẩn hóa đối tượng thuốc tóm tắt trong danh sách kèm thông tin tồn kho và ngưỡng cảnh báo.
 * @param {object} row - Bản ghi thuốc kèm `usable_stock`, `expired_stock`, `base_unit_name`.
 * @returns {object} Đối tượng thuốc dạng camelCase.
 */
const formatMedicineSummary = (row) => {
    const usableStock = Number(row.usable_stock || 0);
    const minStock = Number(row.min_stock || 0);
    return {
        id: row.id,
        code: row.code,
        name: row.name,
        strength: row.strength,
        dosageForm: row.dosage_form,
        salePrice: Number(row.sale_price),
        bhytCovered: Boolean(row.bhyt_covered),
        bhytPrice: row.bhyt_price !== null && row.bhyt_price !== undefined ? Number(row.bhyt_price) : null,
        bhytPayRate: row.bhyt_pay_rate !== null && row.bhyt_pay_rate !== undefined ? Number(row.bhyt_pay_rate) : 100,
        minStock,
        requiresPrescription: Boolean(row.requires_prescription),
        isActive: Boolean(row.is_active),
        baseUnitName: row.base_unit_name ?? null,
        usableStock,
        expiredStock: Number(row.expired_stock || 0),
        isLowStock: usableStock <= minStock
    };
};

// =====================================================================
// 1. NHÀ CUNG CẤP (suppliers)
// =====================================================================

/**
 * Tra cứu danh sách nhà cung cấp (GET /api/suppliers).
 * @param {object} filters - Bộ lọc `q` và `isActive`.
 * @returns {Promise<Array<object>>} Danh sách nhà cung cấp đã chuẩn hóa.
 */
export const listSuppliers = async (filters) => {
    const rows = await pharmacyModel.listSuppliers(filters);
    return rows.map(formatSupplierRow);
};

/**
 * Tạo mới nhà cung cấp thuốc (POST /api/suppliers).
 * @param {object} body - Payload thông tin nhà cung cấp.
 * @returns {Promise<object>} Nhà cung cấp vừa tạo.
 */
export const createSupplier = async (body) => {
    const supplierId = await pharmacyModel.createSupplier(undefined, {
        name: body.name.trim(),
        phone: toNullableTrimmed(body.phone),
        address: toNullableTrimmed(body.address),
        isActive: body.isActive !== undefined ? body.isActive : true
    });
    const created = await pharmacyModel.findSupplierById(supplierId);
    return formatSupplierRow(created);
};

/**
 * Cập nhật thông tin nhà cung cấp thuốc (PATCH /api/suppliers/:id).
 * @param {number} supplierId - ID nhà cung cấp.
 * @param {object} body - Payload cập nhật một phần thông tin.
 * @returns {Promise<object>} Nhà cung cấp sau cập nhật.
 */
export const updateSupplier = async (supplierId, body) => {
    const existing = await pharmacyModel.findSupplierById(supplierId);
    if (!existing) {
        throw createHttpError('Không tìm thấy nhà cung cấp', 404);
    }

    const fields = {};
    if (body.name !== undefined) fields.name = body.name.trim();
    if (body.phone !== undefined) fields.phone = toNullableTrimmed(body.phone);
    if (body.address !== undefined) fields.address = toNullableTrimmed(body.address);
    if (body.isActive !== undefined) fields.isActive = body.isActive;

    await pharmacyModel.updateSupplierById(supplierId, fields);
    const updated = await pharmacyModel.findSupplierById(supplierId);
    return formatSupplierRow(updated);
};

// =====================================================================
// 2. HOẠT CHẤT (active_ingredients — tận dụng activeIngredientModel)
// =====================================================================

/**
 * Tra cứu danh mục hoạt chất (GET /api/active-ingredients).
 * @param {object} filters - Bộ lọc từ khóa `q`.
 * @returns {Promise<Array<object>>} Danh sách hoạt chất.
 */
export const listActiveIngredients = async (filters) => {
    return activeIngredientModel.list(filters);
};

/**
 * Thêm mới hoạt chất vào danh mục (POST /api/active-ingredients).
 * @param {object} body - Payload chứa tên hoạt chất.
 * @returns {Promise<object>} Hoạt chất vừa tạo.
 */
export const createActiveIngredient = async (body) => {
    const name = body.name.trim();
    const existing = await activeIngredientModel.findByName(name);
    if (existing) {
        throw createHttpError(`Hoạt chất '${name}' đã tồn tại trong danh mục`, 409);
    }

    const id = await activeIngredientModel.create(undefined, name);
    return activeIngredientModel.findById(id);
};

// =====================================================================
// 3. DANH MỤC THUỐC, ĐƠN VỊ TÍNH, HOẠT CHẤT & LỊCH SỬ GIÁ
// =====================================================================

/**
 * Tra cứu danh sách thuốc kèm tồn kho khả dụng (GET /api/medicines).
 * @param {object} filters - Bộ lọc danh mục thuốc.
 * @returns {Promise<Array<object>>} Danh sách thuốc đã chuẩn hóa.
 */
export const listMedicines = async (filters) => {
    const rows = await pharmacyModel.listMedicines(filters);
    return rows.map(formatMedicineSummary);
};

/**
 * Lấy danh sách thuốc đang hoạt động có tồn kho khả dụng <= ngưỡng `min_stock` (GET /api/medicines/low-stock).
 * @returns {Promise<Array<object>>} Danh sách thuốc tồn kho thấp.
 */
export const listLowStockMedicines = async () => {
    const rows = await pharmacyModel.listMedicines({
        isActive: true,
        lowStockOnly: true,
        limit: 200
    });
    return rows.map(formatMedicineSummary);
};

/**
 * Xem chi tiết 1 thuốc gồm đơn vị quy đổi, hoạt chất, lịch sử giá và danh sách lô tồn (GET /api/medicines/:id).
 * @param {number} medicineId - ID thuốc.
 * @returns {Promise<object>} Chi tiết thuốc đầy đủ.
 */
export const getMedicineById = async (medicineId) => {
    const med = await pharmacyModel.findMedicineDetailById(medicineId);
    if (!med) {
        throw createHttpError('Không tìm thấy thuốc', 404);
    }

    const [units, ingredients, priceHistory, batches] = await Promise.all([
        pharmacyModel.listUnitsByMedicineId(medicineId),
        pharmacyModel.listIngredientsByMedicineId(medicineId),
        pharmacyModel.listPriceHistoryByMedicineId(medicineId),
        pharmacyModel.listBatchesByMedicineId(medicineId, { onlyInStock: true })
    ]);

    const baseUnit = units.find((u) => Number(u.is_base_unit) === 1);

    return {
        ...formatMedicineSummary({ ...med, base_unit_name: baseUnit?.unit_name ?? null }),
        units: units.map((u) => ({
            id: u.id,
            unitName: u.unit_name,
            conversionFactor: Number(u.conversion_factor),
            isBaseUnit: Boolean(u.is_base_unit)
        })),
        ingredients: ingredients.map((i) => ({
            ingredientId: i.ingredient_id,
            ingredientName: i.ingredient_name,
            strength: i.strength !== null ? Number(i.strength) : null,
            strengthUnit: i.strength_unit
        })),
        priceHistory: priceHistory.map((p) => ({
            id: p.id,
            oldPrice: p.old_price !== null ? Number(p.old_price) : null,
            newPrice: Number(p.new_price),
            changedBy: p.changed_by,
            changedByName: p.changed_by_name,
            reason: p.reason,
            changedAt: p.changed_at
        })),
        batches: batches.map((b) => ({
            id: b.id,
            batchNo: b.batch_no,
            supplierId: b.supplier_id,
            supplierName: b.supplier_name,
            expiryDate: b.expiry_date,
            daysLeft: Number(b.days_left),
            qtyReceived: Number(b.qty_received),
            qtyRemaining: Number(b.qty_remaining),
            importPrice: Number(b.import_price),
            receivedAt: b.received_at
        }))
    };
};

/**
 * Tạo thuốc mới kèm đơn vị tính (tự sinh đơn vị cơ sở mặc định nếu không truyền `units`),
 * hoạt chất và bản ghi khởi tạo `medicine_price_history` (POST /api/medicines).
 * Chỉ Admin mới được cấu hình thông tin giá BHYT cho thuốc.
 * @param {object} body - Payload tạo thuốc.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết thuốc vừa tạo.
 */
export const createMedicine = async (body, currentUser, ipAddress = null) => {
    const code = body.code.trim().toUpperCase();
    const name = body.name.trim();
    const strength = toNullableTrimmed(body.strength);
    const dosageForm = toNullableTrimmed(body.dosageForm);
    const salePrice = Math.round(Number(body.salePrice) * 100) / 100;
    const hasBhytInput =
        body.bhytCovered !== undefined ||
        body.bhytPrice !== undefined ||
        body.bhytPayRate !== undefined;
    if (hasBhytInput && currentUser?.role !== 'admin') {
        throw createHttpError('Chỉ quản trị viên (Admin) được phép cấu hình danh mục giá BHYT cho thuốc', 403);
    }
    const bhytCovered = body.bhytCovered === true;
    const bhytPrice =
        body.bhytPrice !== undefined && body.bhytPrice !== null && body.bhytPrice !== ''
            ? Math.round(Number(body.bhytPrice) * 100) / 100
            : null;
    const bhytPayRate =
        body.bhytPayRate !== undefined && body.bhytPayRate !== null && body.bhytPayRate !== ''
            ? Math.round(Number(body.bhytPayRate) * 100) / 100
            : 100;
    if (bhytCovered && bhytPrice === null) {
        throw createHttpError('Thuốc áp dụng BHYT bắt buộc phải có đơn giá BHYT (bhytPrice)', 400);
    }
    if (bhytPrice !== null && bhytPrice > salePrice) {
        throw createHttpError('Đơn giá BHYT không được vượt quá giá bán của thuốc', 400);
    }
    const minStock =
        body.minStock !== undefined && body.minStock !== null && body.minStock !== ''
            ? Number(body.minStock)
            : 0;
    const requiresPrescription =
        body.requiresPrescription !== undefined ? body.requiresPrescription : true;
    const isActive = body.isActive !== undefined ? body.isActive : true;

    const createdId = await runInTransaction(async (connection) => {
        const dup = await pharmacyModel.findMedicineByCode(code, 0, connection);
        if (dup) {
            throw createHttpError(`Mã thuốc '${code}' đã tồn tại trong hệ thống`, 409);
        }

        const medicineId = await pharmacyModel.createMedicine(connection, {
            code,
            name,
            strength,
            dosageForm,
            salePrice,
            bhytCovered,
            bhytPrice,
            bhytPayRate,
            minStock,
            requiresPrescription,
            isActive
        });

        // Khởi tạo đơn vị tính (mặc định tạo 1 đơn vị cơ sở nếu client không gửi mảng units)
        const unitsToCreate =
            Array.isArray(body.units) && body.units.length > 0
                ? body.units
                : [
                      {
                          unitName: toNullableTrimmed(body.baseUnitName) || dosageForm || 'Viên',
                          conversionFactor: 1,
                          isBaseUnit: true
                      }
                  ];

        for (const u of unitsToCreate) {
            await pharmacyModel.createMedicineUnit(connection, {
                medicineId,
                unitName: u.unitName.trim(),
                conversionFactor: Number(u.conversionFactor || 1),
                isBaseUnit: u.isBaseUnit === true
            });
        }

        // Gắn hoạt chất (nếu có) — kiểm tra tồn tại qua activeIngredientModel
        if (Array.isArray(body.ingredients) && body.ingredients.length > 0) {
            for (const ing of body.ingredients) {
                const found = await activeIngredientModel.findById(
                    Number(ing.ingredientId),
                    connection
                );
                if (!found) {
                    throw createHttpError(
                        `Hoạt chất #${ing.ingredientId} không tồn tại trong danh mục`,
                        400
                    );
                }
                await pharmacyModel.addMedicineIngredient(connection, {
                    medicineId,
                    ingredientId: Number(found.id),
                    strength:
                        ing.strength !== undefined && ing.strength !== null && ing.strength !== ''
                            ? Number(ing.strength)
                            : null,
                    strengthUnit: toNullableTrimmed(ing.strengthUnit)
                });
            }
        }

        await pharmacyModel.createPriceHistory(connection, {
            medicineId,
            oldPrice: null,
            newPrice: salePrice,
            changedBy: currentUser.id,
            reason: 'Khởi tạo giá bán thuốc mới'
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'medicine_create',
            entityType: 'medicine',
            entityId: medicineId,
            detail: { code, name, salePrice, minStock },
            ipAddress
        });

        return medicineId;
    });

    return getMedicineById(createdId);
};

/**
 * Cập nhật thông tin thuốc, đơn vị quy đổi, hoạt chất; nếu thay đổi `salePrice` tự ghi `medicine_price_history` & `audit_logs` (PATCH /api/medicines/:id).
 * Chỉ Admin mới được chỉnh sửa cấu hình BHYT của thuốc.
 * @param {number} medicineId - ID thuốc.
 * @param {object} body - Payload cập nhật.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết thuốc sau cập nhật.
 */
export const updateMedicine = async (medicineId, body, currentUser, ipAddress = null) => {
    await runInTransaction(async (connection) => {
        const existing = await pharmacyModel.findMedicineByIdForUpdate(medicineId, connection);
        if (!existing) {
            throw createHttpError('Không tìm thấy thuốc', 404);
        }

        const updateFields = {};
        if (body.code !== undefined) {
            const nextCode = body.code.trim().toUpperCase();
            if (nextCode !== existing.code) {
                const dup = await pharmacyModel.findMedicineByCode(
                    nextCode,
                    medicineId,
                    connection
                );
                if (dup) {
                    throw createHttpError(`Mã thuốc '${nextCode}' đã tồn tại`, 409);
                }
                updateFields.code = nextCode;
            }
        }
        if (body.name !== undefined) updateFields.name = body.name.trim();
        if (body.strength !== undefined) updateFields.strength = toNullableTrimmed(body.strength);
        if (body.dosageForm !== undefined) {
            updateFields.dosageForm = toNullableTrimmed(body.dosageForm);
        }
        if (body.minStock !== undefined) updateFields.minStock = Number(body.minStock);
        if (body.requiresPrescription !== undefined) {
            updateFields.requiresPrescription = body.requiresPrescription;
        }
        if (body.isActive !== undefined) updateFields.isActive = body.isActive;

        const statusChanged =
            body.isActive !== undefined && Boolean(body.isActive) !== Boolean(existing.is_active);

        let priceChanged = false;
        let nextSalePrice = Number(existing.sale_price);
        if (body.salePrice !== undefined) {
            nextSalePrice = Math.round(Number(body.salePrice) * 100) / 100;
            if (nextSalePrice !== Number(existing.sale_price)) {
                updateFields.salePrice = nextSalePrice;
                priceChanged = true;
            }
        }

        const hasBhytInput =
            body.bhytCovered !== undefined ||
            body.bhytPrice !== undefined ||
            body.bhytPayRate !== undefined;
        if (hasBhytInput && currentUser?.role !== 'admin') {
            throw createHttpError('Chỉ quản trị viên (Admin) được phép cấu hình danh mục giá BHYT cho thuốc', 403);
        }

        const nextBhytCovered =
            body.bhytCovered !== undefined ? body.bhytCovered : Boolean(existing.bhyt_covered);
        const nextBhytPrice =
            body.bhytPrice !== undefined
                ? (body.bhytPrice === null || body.bhytPrice === ''
                    ? null
                    : Math.round(Number(body.bhytPrice) * 100) / 100)
                : (existing.bhyt_price !== null ? Number(existing.bhyt_price) : null);
        const nextBhytPayRate =
            body.bhytPayRate !== undefined && body.bhytPayRate !== null && body.bhytPayRate !== ''
                ? Math.round(Number(body.bhytPayRate) * 100) / 100
                : Number(existing.bhyt_pay_rate || 100);

        if (nextBhytCovered && nextBhytPrice === null) {
            throw createHttpError('Thuốc áp dụng BHYT bắt buộc phải có đơn giá BHYT (bhytPrice)', 400);
        }
        if (nextBhytPrice !== null && nextBhytPrice > nextSalePrice) {
            throw createHttpError('Đơn giá BHYT không được vượt quá giá bán của thuốc', 400);
        }
        if (body.bhytCovered !== undefined) updateFields.bhytCovered = nextBhytCovered;
        if (body.bhytPrice !== undefined) updateFields.bhytPrice = nextBhytPrice;
        if (body.bhytPayRate !== undefined) updateFields.bhytPayRate = nextBhytPayRate;

        if (Object.keys(updateFields).length > 0) {
            await pharmacyModel.updateMedicineById(medicineId, updateFields, connection);
        }

        if (hasBhytInput) {
            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: 'medicine_bhyt_update',
                entityType: 'medicine',
                entityId: medicineId,
                detail: {
                    code: updateFields.code || existing.code,
                    bhytCovered: nextBhytCovered,
                    bhytPrice: nextBhytPrice,
                    bhytPayRate: nextBhytPayRate
                },
                ipAddress
            });
        }

        if (priceChanged) {
            const reason =
                toNullableTrimmed(body.priceChangeReason ?? body.reason) ||
                'Cập nhật giá bán thuốc';
            await pharmacyModel.createPriceHistory(connection, {
                medicineId,
                oldPrice: Number(existing.sale_price),
                newPrice: nextSalePrice,
                changedBy: currentUser.id,
                reason
            });
            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: 'medicine_price_change',
                entityType: 'medicine',
                entityId: medicineId,
                detail: {
                    code: updateFields.code || existing.code,
                    oldPrice: Number(existing.sale_price),
                    newPrice: nextSalePrice,
                    reason
                },
                ipAddress
            });
        }

        if (statusChanged) {
            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: body.isActive ? 'medicine_activate' : 'medicine_deactivate',
                entityType: 'medicine',
                entityId: medicineId,
                detail: {
                    code: updateFields.code || existing.code,
                    isActive: Boolean(body.isActive),
                    reason: toNullableTrimmed(body.reason)
                },
                ipAddress
            });
        }

        // Bổ sung hoặc cập nhật đơn vị quy đổi (giữ nguyên đơn vị cũ để không gãy FK prescription_items)
        if (Array.isArray(body.units) && body.units.length > 0) {
            const existingUnits = await pharmacyModel.listUnitsByMedicineId(
                medicineId,
                connection
            );
            const existingByName = new Map(
                existingUnits.map((u) => [u.unit_name.toLowerCase(), u])
            );

            for (const u of body.units) {
                const uName = u.unitName.trim();
                const factor = Number(u.conversionFactor || 1);
                const found = existingByName.get(uName.toLowerCase());
                if (found) {
                    if (Number(found.is_base_unit) === 1 && factor !== 1) {
                        throw createHttpError(
                            `Không thể đổi hệ số quy đổi của đơn vị cơ sở '${found.unit_name}' khác 1`,
                            400
                        );
                    }
                    await pharmacyModel.updateMedicineUnitById(
                        found.id,
                        { unitName: uName, conversionFactor: factor },
                        connection
                    );
                } else {
                    await pharmacyModel.createMedicineUnit(connection, {
                        medicineId,
                        unitName: uName,
                        conversionFactor: factor,
                        isBaseUnit: false
                    });
                }
            }
        }

        // Cập nhật danh sách hoạt chất gắn với thuốc
        if (Array.isArray(body.ingredients)) {
            await pharmacyModel.deleteIngredientsByMedicineId(medicineId, connection);
            for (const ing of body.ingredients) {
                const found = await activeIngredientModel.findById(
                    Number(ing.ingredientId),
                    connection
                );
                if (!found) {
                    throw createHttpError(
                        `Hoạt chất #${ing.ingredientId} không tồn tại trong danh mục`,
                        400
                    );
                }
                await pharmacyModel.addMedicineIngredient(connection, {
                    medicineId,
                    ingredientId: Number(found.id),
                    strength:
                        ing.strength !== undefined && ing.strength !== null && ing.strength !== ''
                            ? Number(ing.strength)
                            : null,
                    strengthUnit: toNullableTrimmed(ing.strengthUnit)
                });
            }
        }
    });

    return getMedicineById(medicineId);
};

// =====================================================================
// 4. LÔ THUỐC & SỔ KHO (medicine_batches & stock_transactions)
// =====================================================================

/**
 * Lấy ngày hiện tại (`YYYY-MM-DD`) theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`) để kiểm tra hạn dùng lô thuốc.
 * @returns {string} Ngày hiện tại dạng `YYYY-MM-DD`.
 */
const getTodayVnDate = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

/**
 * Phân loại trạng thái hạn sử dụng của lô thuốc theo số ngày còn lại.
 * @param {number} daysLeft - Số ngày còn lại tới hạn sử dụng.
 * @returns {'expired'|'expiring_30'|'expiring_60'|'ok'} Nhãn trạng thái hạn dùng.
 */
const classifyExpiryStatus = (daysLeft) => {
    if (daysLeft < 0) return 'expired';
    if (daysLeft <= 30) return 'expiring_30';
    if (daysLeft <= 60) return 'expiring_60';
    return 'ok';
};

/**
 * Chuẩn hóa đối tượng lô thuốc trả về cho API.
 * @param {object} row - Bản ghi lô thuốc từ DB.
 * @returns {object} Đối tượng lô thuốc dạng camelCase.
 */
const formatBatchRow = (row) => {
    const daysLeft = Number(row.days_left);
    return {
        id: row.id,
        medicineId: row.medicine_id,
        medicineCode: row.medicine_code ?? undefined,
        medicineName: row.medicine_name ?? undefined,
        supplierId: row.supplier_id ?? null,
        supplierName: row.supplier_name ?? null,
        batchNo: row.batch_no,
        expiryDate: row.expiry_date,
        daysLeft,
        expiryStatus: classifyExpiryStatus(daysLeft),
        qtyReceived: Number(row.qty_received),
        qtyRemaining: Number(row.qty_remaining),
        importPrice: Number(row.import_price),
        receivedAt: row.received_at
    };
};

/**
 * Chuẩn hóa 1 dòng sổ kho `stock_transactions`.
 * @param {object} row - Bản ghi giao dịch kho từ DB.
 * @returns {object} Đối tượng giao dịch kho dạng camelCase.
 */
const formatStockTransactionRow = (row) => ({
    id: row.id,
    batchId: row.batch_id,
    batchNo: row.batch_no,
    medicineId: row.medicine_id,
    medicineCode: row.medicine_code,
    medicineName: row.medicine_name,
    expiryDate: row.expiry_date,
    txnType: row.txn_type,
    qtyDelta: Number(row.qty_delta),
    dispensingItemId: row.dispensing_item_id ?? null,
    reason: row.reason,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at
});

/**
 * Phân loại trạng thái hiển thị của lô thuốc theo tồn kho & hạn sử dụng.
 * @param {number} daysLeft - Số ngày còn lại tới hạn sử dụng.
 * @param {number} qtyRemaining - Số lượng tồn còn lại của lô.
 * @param {number} [minStock=0] - Ngưỡng tồn tối thiểu của thuốc.
 * @returns {'out_of_stock'|'expired'|'expiring_30'|'expiring_60'|'low_stock'|'active'} Trạng thái lô thuốc.
 */
const classifyBatchStatus = (daysLeft, qtyRemaining, minStock = 0) => {
    if (qtyRemaining <= 0) return 'out_of_stock';
    if (daysLeft < 0) return 'expired';
    if (daysLeft <= 30) return 'expiring_30';
    if (daysLeft <= 60) return 'expiring_60';
    if (minStock > 0 && qtyRemaining <= minStock) return 'low_stock';
    return 'active';
};

/**
 * Lấy danh sách toàn bộ lô thuốc toàn kho theo FEFO kèm thống kê tổng quan (GET /api/medicine-batches).
 * @param {object} [filters={}] - Bộ lọc `q`, `medicineId`, `supplierId`, `status`.
 * @returns {Promise<{ data: Array<object>, summary: object }>} Danh sách lô thuốc và thống kê đếm theo trạng thái.
 */
export const listAllBatches = async ({
    q = null,
    medicineId = null,
    supplierId = null,
    status = null
} = {}) => {
    const rows = await pharmacyModel.listAllBatches({ q, medicineId, supplierId });

    const allFormatted = rows.map((row) => {
        const base = formatBatchRow(row);
        const minStock = Number(row.min_stock || 0);
        const batchStatus = classifyBatchStatus(base.daysLeft, base.qtyRemaining, minStock);
        return {
            ...base,
            baseUnitName: row.base_unit_name ?? 'Viên',
            minStock,
            exportedQty: Math.max(0, base.qtyReceived - base.qtyRemaining),
            status: batchStatus
        };
    });

    const summary = {
        total: allFormatted.length,
        expiring30Count: allFormatted.filter((b) => b.status === 'expiring_30').length,
        expiring60Count: allFormatted.filter((b) => b.status === 'expiring_60').length,
        expiredCount: allFormatted.filter((b) => b.status === 'expired').length,
        lowStockCount: allFormatted.filter((b) => b.status === 'low_stock').length,
        outOfStockCount: allFormatted.filter((b) => b.status === 'out_of_stock').length
    };

    const data = status ? allFormatted.filter((b) => b.status === status) : allFormatted;
    return { data, summary };
};

/**
 * Lấy danh sách lô thuốc của 1 thuốc (GET /api/medicines/:id/batches).
 * @param {number} medicineId - ID thuốc.
 * @param {object} [options={}] - Tùy chọn `{ onlyInStock }`.
 * @returns {Promise<Array<object>>} Danh sách lô thuốc đã chuẩn hóa.
 */
export const listMedicineBatches = async (medicineId, { onlyInStock = false } = {}) => {
    const med = await pharmacyModel.findMedicineDetailById(medicineId);
    if (!med) {
        throw createHttpError('Không tìm thấy thuốc', 404);
    }

    const rows = await pharmacyModel.listBatchesByMedicineId(medicineId, { onlyInStock });
    return rows.map(formatBatchRow);
};

/**
 * Nhập lô thuốc mới (POST /api/medicine-batches):
 * Tạo lô với `qty_remaining = 0` rồi ghi ngay 1 dòng `import` vào `stock_transactions` trong cùng transaction
 * để trigger `trg_stock_txn_apply` tự cập nhật tồn kho (tuyệt đối không UPDATE trực tiếp `qty_remaining`).
 * @param {object} body - Payload lô thuốc nhập kho.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết lô thuốc vừa nhập.
 */
export const createMedicineBatch = async (body, currentUser, ipAddress = null) => {
    const medicineId = Number(body.medicineId);
    const supplierId =
        body.supplierId !== undefined && body.supplierId !== null && body.supplierId !== ''
            ? Number(body.supplierId)
            : null;
    const batchNo = body.batchNo.trim().toUpperCase();
    const expiryDate = body.expiryDate.trim();
    const qtyReceived = Number(body.qtyReceived);
    const importPrice =
        body.importPrice !== undefined && body.importPrice !== null && body.importPrice !== ''
            ? Math.round(Number(body.importPrice) * 100) / 100
            : 0;
    const reason = toNullableTrimmed(body.reason) || `Nhập lô mới ${batchNo}`;

    if (expiryDate < getTodayVnDate()) {
        throw createHttpError('Không thể nhập kho lô thuốc đã hết hạn sử dụng', 400);
    }

    const createdBatchId = await runInTransaction(async (connection) => {
        const med = await pharmacyModel.findMedicineByIdForUpdate(medicineId, connection);
        if (!med) {
            throw createHttpError('Không tìm thấy thuốc', 404);
        }

        if (supplierId) {
            const sup = await pharmacyModel.findSupplierById(supplierId, connection);
            if (!sup) {
                throw createHttpError('Không tìm thấy nhà cung cấp (supplierId)', 404);
            }
        }

        let batchId;
        try {
            batchId = await pharmacyModel.createMedicineBatch(connection, {
                medicineId,
                supplierId,
                batchNo,
                expiryDate,
                qtyReceived,
                importPrice,
                createdBy: currentUser.id
            });
        } catch (err) {
            if (err?.code === 'ER_DUP_ENTRY') {
                throw createHttpError(
                    `Số lô '${batchNo}' đã tồn tại cho thuốc '${med.name}'`,
                    409
                );
            }
            throw err;
        }

        // Ghi giao dịch nhập vào stock_transactions -> trigger trg_stock_txn_apply tự cộng qty_remaining
        await pharmacyModel.createStockTransaction(connection, {
            batchId,
            txnType: 'import',
            qtyDelta: qtyReceived,
            reason,
            createdBy: currentUser.id
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'batch_import',
            entityType: 'medicine_batch',
            entityId: batchId,
            detail: {
                medicineId,
                medicineCode: med.code,
                batchNo,
                expiryDate,
                qtyReceived,
                importPrice
            },
            ipAddress
        });

        return batchId;
    });

    const created = await pharmacyModel.findBatchDetailById(createdBatchId);
    return formatBatchRow(created);
};

/**
 * Tra cứu sổ kho `stock_transactions` theo thuốc, lô, loại giao dịch và khoảng thời gian (GET /api/stock-transactions).
 * @param {object} filters - Bộ lọc tra cứu sổ kho.
 * @returns {Promise<Array<object>>} Danh sách giao dịch kho đã chuẩn hóa.
 */
export const listStockTransactions = async (filters) => {
    const rows = await pharmacyModel.listStockTransactions(filters);
    return rows.map(formatStockTransactionRow);
};

/**
 * Ghi nhận giao dịch kho thủ công (POST /api/stock-transactions: `import` bổ sung / `adjust` kiểm kê / `dispose` hủy lô).
 * Khóa dòng lô (`FOR UPDATE`), kiểm tra điều kiện hết hạn (nếu `dispose`) và tồn kho không âm trước khi INSERT để trigger cập nhật tồn kho an toàn.
 * @param {object} body - Payload giao dịch kho.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<{ transactionId: number, batch: object }>} ID giao dịch và thông tin lô sau cập nhật.
 */
export const createStockTransaction = async (body, currentUser, ipAddress = null) => {
    const batchId = Number(body.batchId);
    const txnType = body.txnType;
    const qtyDelta = Number(body.qtyDelta);
    const reason = toNullableTrimmed(body.reason);

    const txnId = await runInTransaction(async (connection) => {
        const batch = await pharmacyModel.findBatchByIdForUpdate(batchId, connection);
        if (!batch) {
            throw createHttpError('Không tìm thấy lô thuốc (batchId)', 404);
        }

        const currentRemaining = Number(batch.qty_remaining);

        if (txnType === 'dispose') {
            if (!reason) {
                throw createHttpError('Bắt buộc nhập lý do khi xuất hủy lô thuốc hết hạn', 400);
            }
            const expStr =
                batch.expiry_date instanceof Date
                    ? new Intl.DateTimeFormat('en-CA', {
                          timeZone: 'Asia/Ho_Chi_Minh',
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit'
                      }).format(batch.expiry_date)
                    : String(batch.expiry_date || '').slice(0, 10);
            if (expStr >= getTodayVnDate()) {
                throw createHttpError(
                    `Chỉ được phép xuất hủy lô đã hết hạn sử dụng (lô ${batch.batch_no} có HSD ${expStr})`,
                    400
                );
            }
            if (currentRemaining <= 0) {
                throw createHttpError(`Lô ${batch.batch_no} đã hết tồn kho (0), không thể xuất hủy`, 400);
            }
        }

        const projectedRemaining = currentRemaining + qtyDelta;
        if (projectedRemaining < 0) {
            throw createHttpError(
                `Số lượng xuất/hủy (${Math.abs(qtyDelta)}) vượt quá tồn kho hiện tại của lô ${batch.batch_no} (${currentRemaining})`,
                400
            );
        }

        const insertedId = await pharmacyModel.createStockTransaction(connection, {
            batchId,
            txnType,
            qtyDelta,
            reason,
            createdBy: currentUser.id
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'stock_transaction_create',
            entityType: 'medicine_batch',
            entityId: batchId,
            detail: {
                transactionId: insertedId,
                medicineId: batch.medicine_id,
                batchNo: batch.batch_no,
                txnType,
                qtyDelta,
                previousRemaining: currentRemaining,
                newRemaining: projectedRemaining,
                reason
            },
            ipAddress
        });

        return insertedId;
    });

    const updatedBatch = await pharmacyModel.findBatchDetailById(batchId);
    return {
        transactionId: txnId,
        batch: formatBatchRow(updatedBatch)
    };
};
