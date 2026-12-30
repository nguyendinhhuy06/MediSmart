/**
 * MediSmart - FormDrawer Component (ES Module)
 * Ngăn kéo tạo/sửa dùng chung:
 * - Validate theo schema
 * - Hiển thị lỗi theo field từ server (err.field)
 * - Cảnh báo khi đóng mà chưa lưu thay đổi
 */

import { confirmDialog } from './modal.js';
import { escapeHtml } from '../utils/helpers.js';

/**
 * Lớp FormDrawer tạo ngăn kéo (drawer) bên phải chứa biểu mẫu thêm/chỉnh sửa dữ liệu.
 * Hỗ trợ kiểm tra hợp lệ theo schema field, hiển thị lỗi từng trường từ server,
 * theo dõi trạng thái `isDirty` và xác nhận trước khi đóng nếu có thay đổi chưa lưu.
 */
export class FormDrawer {
    /**
     * @param {Object} config
     * @param {string} [config.id]
     * @param {string} config.title
     * @param {string} [config.subtitle]
     * @param {Array<Object>} config.fields
     * @param {Object} [config.initialValues]
     * @param {string} [config.submitText]
     * @param {string} [config.cancelText]
     * @param {Function} config.onSubmit - async (values, drawer) => void
     * @param {Function} [config.onClose]
     */
    constructor(config = {}) {
        this.id = config.id || `formDrawer_${Date.now()}`;
        this.title = config.title || 'Thông tin';
        this.subtitle = config.subtitle || '';
        this.fields = Array.isArray(config.fields) ? config.fields : [];
        this.initialValues = { ...(config.initialValues || {}) };
        this.submitText = config.submitText || 'Lưu thay đổi';
        this.cancelText = config.cancelText || 'Hủy';
        this.onSubmit = config.onSubmit;
        this.onClose = config.onClose;

        this.isDirty = false;
        this.isSubmitting = false;
        this.previousActive = null;
        this.backdropEl = null;
        this.drawerEl = null;
        this.boundKeyDown = this._handleKeyDown.bind(this);
    }

    /**
     * Mở drawer biểu mẫu, lưu phần tử đang focus trước đó, render DOM
     * và khóa cuộn trang nền.
     */
    open() {
        this.previousActive = document.activeElement;
        this._render();
        document.addEventListener('keydown', this.boundKeyDown);
        document.body.style.overflow = 'hidden';

        requestAnimationFrame(() => {
            this.backdropEl?.classList.add('show');
            this.drawerEl?.classList.add('show');
            const firstInput = this.drawerEl?.querySelector('input:not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])');
            firstInput?.focus();
        });
    }

    /**
     * Tạo cấu trúc DOM cho backdrop và khung aside của drawer, sau đó gắn sự kiện.
     */
    _render() {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop admin-drawer-backdrop';

        const drawer = document.createElement('aside');
        drawer.className = 'admin-form-drawer';
        drawer.id = this.id;
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-modal', 'true');
        drawer.setAttribute('aria-labelledby', `${this.id}_title`);

        drawer.innerHTML = `
            <div class="admin-drawer-header">
                <div>
                    <h3 class="admin-drawer-title" id="${escapeHtml(this.id)}_title">${escapeHtml(this.title)}</h3>
                    ${this.subtitle ? `<p class="admin-drawer-subtitle">${escapeHtml(this.subtitle)}</p>` : ''}
                </div>
                <button type="button" class="modal-close" data-drawer-close aria-label="Đóng biểu mẫu">&times;</button>
            </div>
            <form class="admin-drawer-form" novalidate>
                <div class="admin-drawer-body">
                    <div class="admin-drawer-form-error" role="alert" style="display: none;"></div>
                    ${this.fields.map((field) => this._renderField(field)).join('')}
                </div>
                <div class="admin-drawer-footer">
                    <button type="button" class="btn btn-outline" data-drawer-close>${escapeHtml(this.cancelText)}</button>
                    <button type="submit" class="btn btn-primary" data-drawer-submit>${escapeHtml(this.submitText)}</button>
                </div>
            </form>
        `;

        document.body.appendChild(backdrop);
        document.body.appendChild(drawer);
        this.backdropEl = backdrop;
        this.drawerEl = drawer;

        this._bindEvents();
    }

