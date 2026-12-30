import { ensureObject } from '../../shared/commonValidators.js';

// Nhóm dịch vụ hợp lệ và biểu thức chính quy kiểm tra mã code dịch vụ
export const SERVICE_CATEGORIES = ['consultation', 'lab', 'procedure', 'other'];
const CODE_REGEX = /^[A-Za-z0-9_.-]{2,30}$/;

/**
 * Kiểm tra giá tiền không âm hợp lệ (không nhận boolean/null/rỗng và nằm trong giới hạn DECIMAL(12,2)).
 */
const isValidNonNegativePrice = (val) => {
    if (typeof val === 'boolean' || val === null || val === '') return false;
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 && num <= 9999999999.99;
};

/**
 * Validate dữ liệu tạo mới dịch vụ (POST /api/services)
 */
export const validateCreateService = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (body.code !== undefined && body.code !== null && body.code !== '') {
        if (typeof body.code !== 'string' || !CODE_REGEX.test(body.code.trim())) {
            errors.push('Mã dịch vụ code phải từ 2–30 ký tự (chỉ gồm chữ, số, _ . -)');
        }
    }

    if (typeof body.name !== 'string' || !body.name.trim()) {
        errors.push('Tên dịch vụ không được để trống');
    } else if (body.name.trim().length > 160) {
        errors.push('Tên dịch vụ không được vượt quá 160 ký tự');
    }

    if (body.category !== undefined && !SERVICE_CATEGORIES.includes(body.category)) {
        errors.push('Nhóm dịch vụ category phải thuộc: consultation, lab, procedure, other');
    }

    if (!isValidNonNegativePrice(body.price)) {
        errors.push('Giá dịch vụ price phải là số lớn hơn hoặc bằng 0');
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    if (body.bhytCovered !== undefined && typeof body.bhytCovered !== 'boolean') {
        errors.push('Trường bhytCovered phải là kiểu boolean (true/false)');
    }
    if (body.bhytPrice !== undefined && body.bhytPrice !== null && body.bhytPrice !== '') {
        if (!isValidNonNegativePrice(body.bhytPrice)) {
            errors.push('Giá BHYT (bhytPrice) phải là số lớn hơn hoặc bằng 0');
        }
    }
    if (body.bhytPayRate !== undefined && body.bhytPayRate !== null && body.bhytPayRate !== '') {
        const rate = Number(body.bhytPayRate);
        if (typeof body.bhytPayRate === 'boolean' || !Number.isFinite(rate) || rate <= 0 || rate > 100) {
            errors.push('Tỷ lệ thanh toán BHYT (bhytPayRate) phải trong khoảng (0, 100]');
        }
    }

    return errors;
};

// Danh sách các trường được phép cập nhật qua PATCH /api/services/:id
const ALLOWED_UPDATE_SERVICE_FIELDS = ['code', 'name', 'category', 'price', 'isActive', 'bhytCovered', 'bhytPrice', 'bhytPayRate'];

/**
 * Validate dữ liệu cập nhật dịch vụ (PATCH /api/services/:id)
 */
export const validateUpdateService = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const sent = ALLOWED_UPDATE_SERVICE_FIELDS.filter((f) => body[f] !== undefined);
    if (sent.length === 0) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (body.code !== undefined) {
        if (typeof body.code !== 'string' || !CODE_REGEX.test(body.code.trim())) {
            errors.push('Mã dịch vụ code phải từ 2–30 ký tự (chỉ gồm chữ, số, _ . -)');
        }
    }

    if (body.name !== undefined) {
        if (typeof body.name !== 'string' || !body.name.trim()) {
            errors.push('Tên dịch vụ không được để trống');
        } else if (body.name.trim().length > 160) {
            errors.push('Tên dịch vụ không được vượt quá 160 ký tự');
        }
    }

    if (body.category !== undefined && !SERVICE_CATEGORIES.includes(body.category)) {
        errors.push('Nhóm dịch vụ category phải thuộc: consultation, lab, procedure, other');
    }

    if (body.price !== undefined && !isValidNonNegativePrice(body.price)) {
        errors.push('Giá dịch vụ price phải là số lớn hơn hoặc bằng 0');
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    if (body.bhytCovered !== undefined && typeof body.bhytCovered !== 'boolean') {
        errors.push('Trường bhytCovered phải là kiểu boolean (true/false)');
    }
    if (body.bhytPrice !== undefined && body.bhytPrice !== null && body.bhytPrice !== '') {
        if (!isValidNonNegativePrice(body.bhytPrice)) {
            errors.push('Giá BHYT (bhytPrice) phải là số lớn hơn hoặc bằng 0');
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
            errors.push('Lý do đổi giá không được vượt quá 255 ký tự');
        }
    }

    return errors;
};
