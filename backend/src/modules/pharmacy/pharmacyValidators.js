import {
    ensureObject,
    parsePositiveIntId,
    isRealCalendarDate,
    checkOptionalPhoneField,
    checkOptionalAddressField
} from '../../shared/commonValidators.js';

/**
 * Kiểm tra hợp lệ dữ liệu tạo nhà cung cấp mới (POST /api/suppliers).
 * @param {object} [rawBody={}] - Payload gửi từ client.
 * @returns {Array<string>} Danh sách thông báo lỗi (rỗng nếu hợp lệ).
 */
export const validateCreateSupplier = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (typeof body.name !== 'string' || !body.name.trim()) {
        errors.push('Tên nhà cung cấp (name) không được để trống');
    } else if (body.name.trim().length > 160) {
        errors.push('Tên nhà cung cấp không được vượt quá 160 ký tự');
    }

    checkOptionalPhoneField(body.phone, errors, 'Số điện thoại nhà cung cấp');
    checkOptionalAddressField(body.address, errors);

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean');
    }

    return errors;
};

/**
 * Kiểm tra hợp lệ dữ liệu cập nhật nhà cung cấp (PATCH /api/suppliers/:id).
 * @param {object} [rawBody={}] - Payload cập nhật một phần thông tin nhà cung cấp.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateUpdateSupplier = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasAny = ['name', 'phone', 'address', 'isActive'].some((k) => body[k] !== undefined);
    if (!hasAny) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần cập nhật');
        return errors;
    }

    if (body.name !== undefined) {
        if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 160) {
            errors.push('Tên nhà cung cấp phải từ 1 đến 160 ký tự');
        }
    }

    checkOptionalPhoneField(body.phone, errors, 'Số điện thoại nhà cung cấp');
    checkOptionalAddressField(body.address, errors);

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean');
    }

    return errors;
};

/**
 * Kiểm tra hợp lệ dữ liệu thêm hoạt chất mới (POST /api/active-ingredients).
 * @param {object} [rawBody={}] - Payload chứa tên hoạt chất.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateActiveIngredient = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    if (typeof body.name !== 'string' || !body.name.trim()) {
        return ['Tên hoạt chất (name) không được để trống'];
    }
    if (body.name.trim().length > 160) {
        return ['Tên hoạt chất không được vượt quá 160 ký tự'];
    }
    return [];
};

/**
 * Kiểm tra hợp lệ mảng đơn vị tính (units) của thuốc.
 * Đảm bảo tên đơn vị không trùng, hệ số quy đổi nguyên >= 1 và đúng số lượng đơn vị cơ sở nếu bắt buộc.
 * @param {Array<object>} units - Danh sách đơn vị tính cần kiểm tra.
 * @param {Array<string>} errors - Mảng tích lũy lỗi đầu ra.
 * @param {boolean} [requireExactlyOneBase=true] - Có bắt buộc đúng 1 đơn vị cơ sở hay không.
 */
const validateUnitsArray = (units, errors, requireExactlyOneBase = true) => {
    if (!Array.isArray(units) || units.length === 0) {
        errors.push('Danh sách đơn vị tính (units) phải là mảng không rỗng');
        return;
    }

    let baseCount = 0;
    const seenNames = new Set();

    units.forEach((raw, idx) => {
        const u = ensureObject(raw);
        const pos = idx + 1;
        const unitName = typeof u.unitName === 'string' ? u.unitName.trim() : '';

        if (!unitName || unitName.length > 30) {
            errors.push(`Đơn vị #${pos}: tên đơn vị unitName phải từ 1 đến 30 ký tự`);
        } else {
            const lower = unitName.toLowerCase();
            if (seenNames.has(lower)) {
                errors.push(`Đơn vị #${pos}: trùng tên đơn vị '${unitName}'`);
            }
            seenNames.add(lower);
        }

        const isBase = u.isBaseUnit === true;
        const factor =
            u.conversionFactor !== undefined && u.conversionFactor !== null
                ? Number(u.conversionFactor)
                : 1;

        if (!Number.isInteger(factor) || factor < 1 || factor > 100000) {
            errors.push(`Đơn vị #${pos}: hệ số quy đổi conversionFactor phải là số nguyên >= 1`);
        }
        if (isBase) {
            baseCount += 1;
            if (factor !== 1) {
                errors.push(`Đơn vị #${pos}: đơn vị cơ sở (isBaseUnit = true) bắt buộc có conversionFactor = 1`);
            }
        }
    });

    if (requireExactlyOneBase && baseCount !== 1) {
        errors.push('Danh sách units phải có đúng 1 đơn vị cơ sở (isBaseUnit: true)');
    }
};

