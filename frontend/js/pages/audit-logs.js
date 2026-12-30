/**
 * MediSmart - Admin Audit, Access & Login Logs Page (ES Module — CHỈ ĐỌC)
 * Nối BE thật: GET /api/audit-logs, GET /api/access-logs, GET /api/login-logs.
 * Phân trang DataTable, chỉ Admin truy cập, không hiển thị mật khẩu/token/OTP, escape XSS.
 */

import { initAdminShell } from './admin-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { escapeHtml } from '../utils/helpers.js';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const PAGE_SIZE = 15;
const SENSITIVE_RE = /(password|passwd|secret|token|otp|apikey|api_key|authorization)/i;

const state = {
    tab: 'audit', // 'audit' | 'access' | 'login'
    from: '',
    to: '',
    q: '',
    table: null,
    items: []
};

/**
 * Định dạng mốc thời gian ISO sang ngày giờ Việt Nam (UTC+7)
 */
function formatVnDateTime(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: VN_TIMEZONE,
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch {
        return String(isoStr);
    }
}

/**
 * Đệ quy che các trường nhạy cảm (mật khẩu, token, OTP, secret) trước khi hiển thị chi tiết nhật ký
 */
function sanitizeObj(val) {
    if (val === null || val === undefined) return val;
    if (Array.isArray(val)) return val.map(sanitizeObj);
    if (typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            out[k] = SENSITIVE_RE.test(k) ? '[REDACTED]' : sanitizeObj(v);
        }
        return out;
    }
    return val;
}

/**
 * Mở ngăn kéo (drawer) hiển thị chi tiết bất biến của một bản ghi nhật ký
 */
function openDetailDrawer(row) {
    document.getElementById('auditDetailBackdrop')?.remove();
    document.getElementById('auditDetailDrawer')?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'auditDetailBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.id = 'auditDetailDrawer';
    drawer.className = 'admin-form-drawer show';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');

    const safeDetail = sanitizeObj(row.detail || row);
    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title">Chi tiết nhật ký #${escapeHtml(String(row.id))}</h3>
                <p class="admin-drawer-subtitle">${escapeHtml(formatVnDateTime(row.createdAt))} (UTC+7)</p>
            </div>
            <button type="button" class="btn-icon" id="auditCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:12px;font-size:13px;">
            <div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-md);padding:12px;">
                <div><strong>Hành động / Trạng thái:</strong> ${escapeHtml(row.action || row.status || '—')}</div>
                <div><strong>Người thực hiện:</strong> ${escapeHtml(row.fullName || row.actorName || row.usernameAttempted || 'Hệ thống')}</div>
                ${row.entityType ? `<div><strong>Đối tượng:</strong> ${escapeHtml(row.entityType)} #${escapeHtml(String(row.entityId ?? ''))}</div>` : ''}
                ${row.patientCode ? `<div><strong>Bệnh nhân:</strong> ${escapeHtml(row.patientCode)} — ${escapeHtml(row.patientName || '')}</div>` : ''}
                ${row.ipAddress ? `<div><strong>IP:</strong> ${escapeHtml(row.ipAddress)}</div>` : ''}
            </div>
            <div>
                <div class="text-muted" style="font-size:11px;font-weight:600;margin-bottom:4px;">CHI TIẾT BẤT BIẾN (ĐÃ CHE TRƯỜNG NHẠY CẢM)</div>
                <pre style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-md);padding:10px;overflow:auto;font-size:12px;white-space:pre-wrap;">${escapeHtml(JSON.stringify(safeDetail, null, 2))}</pre>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    const close = () => {
        backdrop.remove();
        drawer.remove();
    };
    backdrop.addEventListener('click', close);
    drawer.querySelector('#auditCloseBtn')?.addEventListener('click', close);
}

/**
 * Render khung giao diện trang Nhật ký hệ thống gồm tab loại log, bộ lọc và vùng chứa bảng dữ liệu
 */
