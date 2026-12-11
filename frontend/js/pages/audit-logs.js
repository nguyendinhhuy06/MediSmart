/**
 * MediSmart - Admin Audit Logs Controller (ES Module)
 * Trang Nhật ký hệ thống (CHỈ ĐỌC):
 * - 2 tab: Nhật ký thay đổi & Truy cập
 * - Bảng DataTable (mobile dạng card), lọc đồng bộ URL query, phân trang
 * - Drawer chi tiết bất biến: diff trước/sau, che trường nhạy cảm, sao chép mã bản ghi
 */

import { initAdminShell } from './admin-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { Toast } from '../components/toast.js';
import { computeAuditDiff, isSensitiveAuditKey } from '../utils/audit.js';
import { debounce, escapeHtml, formatCurrency } from '../utils/helpers.js';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const PAGE_SIZE = 12;

const ACTION_META = {
    UPDATE_SERVICE_PRICE: { label: 'Đổi giá dịch vụ', group: 'pricing', badgeClass: 'badge-warning' },
    CREATE_SERVICE: { label: 'Thêm dịch vụ', group: 'clinic', badgeClass: 'badge-info' },
    UPDATE_SERVICE: { label: 'Cập nhật dịch vụ', group: 'clinic', badgeClass: 'badge-info' },
    TOGGLE_SERVICE_STATUS: { label: 'Đổi trạng thái dịch vụ', group: 'clinic', badgeClass: 'badge-warning' },
    CREATE_SPECIALTY: { label: 'Thêm chuyên khoa', group: 'clinic', badgeClass: 'badge-info' },
    UPDATE_SPECIALTY: { label: 'Cập nhật chuyên khoa', group: 'clinic', badgeClass: 'badge-info' },
    TOGGLE_SPECIALTY_STATUS: { label: 'Đổi trạng thái chuyên khoa', group: 'clinic', badgeClass: 'badge-warning' },
    CREATE_DOCTOR: { label: 'Thêm bác sĩ', group: 'clinic', badgeClass: 'badge-info' },
    UPDATE_DOCTOR: { label: 'Cập nhật bác sĩ', group: 'clinic', badgeClass: 'badge-info' },
    CHANGE_DOCTOR_STATUS: { label: 'Đổi trạng thái bác sĩ', group: 'clinic', badgeClass: 'badge-warning' },
    UPDATE_DOCTOR_SCHEDULE: { label: 'Cập nhật lịch làm việc', group: 'clinic', badgeClass: 'badge-info' },
    ADD_DOCTOR_LEAVE: { label: 'Thêm lịch nghỉ phép', group: 'clinic', badgeClass: 'badge-warning' },
    DELETE_DOCTOR_LEAVE: { label: 'Xóa lịch nghỉ phép', group: 'clinic', badgeClass: 'badge-warning' },
    MARK_AFFECTED_APPOINTMENTS: { label: 'Đánh dấu lịch bị ảnh hưởng', group: 'clinic', badgeClass: 'badge-warning' },
    CREATE_USER: { label: 'Tạo tài khoản', group: 'account', badgeClass: 'badge-info' },
    UPDATE_USER: { label: 'Cập nhật tài khoản', group: 'account', badgeClass: 'badge-info' },
    CHANGE_USER_ROLE: { label: 'Đổi vai trò', group: 'account', badgeClass: 'badge-warning' },
    LOCK_ACCOUNT: { label: 'Khóa tài khoản', group: 'account', badgeClass: 'badge-danger' },
    UNLOCK_ACCOUNT: { label: 'Mở khóa tài khoản', group: 'account', badgeClass: 'badge-success' },
    RESET_PASSWORD: { label: 'Đặt lại mật khẩu', group: 'account', badgeClass: 'badge-warning' },
    DELETE_USER: { label: 'Xóa tài khoản', group: 'account', badgeClass: 'badge-danger' },
    UPDATE_CLINIC_SETTINGS: { label: 'Cập nhật cấu hình', group: 'settings', badgeClass: 'badge-info' },
    UPDATE_SOS_HOTLINE_SETTINGS: { label: 'Đổi hotline / giờ trực SOS', group: 'settings', badgeClass: 'badge-warning' },
    VIEW_RECORD: { label: 'Đã xem hồ sơ khám', group: 'record', badgeClass: 'badge-info' },
    CREATE_RECORD: { label: 'Đã bổ sung hồ sơ khám', group: 'record', badgeClass: 'badge-info' },
    LOGIN_SUCCESS: { label: 'Đăng nhập thành công', group: 'access', badgeClass: 'badge-success' },
    LOGIN_FAILED: { label: 'Đăng nhập thất bại', group: 'access', badgeClass: 'badge-danger' },
    LOGIN_LOCKED_ATTEMPT: { label: 'Tài khoản khóa cố đăng nhập', group: 'access', badgeClass: 'badge-danger' },
    LOGOUT: { label: 'Đăng xuất', group: 'access', badgeClass: 'badge-neutral' },
    CHANGE_PASSWORD: { label: 'Đổi mật khẩu', group: 'access', badgeClass: 'badge-warning' },
    VIEW_AUDIT_LOG: { label: 'Xem nhật ký hệ thống', group: 'access', badgeClass: 'badge-neutral' }
};