/**
 * Kiểm tra hợp lệ mảng hoạt chất (ingredients) gắn với thuốc.
 * @param {Array<object>} ingredients - Danh sách hoạt chất và hàm lượng.
 * @param {Array<string>} errors - Mảng tích lũy lỗi đầu ra.
 */
const validateIngredientsArray = (ingredients, errors) => {
    if (!Array.isArray(ingredients)) {
        errors.push('Danh sách hoạt chất (ingredients) phải là mảng');
        return;
    }

    const seenIds = new Set();
    ingredients.forEach((raw, idx) => {
        const item = ensureObject(raw);
        const pos = idx + 1;
        const ingId = parsePositiveIntId(item.ingredientId);
        if (!ingId) {
            errors.push(`Hoạt chất #${pos}: mã ingredientId không hợp lệ`);
        } else if (seenIds.has(ingId)) {
            errors.push(`Hoạt chất #${pos}: trùng mã ingredientId #${ingId}`);
        } else {
            seenIds.add(ingId);
        }

        if (item.strength !== undefined && item.strength !== null && item.strength !== '') {
            const s = Number(item.strength);
            if (!Number.isFinite(s) || s < 0) {
                errors.push(`Hoạt chất #${pos}: hàm lượng strength phải là số không âm`);
            }
        }

        if (
            item.strengthUnit !== undefined &&
            item.strengthUnit !== null &&
            item.strengthUnit !== ''
        ) {
            if (typeof item.strengthUnit !== 'string' || item.strengthUnit.trim().length > 20) {
                errors.push(`Hoạt chất #${pos}: đơn vị hàm lượng strengthUnit tối đa 20 ký tự`);
            }
        }
    });
};

/**
 * Kiểm tra và chuẩn hóa tham số truy vấn danh sách thuốc (GET /api/medicines).
 * @param {object} [query={}] - Query params từ URL.
 * @returns {object} Object bộ lọc đã chuẩn hóa hoặc `{ error }`.
 */
export const validateListMedicinesQuery = (query = {}) => {
    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    let isActive = null;
    if (query.isActive !== undefined && query.isActive !== '') {
        const raw = String(query.isActive).toLowerCase();
        if (!['true', 'false', '1', '0'].includes(raw)) {
            return { error: 'Tham số isActive phải là true hoặc false' };
        }
        isActive = raw === 'true' || raw === '1';
    }

    let requiresPrescription = null;
    if (query.requiresPrescription !== undefined && query.requiresPrescription !== '') {
        const raw = String(query.requiresPrescription).toLowerCase();
        if (!['true', 'false', '1', '0'].includes(raw)) {
            return { error: 'Tham số requiresPrescription phải là true hoặc false' };
        }
        requiresPrescription = raw === 'true' || raw === '1';
    }

    let limit = 100;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    return { q, isActive, requiresPrescription, limit };
};