function renderShell() {
    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Nhật ký hệ thống (Chỉ đọc)</h2>
                <p class="admin-section-desc">Theo dõi toàn bộ thao tác thay đổi dữ liệu, truy cập hồ sơ y tế và lịch sử đăng nhập.</p>
            </div>
        </div>

        <div class="admin-tabs" role="tablist">
            <button type="button" class="admin-tab-btn is-active" data-log-tab="audit" role="tab">Thao tác hệ thống</button>
            <button type="button" class="admin-tab-btn" data-log-tab="access" role="tab">Truy cập hồ sơ y tế</button>
            <button type="button" class="admin-tab-btn" data-log-tab="login" role="tab">Lịch sử đăng nhập</button>
        </div>

        <section class="admin-datatable" style="padding:var(--space-4);margin-bottom:var(--space-4);">
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;">
                <div class="form-group" style="margin:0;flex:1;min-width:200px;">
                    <label for="logSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="logSearchInput" class="form-input" placeholder="Username, tên, hành động, đối tượng...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="logFromInput" class="form-label">Từ ngày</label>
                    <input type="date" id="logFromInput" class="form-input">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="logToInput" class="form-label">Đến ngày</label>
                    <input type="date" id="logToInput" class="form-input">
                </div>
                <button type="button" class="btn btn-primary" id="btnFilterLogs" style="min-height:42px;">Lọc</button>
                <button type="button" class="btn btn-outline" id="btnResetLogs" style="min-height:42px;">Xóa lọc</button>
            </div>
        </section>

        <section class="admin-datatable" style="padding:var(--space-4);">
            <div id="logsTableWrap"></div>
        </section>
    `;

    root.querySelectorAll('[data-log-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.tab = btn.dataset.logTab;
            root.querySelectorAll('[data-log-tab]').forEach((b) => b.classList.toggle('is-active', b === btn));
            loadLogs();
        });
    });

    document.getElementById('btnFilterLogs')?.addEventListener('click', () => {
        state.q = document.getElementById('logSearchInput')?.value.trim() || '';
        state.from = document.getElementById('logFromInput')?.value || '';
        state.to = document.getElementById('logToInput')?.value || '';
        loadLogs();
    });

    document.getElementById('btnResetLogs')?.addEventListener('click', () => {
        state.q = '';
        state.from = '';
        state.to = '';
        document.getElementById('logSearchInput').value = '';
        document.getElementById('logFromInput').value = '';
        document.getElementById('logToInput').value = '';
        loadLogs();
    });
}

/**
 * Trả về cấu hình cột bảng DataTable tương ứng với từng tab (audit / access / login)
 */
function getColumnsForTab(tab) {
    if (tab === 'access') {
        return [
            { key: 'createdAt', label: 'Thời gian (UTC+7)', render: (v) => escapeHtml(formatVnDateTime(v)) },
            { key: 'actorName', label: 'Người truy cập', render: (_v, r) => `<strong>${escapeHtml(r.actorName || r.username || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(r.actorRole || '')}</div>` },
            { key: 'action', label: 'Thao tác', render: (v) => `<span class="badge badge-info">${escapeHtml(v)}</span>` },
            { key: 'patientCode', label: 'Hồ sơ bệnh nhân', render: (_v, r) => `${escapeHtml(r.patientCode || '—')} — ${escapeHtml(r.patientName || '')}${r.recordId ? ` (BA-${r.recordId})` : ''}` }
        ];
    }
    if (tab === 'login') {
        return [
            { key: 'createdAt', label: 'Thời gian (UTC+7)', render: (v) => escapeHtml(formatVnDateTime(v)) },
            { key: 'usernameAttempted', label: 'Tài khoản thử đăng nhập', render: (_v, r) => `<strong>${escapeHtml(r.usernameAttempted || '—')}</strong>${r.fullName ? `<div class="text-muted" style="font-size:11px;">${escapeHtml(r.fullName)}</div>` : ''}` },
            {
                key: 'status',
                label: 'Kết quả',
                render: (v) => {
                    const cls = v === 'success' ? 'badge-success' : v === 'locked' ? 'badge-danger' : 'badge-warning';
                    return `<span class="badge ${cls}">${escapeHtml(v)}</span>`;
                }
            },
            { key: 'ipAddress', label: 'IP', render: (v) => escapeHtml(v || '—') }
        ];
    }
    return [
        { key: 'createdAt', label: 'Thời gian (UTC+7)', render: (v) => escapeHtml(formatVnDateTime(v)) },
        { key: 'fullName', label: 'Người thực hiện', render: (_v, r) => `<strong>${escapeHtml(r.fullName || r.username || 'Hệ thống')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(r.userRole || '')}</div>` },
        { key: 'action', label: 'Hành động', render: (v) => `<span class="badge badge-primary">${escapeHtml(v)}</span>` },
        { key: 'entityType', label: 'Đối tượng', render: (_v, r) => `${escapeHtml(r.entityType || '—')}${r.entityId ? ` #${escapeHtml(String(r.entityId))}` : ''}` },
        {
            key: 'id',
            label: 'Chi tiết',
            render: (v) => `<button type="button" class="btn btn-sm btn-outline log-btn-detail" data-log-id="${escapeHtml(String(v))}">Xem</button>`
        }
    ];
}

/**
 * Gọi API nhật ký tương ứng (/audit-logs, /access-logs hoặc /login-logs) theo bộ lọc hiện tại
 */
async function loadLogs() {
    const wrap = document.getElementById('logsTableWrap');
    if (!wrap) return;

    const endpoint = state.tab === 'access' ? '/access-logs' : state.tab === 'login' ? '/login-logs' : '/audit-logs';
    const params = new URLSearchParams({ limit: '200' });
    if (state.q) params.set('q', state.q);
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);

    state.table = new DataTable({
        container: wrap,
        searchable: false,
        pageSize: PAGE_SIZE,
        emptyTitle: 'Không có bản ghi nhật ký phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc thời gian hoặc từ khóa.',
        columns: getColumnsForTab(state.tab)
    });

    try {
        const res = await api.get(`${endpoint}?${params.toString()}`);
        state.items = Array.isArray(res?.data) ? res.data : [];
        state.table.setData(state.items);
    } catch (err) {
        state.table.setError(err?.message || 'Không thể tải nhật ký hệ thống.');
    }
}

// Khởi tạo shell Admin và nạp dữ liệu nhật ký khi DOM đã sẵn sàng
document.addEventListener('DOMContentLoaded', async () => {
    if (!(await initAdminShell({ activePage: 'audit-logs' }))) return;
    renderShell();
    document.getElementById('logsTableWrap')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.log-btn-detail');
        if (!btn) return;
        const row = state.items.find((x) => String(x.id) === btn.dataset.logId);
        if (row) openDetailDrawer(row);
    });
    await loadLogs();
});
