/**
 * MediSmart - Admin Clinic Settings Management (ES Module)
 * Cấu hình thông tin phòng khám, hotline (1 trường suy ra tel:), giờ làm việc/ca, giờ trực SOS,
 * chính sách hủy & lý do hủy lịch; tab Thông tin cho AI & Thông báo (Sắp có)
 */

import { api } from '../api.js';
import { initAdminShell } from './admin-shell.js';
import { promptReason } from '../components/reason-dialog.js';
import { confirmDialog } from '../components/modal.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';

const SOS_WEEKDAYS = [
    { key: 1, label: 'Thứ 2' },
    { key: 2, label: 'Thứ 3' },
    { key: 3, label: 'Thứ 4' },
    { key: 4, label: 'Thứ 5' },
    { key: 5, label: 'Thứ 6' },
    { key: 6, label: 'Thứ 7' },
    { key: 0, label: 'Chủ nhật' }
];

const state = {
    settings: null,
    activeTab: 'general',
    cancelReasons: [],
    isDirty: false,
    loading: true,
    error: null
};

function deriveTelFromDisplay(displayStr = '') {
    const raw = String(displayStr || '').replace(/[\s.\-()]/g, '');
    return raw.replace(/(?!^)\+/g, '').replace(/[^\d+]/g, '');
}

function isValidVietnamPhone(telStr = '') {
    return (
        /^1[89]00\d{4,6}$/.test(telStr) ||
        /^(0|\+84)(3|5|7|8|9)\d{8}$/.test(telStr) ||
        /^(0|\+84)2\d{8,9}$/.test(telStr)
    );
}