/**
 * Kiểm tra hợp lệ dữ liệu tạo thuốc mới kèm đơn vị tính, BHYT & hoạt chất (POST /api/medicines).
 * @param {object} [rawBody={}] - Payload tạo thuốc.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateMedicine = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (typeof body.code !== 'string' || !body.code.trim() || body.code.trim().length > 30) {
        errors.push('Mã thuốc (code) bắt buộc và tối đa 30 ký tự');
    }

    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 160) {
        errors.push('Tên thuốc (name) bắt buộc và tối đa 160 ký tự');
    }

    if (body.strength !== undefined && body.strength !== null && body.strength !== '') {
        if (typeof body.strength !== 'string' || body.strength.trim().length > 60) {
            errors.push('Hàm lượng (strength) tối đa 60 ký tự');
        }
    }

    if (body.dosageForm !== undefined && body.dosageForm !== null && body.dosageForm !== '') {
        if (typeof body.dosageForm !== 'string' || body.dosageForm.trim().length > 60) {
            errors.push('Dạng bào chế (dosageForm) tối đa 60 ký tự');
        }
    }

    const salePrice = Number(body.salePrice);
    if (!Number.isFinite(salePrice) || salePrice < 0) {
        errors.push('Giá bán (salePrice) phải là số không âm');
    }

    if (body.minStock !== undefined && body.minStock !== null && body.minStock !== '') {
        const ms = Number(body.minStock);
        if (!Number.isInteger(ms) || ms < 0) {
            errors.push('Ngưỡng tồn tối thiểu (minStock) phải là số nguyên không âm');
        }
    }

    if (
        body.requiresPrescription !== undefined &&
        typeof body.requiresPrescription !== 'boolean'
    ) {
        errors.push('Trường requiresPrescription phải là kiểu boolean');
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trường isActive phải là kiểu boolean');
    }

    if (body.bhytCovered !== undefined && typeof body.bhytCovered !== 'boolean') {
        errors.push('Trường bhytCovered phải là kiểu boolean');
    }
    if (body.bhytPrice !== undefined && body.bhytPrice !== null && body.bhytPrice !== '') {
        const bp = Number(body.bhytPrice);
        if (typeof body.bhytPrice === 'boolean' || !Number.isFinite(bp) || bp < 0) {
            errors.push('Giá BHYT (bhytPrice) phải là số không âm');
        }
    }
    if (body.bhytPayRate !== undefined && body.bhytPayRate !== null && body.bhytPayRate !== '') {
        const rate = Number(body.bhytPayRate);
        if (typeof body.bhytPayRate === 'boolean' || !Number.isFinite(rate) || rate <= 0 || rate > 100) {
            errors.push('Tỷ lệ thanh toán BHYT (bhytPayRate) phải trong khoảng (0, 100]');
        }
    }

    if (body.units !== undefined) {
        validateUnitsArray(body.units, errors, true);
    }

    if (body.ingredients !== undefined) {
        validateIngredientsArray(body.ingredients, errors);
    }

    return errors;
};

/**
 * Kiểm tra hợp lệ dữ liệu cập nhật thuốc (PATCH /api/medicines/:id).
 * @param {object} [rawBody={}] - Payload cập nhật thuốc.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateUpdateMedicine = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const hasAny = [
        'code',
        'name',
        'strength',
        'dosageForm',
        'salePrice',
        'bhytCovered',
        'bhytPrice',
        'bhytPayRate',
        'minStock',
        'requiresPrescription',
        'isActive',
        'units',
        'ingredients'
    ].some((k) => body[k] !== undefined);

    if (!hasAny) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần cập nhật cho thuốc');
        return errors;
    }

    if (body.code !== undefined) {
        if (typeof body.code !== 'string' || !body.code.trim() || body.code.trim().length > 30) {
            errors.push('Mã thuốc (code) phải từ 1 đến 30 ký tự');
        }
    }

    if (body.name !== undefined) {
        if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 160) {
            errors.push('Tên thuốc (name) phải từ 1 đến 160 ký tự');
        }
    }

    if (body.strength !== undefined && body.strength !== null && body.strength !== '') {
        if (typeof body.strength !== 'string' || body.strength.trim().length > 60) {
            errors.push('Hàm lượng (strength) tối đa 60 ký tự');
        }
    }

    if (body.dosageForm !== undefined && body.dosageForm !== null && body.dosageForm !== '') {
        if (typeof body.dosageForm !== 'string' || body.dosageForm.trim().length > 60) {
            errors.push('Dạng bào chế (dosageForm) tối đa 60 ký tự');
        }
    }

    if (body.salePrice !== undefined) {
        const sp = Number(body.salePrice);
        if (!Number.isFinite(sp) || sp < 0) {
            errors.push('Giá bán (salePrice) phải là số không âm');
        }
    }

    if (body.minStock !== undefined) {
        const ms = Number(body.minStock);
        if (!Number.isInteger(ms) || ms < 0) {
            errors.push('Ngưỡng tồn tối thiểu (minStock) phải là số nguyên không âm');
        }
    }

    if (
        body.requiresPrescription !== undefined &&
        typeof body.requiresPrescription !== 'boolean'
    ) {
        errors.push('Trường requiresPrescription phải là kiểu boolean');
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trường isActive phải là kiểu boolean');
    }

    if (body.bhytCovered !== undefined && typeof body.bhytCovered !== 'boolean') {
        errors.push('Trường bhytCovered phải là kiểu boolean');
    }
    if (body.bhytPrice !== undefined && body.bhytPrice !== null && body.bhytPrice !== '') {
        const bp = Number(body.bhytPrice);
        if (typeof body.bhytPrice === 'boolean' || !Number.isFinite(bp) || bp < 0) {
            errors.push('Giá BHYT (bhytPrice) phải là số không âm');
        }
    }
    if (body.bhytPayRate !== undefined && body.bhytPayRate !== null && body.bhytPayRate !== '') {
        const rate = Number(body.bhytPayRate);
        if (typeof body.bhytPayRate === 'boolean' || !Number.isFinite(rate) || rate <= 0 || rate > 100) {
            errors.push('Tỷ lệ thanh toán BHYT (bhytPayRate) phải trong khoảng (0, 100]');
        }
    }

    if (
        body.priceChangeReason !== undefined &&
        body.priceChangeReason !== null &&
        body.priceChangeReason !== ''
    ) {
        if (
            typeof body.priceChangeReason !== 'string' ||
            body.priceChangeReason.trim().length > 255
        ) {
            errors.push('Lý do đổi giá (priceChangeReason) tối đa 255 ký tự');
        }
    }

    if (body.units !== undefined) {
        validateUnitsArray(body.units, errors, false);
    }

    if (body.ingredients !== undefined) {
        validateIngredientsArray(body.ingredients, errors);
    }

    return errors;
};

// =====================================================================
// CỤM D2: VALIDATORS CHO LÔ THUỐC & SỔ KHO
// =====================================================================

export const STOCK_TXN_TYPES = ['import', 'dispense', 'adjust', 'dispose'];
export const MANUAL_STOCK_TXN_TYPES = ['import', 'adjust', 'dispose'];

/**
 * Kiểm tra hợp lệ dữ liệu nhập lô thuốc mới (POST /api/medicine-batches).
 * @param {object} [rawBody={}] - Payload thông tin lô thuốc nhập kho.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateBatch = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.medicineId)) {
        errors.push('Mã thuốc medicineId không hợp lệ');
    }

    if (body.supplierId !== undefined && body.supplierId !== null && body.supplierId !== '') {
        if (!parsePositiveIntId(body.supplierId)) {
            errors.push('Mã nhà cung cấp supplierId không hợp lệ');
        }
    }

    if (typeof body.batchNo !== 'string' || !body.batchNo.trim() || body.batchNo.trim().length > 60) {
        errors.push('Số lô (batchNo) bắt buộc và tối đa 60 ký tự');
    }

    if (!isRealCalendarDate(body.expiryDate)) {
        errors.push('Hạn sử dụng (expiryDate) phải là ngày hợp lệ YYYY-MM-DD');
    }

    const qty = Number(body.qtyReceived);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000000) {
        errors.push('Số lượng nhập theo đơn vị cơ sở (qtyReceived) phải là số nguyên dương');
    }

    if (body.importPrice !== undefined && body.importPrice !== null && body.importPrice !== '') {
        const price = Number(body.importPrice);
        if (!Number.isFinite(price) || price < 0) {
            errors.push('Giá nhập (importPrice) phải là số không âm');
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Ghi chú nhập lô (reason) tối đa 255 ký tự');
        }
    }

    return errors;
};

/**
 * Kiểm tra và chuẩn hóa tham số truy vấn sổ kho (GET /api/stock-transactions).
 * @param {object} [query={}] - Query params lọc theo thuốc, lô, loại giao dịch, ngày và limit.
 * @returns {object} Bộ lọc đã chuẩn hóa hoặc `{ error }`.
 */
