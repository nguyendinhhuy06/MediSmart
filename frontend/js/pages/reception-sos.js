/**
 * MediSmart - Trang Tiếp nhận & Xử lý Yêu cầu SOS (Lễ tân / Thu ngân)
 * Dùng Mock Data tập trung qua api.js (/sos, PATCH /sos/:id/status, POST /sos/:id/notes).
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 6000;

const SOS_STATUS_MAP = {
    new: { label: 'Mới tiếp nhận', variant: 'danger' },
    contacting: { label: 'Đang liên hệ', variant: 'warning' },
    confirmed: { label: 'Đã xác nhận', variant: 'info' },
    dispatched: { label: 'Đã điều phối hỗ trợ', variant: 'primary' },
    completed: { label: 'Hoàn thành', variant: 'success' },
    unreachable: { label: 'Không liên lạc được', variant: 'neutral' }
};

const SOS_PRIORITY_MAP = {
    critical: { label: 'Khẩn cấp cao', variant: 'danger' },
    high: { label: 'Ưu tiên cao', variant: 'warning' },
    medium: { label: 'Trung bình', variant: 'info' }
};

const SOS_ALLOWED_TRANSITIONS = {
    new: [
        { to: 'contacting', label: 'Xác nhận tiếp nhận (Đang liên hệ)', primary: true },
        { to: 'confirmed', label: 'Đã xác nhận' },
        { to: 'unreachable', label: 'Không liên lạc được' }
    ],
    contacting: [
        { to: 'confirmed', label: 'Đã xác nhận', primary: true },
        { to: 'dispatched', label: 'Đã điều phối hỗ trợ' },
        { to: 'completed', label: 'Hoàn thành' },
        { to: 'unreachable', label: 'Không liên lạc được' }
    ],
    confirmed: [
        { to: 'dispatched', label: 'Đã điều phối hỗ trợ', primary: true },
        { to: 'completed', label: 'Hoàn thành' },
        { to: 'unreachable', label: 'Không liên lạc được' }
    ],
    dispatched: [
        { to: 'completed', label: 'Hoàn thành', primary: true },
        { to: 'unreachable', label: 'Không liên lạc được' }
    ],
    unreachable: [
        { to: 'contacting', label: 'Thử liên hệ lại', primary: true },
        { to: 'confirmed', label: 'Đã xác nhận' },
        { to: 'completed', label: 'Hoàn thành' }
    ],
    completed: []
};

let sosListState = [];
let summaryState = {};
let dataTableInstance = null;
let knownNewIds = null;
let activeSosId = null;
let activeTriggerEl = null;
let pollTimer = null;
let isMutating = false;

const filterState = {
    q: '',
    status: 'all',
    priority: 'all'
};

function formatVnDateTime(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch (e) {
        return formatDate(isoStr);
    }
}

async function copyPhoneNumber(phone) {
    const clean = String(phone || '').trim();
    if (!clean) return;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(clean);
        } else {
            const ta = document.createElement('textarea');
            ta.value = clean;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        Toast.success(`Đã sao chép số điện thoại: ${clean}`);
    } catch (e) {
        Toast.info(`Số điện thoại: ${clean}`);
    }
}

function closeDetailDrawer() {
    document.getElementById('sosDrawerBackdrop')?.remove();
    document.getElementById('sosDrawerPanel')?.remove();
    activeSosId = null;
    if (activeTriggerEl && typeof activeTriggerEl.focus === 'function') {
        activeTriggerEl.focus();
    }
    activeTriggerEl = null;
}

function openSosDetailDrawer(sos, triggerEl) {
    if (triggerEl) activeTriggerEl = triggerEl;
    document.getElementById('sosDrawerBackdrop')?.remove();
    document.getElementById('sosDrawerPanel')?.remove();
    activeSosId = sos.id;

    const backdrop = document.createElement('div');
    backdrop.id = 'sosDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'sosDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'sosDetailTitle');

    const transitions = SOS_ALLOWED_TRANSITIONS[sos.status] || [];
    const notes = Array.isArray(sos.notes) ? sos.notes.slice().reverse() : [];
    const history = Array.isArray(sos.history) ? sos.history.slice().reverse() : [];
    const telHref = `tel:${String(sos.phone || '').replace(/[^\d+]/g, '')}`;

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="sosDetailTitle">Chi tiết SOS ${escapeHtml(sos.code)}</h3>
                <p class="admin-drawer-subtitle">Gửi lúc ${escapeHtml(formatVnDateTime(sos.receivedAt))}</p>
            </div>
            <button type="button" class="btn-icon" id="sosDrawerCloseBtn" aria-label="Đóng chi tiết SOS">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-4);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${renderStatusBadge(sos.priority, { customMap: SOS_PRIORITY_MAP })}</span>
                <span>${renderStatusBadge(sos.status, { customMap: SOS_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:130px 1fr;gap:6px;font-size:var(--font-size-sm);">
                <span class="text-muted">Bệnh nhân:</span><strong>${escapeHtml(sos.patientName || sos.callerName || '—')}</strong>
                <span class="text-muted">Số điện thoại:</span><strong>${escapeHtml(sos.phone || '—')}</strong>
                <span class="text-muted">Vị trí / Địa chỉ:</span><span>${escapeHtml(sos.location || 'Không cung cấp')}</span>
                <span class="text-muted">Nhân viên xử lý:</span><strong>${escapeHtml(sos.assignedStaffName || 'Chưa tiếp nhận')}</strong>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);">
                <a href="${escapeHtml(telHref)}" class="btn btn-primary" style="min-height:44px;flex:1;">
                    <i data-lucide="phone-call" style="width:16px;height:16px;"></i>
                    <span>Gọi điện (${escapeHtml(sos.phone || '')})</span>
                </a>
                <button type="button" class="btn btn-outline" id="sosCopyPhoneBtn" style="min-height:44px;">
                    <i data-lucide="copy" style="width:16px;height:16px;"></i>
                    <span>Sao chép SĐT</span>
                </button>
            </div>

            <div style="background:var(--danger-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                <div class="text-muted" style="font-size:var(--font-size-xs);font-weight:600;margin-bottom:4px;">NỘI DUNG YÊU CẦU SOS</div>
                <div style="font-size:var(--font-size-sm);color:var(--text-primary);">${escapeHtml(sos.description || '—')}</div>
            </div>

            <div>
                <div style="font-size:var(--font-size-sm);font-weight:600;margin-bottom:var(--space-2);">Cập nhật trạng thái xử lý</div>
                ${transitions.length > 0 ? `
                    <div class="form-group" style="margin-bottom:var(--space-2);">
                        <label for="sosStatusNoteInput" class="form-label">Ghi chú kèm theo (tùy chọn)</label>
                        <input type="text" id="sosStatusNoteInput" class="form-input" placeholder="Ví dụ: Đã gọi xác nhận tình trạng..." style="min-height:44px;">
                    </div>
                    <div class="sos-transition-grid">
                        ${transitions.map(t => `
                            <button type="button" class="btn ${t.primary ? 'btn-primary' : 'btn-outline'} sos-transition-btn" data-to-status="${escapeHtml(t.to)}">
                                ${escapeHtml(t.label)}
                            </button>
                        `).join('')}
                    </div>
                ` : '<div class="text-muted" style="font-size:var(--font-size-sm);">Yêu cầu SOS này đã hoàn thành xử lý.</div>'}
                <div id="sosDrawerError" class="form-error" role="alert" style="margin-top:6px;"></div>
            </div>

            <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                <form id="sosAddNoteForm" style="display:flex;flex-direction:column;gap:var(--space-2);">
                    <label for="sosNewNoteInput" class="form-label" style="margin:0;">Thêm ghi chú xử lý</label>
                    <div style="display:flex;gap:var(--space-2);">
                        <input type="text" id="sosNewNoteInput" class="form-input" placeholder="Nhập ghi chú trao đổi với bệnh nhân/người nhà..." style="min-height:44px;flex:1;">
                        <button type="submit" class="btn btn-outline" id="sosAddNoteBtn" style="min-height:44px;white-space:nowrap;">Lưu ghi chú</button>
                    </div>
                </form>
                <div style="margin-top:var(--space-3);">
                    <div class="text-muted" style="font-size:var(--font-size-xs);font-weight:600;margin-bottom:6px;">GHI CHÚ ĐÃ LƯU (${notes.length})</div>
                    ${notes.length > 0 ? `
                        <div class="sos-timeline">
                            ${notes.map(n => `
                                <div class="sos-timeline-item">
                                    <div>${escapeHtml(n.text)}</div>
                                    <div class="text-muted" style="font-size:11px;margin-top:4px;">
                                        ${escapeHtml(n.staffName || 'Nhân viên')} • ${escapeHtml(formatVnDateTime(n.at))}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : '<div class="text-muted" style="font-size:var(--font-size-sm);">Chưa có ghi chú nào.</div>'}
                </div>
            </div>

            <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                <div class="text-muted" style="font-size:var(--font-size-xs);font-weight:600;margin-bottom:6px;">LỊCH SỬ CẬP NHẬT (${history.length})</div>
                <div class="sos-timeline" id="sosHistoryList">
                    ${history.map(h => `
                        <div class="sos-timeline-item">
                            <strong>${escapeHtml(h.actionLabel || 'Cập nhật')}</strong>
                            ${h.note ? `<div style="margin-top:2px;">${escapeHtml(h.note)}</div>` : ''}
                            <div class="text-muted" style="font-size:11px;margin-top:4px;">
                                ${escapeHtml(h.staffName || 'Hệ thống')} • ${escapeHtml(formatVnDateTime(h.at))}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#sosDrawerCloseBtn')?.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#sosCopyPhoneBtn')?.addEventListener('click', () => copyPhoneNumber(sos.phone));

    const errEl = panel.querySelector('#sosDrawerError');

    panel.querySelectorAll('.sos-transition-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (isMutating) return;
            const toStatus = btn.getAttribute('data-to-status');
            const note = panel.querySelector('#sosStatusNoteInput')?.value || '';
            isMutating = true;
            btn.disabled = true;
            if (errEl) errEl.textContent = '';

            try {
                const res = await api.patch(`/sos/${sos.id}/status`, { toStatus, note });
                Toast.success(res.message || 'Đã cập nhật trạng thái SOS.');
                await loadSosList({ silent: true });
                if (res.data) openSosDetailDrawer(res.data);
            } catch (err) {
                if (errEl) errEl.textContent = err?.message || 'Không thể cập nhật trạng thái.';
                btn.disabled = false;
            } finally {
                isMutating = false;
            }
        });
    });

    panel.querySelector('#sosAddNoteForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isMutating) return;
        const input = panel.querySelector('#sosNewNoteInput');
        const text = String(input?.value || '').trim();
        if (!text) {
            if (errEl) errEl.textContent = 'Vui lòng nhập nội dung ghi chú.';
            return;
        }
        const addBtn = panel.querySelector('#sosAddNoteBtn');
        isMutating = true;
        if (addBtn) addBtn.disabled = true;
        if (errEl) errEl.textContent = '';

        try {
            const res = await api.post(`/sos/${sos.id}/notes`, { text });
            Toast.success(res.message || 'Đã thêm ghi chú.');
            await loadSosList({ silent: true });
            if (res.data) openSosDetailDrawer(res.data);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể thêm ghi chú.';
            if (addBtn) addBtn.disabled = false;
        } finally {
            isMutating = false;
        }
    });

    panel.querySelector('#sosDrawerCloseBtn')?.focus();
}

function renderShellAndFilters() {
    const root = document.getElementById('sosMainView');
    if (!root) return;

    root.innerHTML = `
        <section class="sos-header">
            <div>
                <h2>Tiếp nhận & Xử lý Cảnh báo SOS</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Theo dõi yêu cầu khẩn cấp, liên hệ bệnh nhân/người nhà và cập nhật tiến độ xử lý.</p>
            </div>
            <button type="button" class="btn btn-outline" id="sosRefreshBtn" style="min-height:44px;">
                <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                <span>Làm mới</span>
            </button>
        </section>

        <div id="sosNewAlertBanner"></div>

        <section class="sos-summary-grid" aria-label="Bộ đếm trạng thái SOS">
            <div class="sos-summary-card">
                <div class="sos-summary-label">Chưa hoàn thành xử lý</div>
                <div class="sos-summary-val" id="sosSumUnhandled" style="color:var(--danger);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Mới tiếp nhận</div>
                <div class="sos-summary-val" id="sosSumNew" style="color:var(--danger);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Đang liên hệ / Xác nhận</div>
                <div class="sos-summary-val" id="sosSumInProgress" style="color:var(--warning);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Đã hoàn thành</div>
                <div class="sos-summary-val" id="sosSumCompleted" style="color:var(--success);">0</div>
            </div>
        </section>

        <section class="sos-card">
            <div class="sos-filters">
                <div class="form-group" style="margin:0;">
                    <label for="sosSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="sosSearchInput" class="form-input" placeholder="Mã SOS, tên bệnh nhân, SĐT, nội dung..." value="${escapeHtml(filterState.q)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="sosStatusFilter" class="form-label">Trạng thái</label>
                    <select id="sosStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="new">Mới tiếp nhận</option>
                        <option value="contacting">Đang liên hệ</option>
                        <option value="confirmed">Đã xác nhận</option>
                        <option value="dispatched">Đã điều phối hỗ trợ</option>
                        <option value="unreachable">Không liên lạc được</option>
                        <option value="completed">Hoàn thành</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="sosPriorityFilter" class="form-label">Mức độ ưu tiên</label>
                    <select id="sosPriorityFilter" class="form-select">
                        <option value="all">Tất cả mức độ</option>
                        <option value="critical">Khẩn cấp cao</option>
                        <option value="high">Ưu tiên cao</option>
                        <option value="medium">Trung bình</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="sosClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="sosTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('sosTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không có yêu cầu SOS phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc trạng thái hoặc mức độ ưu tiên.',
        columns: [
            {
                key: 'code',
                label: 'Mã & Thời gian',
                render: (_v, row) => `
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <strong>${escapeHtml(row.code)}</strong>
                        ${row.status === 'new' ? '<span class="sos-new-tag">MỚI</span>' : ''}
                    </div>
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.receivedAt))}</div>
                `
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân & Liên hệ',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.patientName)}</strong>
                    <div style="font-size:12px;">${escapeHtml(row.phone)}</div>
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(row.location || 'Không rõ vị trí')}</div>
                `
            },
            {
                key: 'description',
                label: 'Nội dung yêu cầu',
                render: (_v, row) => `<div style="max-width:240px;">${escapeHtml(row.description || '—')}</div>`
            },
            {
                key: 'priority',
                label: 'Ưu tiên',
                render: (_v, row) => renderStatusBadge(row.priority, { customMap: SOS_PRIORITY_MAP })
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: SOS_STATUS_MAP })
            },
            {
                key: 'assignedStaffName',
                label: 'Nhân viên tiếp nhận',
                render: (_v, row) => escapeHtml(row.assignedStaffName || 'Chưa tiếp nhận')
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => {
                    const telHref = `tel:${String(row.phone || '').replace(/[^\d+]/g, '')}`;
                    return `
                        <div class="sos-actions-cell">
                            <a href="${escapeHtml(telHref)}" class="btn btn-sm btn-outline" aria-label="Gọi ${escapeHtml(row.phone)}">Gọi</a>
                            <button type="button" class="btn btn-sm btn-outline sos-btn-copy" data-phone="${escapeHtml(row.phone)}">Copy</button>
                            <button type="button" class="btn btn-sm btn-primary sos-btn-detail" data-sos-id="${escapeHtml(String(row.id))}">Xử lý</button>
                        </div>
                    `;
                }
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const copyBtn = e.target.closest('.sos-btn-copy');
        if (copyBtn) {
            copyPhoneNumber(copyBtn.getAttribute('data-phone'));
            return;
        }
        const detailBtn = e.target.closest('.sos-btn-detail');
        if (detailBtn) {
            const sos = sosListState.find(s => String(s.id) === detailBtn.getAttribute('data-sos-id'));
            if (sos) openSosDetailDrawer(sos, detailBtn);
        }
    });

    document.getElementById('sosRefreshBtn')?.addEventListener('click', () => {
        loadSosList({ showToast: true });
    });
    document.getElementById('sosSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        loadSosList({ silent: true });
    });
    document.getElementById('sosStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadSosList({ silent: true });
    });
    document.getElementById('sosPriorityFilter')?.addEventListener('change', (e) => {
        filterState.priority = e.target.value;
        loadSosList({ silent: true });
    });
    document.getElementById('sosClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.status = 'all';
        filterState.priority = 'all';
        document.getElementById('sosSearchInput').value = '';
        document.getElementById('sosStatusFilter').value = 'all';
        document.getElementById('sosPriorityFilter').value = 'all';
        loadSosList({ silent: true });
    });

    if (window.lucide) window.lucide.createIcons();
}

function updateSummaryAndBanner() {
    const s = summaryState || {};
    const unhandledEl = document.getElementById('sosSumUnhandled');
    const newEl = document.getElementById('sosSumNew');
    const progEl = document.getElementById('sosSumInProgress');
    const compEl = document.getElementById('sosSumCompleted');

    if (unhandledEl) unhandledEl.textContent = String(s.unhandledCount ?? 0);
    if (newEl) newEl.textContent = String(s.newCount ?? 0);
    if (progEl) progEl.textContent = String((s.contactingCount || 0) + (s.confirmedCount || 0) + (s.dispatchedCount || 0));
    if (compEl) compEl.textContent = String(s.completedCount ?? 0);

    const bannerEl = document.getElementById('sosNewAlertBanner');
    if (bannerEl) {
        if ((s.newCount || 0) > 0) {
            bannerEl.innerHTML = `
                <div class="sos-alert-banner" role="alert">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <i data-lucide="siren" style="width:20px;height:20px;color:var(--danger);"></i>
                        <span><strong>Có ${s.newCount} yêu cầu SOS mới tiếp nhận</strong> đang chờ lễ tân liên hệ và xác nhận.</span>
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" id="sosFilterOnlyNewBtn" style="min-height:36px;">Xem SOS mới</button>
                </div>
            `;
            bannerEl.querySelector('#sosFilterOnlyNewBtn')?.addEventListener('click', () => {
                filterState.status = 'new';
                const sel = document.getElementById('sosStatusFilter');
                if (sel) sel.value = 'new';
                loadSosList({ silent: true });
            });
            if (window.lucide) window.lucide.createIcons();
        } else {
            bannerEl.innerHTML = '';
        }
    }
}

async function loadSosList({ silent = false, showToast = false } = {}) {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.status !== 'all') params.set('status', filterState.status);
        if (filterState.priority !== 'all') params.set('priority', filterState.priority);
        const res = await api.get(`/sos?${params.toString()}`);
        sosListState = Array.isArray(res.data) ? res.data : [];
        summaryState = res.summary || {};

        // Detect newly arrived SOS requests (across all records even when filtered)
        const incomingNewIds = Array.isArray(summaryState.newIds)
            ? summaryState.newIds.map(Number)
            : sosListState.filter(i => i.status === 'new').map(i => Number(i.id));
        const currentNewIds = new Set(incomingNewIds);
        if (knownNewIds !== null) {
            let newArrivedCount = 0;
            for (const id of currentNewIds) {
                if (!knownNewIds.has(id)) {
                    newArrivedCount += 1;
                }
            }
            if (newArrivedCount > 0) {
                Toast.warning(`Có yêu cầu SOS mới (${newArrivedCount} yêu cầu vừa tiếp nhận)!`);
            }
        }
        knownNewIds = currentNewIds;

        updateSummaryAndBanner();
        dataTableInstance?.setData(sosListState);

        if (activeSosId !== null && !silent) {
            const refreshed = sosListState.find(i => Number(i.id) === Number(activeSosId));
            if (refreshed) openSosDetailDrawer(refreshed);
        }

        if (showToast) {
            Toast.success('Đã cập nhật danh sách SOS.');
        }
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách SOS.');
    }
}

function setupPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        if (!document.hidden) loadSosList({ silent: true });
    }, POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) loadSosList({ silent: true });
    });

    window.addEventListener('storage', (e) => {
        if (e.key === 'medismart_mock_sos') {
            loadSosList({ silent: false });
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('sosDrawerPanel')) {
            closeDetailDrawer();
        }
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['receptionist'], activePage: 'sos' });
    if (!shell) return;
    const root = document.getElementById('sosMainView');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        setupPolling();
        await loadSosList();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang SOS.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
