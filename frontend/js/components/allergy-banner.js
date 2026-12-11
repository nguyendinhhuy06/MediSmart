/**
 * MediSmart - AllergyBanner Component (ES Module)
 * Hiển thị cảnh báo dị ứng & bệnh nền nổi bật cho Bác sĩ / Dược sĩ / Lễ tân
 */

import { escapeHtml } from '../utils/helpers.js';

export function buildAllergyBannerHtml({ allergies = [], chronicDiseases = [], compact = false } = {}) {
    const allergyList = Array.isArray(allergies)
        ? allergies.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean)
        : [];
    const chronicList = Array.isArray(chronicDiseases)
        ? chronicDiseases.map((c) => (typeof c === 'string' ? c : c?.name || '')).filter(Boolean)
        : [];

    if (allergyList.length === 0 && chronicList.length === 0) {
        return `
            <div class="allergy-banner allergy-banner--clear" role="status">
                <strong>Không ghi nhận dị ứng / bệnh nền</strong>
            </div>
        `;
    }

    return `
        <div class="allergy-banner ${allergyList.length > 0 ? 'allergy-banner--danger' : 'allergy-banner--info'} ${compact ? 'is-compact' : ''}" role="alert">
            ${allergyList.length > 0 ? `
                <div class="allergy-banner__row">
                    <span class="badge badge-danger">Cảnh báo dị ứng</span>
                    <strong>${escapeHtml(allergyList.join(', '))}</strong>
                </div>
            ` : ''}
            ${chronicList.length > 0 ? `
                <div class="allergy-banner__row">
                    <span class="badge badge-warning">Bệnh nền</span>
                    <span>${escapeHtml(chronicList.join(', '))}</span>
                </div>
            ` : ''}
        </div>
    `;
}

export function renderAllergyBanner(container, options = {}) {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (!el) return;
    el.innerHTML = buildAllergyBannerHtml(options);
}

export default { buildAllergyBannerHtml, renderAllergyBanner };
