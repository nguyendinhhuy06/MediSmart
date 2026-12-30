import {
    ensureObject,
    parsePositiveIntId
} from '../../shared/commonValidators.js';

/**
 * Danh sách trạng thái hợp lệ của đơn thuốc trong hệ thống.
 */
export const PRESCRIPTION_STATUSES = [
    'draft',
    'issued',
    'partially_dispensed',
    'dispensed',
    'cancelled'
];

/**
 * Kiểm tra và chuẩn hóa tham số lọc danh sách đơn thuốc (GET /api/prescriptions).
 * @param {object} [query={}] - Query params lọc theo bệnh nhân, bác sĩ, hồ sơ khám, trạng thái, từ khóa và limit.
 * @returns {object} Bộ lọc đã chuẩn hóa hoặc `{ error }`.
 */
export const validateListPrescriptionsQuery = (query = {}) => {
    let patientId = null;
    if (query.patientId !== undefined && query.patientId !== '') {
        patientId = parsePositiveIntId(query.patientId);
        if (!patientId) return { error: 'Tham số patientId không hợp lệ' };
    }

    let doctorId = null;
    if (query.doctorId !== undefined && query.doctorId !== '') {
        doctorId = parsePositiveIntId(query.doctorId);
        if (!doctorId) return { error: 'Tham số doctorId không hợp lệ' };
    }

    let recordId = null;
    if (query.recordId !== undefined && query.recordId !== '') {
        recordId = parsePositiveIntId(query.recordId);
        if (!recordId) return { error: 'Tham số recordId không hợp lệ' };
    }

    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!PRESCRIPTION_STATUSES.includes(s)) {
            return { error: 'Trạng thái đơn thuốc status không hợp lệ' };
        }
        status = s;
    }

    let limit = 50;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 200' };
        }
        limit = parsed;
    }

    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    return { patientId, doctorId, recordId, status, q, limit };
};

/**
 * Kiểm tra hợp lệ mảng các dòng thuốc trong đơn (dùng chung cho tạo mới & cập nhật đơn nháp).
 * Đảm bảo không trùng thuốc trong một đơn, số lượng nguyên dương và có liều dùng.
 * @param {Array<object>} items - Danh sách dòng thuốc kê đơn.
 * @param {Array<string>} errors - Mảng tích lũy lỗi đầu ra.
 */
const validatePrescriptionItemsArray = (items, errors) => {
    if (!Array.isArray(items) || items.length === 0) {
        errors.push('Đơn thuốc phải có ít nhất một dòng thuốc (items)');
        return;
    }

    const seenMedicineIds = new Set();
    items.forEach((raw, idx) => {
        const item = ensureObject(raw);
        const pos = idx + 1;

        const medId = parsePositiveIntId(item.medicineId);
        if (!medId) {
            errors.push(`Dòng thuốc #${pos}: mã thuốc medicineId không hợp lệ`);
        } else if (seenMedicineIds.has(medId)) {
            errors.push(`Dòng thuốc #${pos}: thuốc #${medId} bị trùng trong cùng một đơn thuốc`);
        } else {
            seenMedicineIds.add(medId);
        }

        if (item.unitId !== undefined && item.unitId !== null && item.unitId !== '') {
            if (!parsePositiveIntId(item.unitId)) {
                errors.push(`Dòng thuốc #${pos}: mã đơn vị tính unitId không hợp lệ`);
            }
        }

        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
            errors.push(`Dòng thuốc #${pos}: số lượng quantity phải là số nguyên dương`);
        }

        if (typeof item.dosage !== 'string' || !item.dosage.trim()) {
            errors.push(`Dòng thuốc #${pos}: bắt buộc nhập cách dùng / liều dùng (dosage)`);
        } else if (item.dosage.trim().length > 255) {
            errors.push(`Dòng thuốc #${pos}: cách dùng dosage không được vượt quá 255 ký tự`);
        }

        if (item.days !== undefined && item.days !== null && item.days !== '') {
            const days = Number(item.days);
            if (!Number.isInteger(days) || days < 1 || days > 365) {
                errors.push(`Dòng thuốc #${pos}: số ngày dùng days phải từ 1 đến 365`);
            }
        }
    });
};

