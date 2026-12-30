/**
 * MediSmart - PatientPicker Component (ES Module)
 * Tìm bệnh nhân theo mã (BN-xxx), SĐT hoặc họ tên; hiển thị cảnh báo dị ứng ngay khi chọn
 */

import { api } from '../api.js';
import { debounce, escapeHtml } from '../utils/helpers.js';

/**
 * Lọc danh sách bệnh nhân theo mã bệnh nhân, họ tên hoặc số điện thoại.
 * Nếu từ khóa rỗng, trả về tối đa 8 bệnh nhân đầu tiên; ngược lại trả tối đa 10 kết quả khớp.
 * @param {Array<Object>} [patients=[]] - Danh sách bệnh nhân nguồn.
 * @param {string} [query=''] - Từ khóa tìm kiếm.
 * @returns {Array<Object>} Danh sách bệnh nhân phù hợp.
 */
export function filterPatientsList(patients = [], query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return patients.slice(0, 8);
    return patients.filter((p) => {
        const code = String(p.patientCode || p.code || '').toLowerCase();
        const name = String(p.fullName || p.name || '').toLowerCase();
        const phone = String(p.phone || '').toLowerCase();
        return code.includes(q) || name.includes(q) || phone.includes(q);
    }).slice(0, 10);
}

/**
 * Component tìm kiếm và chọn nhanh bệnh nhân theo mã BN, số điện thoại hoặc họ tên.
 * Hiển thị badge "Có dị ứng" ngay trên kết quả tìm kiếm nếu bệnh nhân có tiền sử dị ứng.
 */
export class PatientPicker {
    /**
     * Khởi tạo PatientPicker và bắt đầu tải danh sách bệnh nhân nếu có container.
     * @param {Object} [options={}] - Cấu hình component.
     * @param {HTMLElement|string} options.container - Phần tử chứa hoặc CSS selector.
     * @param {string} [options.id] - Tiền tố ID dùng cho các phần tử DOM nội bộ.
     * @param {string} [options.label='Tìm bệnh nhân (Mã / SĐT / Tên)'] - Nhãn ô tìm kiếm.
     * @param {Function|null} [options.onSelect=null] - Callback `(patient) => void` khi chọn một bệnh nhân.
     */
    constructor({ container, id = `patientPicker_${Date.now()}`, label = 'Tìm bệnh nhân (Mã / SĐT / Tên)', onSelect = null } = {}) {
        this.container = typeof container === 'string' ? document.querySelector(container) : container;
        this.id = id;
        this.label = label;
        this.onSelect = onSelect;
        this.patients = [];
        if (this.container) this.init();
    }

    /**
     * Render khung tìm kiếm, gọi API `/patients` lấy danh sách bệnh nhân và hiển thị kết quả ban đầu.
     * @returns {Promise<void>}
     */
    async init() {
        this.renderShell();
        try {
            const res = await api.get('/patients');
            this.patients = res?.data || [];
        } catch (e) {
            this.patients = [];
        }
        this.renderResults('');
    }

    /**
     * Render cấu trúc DOM của ô tìm kiếm bệnh nhân và gắn sự kiện input có debounce 200ms.
     */
    renderShell() {
        this.container.innerHTML = `
            <div class="patient-picker">
                <label for="${escapeHtml(this.id)}_input" class="form-label">${escapeHtml(this.label)}</label>
                <input type="search" id="${escapeHtml(this.id)}_input" class="form-input" placeholder="Nhập mã BN, số điện thoại hoặc tên...">
                <div class="patient-picker__results" id="${escapeHtml(this.id)}_results" role="listbox" aria-label="Kết quả tìm bệnh nhân"></div>
            </div>
        `;
        const input = document.getElementById(`${this.id}_input`);
        const debounced = debounce((val) => this.renderResults(val), 200);
        input?.addEventListener('input', (e) => debounced(e.target.value));
    }

    /**
     * Render danh sách kết quả bệnh nhân khớp với từ khóa tìm kiếm và gắn sự kiện chọn từng mục.
     * @param {string} query - Từ khóa tìm kiếm hiện tại.
     */
    renderResults(query) {
        const listEl = document.getElementById(`${this.id}_results`);
        if (!listEl) return;
        const matches = filterPatientsList(this.patients, query);
        if (!matches.length) {
            listEl.innerHTML = `<div class="patient-picker__empty">Không tìm thấy bệnh nhân phù hợp.</div>`;
            return;
        }
        listEl.innerHTML = matches.map((p) => {
            const hasAllergy = Number(p.allergyCount || 0) > 0 || (Array.isArray(p.allergies) && p.allergies.length > 0);
            const code = p.patientCode || p.code || `BN-${p.id}`;
            return `
                <button type="button" class="patient-picker__item" role="option" data-patient-id="${escapeHtml(String(p.id))}">
                    <div>
                        <strong>${escapeHtml(p.fullName || p.name)}</strong>
                        <span style="font-size: 12px; color: var(--text-secondary);">(${escapeHtml(code)} • ${escapeHtml(p.phone || '—')})</span>
                    </div>
                    ${hasAllergy ? `<span class="badge badge-danger">Có dị ứng</span>` : ''}
                </button>
            `;
        }).join('');

        listEl.querySelectorAll('[data-patient-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const pid = btn.dataset.patientId;
                const found = this.patients.find((x) => String(x.id) === String(pid));
                if (found) this.onSelect?.(found);
            });
        });
    }
}

export default { PatientPicker, filterPatientsList };
