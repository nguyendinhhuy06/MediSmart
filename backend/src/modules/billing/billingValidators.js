import {
    ensureObject,
    parsePositiveIntId,
    isRealCalendarDate
} from '../../shared/commonValidators.js';

/** Danh sách trạng thái hợp lệ của hóa đơn */
export const INVOICE_STATUSES = ['unpaid', 'partial', 'paid', 'cancelled', 'refunded'];
/** Loại dòng hàng trong hóa đơn (dịch vụ hoặc thuốc) */
export const INVOICE_ITEM_TYPES = ['service', 'medicine'];
/** Phương thức thanh toán trực tiếp được hỗ trợ tại quầy */
export const PAYMENT_METHODS = ['cash', 'bank_transfer'];
/** Các loại điều chỉnh hóa đơn (hủy, hoàn tiền, giảm giá bổ sung, hiệu chỉnh) */
export const ADJUSTMENT_TYPES = ['cancel', 'refund', 'discount', 'correction'];

/**
 * Validate tham số truy vấn danh sách hóa đơn (GET /api/invoices)
 */
export const validateListInvoicesQuery = (query = {}) => {
    let patientId = null;
    if (query.patientId !== undefined && query.patientId !== '') {
        patientId = parsePositiveIntId(query.patientId);
        if (!patientId) return { error: 'Tham số patientId không hợp lệ' };
    }

    let recordId = null;
    if (query.recordId !== undefined && query.recordId !== '') {
        recordId = parsePositiveIntId(query.recordId);
        if (!recordId) return { error: 'Tham số recordId không hợp lệ' };
    }

    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!INVOICE_STATUSES.includes(s)) {
            return { error: 'Trạng thái hóa đơn status không hợp lệ' };
        }
        status = s;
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

    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;

    return { patientId, recordId, status, from, to, q, limit };
};

/**
 * Validate dữ liệu lập hóa đơn mới (POST /api/invoices)
 * Không nhận giá tiền hay tổng tiền từ client; chỉ nhận danh mục ID, số lượng và số tiền giảm giá
 */
