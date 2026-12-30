/**
 * Đảm bảo dữ liệu đầu vào là một plain object hợp lệ, tránh lỗi khi body null/array
 * @param {*} data - Dữ liệu thô từ request body
 * @returns {Object}
 */
const ensureObject = (data) => (
    data && typeof data === 'object' && !Array.isArray(data) ? data : {}
);

/**
 * Validate dữ liệu tạo chuyên khoa mới (POST /api/specialties)
 * @param {Object} [data={}] - Payload tạo chuyên khoa
 * @returns {string[]} Danh sách thông báo lỗi (rỗng nếu hợp lệ)
 */
export const validateCreateSpecialty = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    if (typeof body.name !== 'string' || !body.name.trim()) {
        errors.push('Tên chuyên khoa không được để trống');
    } else if (body.name.trim().length > 100) {
        errors.push('Tên chuyên khoa không được vượt quá 100 ký tự');
    }

    if (body.description !== undefined && body.description !== null && body.description !== '') {
        if (typeof body.description !== 'string' || body.description.trim().length > 255) {
            errors.push('Mô tả chuyên khoa không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    return errors;
};

/**
 * Validate dữ liệu cập nhật chuyên khoa (PATCH /api/specialties/:id)
 * Yêu cầu có ít nhất một trường hợp lệ (name, description hoặc isActive)
 * @param {Object} [data={}] - Payload cập nhật chuyên khoa
 * @returns {string[]} Danh sách thông báo lỗi (rỗng nếu hợp lệ)
 */
export const validateUpdateSpecialty = (data = {}) => {
    const body = ensureObject(data);
    const errors = [];

    const hasName = body.name !== undefined;
    const hasDescription = body.description !== undefined;
    const hasIsActive = body.isActive !== undefined;

    if (!hasName && !hasDescription && !hasIsActive) {
        errors.push('Không có thông tin hợp lệ nào để cập nhật');
        return errors;
    }

    if (hasName) {
        if (typeof body.name !== 'string' || !body.name.trim()) {
            errors.push('Tên chuyên khoa không được để trống');
        } else if (body.name.trim().length > 100) {
            errors.push('Tên chuyên khoa không được vượt quá 100 ký tự');
        }
    }

    if (hasDescription && body.description !== null && body.description !== '') {
        if (typeof body.description !== 'string' || body.description.trim().length > 255) {
            errors.push('Mô tả chuyên khoa không hợp lệ (tối đa 255 ký tự)');
        }
    }

    if (hasIsActive && typeof body.isActive !== 'boolean') {
        errors.push('Trạng thái isActive phải là kiểu boolean (true/false)');
    }

    return errors;
};
