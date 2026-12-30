import {
    ensureObject,
    parsePositiveIntId,
    isRealCalendarDate
} from '../../shared/commonValidators.js';

// Tập giá trị hợp lệ của trạng thái hồ sơ khám và trạng thái cập nhật chỉ định cận lâm sàng
export const RECORD_STATUSES = ['draft', 'confirmed'];
export const LAB_ORDER_UPDATE_STATUSES = ['done', 'cancelled'];

/**
 * Validate tham số tra cứu mã ICD-10 (GET /api/icd10)
 */
export const validateSearchIcd10Query = (query = {}) => {
    const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim() : null;
    let limit = 30;
    if (query.limit !== undefined && query.limit !== '') {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
            return { error: 'Tham số limit phải là số nguyên từ 1 đến 100' };
        }
        limit = parsed;
    }
    return { q, limit };
};

/**
 * Validate tham số lọc danh sách hồ sơ khám bệnh (GET /api/medical-records)
 */
export const validateListRecordsQuery = (query = {}) => {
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

    let appointmentId = null;
    if (query.appointmentId !== undefined && query.appointmentId !== '') {
        appointmentId = parsePositiveIntId(query.appointmentId);
        if (!appointmentId) return { error: 'Tham số appointmentId không hợp lệ' };
    }

    let status = null;
    if (query.status !== undefined && query.status !== '') {
        const s = String(query.status).trim();
        if (!RECORD_STATUSES.includes(s)) {
            return { error: "Trạng thái hồ sơ status phải là 'draft' hoặc 'confirmed'" };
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

    return { patientId, doctorId, appointmentId, status, from, to, q, limit };
};

/**
 * Kiểm tra các trường chuyên môn dùng chung khi tạo hoặc cập nhật hồ sơ khám
 */
const validateClinicalFields = (body, errors) => {
    // Kiểm tra độ dài giới hạn các trường văn bản lâm sàng và định dạng object của sinh hiệu
    if (
        body.chiefComplaint !== undefined &&
        body.chiefComplaint !== null &&
        body.chiefComplaint !== ''
    ) {
        if (typeof body.chiefComplaint !== 'string' || body.chiefComplaint.trim().length > 500) {
            errors.push('Lý do khám (chiefComplaint) không được vượt quá 500 ký tự');
        }
    }

    if (body.symptoms !== undefined && body.symptoms !== null && body.symptoms !== '') {
        if (typeof body.symptoms !== 'string' || body.symptoms.trim().length > 5000) {
            errors.push('Triệu chứng (symptoms) không hợp lệ');
        }
    }

    const vitals = body.vitals ?? body.vitalsJson;
    if (vitals !== undefined && vitals !== null) {
        if (typeof vitals !== 'object' || Array.isArray(vitals)) {
            errors.push('Chỉ số sinh hiệu (vitals) phải là đối tượng JSON');
        }
    }

    if (body.conclusion !== undefined && body.conclusion !== null && body.conclusion !== '') {
        if (typeof body.conclusion !== 'string' || body.conclusion.trim().length > 5000) {
            errors.push('Kết luận (conclusion) không hợp lệ');
        }
    }

    if (body.plan !== undefined && body.plan !== null && body.plan !== '') {
        if (typeof body.plan !== 'string' || body.plan.trim().length > 5000) {
            errors.push('Hướng xử trí / dặn dò (plan) không hợp lệ');
        }
    }

    if (
        body.followUpDate !== undefined &&
        body.followUpDate !== null &&
        body.followUpDate !== ''
    ) {
        if (!isRealCalendarDate(body.followUpDate)) {
            errors.push('Ngày hẹn tái khám (followUpDate) phải hợp lệ YYYY-MM-DD');
        }
    }
};

/**
 * Validate dữ liệu tạo mới hồ sơ khám bệnh (POST /api/medical-records)
 */
export const validateCreateRecord = (rawBody = {}, currentUser = null) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!parsePositiveIntId(body.patientId)) {
        errors.push('Mã bệnh nhân patientId không hợp lệ');
    }

    if (currentUser?.role === 'admin') {
        if (!parsePositiveIntId(body.doctorId)) {
            errors.push('Admin tạo hồ sơ khám cần truyền mã bác sĩ doctorId hợp lệ');
        }
    } else if (
        body.doctorId !== undefined &&
        body.doctorId !== null &&
        body.doctorId !== '' &&
        !parsePositiveIntId(body.doctorId)
    ) {
        errors.push('Mã bác sĩ doctorId không hợp lệ');
    }

    if (
        body.appointmentId !== undefined &&
        body.appointmentId !== null &&
        body.appointmentId !== '' &&
        !parsePositiveIntId(body.appointmentId)
    ) {
        errors.push('Mã lịch hẹn appointmentId không hợp lệ');
    }

    validateClinicalFields(body, errors);

    if (body.diagnoses !== undefined) {
        if (!Array.isArray(body.diagnoses)) {
            errors.push('Danh sách chẩn đoán diagnoses phải là mảng');
        } else {
            body.diagnoses.forEach((d, idx) => {
                const row = ensureObject(d);
                if (typeof row.icd10Code !== 'string' || !row.icd10Code.trim()) {
                    errors.push(`Chẩn đoán #${idx + 1}: thiếu mã icd10Code`);
                } else if (row.icd10Code.trim().length > 10) {
                    errors.push(`Chẩn đoán #${idx + 1}: mã icd10Code tối đa 10 ký tự`);
                }
                if (row.note !== undefined && row.note !== null && row.note !== '') {
                    if (typeof row.note !== 'string' || row.note.trim().length > 255) {
                        errors.push(`Chẩn đoán #${idx + 1}: ghi chú tối đa 255 ký tự`);
                    }
                }
            });
        }
    }

    if (body.labOrders !== undefined) {
        if (!Array.isArray(body.labOrders)) {
            errors.push('Danh sách chỉ định cận lâm sàng labOrders phải là mảng');
        } else {
            body.labOrders.forEach((item, idx) => {
                const serviceId =
                    typeof item === 'object' && item !== null ? item.serviceId : item;
                if (!parsePositiveIntId(serviceId)) {
                    errors.push(`Chỉ định cận lâm sàng #${idx + 1}: serviceId không hợp lệ`);
                }
            });
        }
    }

    return errors;
};