    /**
     * Render HTML cho một trường biểu mẫu dựa vào cấu hình `field.type`
     * (`select`, `textarea`, `checkbox` hoặc `input` thông thường).
     * @param {Object} field - Cấu hình trường dữ liệu.
     * @returns {string} Chuỗi HTML của nhóm trường (`form-group`).
     */
    _renderField(field) {
        const val = this.initialValues[field.name] ?? field.defaultValue ?? '';
        const inputId = `${this.id}_${field.name}`;
        const errId = `${inputId}_err`;
        const requiredMark = field.required ? ' <span style="color: var(--danger);">*</span>' : '';
        const disabledAttr = field.disabled ? 'disabled' : '';
        const readonlyAttr = field.readOnly ? 'readonly' : '';

        let controlHtml = '';
        if (field.type === 'select') {
            const options = (field.options || []).map((opt) => {
                const optVal = typeof opt === 'object' ? opt.value : opt;
                const optLabel = typeof opt === 'object' ? opt.label : opt;
                const selected = String(val) === String(optVal) ? 'selected' : '';
                return `<option value="${escapeHtml(String(optVal))}" ${selected}>${escapeHtml(String(optLabel))}</option>`;
            }).join('');
            controlHtml = `
                <select id="${escapeHtml(inputId)}" name="${escapeHtml(field.name)}" class="form-select" ${disabledAttr} aria-describedby="${escapeHtml(errId)}">
                    ${field.placeholder ? `<option value="">${escapeHtml(field.placeholder)}</option>` : ''}
                    ${options}
                </select>
            `;
        } else if (field.type === 'textarea') {
            controlHtml = `
                <textarea id="${escapeHtml(inputId)}" name="${escapeHtml(field.name)}" class="form-textarea" rows="${Number(field.rows || 3)}" placeholder="${escapeHtml(field.placeholder || '')}" ${disabledAttr} ${readonlyAttr} aria-describedby="${escapeHtml(errId)}">${escapeHtml(String(val))}</textarea>
            `;
        } else if (field.type === 'checkbox') {
            const checked = Boolean(val) ? 'checked' : '';
            return `
                <div class="form-group" data-field-group="${escapeHtml(field.name)}">
                    <label class="admin-checkbox-label" for="${escapeHtml(inputId)}">
                        <input type="checkbox" id="${escapeHtml(inputId)}" name="${escapeHtml(field.name)}" ${checked} ${disabledAttr}>
                        <span>${escapeHtml(field.label)}${requiredMark}</span>
                    </label>
                    ${field.hint ? `<div class="form-hint">${escapeHtml(field.hint)}</div>` : ''}
                    <div id="${escapeHtml(errId)}" class="form-error" data-field-error="${escapeHtml(field.name)}" role="alert"></div>
                </div>
            `;
        } else {
            const inputType = field.type || 'text';
            const inputMode = field.inputMode ? `inputmode="${escapeHtml(field.inputMode)}"` : '';
            const minAttr = field.min !== undefined ? `min="${field.min}"` : '';
            const maxAttr = field.max !== undefined ? `max="${field.max}"` : '';
            const stepAttr = field.step !== undefined ? `step="${field.step}"` : '';
            controlHtml = `
                <input
                    type="${escapeHtml(inputType)}"
                    id="${escapeHtml(inputId)}"
                    name="${escapeHtml(field.name)}"
                    class="form-input"
                    value="${escapeHtml(String(val))}"
                    placeholder="${escapeHtml(field.placeholder || '')}"
                    ${inputMode} ${minAttr} ${maxAttr} ${stepAttr} ${disabledAttr} ${readonlyAttr}
                    aria-describedby="${escapeHtml(errId)}"
                >
            `;
        }

        return `
            <div class="form-group" data-field-group="${escapeHtml(field.name)}">
                <label class="form-label" for="${escapeHtml(inputId)}">${escapeHtml(field.label)}${requiredMark}</label>
                ${controlHtml}
                ${field.hint ? `<div class="form-hint">${escapeHtml(field.hint)}</div>` : ''}
                <div id="${escapeHtml(errId)}" class="form-error" data-field-error="${escapeHtml(field.name)}" role="alert"></div>
            </div>
        `;
    }