const ENTITY_LABELS = {
    service: 'Dịch vụ',
    doctor: 'Bác sĩ',
    specialty: 'Chuyên khoa',
    user: 'Tài khoản',
    setting: 'Cấu hình',
    record: 'Hồ sơ khám',
    auth: 'Xác thực'
};

const ROLE_LABELS = {
    admin: 'Quản trị viên',
    doctor: 'Bác sĩ',
    receptionist: 'Lễ tân / Thu ngân',
    pharmacist: 'Dược sĩ',
    cashier: 'Lễ tân / Thu ngân (cũ)',
    patient: 'Bệnh nhân',
    system: 'Hệ thống'
};

const FIELD_LABELS = {
    name: 'Tên hiển thị',
    fullName: 'Họ và tên',
    price: 'Giá dịch vụ',
    status: 'Trạng thái',
    role: 'Vai trò',
    email: 'Email',
    phone: 'Số điện thoại',
    room: 'Phòng khám',
    specialtyId: 'Chuyên khoa',
    description: 'Mô tả',
    category: 'Nhóm',
    hotlineDisplay: 'Hotline phòng khám',
    minCancelHours: 'Giờ hủy tối thiểu',
    shift: 'Ca làm việc',
    date: 'Ngày',
    reason: 'Lý do',
    mustChangePassword: 'Buộc đổi mật khẩu',
    recordCode: 'Mã hồ sơ',
    channel: 'Kênh truy cập',
    blocked: 'Trạng thái chặn',
    password: 'Mật khẩu',
    passwordHash: 'Mật khẩu',
    tempPassword: 'Mật khẩu tạm'
};

const state = {
    type: 'changes',
    actor: 'all',
    group: 'all',
    entity: 'all',
    from: '',
    to: '',
    q: '',
    page: 1,
    total: 0,
    items: [],
    table: null,
    activeDrawer: null,
    lastFocusedTrigger: null
};

export function formatVnDateTimeSeconds(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '—';
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: VN_TIMEZONE,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(d);
    const map = {};
    parts.forEach((p) => {
        if (p.type !== 'literal') map[p.type] = p.value;
    });
    return `${map.day}/${map.month}/${map.year} ${map.hour}:${map.minute}:${map.second}`;
}

function getVnDateInputStr(offsetDays = 0) {
    const dt = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(dt);
    const map = {};
    parts.forEach((p) => {
        if (p.type !== 'literal') map[p.type] = p.value;
    });
    return `${map.year}-${map.month}-${map.day}`;
}

