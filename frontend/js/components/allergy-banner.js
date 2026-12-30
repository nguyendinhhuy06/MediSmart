/**
 * MediSmart - AllergyBanner Component (ES Module)
 * Hiển thị cảnh báo dị ứng & bệnh nền nổi bật cho Bác sĩ / Dược sĩ / Lễ tân
 */

import { escapeHtml } from '../utils/helpers.js';

/**
 * Tạo chuỗi HTML hiển thị banner cảnh báo dị ứng và bệnh nền của bệnh nhân.
 * Chuẩn hóa dữ liệu đầu vào (chuỗi hoặc object có thuộc tính `name`) và escape HTML chống XSS.
 * @param {Object} [options={}] - Tùy chọn hiển thị banner.
 * @param {Array<string|{name?: string}>} [options.allergies=[]] - Danh sách dị ứng đã khai báo.
 * @param {Array<string|{name?: string}>} [options.chronicDiseases=[]] - Danh sách bệnh nền.
 * @param {boolean} [options.compact=false] - Bật chế độ hiển thị thu gọn (`is-compact`).
 * @returns {string} Chuỗi HTML của component AllergyBanner.
 */
export function buildAllergyBannerHtml({ allergies = [], chronicDiseases = [], compact = false } = {}) {
    // Chuẩn hóa danh sách dị ứng & bệnh nền về mảng chuỗi hợp lệ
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

/**
 * Render banner cảnh báo dị ứng và bệnh nền vào phần tử container chỉ định.
 * @param {HTMLElement|string} container - Phần tử DOM hoặc CSS selector của vùng chứa.
 * @param {Object} [options={}] - Tham số truyền cho `buildAllergyBannerHtml`.
 */
export function renderAllergyBanner(container, options = {}) {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (!el) return;
    el.innerHTML = buildAllergyBannerHtml(options);
}

export default { buildAllergyBannerHtml, renderAllergyBanner };