    /**
     * Gắn các trình lắng nghe sự kiện đóng drawer, theo dõi thay đổi dữ liệu (`isDirty`)
     * và xử lý submit form bất đồng bộ.
     */
    _bindEvents() {
        const form = this.drawerEl.querySelector('.admin-drawer-form');
        this.drawerEl.querySelectorAll('[data-drawer-close]').forEach((btn) => {
            btn.addEventListener('click', () => this.requestClose());
        });
        this.backdropEl.addEventListener('click', () => this.requestClose());

        form.addEventListener('input', (e) => {
            this.isDirty = true;
            const fieldName = e.target?.name;
            if (fieldName) {
                this.clearFieldError(fieldName);
            }
        });

        form.addEventListener('change', (e) => {
            this.isDirty = true;
            const fieldName = e.target?.name;
            if (fieldName) {
                this.clearFieldError(fieldName);
            }
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (this.isSubmitting) return;

            // Validate toàn bộ trước khi gọi callback onSubmit
            const values = this.getValues();
            const errors = this.validate(values);
            if (Object.keys(errors).length > 0) {
                this.setFieldErrors(errors);
                return;
            }

            this.clearAllErrors();
            this._setSubmitting(true);
            try {
                if (typeof this.onSubmit === 'function') {
                    await this.onSubmit(values, this);
                }
                this.isDirty = false;
                this.close(true);
            } catch (err) {
                if (err?.field) {
                    this.setFieldErrors({ [err.field]: err.message || 'Giá trị không hợp lệ.' });
                } else {
                    this.setFormError(err?.message || 'Không thể lưu dữ liệu. Vui lòng thử lại.');
                }
            } finally {
                this._setSubmitting(false);
            }
        });
    }

    /**
     * Thu thập và chuẩn hóa giá trị hiện tại của tất cả các trường trong form.
     * @returns {Object} Đối tượng chứa cặp `field.name: value`.
     */
    getValues() {
        const form = this.drawerEl.querySelector('.admin-drawer-form');
        const values = {};
        for (const field of this.fields) {
            const el = form.elements.namedItem(field.name);
            if (!el) continue;
            if (field.type === 'checkbox') {
                values[field.name] = Boolean(el.checked);
            } else if (field.type === 'number') {
                values[field.name] = el.value === '' ? '' : Number(el.value);
            } else {
                values[field.name] = String(el.value || '').trim();
            }
        }
        return values;
    }

    /**
     * Kiểm tra hợp lệ dữ liệu theo rule khai báo trên từng field
     * (`required`, `minLength`, `maxLength`, `min`/`max` cho number, `pattern` và hàm `validate` tùy chỉnh).
     * @param {Object} values - Giá trị hiện tại của form.
     * @returns {Record<string, string>} Map tên trường và thông báo lỗi (rỗng nếu hợp lệ).
     */
    validate(values) {
        const errors = {};
        for (const field of this.fields) {
            const val = values[field.name];
            if (field.required) {
                const empty = field.type === 'checkbox' ? !val : (val === '' || val === null || val === undefined);
                if (empty) {
                    errors[field.name] = `${field.label} là bắt buộc.`;
                    continue;
                }
            }
            if (val !== '' && val !== null && val !== undefined) {
                if (field.minLength && String(val).length < field.minLength) {
                    errors[field.name] = `${field.label} cần tối thiểu ${field.minLength} ký tự.`;
                    continue;
                }
                if (field.maxLength && String(val).length > field.maxLength) {
                    errors[field.name] = `${field.label} không quá ${field.maxLength} ký tự.`;
                    continue;
                }
                if (field.type === 'number') {
                    const num = Number(val);
                    if (Number.isNaN(num)) {
                        errors[field.name] = `${field.label} phải là số hợp lệ.`;
                        continue;
                    }
                    if (field.min !== undefined && num < field.min) {
                        errors[field.name] = `${field.label} tối thiểu là ${field.min}.`;
                        continue;
                    }
                    if (field.max !== undefined && num > field.max) {
                        errors[field.name] = `${field.label} tối đa là ${field.max}.`;
                        continue;
                    }
                }
                if (field.pattern && !field.pattern.test(String(val))) {
                    errors[field.name] = field.patternMessage || `${field.label} không đúng định dạng.`;
                    continue;
                }
            }
            if (typeof field.validate === 'function') {
                const customErr = field.validate(val, values);
                if (customErr) {
                    errors[field.name] = customErr;
                }
            }
        }
        return errors;
    }

    /**
     * Hiển thị lỗi kiểm tra hợp lệ lên từng trường tương ứng và focus vào trường lỗi đầu tiên.
     * @param {Record<string, string>} [errors={}] - Map tên trường và thông báo lỗi.
     */
    setFieldErrors(errors = {}) {
        this.clearAllErrors();
        let firstInvalid = null;
        for (const [name, msg] of Object.entries(errors)) {
            const errEl = this.drawerEl.querySelector(`[data-field-error="${CSS.escape(name)}"]`);
            const inputEl = this.drawerEl.querySelector(`[name="${CSS.escape(name)}"]`);
            if (errEl) errEl.textContent = msg;
            if (inputEl) {
                inputEl.classList.add('is-invalid');
                if (!firstInvalid) firstInvalid = inputEl;
            }
        }
        firstInvalid?.focus();
    }

