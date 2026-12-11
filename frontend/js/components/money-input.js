/**
 * MediSmart - MoneyInput Component (ES Module)
 * Ô nhập số tiền VND, chặn số âm, định dạng hiển thị rõ ràng
 */

import { escapeHtml, formatCurrency } from '../utils/helpers.js';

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

export class MoneyInput {
    constructor({ container, id = `money_${Date.now()}`, label = 'Số tiền (VND)', value = '', required = false, onChange = null } = {}) {
        this.container = typeof container === 'string' ? document.querySelector(container) : container;
        this.id = id;
        this.label = label;
        this.value = value;
        this.required = required;
        this.onChange = onChange;
        if (this.container) this.render();
    }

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

    getValue() {
        const input = document.getElementById(this.id);
        return parseVndValue(input ? input.value : this.value);
    }
}

export default { MoneyInput, parseVndValue };