function formatDiffValue(field, val) {
    if (isSensitiveAuditKey(field)) return 'đã thay đổi';
    if (val === null || val === undefined || val === '') return '—';
    if (field === 'price' && !isNaN(Number(val))) return formatCurrency(Number(val));
    if (field === 'role' && ROLE_LABELS[val]) return ROLE_LABELS[val];
    if (typeof val === 'boolean') return val ? 'Có' : 'Không';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
}

function buildAuditSummary(row) {
    const meta = ACTION_META[row.action];
    const actionLabel = meta ? meta.label : (row.action || 'Thao tác');
    const target = row.entityLabel || (row.entityId ? `#${row.entityId}` : '');

    if (row.action === 'UPDATE_SERVICE_PRICE') {
        const oldP = row.before?.price != null ? formatCurrency(Number(row.before.price)) : '—';
        const newP = row.after?.price != null ? formatCurrency(Number(row.after.price)) : '—';
        return `Đổi giá ${target}: ${oldP} → ${newP}`;
    }
    if (row.action === 'CHANGE_USER_ROLE') {
        const oldR = ROLE_LABELS[row.before?.role] || row.before?.role || '—';
        const newR = ROLE_LABELS[row.after?.role] || row.after?.role || '—';
        return `Đổi vai trò ${target}: ${oldR} → ${newR}`;
    }
    if (row.action === 'VIEW_RECORD') {
        return `Đã xem hồ sơ ${target}`;
    }
    if (row.action === 'CREATE_RECORD') {
        return `Đã bổ sung hồ sơ ${target}`;
    }
    if (row.entity === 'auth') {
        return row.reason ? `${actionLabel} (${row.reason})` : actionLabel;
    }
    if (target) {
        return row.reason ? `${actionLabel} ${target} — ${row.reason}` : `${actionLabel} ${target}`;
    }
    return row.reason || actionLabel;
}

function readFiltersFromUrl() {
    const params = new URLSearchParams(window.location.search);
    state.type = params.get('type') === 'access' ? 'access' : 'changes';
    state.actor = params.get('actor') || 'all';
    state.group = params.get('group') || 'all';
    state.entity = params.get('entity') || 'all';
    state.from = params.get('from') || '';
    state.to = params.get('to') || '';
    state.q = params.get('q') || '';
    state.page = Math.max(1, Number(params.get('page') || 1));
}

function syncFiltersToUrl() {
    const params = new URLSearchParams();
    if (state.type && state.type !== 'changes') params.set('type', state.type);
    if (state.actor && state.actor !== 'all') params.set('actor', state.actor);
    if (state.group && state.group !== 'all') params.set('group', state.group);
    if (state.entity && state.entity !== 'all') params.set('entity', state.entity);
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
    if (state.q.trim()) params.set('q', state.q.trim());
    if (state.page > 1) params.set('page', String(state.page));

    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
}

function applyStateToControls() {
    document.querySelectorAll('[data-audit-tab]').forEach((btn) => {
        const active = btn.dataset.auditTab === state.type;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    };
    setVal('auditFilterSearch', state.q);
    setVal('auditFilterActor', state.actor);
    setVal('auditFilterGroup', state.group);
    setVal('auditFilterEntity', state.entity);
    setVal('auditFilterFrom', state.from);
    setVal('auditFilterTo', state.to);

    updateActiveQuickRange();
}

function updateActiveQuickRange() {
    const today = getVnDateInputStr(0);
    const d7 = getVnDateInputStr(-6);
    const d30 = getVnDateInputStr(-29);

    let activeRange = '';
    if (!state.from && !state.to) activeRange = 'all';
    else if (state.from === today && state.to === today) activeRange = 'today';
    else if (state.from === d7 && state.to === today) activeRange = '7d';
    else if (state.from === d30 && state.to === today) activeRange = '30d';

    document.querySelectorAll('.audit-range-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.range === activeRange);
    });
}

