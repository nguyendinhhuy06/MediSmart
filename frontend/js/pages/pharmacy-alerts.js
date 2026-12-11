/**
 * MediSmart - Trang Cảnh báo Kho Dược (Dược sĩ)
 * Tự động tổng hợp từ HSD, tồn kho, trạng thái thuốc, lô và đơn thuốc; chống trùng lặp.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const SEVERITY_MAP = {
    critical: { label: 'Nguy hiểm (Critical)', variant: 'danger' },
    warning: { label: 'Cần chú ý (Warning)', variant: 'warning' },
    info: { label: 'Thông tin (Info)', variant: 'info' }
};

const ALERT_STATUS_MAP = {
    pending: { label: 'Chờ xử lý', variant: 'danger' },
    acknowledged: { label: 'Đã tiếp nhận', variant: 'warning' },
    resolved: { label: 'Đã hoàn thành', variant: 'success' }
};

let alertsState = [];
let summaryState = {};
let dataTableInstance = null;
let activeTrigger = null;
let isMutating = false;

const filterState = {
    q: '',
    type: 'all',
    severity: 'all',
    status: 'all'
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

function closeDrawer() {
    document.getElementById('alDrawerBackdrop')?.remove();
    document.getElementById('alDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

function openAlertDetailDrawer(alertItem, triggerEl) {
    closeDrawer();
    isMutating = false;
    activeTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'alDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'alDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'alDetailTitle');

    const notes = Array.isArray(alertItem.notes) ? alertItem.notes.slice().reverse() : [];
    const needsBatchLock = alertItem.type === 'expired' && alertItem.batchId && !alertItem.exportLocked;

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="alDetailTitle">Chi tiết cảnh báo ${escapeHtml(alertItem.code)}</h3>
                <p class="admin-drawer-subtitle">${escapeHtml(alertItem.typeLabel)} • ${escapeHtml(formatVnDateTime(alertItem.createdAt))}</p>
            </div>
            <button type="button" class="btn-icon" id="alDrawerCloseBtn" aria-label="Đóng chi tiết cảnh báo">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${renderStatusBadge(alertItem.severity, { customMap: SEVERITY_MAP })}</span>
                <span>${renderStatusBadge(alertItem.status, { customMap: ALERT_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:120px 1fr;gap:6px;">
                <span class="text-muted">Mã cảnh báo:</span><strong>${escapeHtml(alertItem.code)}</strong>
                <span class="text-muted">Loại cảnh báo:</span><strong>${escapeHtml(alertItem.typeLabel)}</strong>
                <span class="text-muted">Thuốc / Đơn:</span><strong>${escapeHtml(alertItem.medicineName || '—')}</strong>
                <span class="text-muted">Mã lô:</span><span>${escapeHtml(alertItem.batchCode || 'Không áp dụng')}</span>
                <span class="text-muted">Người xử lý:</span><span>${escapeHtml(alertItem.handledBy || 'Chưa tiếp nhận')}</span>
            </div>

            <div style="background:${alertItem.severity === 'critical' ? 'var(--danger-light)' : 'var(--warning-light)'};border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);">
                <strong>Nội dung cảnh báo:</strong>
                <div style="margin-top:4px;">${escapeHtml(alertItem.message)}</div>
            </div>

            ${needsBatchLock ? `
                <div style="background:var(--danger-light);border:1px solid var(--danger);border-radius:var(--radius-md);padding:var(--space-3);">
                    <div style="color:var(--danger);font-weight:600;margin-bottom:6px;">Lô hết hạn vẫn đang được phép xuất!</div>
                    <div style="font-size:12px;margin-bottom:8px;">Theo quy tắc an toàn, cần khóa xuất lô trước khi đánh dấu hoàn thành cảnh báo này.</div>
                    <button type="button" class="btn btn-danger btn-sm" id="alLockExpiredBatchBtn" style="min-height:40px;">Khóa xuất lô ${escapeHtml(alertItem.batchCode)}</button>
                </div>
            ` : ''}

            <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${alertItem.status === 'pending' ? `
                    <button type="button" class="btn btn-outline" id="alAckBtn" style="min-height:44px;">Đánh dấu đã tiếp nhận</button>
                ` : ''}
                ${alertItem.status !== 'resolved' ? `
                    <button type="button" class="btn btn-primary" id="alResolveBtn" style="min-height:44px;">Đánh dấu hoàn thành</button>
                ` : ''}
                <a href="${escapeHtml(alertItem.targetPage || 'medicines.html')}" class="btn btn-outline" style="min-height:44px;">Mở trang liên quan →</a>
            </div>

            <div id="alDrawerError" class="form-error" role="alert"></div>

            <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                <form id="alNoteForm" style="display:flex;flex-direction:column;gap:8px;">
                    <label for="alNoteInput" class="form-label" style="margin:0;">Thêm ghi chú xử lý</label>
                    <div style="display:flex;gap:8px;">
                        <input type="text" id="alNoteInput" class="form-input" placeholder="Nhập hướng xử lý, biên bản kiểm kê..." style="min-height:44px;flex:1;">
                        <button type="submit" class="btn btn-outline" id="alSaveNoteBtn" style="min-height:44px;white-space:nowrap;">Lưu ghi chú</button>
                    </div>
                </form>

                <div style="margin-top:var(--space-3);">
                    <div class="text-muted" style="font-size:11px;font-weight:600;margin-bottom:6px;">LỊCH SỬ GHI CHÚ (${notes.length})</div>
                    ${notes.length ? `
                        <div style="display:flex;flex-direction:column;gap:6px;" id="alNotesList">
                            ${notes.map(n => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:8px 10px;">
                                    <div>${escapeHtml(n.text)}</div>
                                    <div class="text-muted" style="font-size:11px;margin-top:4px;">${escapeHtml(n.staffName || 'Dược sĩ')} • ${escapeHtml(formatVnDateTime(n.at))}</div>
                                </div>
                            `).join('')}
                        </div>
                    ` : '<div class="text-muted" style="font-size:12px;">Chưa có ghi chú xử lý nào.</div>'}
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeDrawer);
    panel.querySelector('#alDrawerCloseBtn')?.addEventListener('click', closeDrawer);

    const errEl = panel.querySelector('#alDrawerError');

    const runAction = async (action, note = '') => {
        if (isMutating) return;
        isMutating = true;
        if (errEl) errEl.textContent = '';
        try {
            const res = await api.patch(`/pharmacy/alerts/${encodeURIComponent(alertItem.key)}`, { action, note });
            Toast.success(res.message || 'Đã cập nhật cảnh báo.');
            isMutating = false;
            await loadAlerts();
            if (res.data) openAlertDetailDrawer(res.data);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể xử lý cảnh báo.';
        } finally {
            isMutating = false;
        }
    };

    panel.querySelector('#alAckBtn')?.addEventListener('click', () => runAction('acknowledge'));
    panel.querySelector('#alResolveBtn')?.addEventListener('click', () => runAction('resolve'));

    panel.querySelector('#alLockExpiredBatchBtn')?.addEventListener('click', async () => {
        if (isMutating) return;
        isMutating = true;
        if (errEl) errEl.textContent = '';
        try {
            const res = await api.post(`/pharmacy/batches/${alertItem.batchId}/lock-export`, {});
            Toast.success(res.message || 'Đã khóa xuất lô hết hạn.');
            isMutating = false;
            await loadAlerts();
            const refreshed = alertsState.find(a => a.key === alertItem.key);
            if (refreshed) openAlertDetailDrawer(refreshed);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể khóa xuất lô.';
        } finally {
            isMutating = false;
        }
    });

    panel.querySelector('#alNoteForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const txt = panel.querySelector('#alNoteInput')?.value.trim();
        if (!txt) {
            if (errEl) errEl.textContent = 'Vui lòng nhập nội dung ghi chú.';
            return;
        }
        runAction('note', txt);
    });

    panel.querySelector('#alDrawerCloseBtn')?.focus();
}

function renderShellAndFilters() {
    const root = document.getElementById('pharmacyAlertsRoot');
    if (!root) return;

    root.innerHTML = `
        <section class="al-header">
            <div>
                <h2>Cảnh báo Kho Dược</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Cảnh báo được tổng hợp tự động từ hạn sử dụng, tồn kho, trạng thái thuốc, lô và đơn thuốc.</p>
            </div>
            <button type="button" class="btn btn-outline" id="alRefreshBtn" style="min-height:44px;">
                <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i>
                <span>Làm mới</span>
            </button>
        </section>

        <section class="al-kpi-grid" aria-label="Tổng quan cảnh báo">
            <div class="al-kpi-card">
                <div class="al-kpi-label">Tổng cảnh báo</div>
                <div class="al-kpi-val" id="alSumTotal">0</div>
            </div>
            <div class="al-kpi-card">
                <div class="al-kpi-label">Nguy hiểm (Critical)</div>
                <div class="al-kpi-val" id="alSumCritical" style="color:var(--danger);">0</div>
            </div>
            <div class="al-kpi-card">
                <div class="al-kpi-label">Cần chú ý (Warning)</div>
                <div class="al-kpi-val" id="alSumWarning" style="color:var(--warning);">0</div>
            </div>
            <div class="al-kpi-card">
                <div class="al-kpi-label">Chờ xử lý</div>
                <div class="al-kpi-val" id="alSumPending" style="color:var(--primary);">0</div>
            </div>
        </section>

        <section class="al-card">
            <div class="al-filters">
                <div class="form-group" style="margin:0;">
                    <label for="alSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="alSearchInput" class="form-input" placeholder="Mã cảnh báo, tên thuốc, mã lô...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="alTypeFilter" class="form-label">Nhóm cảnh báo</label>
                    <select id="alTypeFilter" class="form-select">
                        <option value="all">Tất cả nhóm</option>
                        <option value="expiring_soon">Thuốc sắp hết hạn</option>
                        <option value="expired">Thuốc đã hết hạn</option>
                        <option value="low_stock">Thuốc sắp hết tồn kho</option>
                        <option value="out_of_stock">Thuốc hết tồn kho</option>
                        <option value="batch_issue">Lô thuốc có vấn đề</option>
                        <option value="rx_unavailable">Đơn thuốc không thể cấp phát</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="alSeverityFilter" class="form-label">Mức độ</label>
                    <select id="alSeverityFilter" class="form-select">
                        <option value="all">Tất cả mức độ</option>
                        <option value="critical">Critical</option>
                        <option value="warning">Warning</option>
                        <option value="info">Info</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="alStatusFilter" class="form-label">Trạng thái xử lý</label>
                    <select id="alStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="pending">Chờ xử lý</option>
                        <option value="acknowledged">Đã tiếp nhận</option>
                        <option value="resolved">Đã hoàn thành</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="alClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="alTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('alTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không có cảnh báo phù hợp',
        emptyDescription: 'Kho dược hiện đang ổn định theo điều kiện lọc.',
        columns: [
            {
                key: 'code',
                label: 'Mã & Thời gian',
                render: (_v, row) => `<strong>${escapeHtml(row.code)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt))}</div>`
            },
            {
                key: 'typeLabel',
                label: 'Loại cảnh báo',
                render: (_v, row) => escapeHtml(row.typeLabel)
            },
            {
                key: 'medicineName',
                label: 'Thuốc / Lô',
                render: (_v, row) => `<strong>${escapeHtml(row.medicineName || '—')}</strong>${row.batchCode ? `<div class="text-muted" style="font-size:11px;">Lô: ${escapeHtml(row.batchCode)}</div>` : ''}`
            },
            {
                key: 'message',
                label: 'Nội dung',
                render: (_v, row) => `<div style="max-width:260px;">${escapeHtml(row.message)}</div>`
            },
            {
                key: 'severity',
                label: 'Mức độ',
                render: (_v, row) => renderStatusBadge(row.severity, { customMap: SEVERITY_MAP })
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: ALERT_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `<button type="button" class="btn btn-sm btn-primary al-btn-detail" data-al-key="${escapeHtml(row.key)}" style="white-space:nowrap;">Xử lý</button>`
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('.al-btn-detail');
        if (!btn) return;
        const found = alertsState.find(a => a.key === btn.getAttribute('data-al-key'));
        if (found) openAlertDetailDrawer(found, btn);
    });

    document.getElementById('alRefreshBtn')?.addEventListener('click', () => loadAlerts({ showToast: true }));
    document.getElementById('alSearchInput')?.addEventListener('input', (e) => { filterState.q = e.target.value; loadAlerts(); });
    document.getElementById('alTypeFilter')?.addEventListener('change', (e) => { filterState.type = e.target.value; loadAlerts(); });
    document.getElementById('alSeverityFilter')?.addEventListener('change', (e) => { filterState.severity = e.target.value; loadAlerts(); });
    document.getElementById('alStatusFilter')?.addEventListener('change', (e) => { filterState.status = e.target.value; loadAlerts(); });
    document.getElementById('alClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.type = 'all';
        filterState.severity = 'all';
        filterState.status = 'all';
        document.getElementById('alSearchInput').value = '';
        document.getElementById('alTypeFilter').value = 'all';
        document.getElementById('alSeverityFilter').value = 'all';
        document.getElementById('alStatusFilter').value = 'all';
        loadAlerts();
    });

    if (window.lucide) window.lucide.createIcons();
}

function updateSummary() {
    const s = summaryState || {};
    document.getElementById('alSumTotal').textContent = String(s.total ?? 0);
    document.getElementById('alSumCritical').textContent = String(s.criticalCount ?? 0);
    document.getElementById('alSumWarning').textContent = String(s.warningCount ?? 0);
    document.getElementById('alSumPending').textContent = String(s.pendingCount ?? 0);
}

async function loadAlerts({ showToast = false } = {}) {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.type !== 'all') params.set('type', filterState.type);
        if (filterState.severity !== 'all') params.set('severity', filterState.severity);
        if (filterState.status !== 'all') params.set('status', filterState.status);

        const res = await api.get(`/pharmacy/alerts?${params.toString()}`);
        alertsState = Array.isArray(res.data) ? res.data : [];
        summaryState = res.summary || {};
        updateSummary();
        dataTableInstance?.setData(alertsState);
        if (showToast) Toast.success('Đã làm mới danh sách cảnh báo.');
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách cảnh báo.');
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('alDrawerPanel')) {
        closeDrawer();
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['pharmacist'], activePage: 'pharmacy-alerts' });
    if (!shell) return;
    const root = document.getElementById('pharmacyAlertsRoot');
    if (root) renderSkeleton(root, 4);

    try {
        renderShellAndFilters();
        await loadAlerts();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Cảnh báo kho.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