/**
 * Kiểm tra hợp lệ dữ liệu kê đơn thuốc mới (POST /api/prescriptions).
 * @param {object} [rawBody={}] - Payload tạo đơn thuốc từ hồ sơ khám.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreatePrescription = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.recordId)) {
        errors.push('Mã hồ sơ khám recordId không hợp lệ');
    }

    validatePrescriptionItemsArray(body.items, errors);

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 500) {
            errors.push('Lời dặn trên đơn thuốc (note) không được vượt quá 500 ký tự');
        }
    }

    if (
        body.allergyOverrideReason !== undefined &&
        body.allergyOverrideReason !== null &&
        body.allergyOverrideReason !== ''
    ) {
        if (
            typeof body.allergyOverrideReason !== 'string' ||
            body.allergyOverrideReason.trim().length > 255
        ) {
            errors.push('Lý do vượt cảnh báo dị ứng tối đa 255 ký tự');
        }
    }

    return errors;
};

/**
 * Kiểm tra hợp lệ dữ liệu sửa đơn thuốc đang ở trạng thái nháp (PATCH /api/prescriptions/:id).
 * @param {object} [rawBody={}] - Payload cập nhật đơn nháp.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateUpdatePrescription = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (
        body.items === undefined &&
        body.note === undefined &&
        body.allergyOverrideReason === undefined
    ) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần cập nhật (items, note hoặc allergyOverrideReason)');
        return errors;
    }

    if (body.items !== undefined) {
        validatePrescriptionItemsArray(body.items, errors);
    }

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 500) {
            errors.push('Lời dặn trên đơn thuốc (note) không được vượt quá 500 ký tự');
        }
    }

    if (
        body.allergyOverrideReason !== undefined &&
        body.allergyOverrideReason !== null &&
        body.allergyOverrideReason !== ''
    ) {
        if (
            typeof body.allergyOverrideReason !== 'string' ||
            body.allergyOverrideReason.trim().length > 255
        ) {
            errors.push('Lý do vượt cảnh báo dị ứng tối đa 255 ký tự');
        }
    }

    return errors;
};

// =====================================================================
// CỤM D3: VALIDATORS CHO CẤP PHÁT ĐƠN THUỐC & HỦY PHIẾU CẤP PHÁT
// =====================================================================

/**
 * Kiểm tra hợp lệ dữ liệu tạo phiếu cấp phát thuốc (POST /api/prescriptions/:id/dispensings).
 * Nếu không truyền `items`, nghiệp vụ sẽ tự động cấp phát toàn bộ phần còn lại của đơn theo FEFO.
 * @param {object} [rawBody={}] - Payload cấp phát thuốc.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCreateDispensing = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 255) {
            errors.push('Ghi chú cấp phát (note) tối đa 255 ký tự');
        }
    }

    if (body.items !== undefined) {
        if (!Array.isArray(body.items)) {
            errors.push('Danh sách items cần cấp phát phải là một mảng');
            return errors;
        }

        const seenItemIds = new Set();
        body.items.forEach((raw, idx) => {
            const item = ensureObject(raw);
            const pos = idx + 1;
            const pItemId = parsePositiveIntId(item.prescriptionItemId);

            if (!pItemId) {
                errors.push(`Dòng cấp phát #${pos}: thiếu prescriptionItemId hợp lệ`);
            } else if (seenItemIds.has(pItemId)) {
                errors.push(`Dòng cấp phát #${pos}: trùng prescriptionItemId #${pItemId}`);
            } else {
                seenItemIds.add(pItemId);
            }

            if (
                item.quantityBase !== undefined &&
                item.quantityBase !== null &&
                item.quantityBase !== ''
            ) {
                const qty = Number(item.quantityBase);
                if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) {
                    errors.push(`Dòng cấp phát #${pos}: số lượng quantityBase phải là số nguyên dương`);
                }
            }

            if (item.batchId !== undefined && item.batchId !== null && item.batchId !== '') {
                if (!parsePositiveIntId(item.batchId)) {
                    errors.push(`Dòng cấp phát #${pos}: mã lô batchId không hợp lệ`);
                }
            }
        });
    }

    return errors;
};

/**
 * Kiểm tra hợp lệ dữ liệu hủy phiếu cấp phát thuốc (POST /api/dispensings/:id/cancel).
 * @param {object} [rawBody={}] - Payload chứa lý do hủy bắt buộc.
 * @returns {Array<string>} Danh sách thông báo lỗi.
 */
export const validateCancelDispensing = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    if (typeof body.reason !== 'string' || !body.reason.trim()) {
        return ['Bắt buộc phải nhập lý do hủy phiếu cấp phát (reason)'];
    }
    if (body.reason.trim().length > 255) {
        return ['Lý do hủy phiếu cấp phát tối đa 255 ký tự'];
    }
    return [];
};