async function populateActorFilter() {
    const select = document.getElementById('auditFilterActor');
    if (!select) return;
    try {
        const res = await api.get('/users');
        const users = res?.data || [];
        const optionsHtml = ['<option value="all">Tất cả người thực hiện</option>'];
        users.forEach((u) => {
            const label = u.status === 'locked' ? `${u.fullName} (đã khóa)` : u.fullName;
            optionsHtml.push(`<option value="${escapeHtml(String(u.id))}">${escapeHtml(label)}</option>`);
        });
        select.innerHTML = optionsHtml.join('');
        select.value = state.actor;
    } catch (e) {}
}

async function loadAuditLogs() {
    syncFiltersToUrl();
    state.table?.setLoading(true);
    const pagBar = document.getElementById('auditPaginationBar');
    if (pagBar) pagBar.style.display = 'none';

    try {
        const params = new URLSearchParams({
            type: state.type,
            page: String(state.page),
            pageSize: String(PAGE_SIZE)
        });
        if (state.actor !== 'all') params.set('actor', state.actor);
        if (state.group !== 'all') params.set('actionGroup', state.group);
        if (state.entity !== 'all') params.set('entity', state.entity);
        if (state.from) params.set('from', state.from);
        if (state.to) params.set('to', state.to);
        if (state.q.trim()) params.set('q', state.q.trim());

        const res = await api.get(`/audit-logs?${params.toString()}`);
        const payload = res?.data || res || {};
        state.items = Array.isArray(payload.items) ? payload.items : [];
        state.total = Number(payload.total ?? state.items.length);
        state.page = Number(payload.page ?? state.page);

        state.table?.setData(state.items);
        renderPagination();
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải danh sách nhật ký.');
    }
}

function renderPagination() {
    const pagBar = document.getElementById('auditPaginationBar');
    if (!pagBar) return;
    const totalPages = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
    if (state.total === 0) {
        pagBar.style.display = 'none';
        return;
    }

    const startIdx = (state.page - 1) * PAGE_SIZE + 1;
    const endIdx = Math.min(state.total, state.page * PAGE_SIZE);

    pagBar.style.display = 'flex';
    pagBar.innerHTML = `
        <span style="font-size: var(--font-size-sm); color: var(--text-secondary);">
            Hiển thị <strong>${startIdx}–${endIdx}</strong> / <strong>${state.total}</strong> bản ghi
        </span>
        <div style="display: flex; align-items: center; gap: var(--space-2);">
            <button type="button" class="btn btn-outline btn-sm" id="auditPrevPageBtn" ${state.page <= 1 ? 'disabled' : ''}>Trước</button>
            <span style="font-size: var(--font-size-sm); color: var(--text-primary);">Trang ${state.page} / ${totalPages}</span>
            <button type="button" class="btn btn-outline btn-sm" id="auditNextPageBtn" ${state.page >= totalPages ? 'disabled' : ''}>Sau</button>
        </div>
    `;

    document.getElementById('auditPrevPageBtn')?.addEventListener('click', () => {
        if (state.page > 1) {
            state.page -= 1;
            loadAuditLogs();
        }
    });
    document.getElementById('auditNextPageBtn')?.addEventListener('click', () => {
        if (state.page < totalPages) {
            state.page += 1;
            loadAuditLogs();
        }
    });
}

function closeDetailDrawer() {
    if (!state.activeDrawer) return;
    const { backdrop, drawer, onKeyDown } = state.activeDrawer;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    drawer.remove();
    document.body.style.overflow = '';
    state.activeDrawer = null;

    if (state.lastFocusedTrigger && typeof state.lastFocusedTrigger.focus === 'function') {
        state.lastFocusedTrigger.focus();
    }
    state.lastFocusedTrigger = null;
}

