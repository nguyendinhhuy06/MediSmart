/**
 * MediSmart - Trang Tiếp nhận & Xử lý Yêu cầu SOS (Lễ tân / Bác sĩ / Admin)
 * Nối BE thật: GET /api/emergency-requests, GET /api/emergency-requests/:id,
 * PATCH /api/emergency-requests/:id/status.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 8000;

const SOS_STATUS_MAP = {
    new: { label: 'Mới tiếp nhận', variant: 'danger' },
    processing: { label: 'Đang xử lý', variant: 'warning' },
    contacted: { label: 'Đã liên hệ', variant: 'info' },
    closed: { label: 'Đã đóng', variant: 'success' }
};

const SOS_ALLOWED_TRANSITIONS = {
    new: [
        { to: 'processing', label: 'Tiếp nhận xử lý', primary: true },
        { to: 'contacted', label: 'Đã liên hệ hỗ trợ' },
        { to: 'closed', label: 'Đóng yêu cầu' }
    ],
    processing: [
        { to: 'contacted', label: 'Đã liên hệ hỗ trợ', primary: true },
        { to: 'closed', label: 'Hoàn tất & Đóng yêu cầu' }
    ],
    contacted: [
        { to: 'closed', label: 'Hoàn tất & Đóng yêu cầu', primary: true },
        { to: 'processing', label: 'Chuyển lại Đang xử lý' }
    ],
    closed: []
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
    status: 'all'
};

/** Định dạng chuỗi thời gian ISO sang dd/mm/yyyy HH:mm theo giờ Việt Nam. */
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

/** Sao chép số điện thoại người liên hệ SOS vào clipboard. */
async function copyPhoneNumber(phone) {
    const clean = String(phone || '').trim();
    if (!clean) return;
    try {
        await navigator.clipboard.writeText(clean);
        Toast.success(`Đã sao chép số điện thoại: ${clean}`);
    } catch {
        Toast.info(`Số điện thoại: ${clean}`);
    }
}

/** Đóng drawer chi tiết yêu cầu SOS và khôi phục focus về phần tử mở drawer. */
function closeDetailDrawer() {
    document.getElementById('sosDrawerBackdrop')?.remove();
    document.getElementById('sosDrawerPanel')?.remove();
    activeSosId = null;
    if (activeTriggerEl && typeof activeTriggerEl.focus === 'function') {
        activeTriggerEl.focus();
    }
    activeTriggerEl = null;
}

/**
 * Mở drawer xem chi tiết yêu cầu SOS (GET /api/emergency-requests/:id) và cập nhật tiến độ xử lý.
 * @param {number} sosId - ID yêu cầu SOS.
 * @param {HTMLElement} [triggerEl] - Phần tử nút kích hoạt.
 */
async function openSosDetailDrawer(sosId, triggerEl) {
    if (triggerEl) activeTriggerEl = triggerEl;
    document.getElementById('sosDrawerBackdrop')?.remove();
    document.getElementById('sosDrawerPanel')?.remove();
    activeSosId = sosId;

    const backdrop = document.createElement('div');
    backdrop.id = 'sosDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'sosDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'sosDetailTitle');

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="sosDetailTitle">Chi tiết yêu cầu SOS</h3>
                <p class="admin-drawer-subtitle">Đang tải thông tin và lịch sử xử lý...</p>
            </div>
            <button type="button" class="btn-icon" id="sosDrawerCloseBtn" aria-label="Đóng chi tiết SOS">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <div class="admin-drawer-body" id="sosDetailBody"></div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#sosDrawerCloseBtn')?.addEventListener('click', closeDetailDrawer);

    const bodyEl = panel.querySelector('#sosDetailBody');
    if (bodyEl) renderSkeleton(bodyEl, 3);

    let sos;
    try {
        const res = await api.get(`/emergency-requests/${sosId}`);
        sos = res?.data;
        if (!sos) throw new Error('Không tìm thấy yêu cầu SOS.');
    } catch (err) {
        if (bodyEl) {
            renderErrorState(bodyEl, {
                message: err?.message || 'Không thể tải chi tiết yêu cầu SOS.',
                onRetry: () => openSosDetailDrawer(sosId, activeTriggerEl)
            });
        }
        return;
    }

    renderSosDetailContent(panel, sos);
}

/**
 * Render nội dung chi tiết SOS, nút gọi/sao chép SĐT, các nút chuyển trạng thái và lịch sử xử lý.
 * @param {HTMLElement} panel - Phần tử drawer.
 * @param {Object} sos - Dữ liệu chi tiết yêu cầu SOS.
 */
