/**
 * MediSmart - Admin Clinic Settings & AI Knowledge Management (ES Module)
 * Nối BE thật: GET/PATCH /api/clinic-settings và GET/POST/PATCH /api/clinic-knowledge.
 */

import { api } from '../api.js';
import { initAdminShell } from './admin-shell.js';
import { confirmDialog } from '../components/modal.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';

const WEEKDAYS = [
    { key: 1, label: 'Thứ 2' },
    { key: 2, label: 'Thứ 3' },
    { key: 3, label: 'Thứ 4' },
    { key: 4, label: 'Thứ 5' },
    { key: 5, label: 'Thứ 6' },
    { key: 6, label: 'Thứ 7' },
    { key: 7, label: 'Chủ nhật' }
];

const state = {
    settings: null,
    knowledgeList: [],
    activeTab: 'general',
    isDirty: false,
    loading: true,
    error: null
};

/** Khởi tạo trang Cấu hình Hệ thống & Tri thức AI cho Admin (kèm cảnh báo khi rời trang có thay đổi chưa lưu). */
export async function initSettingsPage() {
    if (!(await initAdminShell({ activePage: 'settings' }))) return;

    window.addEventListener('beforeunload', (e) => {
        if (state.isDirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    await loadSettings();
}

/** Tải đồng thời cấu hình phòng khám (GET /clinic-settings) và danh sách tri thức AI (GET /clinic-knowledge). */
async function loadSettings() {
    state.loading = true;
    state.error = null;
    renderPage();

    try {
        const [setRes, knowRes] = await Promise.all([
            api.get('/clinic-settings'),
            api.get('/clinic-knowledge?includeInactive=true').catch(() => ({ success: true, data: [] }))
        ]);
        if (!setRes?.success || !setRes.data) {
            throw new Error('Không thể tải cấu hình hệ thống.');
        }
        state.settings = setRes.data;
        state.knowledgeList = Array.isArray(knowRes?.data) ? knowRes.data : [];
        state.isDirty = false;
        state.loading = false;
        renderPage();
    } catch (err) {
        state.loading = false;
        state.error = err?.message || 'Không thể tải cấu hình hệ thống.';
        renderPage();
    }
}

/**
 * Render HTML biểu mẫu cấu hình chung: thông tin phòng khám, giờ làm việc, SOS, slot, BHYT.
 * @param {Object} s - Đối tượng cấu hình phòng khám.
 * @returns {string} Chuỗi HTML biểu mẫu.
 */
function renderGeneralFormHtml(s) {
    const activeDays = Array.isArray(s.workingWeekdays) ? s.workingWeekdays.map(Number) : [1, 2, 3, 4, 5, 6];
    return `
        <form id="clinicSettingsForm" novalidate style="display:flex;flex-direction:column;gap:var(--space-4);max-width:760px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-3);">
                <div class="form-group" style="margin:0;">
                    <label for="setClinicName" class="form-label">Tên phòng khám <span class="required">*</span></label>
                    <input type="text" id="setClinicName" class="form-input" maxlength="120" value="${escapeHtml(s.clinicName || '')}" required>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="setHotline" class="form-label">Số Hotline hiển thị <span class="required">*</span></label>
                    <input type="text" id="setHotline" class="form-input" maxlength="20" value="${escapeHtml(s.hotlineDisplay || '')}" required>
                    <small class="text-muted">Link gọi nhanh: tel:${escapeHtml(s.hotlineTel || '')} • Cấp cứu quốc gia cố định: 115</small>
                </div>
            </div>

            <div class="form-group" style="margin:0;">
                <label for="setAddress" class="form-label">Địa chỉ phòng khám</label>
                <input type="text" id="setAddress" class="form-input" maxlength="255" value="${escapeHtml(s.address || '')}">
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-3);">
                <div class="form-group" style="margin:0;">
                    <label for="setRecHours" class="form-label">Giờ làm việc lễ tân (HH:MM-HH:MM) <span class="required">*</span></label>
                    <input type="text" id="setRecHours" class="form-input" value="${escapeHtml(s.receptionistWorkingHours || '07:30-19:30')}" placeholder="07:30-19:30">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="setSosHours" class="form-label">Giờ trực SOS (HH:MM-HH:MM) <span class="required">*</span></label>
                    <input type="text" id="setSosHours" class="form-input" value="${escapeHtml(s.sosHours || '07:00-21:00')}" placeholder="07:00-21:00">
                </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:var(--space-3);">
                <div class="form-group" style="margin:0;">
                    <label for="setSosMin" class="form-label">Hạn phản hồi SOS (phút)</label>
                    <input type="number" id="setSosMin" class="form-input" min="1" max="60" value="${escapeHtml(String(s.sosResponseMinutes ?? 5))}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="setSlotMin" class="form-label">Thời lượng mỗi slot (phút)</label>
                    <input type="number" id="setSlotMin" class="form-input" min="5" max="120" value="${escapeHtml(String(s.defaultSlotMinutes ?? 20))}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="setMinCancel" class="form-label">Hủy lịch trước tối thiểu (giờ)</label>
                    <input type="number" id="setMinCancel" class="form-input" min="0" max="72" value="${escapeHtml(String(s.minCancelHours ?? 2))}">
                </div>
            </div>

            <div>
                <label class="form-label">Ngày làm việc trong tuần (áp dụng ngay cho đặt lịch &amp; tiếp nhận)</label>
                <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;">
                    ${WEEKDAYS.map(
                        (d) => `
                        <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid var(--border);border-radius:var(--radius-md);cursor:pointer;font-size:13px;">
                            <input type="checkbox" name="workingWeekdays" value="${d.key}" ${activeDays.includes(d.key) ? 'checked' : ''}>
                            <span>${escapeHtml(d.label)}</span>
                        </label>
                    `
                    ).join('')}
                </div>
            </div>

            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-4);background:var(--bg);display:flex;flex-direction:column;gap:var(--space-3);">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                    <div>
                        <strong style="font-size:14px;">Cấu hình Bảo hiểm Y tế (BHYT mô phỏng — Ngoại trú đúng tuyến)</strong>
                        <div class="text-muted" style="font-size:12px;">Áp dụng khi lập hóa đơn cho bệnh nhân có thẻ BHYT đã xác nhận và còn hạn vào ngày khám.</div>
                    </div>
                    <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:13px;cursor:pointer;">
                        <input type="checkbox" id="setBhytEnabled" ${s.bhytEnabled ? 'checked' : ''}>
                        <span>Bật hợp đồng BHYT</span>
                    </label>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-3);">
                    <div class="form-group" style="margin:0;">
                        <label for="setBhytBaseSalary" class="form-label">Lương cơ sở (VNĐ)</label>
                        <input type="number" id="setBhytBaseSalary" class="form-input" min="100000" step="10000" value="${escapeHtml(String(s.bhytBaseSalary ?? 2530000))}">
                        <small class="text-muted">Ngưỡng 15% hưởng 100%: ${escapeHtml(Number((s.bhytBaseSalary ?? 2530000) * 0.15).toLocaleString('vi-VN'))} đ</small>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="setBhytEffectiveFrom" class="form-label">Ngày hiệu lực lương cơ sở</label>
                        <input type="date" id="setBhytEffectiveFrom" class="form-input" value="${escapeHtml(s.bhytBaseSalaryEffectiveFrom || '2026-07-01')}">
                    </div>
                </div>
            </div>

            <div id="settingsFormError" class="form-error" role="alert"></div>

            <div style="display:flex;gap:10px;">
                <button type="submit" class="btn btn-primary" id="btnSaveSettings" style="min-height:44px;">Lưu cấu hình phòng khám</button>
                <button type="button" class="btn btn-outline" id="btnResetSettings" style="min-height:44px;">Tải lại</button>
            </div>
        </form>
    `;
}

/** Render HTML tab quản lý các mục tri thức phòng khám cho Trợ lý AI. */
function renderAiKnowledgeHtml() {
    const items = state.knowledgeList || [];
    return `
        <div style="display:flex;flex-direction:column;gap:var(--space-4);">
            <div>
                <h3 style="margin:0 0 4px;font-size:var(--font-size-md);">Tri thức phòng khám cho Trợ lý AI (${items.length} mục)</h3>
                <p class="text-muted" style="margin:0;font-size:13px;">AI sử dụng trực tiếp các mục đang bật bên dưới để trả lời câu hỏi của bệnh nhân.</p>
            </div>

            <form id="addKnowledgeForm" style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:flex;flex-direction:column;gap:10px;background:var(--bg);">
                <div style="display:grid;grid-template-columns:180px 1fr;gap:10px;">
                    <input type="text" id="knowTopicInput" class="form-input" placeholder="Chủ đề (vd: gio_lam_viec)" maxlength="80" required>
                    <input type="text" id="knowTitleInput" class="form-input" placeholder="Tiêu đề mục tri thức..." maxlength="160" required>
                </div>
                <textarea id="knowContentInput" class="form-textarea" rows="2" placeholder="Nội dung câu trả lời chuẩn của phòng khám..." required></textarea>
                <div style="display:flex;justify-content:flex-end;">
                    <button type="submit" class="btn btn-primary btn-sm" id="btnAddKnowledge">+ Thêm tri thức AI</button>
                </div>
            </form>

            <div style="display:flex;flex-direction:column;gap:10px;">
                ${
                    items.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Chưa có mục tri thức nào.</div>'
                        : items
                              .map(
                                  (k) => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 14px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                                <div style="flex:1;">
                                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                        <strong>${escapeHtml(k.title)}</strong>
                                        <span class="badge badge-neutral">${escapeHtml(k.topic)}</span>
                                        <span class="badge ${k.isActive ? 'badge-success' : 'badge-warning'}">${k.isActive ? 'Đang bật' : 'Đã tắt'}</span>
                                    </div>
                                    <div style="font-size:13px;color:var(--text-secondary);margin-top:6px;white-space:pre-line;">${escapeHtml(k.content)}</div>
                                </div>
                                <button type="button" class="btn btn-sm btn-outline" data-toggle-know="${k.id}" data-next-active="${k.isActive ? '0' : '1'}">
                                    ${k.isActive ? 'Tắt' : 'Bật'}
                                </button>
                            </div>
                        `
                              )
                              .join('')
                }
            </div>
        </div>
    `;
}

/** Render toàn bộ trang Cấu hình hệ thống (loading, lỗi hoặc 2 tab cấu hình) và gắn sự kiện lưu. */
function renderPage() {
    const root = document.getElementById('adminPageContent');
    if (!root) return;

    if (state.loading) {
        root.innerHTML = `<div class="admin-datatable" style="padding:var(--space-5);"><div class="skeleton" style="height:160px;"></div></div>`;
        return;
    }

    if (state.error) {
        root.innerHTML = `
            <div class="admin-datatable">
                <div class="admin-state-box" role="alert">
                    <p class="admin-state-title" style="color:var(--danger);">Lỗi tải cấu hình</p>
                    <p class="admin-state-desc">${escapeHtml(state.error)}</p>
                    <button type="button" class="btn btn-primary btn-sm" id="btnRetrySettings">Thử lại</button>
                </div>
            </div>
        `;
        document.getElementById('btnRetrySettings')?.addEventListener('click', loadSettings);
        return;
    }

    const s = state.settings || {};
    const bodyHtml = state.activeTab === 'general' ? renderGeneralFormHtml(s) : renderAiKnowledgeHtml();

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Cấu hình hệ thống &amp; Phòng khám</h2>
                <p class="admin-section-desc">Thay đổi ngày/giờ làm việc, thời lượng slot, chính sách hủy và tri thức AI sẽ áp dụng ngay trên toàn hệ thống.</p>
            </div>
        </div>

        <div class="admin-tabs" role="tablist">
            <button type="button" class="admin-tab-btn ${state.activeTab === 'general' ? 'is-active' : ''}" data-settings-tab="general" role="tab">
                Thông tin phòng khám, Lịch &amp; SOS
            </button>
            <button type="button" class="admin-tab-btn ${state.activeTab === 'ai' ? 'is-active' : ''}" data-settings-tab="ai" role="tab">
                Tri thức Trợ lý AI (${state.knowledgeList.length})
            </button>
        </div>

        <section class="admin-datatable" style="padding:var(--space-5);">
            ${bodyHtml}
        </section>
    `;

    root.querySelectorAll('[data-settings-tab]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const target = btn.dataset.settingsTab;
            if (target === state.activeTab) return;
            if (state.isDirty) {
                const ok = await confirmDialog({
                    title: 'Bạn có thay đổi chưa lưu',
                    message: 'Chuyển tab sẽ bỏ qua các chỉnh sửa chưa lưu. Tiếp tục?',
                    confirmText: 'Rời tab',
                    cancelText: 'Ở lại',
                    type: 'warning'
                });
                if (!ok) return;
            }
            state.activeTab = target;
            state.isDirty = false;
            renderPage();
        });
    });

    if (state.activeTab === 'general') {
        const form = document.getElementById('clinicSettingsForm');
        form?.addEventListener('input', () => {
            state.isDirty = true;
        });
        document.getElementById('btnResetSettings')?.addEventListener('click', loadSettings);
        // Gửi PATCH /api/clinic-settings để lưu cấu hình phòng khám
        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const errEl = document.getElementById('settingsFormError');
            if (errEl) errEl.textContent = '';

            const workingWeekdays = Array.from(form.querySelectorAll('input[name="workingWeekdays"]:checked')).map((cb) =>
                Number(cb.value)
            );
            if (!workingWeekdays.length) {
                if (errEl) errEl.textContent = 'Phải chọn ít nhất 1 ngày làm việc trong tuần.';
                return;
            }

            const payload = {
                clinicName: document.getElementById('setClinicName')?.value.trim(),
                hotlineDisplay: document.getElementById('setHotline')?.value.trim(),
                address: document.getElementById('setAddress')?.value.trim(),
                receptionistWorkingHours: document.getElementById('setRecHours')?.value.trim(),
                sosHours: document.getElementById('setSosHours')?.value.trim(),
                sosResponseMinutes: Number(document.getElementById('setSosMin')?.value),
                defaultSlotMinutes: Number(document.getElementById('setSlotMin')?.value),
                minCancelHours: Number(document.getElementById('setMinCancel')?.value),
                workingWeekdays,
                bhytEnabled: Boolean(document.getElementById('setBhytEnabled')?.checked),
                bhytBaseSalary: Number(document.getElementById('setBhytBaseSalary')?.value),
                bhytBaseSalaryEffectiveFrom: document.getElementById('setBhytEffectiveFrom')?.value.trim()
            };

            const btn = document.getElementById('btnSaveSettings');
            if (btn) btn.disabled = true;
            try {
                const res = await api.patch('/clinic-settings', payload);
                state.settings = res.data;
                state.isDirty = false;
                Toast.success(res.message || 'Đã cập nhật cấu hình phòng khám.');
                renderPage();
            } catch (err) {
                if (errEl) errEl.textContent = err?.message || 'Không thể lưu cấu hình.';
                if (btn) btn.disabled = false;
            }
        });
    } else {
        // Gửi POST /api/clinic-knowledge để thêm mục tri thức AI mới
        document.getElementById('addKnowledgeForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const topic = document.getElementById('knowTopicInput')?.value.trim();
            const title = document.getElementById('knowTitleInput')?.value.trim();
            const content = document.getElementById('knowContentInput')?.value.trim();
            if (!topic || !title || !content) {
                Toast.warning('Vui lòng nhập đầy đủ chủ đề, tiêu đề và nội dung.');
                return;
            }
            const btn = document.getElementById('btnAddKnowledge');
            if (btn) btn.disabled = true;
            try {
                await api.post('/clinic-knowledge', { topic, title, content, isActive: true });
                Toast.success('Đã thêm mục tri thức AI.');
                await loadSettings();
            } catch (err) {
                Toast.error(err?.message || 'Không thể thêm mục tri thức.');
                if (btn) btn.disabled = false;
            }
        });

        // Bật/tắt trạng thái hoạt động của từng mục tri thức AI qua PATCH /api/clinic-knowledge/:id
        root.querySelectorAll('[data-toggle-know]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const id = Number(btn.dataset.toggleKnow);
                const nextActive = btn.dataset.nextActive === '1';
                btn.disabled = true;
                try {
                    await api.patch(`/clinic-knowledge/${id}`, { isActive: nextActive });
                    Toast.success(nextActive ? 'Đã bật mục tri thức.' : 'Đã tắt mục tri thức.');
                    await loadSettings();
                } catch (err) {
                    Toast.error(err?.message || 'Không thể cập nhật trạng thái.');
                    btn.disabled = false;
                }
            });
        });
    }
}

document.addEventListener('DOMContentLoaded', initSettingsPage);