function openAuditDetailDrawer(record, triggerEl = null) {
    closeDetailDrawer();
    state.lastFocusedTrigger = triggerEl || document.activeElement;

    const meta = ACTION_META[record.action];
    const actionLabel = meta ? meta.label : record.action;
    const entityTypeLabel = ENTITY_LABELS[record.entity] || record.entity || '—';
    const roleLabel = ROLE_LABELS[record.actor?.role] || record.actor?.role || '—';
    const diffs = computeAuditDiff(record.before, record.after);

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop admin-drawer-backdrop show';

    const drawer = document.createElement('aside');
    drawer.className = 'admin-form-drawer show';
    drawer.id = 'auditDetailDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-labelledby', 'auditDetailTitle');

    drawer.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h2 class="admin-drawer-title" id="auditDetailTitle">Chi tiết nhật ký</h2>
                <p class="admin-drawer-subtitle">Bản ghi chỉ đọc (bất biến)</p>
            </div>
            <button type="button" class="modal-close" id="auditDrawerCloseBtn" aria-label="Đóng chi tiết">&times;</button>
        </div>
        <div class="admin-drawer-body">
            <div class="audit-meta-grid">
                <div class="audit-meta-item">
                    <div class="audit-meta-label">Thời điểm (Asia/Ho_Chi_Minh)</div>
                    <div class="audit-meta-value">${escapeHtml(formatVnDateTimeSeconds(record.timestamp))}</div>
                </div>
                <div class="audit-meta-item">
                    <div class="audit-meta-label">Người thực hiện</div>
                    <div class="audit-meta-value">${escapeHtml(record.actor?.name || 'Hệ thống')} <span style="color: var(--text-secondary);">(${escapeHtml(roleLabel)})</span></div>
                </div>
                <div class="audit-meta-item">
                    <div class="audit-meta-label">Hành động</div>
                    <div class="audit-meta-value">${escapeHtml(actionLabel)} <code style="font-size: 11px;">${escapeHtml(record.action)}</code></div>
                </div>
                <div class="audit-meta-item">
                    <div class="audit-meta-label">Đối tượng</div>
                    <div class="audit-meta-value">${escapeHtml(entityTypeLabel)}${record.entityLabel ? ` — ${escapeHtml(record.entityLabel)}` : ''}</div>
                </div>
                <div class="audit-meta-item" style="grid-column: 1 / -1;">
                    <div class="audit-meta-label">Mã bản ghi</div>
                    <div class="audit-meta-value" style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap;">
                        <code id="auditDetailRecordId">${escapeHtml(record.id)}</code>
                        <button type="button" class="btn btn-outline btn-sm" id="auditCopyIdBtn">Sao chép mã bản ghi</button>
                    </div>
                </div>
                ${record.reason ? `
                    <div class="audit-meta-item" style="grid-column: 1 / -1;">
                        <div class="audit-meta-label">Lý do</div>
                        <div class="audit-meta-value">${escapeHtml(record.reason)}</div>
                    </div>
                ` : ''}
            </div>

            <h3 style="font-size: var(--font-size-base); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-3);">
                Thay đổi trước / sau
            </h3>
            ${diffs.length === 0
                ? `<p style="font-size: var(--font-size-sm); color: var(--text-secondary);">Không có trường dữ liệu thay đổi chi tiết.</p>`
                : `<div class="audit-diff-list">
                    ${diffs.map((d) => {
                        const fieldLabel = FIELD_LABELS[d.field] || d.field;
                        if (d.sensitive) {
                            return `
                                <div class="audit-diff-item">
                                    <div class="audit-diff-field">${escapeHtml(fieldLabel)}</div>
                                    <div class="audit-diff-values">
                                        <span class="audit-diff-new">đã thay đổi</span>
                                    </div>
                                </div>
                            `;
                        }
                        return `
                            <div class="audit-diff-item">
                                <div class="audit-diff-field">${escapeHtml(fieldLabel)}</div>
                                <div class="audit-diff-values">
                                    <del class="audit-diff-old">${escapeHtml(formatDiffValue(d.field, d.before))}</del>
                                    <span aria-hidden="true">→</span>
                                    <strong class="audit-diff-new">${escapeHtml(formatDiffValue(d.field, d.after))}</strong>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>`
            }
        </div>
        <div class="admin-drawer-footer">
            <button type="button" class="btn btn-outline" id="auditDrawerFooterCloseBtn">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeDetailDrawer();
        }
    };
    document.addEventListener('keydown', onKeyDown);
    state.activeDrawer = { backdrop, drawer, onKeyDown };

    backdrop.addEventListener('click', closeDetailDrawer);
    document.getElementById('auditDrawerCloseBtn')?.addEventListener('click', closeDetailDrawer);
    document.getElementById('auditDrawerFooterCloseBtn')?.addEventListener('click', closeDetailDrawer);
    document.getElementById('auditCopyIdBtn')?.addEventListener('click', async () => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(record.id);
            }
            Toast.success(`Đã sao chép mã ${record.id}`);
        } catch (e) {
            Toast.success(`Mã bản ghi: ${record.id}`);
        }
    });

    document.getElementById('auditDrawerCloseBtn')?.focus();
}

async function exportFilteredCsv() {
    try {
        const params = new URLSearchParams({
            type: state.type,
            page: '1',
            pageSize: '100'
        });
        if (state.actor !== 'all') params.set('actor', state.actor);
        if (state.group !== 'all') params.set('actionGroup', state.group);
        if (state.entity !== 'all') params.set('entity', state.entity);
        if (state.from) params.set('from', state.from);
        if (state.to) params.set('to', state.to);
        if (state.q.trim()) params.set('q', state.q.trim());

        const res = await api.get(`/audit-logs?${params.toString()}`);
        const rows = res?.data?.items || [];
        if (!rows.length) {
            Toast.info('Không có bản ghi để xuất CSV.');
            return;
        }

        const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const header = ['Mã bản ghi', 'Thời gian', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Tóm tắt', 'Lý do'];
        const lines = [
            header.map(escCsv).join(','),
            ...rows.map((r) => [
                r.id,
                formatVnDateTimeSeconds(r.timestamp),
                r.actor?.name || 'Hệ thống',
                ACTION_META[r.action]?.label || r.action,
                `${ENTITY_LABELS[r.entity] || r.entity} ${r.entityLabel || ''}`.trim(),
                buildAuditSummary(r),
                r.reason || ''
            ].map(escCsv).join(','))
        ];

        const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `medismart-audit-${state.type}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        Toast.success(`Đã xuất ${rows.length} bản ghi CSV.`);
    } catch (e) {
        Toast.error('Không thể xuất CSV.');
    }
}