export async function initSettingsPage() {
    if (!initAdminShell({ activePage: 'settings' })) return;

    window.addEventListener('beforeunload', (e) => {
        if (state.isDirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    await loadSettings();
}

async function loadSettings() {
    state.loading = true;
    state.error = null;
    renderPage();

    try {
        const res = await api.get('/clinic-settings');
        if (!res?.success || !res.data) {
            throw new Error('Không thể tải cấu hình hệ thống.');
        }
        state.settings = res.data;
        state.cancelReasons = Array.isArray(res.data.cancelReasons) ? [...res.data.cancelReasons] : [];
        state.isDirty = false;
        state.loading = false;
        renderPage();
    } catch (err) {
        state.loading = false;
        state.error = err?.message || 'Không thể tải cấu hình hệ thống.';
        renderPage();
    }
}

function renderPage() {
    const root = document.getElementById('adminPageContent');
    if (!root) return;

    if (state.loading) {
        root.innerHTML = `
            <div class="admin-datatable" style="padding: var(--space-5);" aria-busy="true">
                <div class="admin-table-skeleton">
                    <div class="skeleton-row"></div>
                    <div class="skeleton-row"></div>
                    <div class="skeleton-row"></div>
                </div>
            </div>
        `;
        return;
    }

    if (state.error) {
        root.innerHTML = `
            <div class="admin-datatable">
                <div class="admin-state-box" role="alert">
                    <p class="admin-state-title" style="color: var(--danger);">Lỗi tải cấu hình</p>
                    <p class="admin-state-desc">${escapeHtml(state.error)}</p>
                    <button type="button" class="btn btn-primary btn-sm" id="btnRetrySettings">Thử lại</button>
                </div>
            </div>
        `;
        document.getElementById('btnRetrySettings')?.addEventListener('click', loadSettings);
        return;
    }

    const s = state.settings || {};

    let tabBodyHtml = '';
    if (state.activeTab === 'general') tabBodyHtml = renderGeneralFormHtml(s);
    else if (state.activeTab === 'cancellation') tabBodyHtml = renderCancellationFormHtml(s);
    else if (state.activeTab === 'ai') tabBodyHtml = renderAiComingSoonHtml();
    else tabBodyHtml = renderNotificationsComingSoonHtml();

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Cấu hình hệ thống &amp; Phòng khám</h2>
                <p class="admin-section-desc">Thay đổi hotline, giờ trực SOS, chính sách hủy và lý do hủy sẽ đồng bộ với Cổng Bệnh Nhân và Trang chủ.</p>
            </div>
        </div>

        <div class="admin-tabs" role="tablist">
            <button type="button" class="admin-tab-btn ${state.activeTab === 'general' ? 'is-active' : ''}" data-settings-tab="general" role="tab" aria-selected="${state.activeTab === 'general'}">
                Thông tin phòng khám &amp; SOS
            </button>
            <button type="button" class="admin-tab-btn ${state.activeTab === 'cancellation' ? 'is-active' : ''}" data-settings-tab="cancellation" role="tab" aria-selected="${state.activeTab === 'cancellation'}">
                Chính sách &amp; Lý do hủy lịch
            </button>
            <button type="button" class="admin-tab-btn ${state.activeTab === 'ai' ? 'is-active' : ''}" data-settings-tab="ai" role="tab" aria-selected="${state.activeTab === 'ai'}">
                Thông tin cho AI <span class="badge badge-neutral" style="margin-left: 4px;">Sắp có</span>
            </button>
            <button type="button" class="admin-tab-btn ${state.activeTab === 'notifications' ? 'is-active' : ''}" data-settings-tab="notifications" role="tab" aria-selected="${state.activeTab === 'notifications'}">
                Thông báo <span class="badge badge-neutral" style="margin-left: 4px;">Sắp có</span>
            </button>
        </div>

        <section class="admin-datatable" style="padding: var(--space-5);">
            ${tabBodyHtml}
        </section>
    `;

    root.querySelectorAll('[data-settings-tab]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const targetTab = btn.dataset.settingsTab;
            if (targetTab === state.activeTab) return;
            if (state.isDirty) {
                const ok = await confirmDialog({
                    title: 'Bạn có thay đổi chưa lưu',
                    message: 'Chuyển tab lúc này sẽ làm mất các chỉnh sửa chưa lưu. Bạn có muốn tiếp tục?',
                    confirmText: 'Rời tab không lưu',
                    cancelText: 'Ở lại chỉnh sửa',
                    type: 'warning'
                });
                if (!ok) return;
                state.isDirty = false;
                state.cancelReasons = Array.isArray(state.settings?.cancelReasons) ? [...state.settings.cancelReasons] : [];
            }
            state.activeTab = targetTab;
            renderPage();
        });
    });

    if (state.activeTab === 'general') {
        bindGeneralFormEvents();
    } else if (state.activeTab === 'cancellation') {
        bindCancellationFormEvents();
    }
}

function renderGeneralFormHtml(s) {
    const derivedTel = deriveTelFromDisplay(s.hotlineDisplay || '1900 1234');
    return `
        <form id="settingsGeneralForm" novalidate>
            <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-4);">Thông tin chung &amp; Giờ mở cửa</h3>
            <div class="admin-schedule-grid-2">
                <div class="form-group">
                    <label class="form-label" for="cfgClinicName">Tên phòng khám <span style="color: var(--danger);">*</span></label>
                    <input type="text" id="cfgClinicName" name="clinicName" class="form-input" value="${escapeHtml(s.clinicName || '')}" required>
                    <div class="form-error" data-err="clinicName" role="alert"></div>
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgEmail">Email liên hệ</label>
                    <input type="email" id="cfgEmail" name="email" class="form-input" value="${escapeHtml(s.email || '')}">
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgOpenTime">Giờ mở cửa</label>
                    <input type="time" id="cfgOpenTime" name="openTime" class="form-input" value="${escapeHtml(s.openTime || '07:00')}">
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgCloseTime">Giờ đóng cửa</label>
                    <input type="time" id="cfgCloseTime" name="closeTime" class="form-input" value="${escapeHtml(s.closeTime || '20:00')}">
                    <div class="form-error" data-err="closeTime" role="alert"></div>
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgMorningEnd">Kết thúc ca sáng</label>
                    <input type="time" id="cfgMorningEnd" name="morningEnd" class="form-input" value="${escapeHtml(s.morningEnd || '12:00')}">
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgAfternoonStart">Bắt đầu ca chiều</label>
                    <input type="time" id="cfgAfternoonStart" name="afternoonStart" class="form-input" value="${escapeHtml(s.afternoonStart || '13:30')}">
                    <div class="form-error" data-err="afternoonStart" role="alert"></div>
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgWorkingHours">Mô tả giờ làm việc (Footer)</label>
                    <input type="text" id="cfgWorkingHours" name="workingHours" class="form-input" value="${escapeHtml(s.workingHours || '')}">
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgLicense">Số giấy phép hoạt động</label>
                    <input type="text" id="cfgLicense" name="licenseNumber" class="form-input" value="${escapeHtml(s.licenseNumber || '')}">
                </div>
                <div class="form-group" style="grid-column: 1 / -1;">
                    <label class="form-label" for="cfgAddress">Địa chỉ</label>
                    <input type="text" id="cfgAddress" name="address" class="form-input" value="${escapeHtml(s.address || '')}">
                </div>
            </div>

            <hr style="border: none; border-top: 1px solid var(--border-light); margin: var(--space-5) 0;">

            <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-1);">Cấu hình Thanh SOS &amp; Hotline</h3>
            <p style="font-size: var(--font-size-xs); color: var(--text-muted); margin-bottom: var(--space-4);">
                Đổi Hotline hoặc Giờ trực SOS bắt buộc nhập lý do và ghi nhật ký hệ thống. Link gọi <code>tel:</code> được tự động suy ra từ Hotline hiển thị.
            </p>
            <div class="admin-schedule-grid-2">
                <div class="form-group">
                    <label class="form-label" for="cfgEmergencyTel">Số cấp cứu khẩn cấp</label>
                    <input type="text" id="cfgEmergencyTel" class="form-input" value="115" readonly disabled aria-describedby="cfg115Hint">
                    <div id="cfg115Hint" class="form-hint">Cố định 115 theo quy định cấp cứu, không thể chỉnh sửa.</div>
                </div>
                <div class="form-group">
                    <label class="form-label" for="cfgHotlineDisplay">Hotline phòng khám <span style="color: var(--danger);">*</span></label>
                    <input type="tel" id="cfgHotlineDisplay" name="hotlineDisplay" inputmode="tel" class="form-input" value="${escapeHtml(s.hotlineDisplay || '')}" placeholder="VD: 1900 1234 hoặc 0901 234 567" required>
                    <div class="form-hint" id="hotlineTelPreview">Link gọi tự động: <code>tel:${escapeHtml(derivedTel)}</code></div>
                    <div class="form-error" data-err="hotlineDisplay" role="alert"></div>
                </div>
                <div class="form-group" style="grid-column: 1 / -1;">
                    <label class="form-label" for="cfgSosOffMsg">Thông báo khi ngoài giờ trực SOS <span style="color: var(--danger);">*</span></label>
                    <input type="text" id="cfgSosOffMsg" name="sosOffHoursMessage" class="form-input" value="${escapeHtml(s.sosOffHoursMessage || 'Phòng khám hiện ngoài giờ trực, nếu khẩn cấp hãy gọi 115')}" required>
                    <div class="form-error" data-err="sosOffHoursMessage" role="alert"></div>
                </div>
            </div>

            <div class="form-group" style="margin-top: var(--space-3);">
                <label class="form-label">Lịch trực SOS theo thứ trong tuần (Asia/Ho_Chi_Minh)</label>
                <p style="font-size: 12px; color: var(--text-muted); margin-bottom: var(--space-2);">
                    Mỗi thứ có thể bật/tắt và cấu hình 1 hoặc 2 khung giờ. Nếu giờ kết thúc nhỏ hơn giờ bắt đầu (VD: 22:00 – 06:00), hệ thống tính là ca trực qua đêm sang ngày hôm sau.
                </p>
                <div style="overflow-x: auto;">
                    <table class="admin-weekday-table">
                        <thead>
                            <tr>
                                <th>Thứ</th>
                                <th>Trạng thái</th>
                                <th>Khung giờ 1</th>
                                <th>Khung giờ 2 (tùy chọn)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${SOS_WEEKDAYS.map(wd => {
                                const dayCfg = s.sosSchedule?.[wd.key] || s.sosSchedule?.[String(wd.key)] || { enabled: true, slots: [{ start: '00:00', end: '24:00' }] };
                                const slot1 = dayCfg.slots?.[0] || { start: '07:00', end: '20:00' };
                                const slot2 = dayCfg.slots?.[1] || { start: '', end: '' };
                                return `
                                    <tr>
                                        <td><strong>${wd.label}</strong></td>
                                        <td>
                                            <label class="admin-checkbox-label">
                                                <input type="checkbox" data-sos-enabled="${wd.key}" ${dayCfg.enabled ? 'checked' : ''}>
                                                <span>Trực</span>
                                            </label>
                                        </td>
                                        <td>
                                            <div style="display: inline-flex; align-items: center; gap: 4px;">
                                                <input type="time" class="form-input" style="width: auto;" data-sos-s1="${wd.key}" value="${escapeHtml(slot1.start || '07:00')}">
                                                <span>–</span>
                                                <input type="time" class="form-input" style="width: auto;" data-sos-e1="${wd.key}" value="${escapeHtml(slot1.end === '24:00' ? '23:59' : (slot1.end || '20:00'))}">
                                            </div>
                                        </td>
                                        <td>
                                            <div style="display: inline-flex; align-items: center; gap: 4px;">
                                                <input type="time" class="form-input" style="width: auto;" data-sos-s2="${wd.key}" value="${escapeHtml(slot2.start || '')}">
                                                <span>–</span>
                                                <input type="time" class="form-input" style="width: auto;" data-sos-e2="${wd.key}" value="${escapeHtml(slot2.end || '')}">
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="form-error" data-err="sosSchedule" role="alert"></div>
            </div>

            <div style="display: flex; justify-content: flex-end; gap: var(--space-3); margin-top: var(--space-4);">
                <button type="button" class="btn btn-outline" id="btnResetGeneralForm">Hoàn tác</button>
                <button type="submit" class="btn btn-primary" id="btnSaveGeneral">Lưu cấu hình</button>
            </div>
        </form>
    `;
}

function bindGeneralFormEvents() {
    const form = document.getElementById('settingsGeneralForm');
    if (!form) return;

    const hotlineInput = document.getElementById('cfgHotlineDisplay');
    const previewEl = document.getElementById('hotlineTelPreview');
    hotlineInput?.addEventListener('input', () => {
        if (previewEl) {
            previewEl.innerHTML = `Link gọi tự động: <code>tel:${escapeHtml(deriveTelFromDisplay(hotlineInput.value))}</code>`;
        }
    });

    form.addEventListener('input', (e) => {
        state.isDirty = true;
        const name = e.target?.name;
        if (name) {
            const errEl = form.querySelector(`[data-err="${name}"]`);
            if (errEl) errEl.textContent = '';
            e.target.classList.remove('is-invalid');
        }
    });

    document.getElementById('btnResetGeneralForm')?.addEventListener('click', () => {
        state.isDirty = false;
        renderPage();
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const clinicName = document.getElementById('cfgClinicName').value.trim();
        const email = document.getElementById('cfgEmail').value.trim();
        const openTime = document.getElementById('cfgOpenTime').value;
        const closeTime = document.getElementById('cfgCloseTime').value;
        const morningEnd = document.getElementById('cfgMorningEnd').value;
        const afternoonStart = document.getElementById('cfgAfternoonStart').value;
        const workingHours = document.getElementById('cfgWorkingHours').value.trim();
        const licenseNumber = document.getElementById('cfgLicense').value.trim();
        const address = document.getElementById('cfgAddress').value.trim();
        const hotlineDisplay = document.getElementById('cfgHotlineDisplay').value.trim();
        const hotlineTel = deriveTelFromDisplay(hotlineDisplay);
        const sosOffHoursMessage = document.getElementById('cfgSosOffMsg').value.trim();

        const sosSchedule = {};
        let scheduleErr = '';
        for (const wd of SOS_WEEKDAYS) {
            const enabled = Boolean(form.querySelector(`[data-sos-enabled="${wd.key}"]`)?.checked);
            const s1 = form.querySelector(`[data-sos-s1="${wd.key}"]`)?.value || '';
            const e1 = form.querySelector(`[data-sos-e1="${wd.key}"]`)?.value || '';
            const s2 = form.querySelector(`[data-sos-s2="${wd.key}"]`)?.value || '';
            const e2 = form.querySelector(`[data-sos-e2="${wd.key}"]`)?.value || '';
            const slots = [];
            if (enabled) {
                if (!s1 || !e1 || s1 === e1) {
                    scheduleErr = `${wd.label}: Khung giờ 1 phải có giờ bắt đầu và kết thúc khác nhau.`;
                    break;
                }
                slots.push({ start: s1, end: e1 });
                if (s2 || e2) {
                    if (!s2 || !e2 || s2 === e2) {
                        scheduleErr = `${wd.label}: Khung giờ 2 chưa hợp lệ.`;
                        break;
                    }
                    slots.push({ start: s2, end: e2 });
                }
            }
            sosSchedule[wd.key] = { enabled, slots };
        }

        const setErr = (field, msg) => {
            const el = form.querySelector(`[data-err="${field}"]`);
            const inp = form.querySelector(`[name="${field}"]`);
            if (el) el.textContent = msg;
            inp?.classList.add('is-invalid');
            inp?.focus();
        };

        if (!clinicName) return setErr('clinicName', 'Vui lòng nhập tên phòng khám.');
        if (!hotlineDisplay || !isValidVietnamPhone(hotlineTel)) {
            return setErr('hotlineDisplay', 'Số hotline không đúng định dạng Việt Nam (di động, máy bàn hoặc 1800/1900).');
        }
        if (openTime && closeTime && openTime >= closeTime) {
            return setErr('closeTime', 'Giờ đóng cửa phải lớn hơn giờ mở cửa.');
        }
        if (morningEnd && afternoonStart && morningEnd > afternoonStart) {
            return setErr('afternoonStart', 'Ca chiều không được trùng hoặc bắt đầu trước khi kết thúc ca sáng.');
        }
        if (!sosOffHoursMessage) {
            return setErr('sosOffHoursMessage', 'Vui lòng nhập thông báo ngoài giờ trực SOS.');
        }
        if (scheduleErr) {
            return setErr('sosSchedule', scheduleErr);
        }

        const cur = state.settings || {};
        const hotlineOrSosChanged =
            hotlineDisplay !== (cur.hotlineDisplay || '') ||
            JSON.stringify(sosSchedule) !== JSON.stringify(cur.sosSchedule || {}) ||
            sosOffHoursMessage !== (cur.sosOffHoursMessage || '');

        let reason = 'Cập nhật thông tin phòng khám';
        if (hotlineOrSosChanged) {
            const promptRes = await promptReason({
                title: 'Nhập lý do thay đổi Hotline / Giờ trực SOS',
                message: 'Thay đổi này sẽ áp dụng ngay trên thanh SOS khẩn cấp, chân trang Cổng Bệnh Nhân và Trang chủ.',
                placeholder: 'VD: Cập nhật tổng đài trực cấp cứu mới...',
                confirmText: 'Tiếp tục',
                type: 'warning'
            });
            if (!promptRes) return;
            reason = promptRes;

            const confirmed = await confirmDialog({
                title: 'Xác nhận đổi thông tin SOS',
                message: `Áp dụng Hotline "${hotlineDisplay}" (tel:${hotlineTel}) và lịch trực SOS mới?`,
                confirmText: 'Xác nhận lưu',
                cancelText: 'Hủy',
                type: 'warning'
            });
            if (!confirmed) return;
        }

        try {
            const res = await api.patch('/clinic-settings', {
                clinicName,
                email,
                openTime,
                closeTime,
                morningEnd,
                afternoonStart,
                workingHours,
                licenseNumber,
                address,
                hotlineDisplay,
                sosSchedule,
                sosOffHoursMessage,
                reason
            });
            state.settings = res.data;
            state.isDirty = false;
            Toast.success('Đã lưu cấu hình phòng khám & SOS.');
            renderPage();
        } catch (err) {
            if (err?.field) {
                setErr(err.field, err.message);
            } else {
                Toast.error(err?.message || 'Không thể lưu cấu hình.');
            }
        }
    });
}

function renderCancellationFormHtml(s) {
    return `
        <form id="settingsCancelForm" novalidate>
            <div class="form-group">
                <label class="form-label" for="cfgMinCancelHours">Số giờ hủy/đổi lịch miễn phí tối thiểu trước giờ khám <span style="color: var(--danger);">*</span></label>
                <input type="number" id="cfgMinCancelHours" name="minCancelHours" class="form-input" min="0" max="168" step="1" value="${Number(s.minCancelHours ?? 2)}" style="max-width: 220px;" required>
                <div class="form-error" data-err="minCancelHours" role="alert"></div>
            </div>

            <div class="form-group">
                <label class="form-label" for="cfgCancelPolicy">Chính sách hủy lịch (hiển thị trong modal hủy lịch ở Patient Portal) <span style="color: var(--danger);">*</span></label>
                <textarea id="cfgCancelPolicy" name="cancellationPolicy" class="form-textarea" rows="3" required>${escapeHtml(s.cancellationPolicy || '')}</textarea>
                <div class="form-error" data-err="cancellationPolicy" role="alert"></div>
            </div>

            <div class="form-group">
                <label class="form-label" for="newCancelReasonInput">Danh sách lý do hủy lịch</label>
                <div style="display: flex; gap: var(--space-2); margin-bottom: var(--space-2);">
                    <input type="text" id="newCancelReasonInput" class="form-input" placeholder="Nhập thêm lý do hủy lịch...">
                    <button type="button" class="btn btn-outline" id="btnAddCancelReason">+ Thêm</button>
                </div>
                <div class="form-error" data-err="cancelReasons" role="alert"></div>
                <div id="cancelReasonsList" class="admin-leave-list">
                    ${renderCancelReasonsListHtml()}
                </div>
            </div>

            <div style="display: flex; justify-content: flex-end; gap: var(--space-3); margin-top: var(--space-5);">
                <button type="button" class="btn btn-outline" id="btnResetCancelForm">Hoàn tác</button>
                <button type="submit" class="btn btn-primary" id="btnSaveCancel">Lưu chính sách hủy</button>
            </div>
        </form>
    `;
}

function renderCancelReasonsListHtml() {
    if (!state.cancelReasons.length) {
        return `<div style="font-size: 12px; color: var(--text-muted);">Chưa có lý do nào.</div>`;
    }
    return state.cancelReasons.map((reason, idx) => `
        <div class="admin-leave-item">
            <span>${escapeHtml(reason)}</span>
            <button type="button" class="btn btn-outline btn-sm" data-remove-reason="${idx}">Xóa</button>
        </div>
    `).join('');
}

function bindCancellationFormEvents() {
    const form = document.getElementById('settingsCancelForm');
    if (!form) return;

    const listEl = document.getElementById('cancelReasonsList');

    form.addEventListener('input', (e) => {
        state.isDirty = true;
        const name = e.target?.name;
        if (name) {
            const errEl = form.querySelector(`[data-err="${name}"]`);
            if (errEl) errEl.textContent = '';
            e.target.classList.remove('is-invalid');
        }
    });

    document.getElementById('btnAddCancelReason')?.addEventListener('click', () => {
        const inp = document.getElementById('newCancelReasonInput');
        const errEl = form.querySelector('[data-err="cancelReasons"]');
        const val = (inp?.value || '').trim();
        if (errEl) errEl.textContent = '';
        if (!val) {
            if (errEl) errEl.textContent = 'Lý do hủy không được để trống.';
            return;
        }
        if (state.cancelReasons.some(r => r.toLowerCase() === val.toLowerCase())) {
            if (errEl) errEl.textContent = `Lý do hủy "${val}" đã tồn tại.`;
            return;
        }
        state.cancelReasons.push(val);
        state.isDirty = true;
        if (inp) inp.value = '';
        if (listEl) listEl.innerHTML = renderCancelReasonsListHtml();
    });

    listEl?.addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-remove-reason]');
        if (!delBtn) return;
        const idx = Number(delBtn.dataset.removeReason);
        state.cancelReasons.splice(idx, 1);
        state.isDirty = true;
        listEl.innerHTML = renderCancelReasonsListHtml();
    });

    document.getElementById('btnResetCancelForm')?.addEventListener('click', () => {
        state.cancelReasons = Array.isArray(state.settings?.cancelReasons) ? [...state.settings.cancelReasons] : [];
        state.isDirty = false;
        renderPage();
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const minCancelHours = Number(document.getElementById('cfgMinCancelHours').value);
        const cancellationPolicy = document.getElementById('cfgCancelPolicy').value.trim();
        if (!Number.isInteger(minCancelHours) || minCancelHours < 0 || minCancelHours > 168) {
            const errEl = form.querySelector('[data-err="minCancelHours"]');
            if (errEl) errEl.textContent = 'Số giờ hủy tối thiểu phải là số nguyên từ 0 đến 168.';
            document.getElementById('cfgMinCancelHours').classList.add('is-invalid');
            return;
        }
        if (!cancellationPolicy) {
            const errEl = form.querySelector('[data-err="cancellationPolicy"]');
            if (errEl) errEl.textContent = 'Vui lòng nhập chính sách hủy lịch.';
            document.getElementById('cfgCancelPolicy').classList.add('is-invalid');
            return;
        }

        const reasons = state.cancelReasons.map(r => r.trim()).filter(Boolean);
        if (!reasons.some(r => r.toLowerCase() === 'khác')) {
            reasons.push('Khác');
        }

        const ok = await confirmDialog({
            title: 'Lưu chính sách hủy lịch',
            message: 'Chính sách và danh sách lý do hủy sẽ áp dụng ngay trên Cổng Bệnh Nhân.',
            confirmText: 'Lưu thay đổi',
            cancelText: 'Hủy',
            type: 'primary'
        });
        if (!ok) return;

        try {
            const res = await api.patch('/clinic-settings', {
                minCancelHours,
                cancellationPolicy,
                cancelReasons: reasons,
                reason: 'Cập nhật chính sách và lý do hủy lịch'
            });
            state.settings = res.data;
            state.cancelReasons = [...(res.data.cancelReasons || [])];
            state.isDirty = false;
            Toast.success('Đã lưu chính sách & lý do hủy lịch.');
            renderPage();
        } catch (err) {
            if (err?.field) {
                const errEl = form.querySelector(`[data-err="${err.field}"]`);
                if (errEl) errEl.textContent = err.message;
            } else {
                Toast.error(err?.message || 'Không thể lưu chính sách.');
            }
        }
    });
}

function renderAiComingSoonHtml() {
    return `
        <div class="admin-placeholder-card">
            <span class="badge badge-neutral" style="margin-bottom: var(--space-3);">Sắp có</span>
            <h3>Thông tin cho AI (clinic_knowledge)</h3>
            <p style="max-width: 560px; margin: 0 auto;">
                Quản lý danh mục hỏi – đáp và thông tin phòng khám phục vụ Trợ lý AI Y Tế (thêm/sửa/xem trước).
                <strong>Lưu ý:</strong> AI chỉ trả lời từ dữ liệu được cấu hình tại đây.
            </p>
        </div>
    `;
}

function renderNotificationsComingSoonHtml() {
    return `
        <div class="admin-placeholder-card">
            <span class="badge badge-neutral" style="margin-bottom: var(--space-3);">Sắp có</span>
            <h3>Cấu hình Thông báo tự động</h3>
            <p style="max-width: 560px; margin: 0 auto;">
                Bật/tắt các kênh nhắc lịch và tùy chỉnh mẫu nội dung thông báo mô phỏng (In-app, SMS, Zalo, Email).
            </p>
        </div>
    `;
}

initSettingsPage();
