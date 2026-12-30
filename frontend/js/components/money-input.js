/**
 * MediSmart - MoneyInput Component (ES Module)
 * Ô nhập số tiền VND, chặn số âm, định dạng hiển thị rõ ràng
 */

import { escapeHtml, formatCurrency } from '../utils/helpers.js';

/**
 * Phân tích và kiểm tra hợp lệ chuỗi giá trị tiền VND từ ô nhập liệu.
 * Chấp nhận dấu phân tách nghìn (`.`, `,`, khoảng trắng) và ký hiệu `₫`/`đ`, chặn số âm.
 * @param {string|number|null|undefined} raw - Giá trị thô người dùng nhập.
 * @returns {{valid: boolean, value: number, error: string}} Kết quả kiểm tra và giá trị số nguyên không âm.
 */
export function parseVndValue(raw) {
    if (raw === null || raw === undefined) return { valid: false, value: 0, error: 'Vui lòng nhập số tiền.' };
    const str = String(raw).trim();
    if (!str) return { valid: false, value: 0, error: 'Vui lòng nhập số tiền.' };
    if (str.startsWith('-')) return { valid: false, value: 0, error: 'Số tiền không được âm.' };
    const digitsOnly = str.replace(/[.,\s₫đ]/g, '');
    if (!/^\d+$/.test(digitsOnly)) {
        return { valid: false, value: 0, error: 'Số tiền phải là số nguyên không âm.' };
    }
    const num = Number(digitsOnly);
    if (!Number.isFinite(num) || num < 0) {
        return { valid: false, value: 0, error: 'Số tiền không hợp lệ.' };
    }
    return { valid: true, value: num, error: '' };
}

/**
 * Component ô nhập số tiền VND có kiểm tra số âm, hiển thị xem trước định dạng tiền tệ
 * và thông báo lỗi trực tiếp ngay dưới ô nhập.
 */
export class MoneyInput {
    /**
     * Khởi tạo component MoneyInput và render ngay nếu tìm thấy container.
     * @param {Object} [options={}] - Cấu hình component.
     * @param {HTMLElement|string} options.container - Phần tử chứa hoặc CSS selector.
     * @param {string} [options.id] - ID của thẻ input.
     * @param {string} [options.label='Số tiền (VND)'] - Nhãn hiển thị.
     * @param {string|number} [options.value=''] - Giá trị khởi tạo.
     * @param {boolean} [options.required=false] - Đánh dấu trường bắt buộc.
     * @param {Function|null} [options.onChange=null] - Callback gọi mỗi khi giá trị thay đổi.
     */
    constructor({ container, id = `money_${Date.now()}`, label = 'Số tiền (VND)', value = '', required = false, onChange = null } = {}) {
        this.container = typeof container === 'string' ? document.querySelector(container) : container;
        this.id = id;
        this.label = label;
        this.value = value;
        this.required = required;
        this.onChange = onChange;
        if (this.container) this.render();
    }

    /**
     * Render HTML của ô nhập tiền tệ VND và gắn sự kiện `input` để kiểm tra & cập nhật preview.
     */
    render() {
        this.container.innerHTML = `
            <div class="form-group money-input-wrap">
                <label for="${escapeHtml(this.id)}" class="form-label">
                    ${escapeHtml(this.label)}${this.required ? ' <span class="required">*</span>' : ''}
                </label>
                <div class="money-input-box">
                    <input type="text" inputmode="numeric" id="${escapeHtml(this.id)}" class="form-input" value="${escapeHtml(String(this.value ?? ''))}" placeholder="0">
                    <span class="money-input-unit">₫</span>
                </div>
                <div class="money-input-preview" id="${escapeHtml(this.id)}_preview">${this.value !== '' ? escapeHtml(formatCurrency(Number(this.value) || 0)) : ''}</div>
                <span class="form-error" id="${escapeHtml(this.id)}_err" role="alert"></span>
            </div>
        `;
        const input = document.getElementById(this.id);
        const errEl = document.getElementById(`${this.id}_err`);
        const previewEl = document.getElementById(`${this.id}_preview`);

        input?.addEventListener('input', () => {
            const parsed = parseVndValue(input.value);
            if (!input.value.trim()) {
                if (errEl) errEl.textContent = '';
                if (previewEl) previewEl.textContent = '';
                this.onChange?.({ valid: !this.required, value: 0 });
                return;
            }
            if (!parsed.valid) {
                if (errEl) errEl.textContent = parsed.error;
                if (previewEl) previewEl.textContent = '';
                this.onChange?.({ valid: false, value: 0, error: parsed.error });
                return;
            }
            if (errEl) errEl.textContent = '';
            if (previewEl) previewEl.textContent = formatCurrency(parsed.value);
            this.onChange?.({ valid: true, value: parsed.value });
        });
    }

    /**
     * Lấy và phân tích giá trị số tiền hiện tại trong ô nhập.
     * @returns {{valid: boolean, value: number, error: string}} Kết quả parse VND.
     */
    getValue() {
        const input = document.getElementById(this.id);
        return parseVndValue(input ? input.value : this.value);
    }
}

export default { MoneyInput, parseVndValue };