function clearAllFilters() {
    state.actor = 'all';
    state.group = 'all';
    state.entity = 'all';
    state.from = '';
    state.to = '';
    state.q = '';
    state.page = 1;
    applyStateToControls();
    loadAuditLogs();
}

function bindFilterEvents() {
    document.querySelectorAll('[data-audit-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const nextTab = btn.dataset.auditTab === 'access' ? 'access' : 'changes';
            if (nextTab === state.type) return;
            state.type = nextTab;
            state.page = 1;
            applyStateToControls();
            loadAuditLogs();
        });
    });

    document.querySelectorAll('.audit-range-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const r = btn.dataset.range;
            const today = getVnDateInputStr(0);
            if (r === 'today') {
                state.from = today;
                state.to = today;
            } else if (r === '7d') {
                state.from = getVnDateInputStr(-6);
                state.to = today;
            } else if (r === '30d') {
                state.from = getVnDateInputStr(-29);
                state.to = today;
            } else {
                state.from = '';
                state.to = '';
            }
            state.page = 1;
            applyStateToControls();
            loadAuditLogs();
        });
    });

    const debouncedSearch = debounce((val) => {
        state.q = val;
        state.page = 1;
        loadAuditLogs();
    }, 250);

    document.getElementById('auditFilterSearch')?.addEventListener('input', (e) => {
        debouncedSearch(e.target.value);
    });

    const bindSelectOrDate = (id, key) => {
        document.getElementById(id)?.addEventListener('change', (e) => {
            state[key] = e.target.value;
            state.page = 1;
            updateActiveQuickRange();
            loadAuditLogs();
        });
    };
    bindSelectOrDate('auditFilterActor', 'actor');
    bindSelectOrDate('auditFilterGroup', 'group');
    bindSelectOrDate('auditFilterEntity', 'entity');
    bindSelectOrDate('auditFilterFrom', 'from');
    bindSelectOrDate('auditFilterTo', 'to');

    document.getElementById('auditClearFiltersBtn')?.addEventListener('click', clearAllFilters);
    document.getElementById('auditExportCsvBtn')?.addEventListener('click', exportFilteredCsv);

    const mobileToggle = document.getElementById('auditMobileFilterToggle');
    const filtersBody = document.getElementById('auditFiltersBody');
    mobileToggle?.addEventListener('click', () => {
        const nextOpen = !filtersBody?.classList.contains('is-open');
        filtersBody?.classList.toggle('is-open', nextOpen);
        mobileToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });
}