function renderSosDetailContent(panel, sos) {
    const transitions = SOS_ALLOWED_TRANSITIONS[sos.status] || [];
    const logs = Array.isArray(sos.statusLogs) ? sos.statusLogs.slice().reverse() : [];
    const telHref = `tel:${String(sos.contactPhone || '').replace(/[^\d+]/g, '')}`;

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="sosDetailTitle">Chi tiết SOS ${escapeHtml(sos.requestCode || `SOS-${sos.id}`)}</h3>
                <p class="admin-drawer-subtitle">Gửi lúc ${escapeHtml(formatVnDateTime(sos.createdAt))}${sos.dueAt ? ` • Hạn phản hồi: ${escapeHtml(formatVnDateTime(sos.dueAt))}` : ''}</p>
            </div>
            <button type="button" class="btn-icon" id="sosDrawerCloseBtn" aria-label="Đóng chi tiết SOS">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-4);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${sos.isOverdue ? '<span class="badge badge-danger">⚠ QUÁ HẠN PHẢN HỒI</span>' : '<span class="badge badge-neutral">Trong hạn phản hồi</span>'}</span>
                <span>${renderStatusBadge(sos.status, { customMap: SOS_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:130px 1fr;gap:6px;font-size:var(--font-size-sm);">
                <span class="text-muted">Người liên hệ:</span><strong>${escapeHtml(sos.contactName || 'Khách khẩn cấp')}</strong>
                <span class="text-muted">Số điện thoại:</span><strong>${escapeHtml(sos.contactPhone || '—')}</strong>
                <span class="text-muted">Vị trí / Địa chỉ:</span><span>${escapeHtml(sos.locationText || 'Không cung cấp')}</span>
                <span class="text-muted">Nhân viên trực:</span><strong>${escapeHtml(sos.assignedToName || 'Chưa phân công')}</strong>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);">
                <a href="${escapeHtml(telHref)}" class="btn btn-primary" style="min-height:44px;flex:1;">
                    <i data-lucide="phone-call" style="width:16px;height:16px;"></i>
                    <span>Gọi điện (${escapeHtml(sos.contactPhone || '')})</span>
                </a>
                <button type="button" class="btn btn-outline" id="sosCopyPhoneBtn" style="min-height:44px;">
                    <i data-lucide="copy" style="width:16px;height:16px;"></i>
                    <span>Sao chép SĐT</span>
                </button>
            </div>

            <div style="background:var(--danger-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                <div class="text-muted" style="font-size:var(--font-size-xs);font-weight:600;margin-bottom:4px;">NỘI DUNG YÊU CẦU SOS</div>
                <div style="font-size:var(--font-size-sm);color:var(--text-primary);">${escapeHtml(sos.message || 'Không có mô tả chi tiết.')}</div>
            </div>

            <div>
                <div style="font-size:var(--font-size-sm);font-weight:600;margin-bottom:var(--space-2);">Cập nhật trạng thái xử lý</div>
                ${
                    transitions.length > 0
                        ? `<div class="form-group" style="margin-bottom:var(--space-2);">
                            <label for="sosStatusNoteInput" class="form-label">Ghi chú xử lý (tùy chọn)</label>
                            <input type="text" id="sosStatusNoteInput" class="form-input" maxlength="255" placeholder="Ví dụ: Đã gọi hướng dẫn sơ cứu và gọi xe cấp cứu..." style="min-height:44px;">
                        </div>
                        <div class="sos-transition-grid">
                            ${transitions
                                .map(
                                    (t) => `
                                <button type="button" class="btn ${t.primary ? 'btn-primary' : 'btn-outline'} sos-transition-btn" data-to-status="${escapeHtml(t.to)}">
                                    ${escapeHtml(t.label)}
                                </button>
                            `
                                )
                                .join('')}
                        </div>`
                        : '<div class="text-muted" style="font-size:var(--font-size-sm);">Yêu cầu SOS này đã đóng.</div>'
                }
                <div id="sosDrawerError" class="form-error" role="alert" style="margin-top:6px;"></div>
            </div>

            <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                <div class="text-muted" style="font-size:var(--font-size-xs);font-weight:600;margin-bottom:6px;">LỊCH SỬ TRẠNG THÁI (${logs.length})</div>
                <div class="sos-timeline" id="sosHistoryList">
                    ${
                        logs.length > 0
                            ? logs
                                  .map(
                                      (h) => `
                                <div class="sos-timeline-item">
                                    <strong>${escapeHtml(SOS_STATUS_MAP[h.newStatus]?.label || h.newStatus)}</strong>
                                    ${h.note ? `<div style="margin-top:2px;">${escapeHtml(h.note)}</div>` : ''}
                                    <div class="text-muted" style="font-size:11px;margin-top:4px;">
                                        ${escapeHtml(h.changedByName || 'Hệ thống')} • ${escapeHtml(formatVnDateTime(h.changedAt))}
                                    </div>
                                </div>
                            `
                                  )
                                  .join('')
                            : '<div class="text-muted" style="font-size:var(--font-size-sm);">Chưa có nhật ký cập nhật.</div>'
                    }
                </div>
            </div>
        </div>
    `;

    refreshIcons();
    panel.querySelector('#sosDrawerCloseBtn')?.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#sosCopyPhoneBtn')?.addEventListener('click', () => copyPhoneNumber(sos.contactPhone));

    const errEl = panel.querySelector('#sosDrawerError');

    // Chuyển trạng thái xử lý yêu cầu SOS qua PATCH /api/emergency-requests/:id/status
    panel.querySelectorAll('.sos-transition-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            if (isMutating) return;
            const nextStatus = btn.getAttribute('data-to-status');
            const note = panel.querySelector('#sosStatusNoteInput')?.value?.trim() || undefined;
            isMutating = true;
            btn.disabled = true;
            if (errEl) errEl.textContent = '';

            try {
                const res = await api.patch(`/emergency-requests/${sos.id}/status`, {
                    status: nextStatus,
                    note
                });
                Toast.success(res.message || 'Đã cập nhật trạng thái SOS.');
                await loadSosList({ silent: true });
                if (res.data) renderSosDetailContent(panel, res.data);
            } catch (err) {
                if (errEl) errEl.textContent = err?.message || 'Không thể cập nhật trạng thái SOS.';
                btn.disabled = false;
            } finally {
                isMutating = false;
            }
        });
    });

    panel.querySelector('#sosDrawerCloseBtn')?.focus();
}

/** Render tiêu đề, 4 thẻ thống kê SOS, bộ lọc và bảng DataTable. */
function renderShellAndFilters() {
    const root = document.getElementById('sosMainView') || document.getElementById('receptionSosRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="sos-header">
            <div>
                <h2>Tiếp nhận &amp; Xử lý Yêu cầu SOS</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Theo dõi cảnh báo khẩn cấp, thời hạn phản hồi và ghi nhận tiến độ xử lý theo thời gian thực.</p>
            </div>
            <button type="button" class="btn btn-outline" id="sosRefreshBtn" style="min-height:44px;">
                <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                <span>Làm mới</span>
            </button>
        </section>

        <section class="sos-summary-grid" aria-label="Thống kê yêu cầu SOS">
            <div class="sos-summary-card">
                <div class="sos-summary-label">Mới tiếp nhận</div>
                <div class="sos-summary-val" id="sosSumNew" style="color:var(--danger);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Đang xử lý / Đã liên hệ</div>
                <div class="sos-summary-val" id="sosSumActive" style="color:var(--warning);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Quá hạn phản hồi</div>
                <div class="sos-summary-val" id="sosSumOverdue" style="color:var(--danger);">0</div>
            </div>
            <div class="sos-summary-card">
                <div class="sos-summary-label">Đã đóng</div>
                <div class="sos-summary-val" id="sosSumClosed" style="color:var(--success);">0</div>
            </div>
        </section>

        <section class="sos-card">
            <div class="sos-filters">
                <div class="form-group" style="margin:0;">
                    <label for="sosSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="sosSearchInput" class="form-input" placeholder="Mã SOS, tên, SĐT, địa chỉ...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="sosStatusFilter" class="form-label">Trạng thái</label>
                    <select id="sosStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="new">Mới tiếp nhận</option>
                        <option value="processing">Đang xử lý</option>
                        <option value="contacted">Đã liên hệ</option>
                        <option value="closed">Đã đóng</option>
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
        emptyTitle: 'Không có yêu cầu SOS nào',
        emptyDescription: 'Hiện chưa có yêu cầu hỗ trợ khẩn cấp nào khớp bộ lọc.',
        columns: [
            {
                key: 'requestCode',
                label: 'Mã SOS & Thời gian',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.requestCode || `SOS-${row.id}`)}</strong>
                    ${row.isOverdue ? '<span class="badge badge-danger" style="margin-left:4px;">Quá hạn</span>' : ''}
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt))}</div>
                `
            },
            {
                key: 'contactName',
                label: 'Người liên hệ',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.contactName || 'Khách khẩn cấp')}</strong>
                    <div class="text-muted" style="font-size:11px;">${escapeHtml(row.contactPhone || '—')}</div>
                `
            },
            {
                key: 'message',
                label: 'Nội dung & Vị trí',
                render: (_v, row) => `
                    <div>${escapeHtml(row.message || '—')}</div>
                    ${row.locationText ? `<div class="text-muted" style="font-size:11px;">📍 ${escapeHtml(row.locationText)}</div>` : ''}
                `
            },
            {
                key: 'assignedToName',
                label: 'Nhân viên trực',
                render: (_v, row) => escapeHtml(row.assignedToName || 'Chưa tiếp nhận')
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: SOS_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `
                    <button type="button" class="btn btn-sm ${row.status === 'new' ? 'btn-primary' : 'btn-outline'} sos-btn-open" data-sos-id="${row.id}" style="white-space:nowrap;">
                        ${row.status === 'closed' ? 'Xem' : 'Xử lý'}
                    </button>
                `
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.sos-btn-open');
        if (!btn) return;
        const id = Number(btn.getAttribute('data-sos-id'));
        if (id) openSosDetailDrawer(id, btn);
    });

    document.getElementById('sosRefreshBtn')?.addEventListener('click', () => loadSosList({ silent: false }));

    let searchTimer = null;
    document.getElementById('sosSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadSosList({ silent: true }), 250);
    });
    document.getElementById('sosStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadSosList({ silent: true });
    });
    document.getElementById('sosClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.status = 'all';
        document.getElementById('sosSearchInput').value = '';
        document.getElementById('sosStatusFilter').value = 'all';
        loadSosList({ silent: true });
    });

    refreshIcons();
}

/** Cập nhật số lượng trên 4 thẻ thống kê SOS (mới, đang xử lý, quá hạn, đã đóng). */
function updateSummaryCards() {
    const s = summaryState || {};
    const elNew = document.getElementById('sosSumNew');
    const elAct = document.getElementById('sosSumActive');
    const elOvd = document.getElementById('sosSumOverdue');
    const elCls = document.getElementById('sosSumClosed');
    if (elNew) elNew.textContent = String(s.new ?? 0);
    if (elAct) elAct.textContent = String((s.processing ?? 0) + (s.contacted ?? 0));
    if (elOvd) elOvd.textContent = String(s.overdue ?? 0);
    if (elCls) elCls.textContent = String(s.closed ?? 0);
}

/**
 * Tải danh sách yêu cầu SOS từ GET /api/emergency-requests và cảnh báo Toast nếu có yêu cầu mới xuất hiện.
 * @param {Object} [options]
 * @param {boolean} [options.silent=true] - Ẩn thông báo lỗi Toast khi chạy polling ngầm.
 */
async function loadSosList({ silent = true } = {}) {
    try {
        const params = new URLSearchParams();
        if (filterState.status !== 'all') params.set('status', filterState.status);
        const qs = params.toString();
        const res = await api.get(`/emergency-requests${qs ? `?${qs}` : ''}`);
        const allItems = Array.isArray(res.data) ? res.data : [];
        summaryState = res.meta?.summary || {};
        updateSummaryCards();

        const q = filterState.q.trim().toLowerCase();
        sosListState = q
            ? allItems.filter(
                  (r) =>
                      String(r.requestCode || '').toLowerCase().includes(q) ||
                      String(r.contactName || '').toLowerCase().includes(q) ||
                      String(r.contactPhone || '').toLowerCase().includes(q) ||
                      String(r.locationText || '').toLowerCase().includes(q) ||
                      String(r.message || '').toLowerCase().includes(q)
              )
            : allItems;

        const currentNewIds = new Set(allItems.filter((r) => r.status === 'new').map((r) => r.id));
        if (knownNewIds !== null) {
            let newlyArrived = 0;
            for (const id of currentNewIds) {
                if (!knownNewIds.has(id)) newlyArrived += 1;
            }
            if (newlyArrived > 0) {
                Toast.error(`Có ${newlyArrived} yêu cầu SOS khẩn cấp mới vừa gửi tới!`);
            }
        }
        knownNewIds = currentNewIds;

        dataTableInstance?.setData(sosListState);
    } catch (err) {
        if (!silent) Toast.error(err?.message || 'Không thể tải danh sách SOS.');
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách yêu cầu SOS.');
    }
}

// Đóng drawer SOS khi nhấn phím Escape
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('sosDrawerPanel')) {
        closeDetailDrawer();
    }
});

// Khởi tạo trang Tiếp nhận & Xử lý Yêu cầu SOS và thiết lập polling mỗi 8 giây
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({
        allowedRoles: ['receptionist', 'doctor', 'admin'],
        activePage: 'sos'
    });
    if (!shell) return;

    const root = document.getElementById('sosMainView') || document.getElementById('receptionSosRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await loadSosList({ silent: true });
        pollTimer = setInterval(() => loadSosList({ silent: true }), POLL_INTERVAL_MS);
        window.addEventListener('beforeunload', () => {
            if (pollTimer) clearInterval(pollTimer);
        });
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Tiếp nhận SOS.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