export const validateCreateInvoice = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.patientId)) {
        errors.push('Mã bệnh nhân patientId không hợp lệ');
    }

    const hasRecordId =
        body.recordId !== undefined && body.recordId !== null && body.recordId !== '';
    if (hasRecordId && !parsePositiveIntId(body.recordId)) {
        errors.push('Mã hồ sơ khám recordId không hợp lệ');
    }

    if (
        body.autoImportFromRecord !== undefined &&
        typeof body.autoImportFromRecord !== 'boolean'
    ) {
        errors.push('Tham số autoImportFromRecord phải là kiểu boolean');
    }

    if (
        body.skipMedicinePurchase !== undefined &&
        typeof body.skipMedicinePurchase !== 'boolean'
    ) {
        errors.push('Tham số skipMedicinePurchase phải là kiểu boolean');
    }

    if (
        body.skipMedicineReason !== undefined &&
        body.skipMedicineReason !== null &&
        body.skipMedicineReason !== ''
    ) {
        if (typeof body.skipMedicineReason !== 'string' || body.skipMedicineReason.trim().length > 255) {
            errors.push('Lý do bỏ qua mua thuốc (skipMedicineReason) không được vượt quá 255 ký tự');
        }
    }

    if (body.applyBhyt !== undefined && typeof body.applyBhyt !== 'boolean') {
        errors.push('Tham số applyBhyt phải là kiểu boolean');
    }

    if (body.applyBhyt === true && !hasRecordId) {
        errors.push('Áp dụng BHYT bắt buộc phải gắn với mã hồ sơ khám (recordId)');
    }

    if (body.bhytFiveYearExempt !== undefined && typeof body.bhytFiveYearExempt !== 'boolean') {
        errors.push('Tham số bhytFiveYearExempt phải là kiểu boolean');
    }

    // Nếu áp dụng miễn cùng chi trả 5 năm liên tục thì bắt buộc phải có lý do giải trình
    if (body.bhytFiveYearExempt === true) {
        if (typeof body.bhytFiveYearReason !== 'string' || !body.bhytFiveYearReason.trim()) {
            errors.push('Xác nhận miễn cùng chi trả 5 năm liên tục bắt buộc phải nhập lý do (bhytFiveYearReason)');
        } else if (body.bhytFiveYearReason.trim().length > 255) {
            errors.push('Lý do miễn cùng chi trả 5 năm liên tục tối đa 255 ký tự');
        }
    }

    // Cho phép lập hóa đơn từ mảng items truyền tay hoặc tự động gom từ hồ sơ khám (recordId)
    const hasItemsArray = Array.isArray(body.items) && body.items.length > 0;
    const willAutoImport = hasRecordId && (body.autoImportFromRecord === true || !hasItemsArray);

    if (!hasItemsArray && !willAutoImport) {
        errors.push(
            'Hóa đơn phải có ít nhất một dòng dịch vụ/thuốc (items) hoặc truyền recordId để tự động lấy từ hồ sơ khám'
        );
    }

    if (body.items !== undefined) {
        if (!Array.isArray(body.items)) {
            errors.push('Danh sách items phải là một mảng');
        } else {
            body.items.forEach((item, idx) => {
                const row = ensureObject(item);
                const pos = idx + 1;
                if (!INVOICE_ITEM_TYPES.includes(row.itemType)) {
                    errors.push(`Dòng #${pos}: itemType phải là 'service' hoặc 'medicine'`);
                    return;
                }

                if (row.itemType === 'service' && !parsePositiveIntId(row.serviceId)) {
                    errors.push(`Dòng #${pos}: thiếu serviceId hợp lệ cho dịch vụ`);
                }
                if (row.itemType === 'medicine' && !parsePositiveIntId(row.medicineId)) {
                    errors.push(`Dòng #${pos}: thiếu medicineId hợp lệ cho thuốc`);
                }

                const qty = row.quantity === undefined ? 1 : Number(row.quantity);
                if (!Number.isInteger(qty) || qty < 1 || qty > 100000) {
                    errors.push(`Dòng #${pos}: số lượng quantity phải là số nguyên dương`);
                }
            });
        }
    }

    if (body.discount !== undefined && body.discount !== null && body.discount !== '') {
        const disc = Number(body.discount);
        if (!Number.isFinite(disc) || disc < 0) {
            errors.push('Số tiền giảm giá discount phải là số không âm');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu ghi nhận thanh toán cho hóa đơn (POST /api/invoices/:id/payments)
 */
export const validateCreatePayment = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!PAYMENT_METHODS.includes(body.method)) {
        errors.push("Phương thức thanh toán method phải là 'cash' hoặc 'bank_transfer'");
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        errors.push('Số tiền thanh toán amount phải lớn hơn 0');
    }

    if (
        body.referenceNo !== undefined &&
        body.referenceNo !== null &&
        body.referenceNo !== ''
    ) {
        if (typeof body.referenceNo !== 'string' || body.referenceNo.trim().length > 80) {
            errors.push('Mã giao dịch referenceNo không được vượt quá 80 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu điều chỉnh / hủy / hoàn tiền hóa đơn (POST /api/invoices/:id/adjustments)
 */
export const validateCreateAdjustment = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!ADJUSTMENT_TYPES.includes(body.adjType)) {
        errors.push("Loại điều chỉnh adjType phải thuộc: 'cancel', 'refund', 'discount', 'correction'");
    }

    if (typeof body.reason !== 'string' || !body.reason.trim()) {
        errors.push('Bắt buộc phải nhập lý do điều chỉnh hóa đơn (reason)');
    } else if (body.reason.trim().length > 255) {
        errors.push('Lý do điều chỉnh không được vượt quá 255 ký tự');
    }

    // Riêng loại điều chỉnh 'discount' bắt buộc truyền amount > 0
    const hasAmount = body.amount !== undefined && body.amount !== null && body.amount !== '';
    if (body.adjType === 'discount') {
        const amt = Number(body.amount);
        if (!Number.isFinite(amt) || amt <= 0) {
            errors.push('Điều chỉnh giảm giá (discount) bắt buộc có amount > 0');
        }
    } else if (hasAmount) {
        const amt = Number(body.amount);
        if (!Number.isFinite(amt) || amt < 0) {
            errors.push('Số tiền điều chỉnh amount phải là số không âm');
        }
    }

    return errors;
};