/**
 * Validate dữ liệu cập nhật hồ sơ khám bệnh (PATCH /api/medical-records/:id)
 */
export const validateUpdateRecord = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    // Đảm bảo request PATCH phải truyền ít nhất một trường dữ liệu hợp lệ
    const hasAnyField = [
        'chiefComplaint',
        'symptoms',
        'vitals',
        'vitalsJson',
        'conclusion',
        'plan',
        'followUpDate'
    ].some((k) => body[k] !== undefined);

    if (!hasAnyField) {
        errors.push('Vui lòng truyền ít nhất một thông tin cần cập nhật cho hồ sơ khám');
        return errors;
    }

    validateClinicalFields(body, errors);

    const rawReason = body.revisionReason ?? body.reason;
    if (rawReason !== undefined && rawReason !== null && rawReason !== '') {
        if (typeof rawReason !== 'string' || rawReason.trim().length > 255) {
            errors.push('Lý do chỉnh sửa hồ sơ tối đa 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu thêm chẩn đoán ICD-10 vào hồ sơ khám (POST /api/medical-records/:id/diagnoses)
 */
export const validateAddDiagnosis = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (typeof body.icd10Code !== 'string' || !body.icd10Code.trim()) {
        errors.push('Vui lòng nhập mã bệnh ICD-10 (icd10Code)');
    } else if (body.icd10Code.trim().length > 10) {
        errors.push('Mã bệnh ICD-10 không được vượt quá 10 ký tự');
    }

    if (body.isPrimary !== undefined && typeof body.isPrimary !== 'boolean') {
        errors.push('Trường isPrimary phải là kiểu boolean');
    }

    if (body.note !== undefined && body.note !== null && body.note !== '') {
        if (typeof body.note !== 'string' || body.note.trim().length > 255) {
            errors.push('Ghi chú chẩn đoán không được vượt quá 255 ký tự');
        }
    }

    const rawReason = body.revisionReason ?? body.reason;
    if (rawReason !== undefined && rawReason !== null && rawReason !== '') {
        if (typeof rawReason !== 'string' || rawReason.trim().length > 255) {
            errors.push('Lý do bổ sung chẩn đoán không được vượt quá 255 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu tạo chỉ định cận lâm sàng (POST /api/medical-records/:id/lab-orders)
 */
export const validateCreateLabOrder = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    if (!parsePositiveIntId(body.serviceId)) {
        return ['Mã dịch vụ cận lâm sàng serviceId không hợp lệ'];
    }
    return [];
};

/**
 * Validate dữ liệu trả kết quả / hủy chỉ định cận lâm sàng (PATCH /api/lab-orders/:id/result)
 */
export const validateUpdateLabOrderResult = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const nextStatus = body.status || 'done';
    if (!LAB_ORDER_UPDATE_STATUSES.includes(nextStatus)) {
        errors.push("Trạng thái cận lâm sàng status phải là 'done' hoặc 'cancelled'");
    }

    if (body.resultText !== undefined && body.resultText !== null && body.resultText !== '') {
        if (typeof body.resultText !== 'string' || body.resultText.trim().length > 10000) {
            errors.push('Nội dung kết quả cận lâm sàng (resultText) không hợp lệ');
        }
    }

    if (body.resultFile !== undefined && body.resultFile !== null && body.resultFile !== '') {
        if (typeof body.resultFile !== 'string' || body.resultFile.trim().length > 255) {
            errors.push('Đường dẫn tệp kết quả (resultFile) không được vượt quá 255 ký tự');
        }
    }

    // Khi đánh dấu hoàn thành (done), bắt buộc có nội dung kết quả text hoặc file đính kèm
    if (nextStatus === 'done') {
        const hasText = typeof body.resultText === 'string' && body.resultText.trim().length > 0;
        const hasFile = typeof body.resultFile === 'string' && body.resultFile.trim().length > 0;
        if (!hasText && !hasFile) {
            errors.push('Khi trả kết quả (done) cần nhập resultText hoặc đính kèm resultFile');
        }
    }

    return errors;
};
