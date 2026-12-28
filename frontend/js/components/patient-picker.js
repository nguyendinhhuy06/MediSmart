/**
 * MediSmart - PatientPicker Component (ES Module)
 * Tìm bệnh nhân theo mã (BN-xxx), SĐT hoặc họ tên; hiển thị cảnh báo dị ứng ngay khi chọn
 */

import { api } from '../api.js';
import { debounce, escapeHtml } from '../utils/helpers.js';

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

export class PatientPicker {
    constructor({ container, id = `patientPicker_${Date.now()}`, label = 'Tìm bệnh nhân (Mã / SĐT / Tên)', onSelect = null } = {}) {
        this.container = typeof container === 'string' ? document.querySelector(container) : container;
        this.id = id;
        this.label = label;
        this.onSelect = onSelect;
        this.patients = [];
        if (this.container) this.init();
    }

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