export const validateListStockTransactionsQuery = (query = {}) => {
    let medicineId = null;
    if (query.medicineId !== undefined && query.medicineId !== '') {
        medicineId = parsePositiveIntId(query.medicineId);
        if (!medicineId) return { error: 'Tham số medicineId không hợp lệ' };
    }

    let batchId = null;
    if (query.batchId !== undefined && query.batchId !== '') {
        batchId = parsePositiveIntId(query.batchId);
        if (!batchId) return { error: 'Tham số batchId không hợp lệ' };
    }

    let txnType = null;
    if (query.txnType !== undefined && query.txnType !== '') {
        const t = String(query.txnType).trim();
        if (!STOCK_TXN_TYPES.includes(t)) {
            return { error: "Loại giao dịch txnType phải thuộc: 'import', 'dispense', 'adjust', 'dispose'" };
        }
        txnType = t;
    }

    let from = null;
    if (query.from !== undefined && query.from !== '') {
        if (!isRealCalendarDate(query.from)) {
            return { error: 'Tham số from phải là ngày hợp lệ YYYY-MM-DD' };
        }
        from = query.from.trim();
    }

    let to = null;
    if (query.to !== undefined && query.to !== '') {
        if (!isRealCalendarDate(query.to)) {
            return { error: 'Tham số to phải là ngày hợp lệ YYYY-MM-DD' };
        }
        to = query.to.trim();
    }

    let limit = 50;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    return { medicineId, batchId, txnType, from, to, limit };
};