function initTable() {
    state.table = new DataTable({
        container: '#auditTableContainer',
        searchable: false,
        pageSize: PAGE_SIZE,
        emptyTitle: 'Không có nhật ký phù hợp',
        emptyDescription: 'Thử điều chỉnh khoảng thời gian, bộ lọc hoặc nhấn Xóa bộ lọc.',
        onRetry: loadAuditLogs,
        columns: [
            {
                key: 'timestamp',
                label: 'Thời gian',
                render: (_val, row) => `<span style="white-space: nowrap; font-size: var(--font-size-xs);">${escapeHtml(formatVnDateTimeSeconds(row.timestamp))}</span>`
            },
            {
                key: 'actor',
                label: 'Người thực hiện',
                render: (_val, row) => `<strong>${escapeHtml(row.actor?.name || 'Hệ thống')}</strong>`
            },
            {
                key: 'action',
                label: 'Hành động',
                render: (_val, row) => {
                    const meta = ACTION_META[row.action];
                    const label = meta ? meta.label : (row.action || '—');
                    const badgeCls = meta ? meta.badgeClass : 'badge-neutral';
                    return `<span class="badge ${badgeCls}">${escapeHtml(label)}</span>`;
                }
            },
            {
                key: 'entity',
                label: 'Đối tượng',
                render: (_val, row) => {
                    const typeLbl = ENTITY_LABELS[row.entity] || row.entity || '—';
                    return row.entityLabel
                        ? `<div><div>${escapeHtml(row.entityLabel)}</div><div style="font-size: 11px; color: var(--text-secondary);">${escapeHtml(typeLbl)}</div></div>`
                        : escapeHtml(typeLbl);
                }
            },
            {
                key: 'summary',
                label: 'Tóm tắt',
                render: (_val, row) => `<span>${escapeHtml(buildAuditSummary(row))}</span>`
            },
            {
                key: 'actions',
                label: 'Chi tiết',
                align: 'right',
                render: (_val, row) => `
                    <button type="button" class="btn btn-outline btn-sm audit-detail-btn" data-audit-detail="${escapeHtml(row.id)}">
                        Chi tiết
                    </button>
                `
            }
        ]
    });

    document.getElementById('auditTableContainer')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-audit-detail]');
        if (!btn) return;
        const id = btn.dataset.auditDetail;
        const record = state.items.find((x) => x.id === id);
        if (record) {
            openAuditDetailDrawer(record, btn);
        }
    });
}

async function initAuditLogsPage() {
    if (!initAdminShell({ activePage: 'audit-logs' })) return;

    readFiltersFromUrl();
    initTable();
    bindFilterEvents();
    applyStateToControls();

    // Ghi nhận sự kiện xem nhật ký (tùy chọn bảo mật)
    api.post('/audit-logs', {
        action: 'VIEW_AUDIT_LOG',
        entity: 'auth',
        reason: 'Mở trang Nhật ký hệ thống',
        logType: 'access'
    }).catch(() => {});

    await populateActorFilter();
    await loadAuditLogs();
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initAuditLogsPage);
}