    /**
     * Xóa trạng thái lỗi và thông báo lỗi của một trường cụ thể.
     * @param {string} name - Tên thuộc tính `name` của trường.
     */
    clearFieldError(name) {
        const errEl = this.drawerEl?.querySelector(`[data-field-error="${CSS.escape(name)}"]`);
        const inputEl = this.drawerEl?.querySelector(`[name="${CSS.escape(name)}"]`);
        if (errEl) errEl.textContent = '';
        if (inputEl) inputEl.classList.remove('is-invalid');
    }

    /**
     * Hiển thị hoặc ẩn thông báo lỗi chung ở đầu phần thân form.
     * @param {string} message - Nội dung lỗi tổng quát (chuỗi rỗng để ẩn).
     */
    setFormError(message) {
        const box = this.drawerEl?.querySelector('.admin-drawer-form-error');
        if (!box) return;
        box.textContent = message;
        box.style.display = message ? 'block' : 'none';
    }

    /**
     * Xóa toàn bộ thông báo lỗi chung và lỗi của tất cả các trường trong drawer.
     */
    clearAllErrors() {
        this.setFormError('');
        this.drawerEl?.querySelectorAll('[data-field-error]').forEach((el) => { el.textContent = ''; });
        this.drawerEl?.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    }

    /**
     * Cập nhật trạng thái đang gửi biểu mẫu (vô hiệu hóa nút submit và đổi nhãn).
     * @param {boolean} submitting - Cờ đang xử lý submit.
     */
    _setSubmitting(submitting) {
        this.isSubmitting = submitting;
        const submitBtn = this.drawerEl?.querySelector('[data-drawer-submit]');
        if (!submitBtn) return;
        submitBtn.disabled = submitting;
        submitBtn.textContent = submitting ? 'Đang lưu...' : this.submitText;
    }

    /**
     * Đóng drawer khi nhấn phím Escape (tránh xung đột nếu có modal xác nhận đang mở).
     * @param {KeyboardEvent} e - Sự kiện bàn phím.
     */
    _handleKeyDown(e) {
        if (e.key === 'Escape') {
            if (document.querySelector('.modal.show, .modal--confirm.show')) return;
            e.preventDefault();
            this.requestClose();
        }
    }

    /**
     * Yêu cầu đóng drawer: nếu người dùng đã chỉnh sửa dữ liệu (`isDirty`),
     * bật hộp thoại xác nhận trước khi hủy bỏ thay đổi.
     * @returns {Promise<void>}
     */
    async requestClose() {
        if (this.isSubmitting) return;
        if (this.isDirty) {
            const confirmed = await confirmDialog({
                title: 'Bạn có thay đổi chưa lưu',
                message: 'Nếu đóng biểu mẫu lúc này, các thông tin vừa nhập sẽ bị mất. Bạn có muốn đóng không?',
                confirmText: 'Đóng không lưu',
                cancelText: 'Tiếp tục chỉnh sửa',
                type: 'warning'
            });
            if (!confirmed) return;
        }
        this.close(false);
    }

    /**
     * Gỡ DOM drawer khỏi trang, khôi phục cuộn trang và trả focus về phần tử cũ.
     * @param {boolean} [saved=false] - Cho biết drawer đóng sau khi lưu thành công hay hủy.
     */
    close(saved = false) {
        document.removeEventListener('keydown', this.boundKeyDown);
        document.body.style.overflow = '';
        this.backdropEl?.remove();
        this.drawerEl?.remove();
        this.backdropEl = null;
        this.drawerEl = null;
        if (this.previousActive && typeof this.previousActive.focus === 'function') {
            this.previousActive.focus();
        }
        if (typeof this.onClose === 'function') {
            this.onClose(saved);
        }
    }
}

/**
 * Hàm tiện ích khởi tạo và mở nhanh một `FormDrawer`.
 * @param {Object} config - Cấu hình truyền vào `FormDrawer`.
 * @returns {FormDrawer} Thể hiện drawer vừa mở.
 */
export function openFormDrawer(config) {
    const drawer = new FormDrawer(config);
    drawer.open();
    return drawer;
}

export default FormDrawer;