/**
 * Kiểm tra hợp lệ dữ liệu ghi nhận giao dịch kho thủ công (POST /api/stock-transactions).
 * Hỗ trợ: `import` (`qtyDelta > 0`), `adjust` (`qtyDelta != 0`, bắt buộc `reason`), `dispose` (`qtyDelta < 0`, bắt buộc `reason`).
 * @param {object} [rawBody={}] - Payload giao dịch kho.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateStockTransaction = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.batchId)) {
        errors.push('Mã lô thuốc batchId không hợp lệ');
    }

    if (!MANUAL_STOCK_TXN_TYPES.includes(body.txnType)) {
        errors.push(
            "Loại giao dịch kho thủ công txnType phải là 'import', 'adjust' hoặc 'dispose' (xuất cấp phát dùng API /prescriptions/:id/dispensings)"
        );
    }

    const delta = Number(body.qtyDelta);
    if (!Number.isInteger(delta) || delta === 0) {
        errors.push('Biến động số lượng (qtyDelta) phải là số nguyên khác 0');
    } else if (body.txnType === 'import' && delta < 0) {
        errors.push("Giao dịch nhập kho ('import') bắt buộc có qtyDelta > 0");
    } else if (body.txnType === 'dispose' && delta > 0) {
        errors.push("Giao dịch hủy lô ('dispose') bắt buộc có qtyDelta < 0");
    }

    const requiresReason = body.txnType === 'adjust' || body.txnType === 'dispose';
    if (requiresReason) {
        if (typeof body.reason !== 'string' || !body.reason.trim()) {
            errors.push("Giao dịch điều chỉnh ('adjust') hoặc hủy lô ('dispose') bắt buộc nhập lý do (reason)");
        }
    }

    if (body.reason !== undefined && body.reason !== null && body.reason !== '') {
        if (typeof body.reason !== 'string' || body.reason.trim().length > 255) {
            errors.push('Lý do giao dịch kho (reason) tối đa 255 ký tự');
        }
    }

    return errors;
};
