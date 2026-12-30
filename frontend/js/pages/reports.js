/**
 * MediSmart - Admin Reports Page (ES Module)
 * Nối BE thật: GET /api/reports/visits, /appointments, /revenue, /inventory.
 * Số liệu gom theo ngày giờ Việt Nam (UTC+7); doanh thu = thực thu trừ hoàn tiền (không tính hóa đơn hủy).
 */

import { initAdminShell } from './admin-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { escapeHtml, formatCurrency, formatDate, formatNumber } from '../utils/helpers.js';
import { addDaysVn, getMonthBoundsVn, toVnDateStr } from '../utils/reports.js';

const STATUS_LABELS = {
    pending: 'Chờ xác nhận',
    confirmed: 'Đã xác nhận',
    checked_in: 'Đã check-in',
    in_progress: 'Đang khám',
    completed: 'Hoàn thành',
    cancelled: 'Đã hủy',
    no_show: 'Vắng mặt'
};

const SOURCE_LABELS = {
    online: 'Đặt trực tuyến',
    receptionist: 'Lễ tân đặt hộ',
    walk_in: 'Khách trực tiếp'
};

const METHOD_LABELS = {
    cash: 'Tiền mặt',
    bank_transfer: 'Chuyển khoản',
    vnpay_qr: 'VNPAY-QR'
};

const VALID_TABS = new Set(['visits', 'appointments', 'revenue', 'inventory']);

const state = {
    tab: 'visits',
    from: '',
    to: '',
    requestSeq: 0
};

/** Trả về khoảng ngày mặc định 30 ngày gần nhất theo giờ Việt Nam. */
function getDefaultRange() {
    const today = toVnDateStr();
    return { from: addDaysVn(today, -29), to: today };
}

/** Đọc tab báo cáo và khoảng ngày `from`/`to` từ query string trên URL. */
function readFiltersFromUrl() {
    const def = getDefaultRange();
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    state.tab = VALID_TABS.has(tabParam) ? tabParam : 'visits';
    state.from = params.get('from') || def.from;
    state.to = params.get('to') || def.to;
}

/** Đồng bộ tab báo cáo và khoảng ngày hiện tại lên URL mà không tải lại trang. */
function syncFiltersToUrl() {
    const params = new URLSearchParams();
    if (state.tab !== 'visits') params.set('tab', state.tab);
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
    const qs = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
}

/** Render khung 4 tab báo cáo, bộ lọc ngày/nút chọn nhanh và gắn sự kiện tương tác. */
function renderShell() {
    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Báo cáo &amp; Thống kê Tổng hợp</h2>
                <p class="admin-section-desc">Số liệu tổng hợp trực tiếp từ cơ sở dữ liệu theo múi giờ Việt Nam (UTC+7).</p>
            </div>
        </div>

        <div class="admin-tabs" role="tablist">
            <button type="button" class="admin-tab-btn" data-report-tab="visits" role="tab">Lượt khám</button>
            <button type="button" class="admin-tab-btn" data-report-tab="appointments" role="tab">Lịch hẹn</button>
            <button type="button" class="admin-tab-btn" data-report-tab="revenue" role="tab">Doanh thu</button>
            <button type="button" class="admin-tab-btn" data-report-tab="inventory" role="tab">Tồn kho dược</button>
        </div>

        <section class="admin-datatable" id="rptFilterCard" style="padding:var(--space-4);margin-bottom:var(--space-4);">
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;">
                <div class="form-group" style="margin:0;">
                    <label for="rptFrom" class="form-label">Từ ngày</label>
                    <input type="date" id="rptFrom" class="form-input" value="${escapeHtml(state.from)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="rptTo" class="form-label">Đến ngày</label>
                    <input type="date" id="rptTo" class="form-input" value="${escapeHtml(state.to)}">
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-outline" data-quick-range="today">Hôm nay</button>
                    <button type="button" class="btn btn-sm btn-outline" data-quick-range="7d">7 ngày</button>
                    <button type="button" class="btn btn-sm btn-outline" data-quick-range="30d">30 ngày</button>
                    <button type="button" class="btn btn-sm btn-outline" data-quick-range="this_month">Tháng này</button>
                </div>
                <button type="button" class="btn btn-primary" id="btnApplyReport" style="min-height:42px;">Xem báo cáo</button>
            </div>
            <div id="rptDateError" class="form-error" role="alert" style="margin-top:8px;"></div>
        </section>

        <div id="rptContentArea"></div>
    `;

    root.querySelectorAll('[data-report-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.tab = btn.dataset.reportTab;
            syncControls();
            loadReport();
        });
    });

    root.querySelectorAll('[data-quick-range]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const today = toVnDateStr();
            const r = btn.dataset.quickRange;
            if (r === 'today') {
                state.from = today;
                state.to = today;
            } else if (r === '7d') {
                state.from = addDaysVn(today, -6);
                state.to = today;
            } else if (r === '30d') {
                state.from = addDaysVn(today, -29);
                state.to = today;
            } else if (r === 'this_month') {
                const m = getMonthBoundsVn(0, today);
                state.from = m.from;
                state.to = m.to;
            }
            syncControls();
            loadReport();
        });
    });

    document.getElementById('btnApplyReport')?.addEventListener('click', () => {
        state.from = document.getElementById('rptFrom')?.value || '';
        state.to = document.getElementById('rptTo')?.value || '';
        loadReport();
    });
}

/** Đồng bộ trạng thái active của các tab, giá trị input ngày và ẩn bộ lọc ngày khi xem tab Tồn kho. */
function syncControls() {
    document.querySelectorAll('[data-report-tab]').forEach((btn) => {
        const active = btn.dataset.reportTab === state.tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
    });
    const f = document.getElementById('rptFrom');
    const t = document.getElementById('rptTo');
    if (f) f.value = state.from;
    if (t) t.value = state.to;
    const card = document.getElementById('rptFilterCard');
    if (card) card.style.display = state.tab === 'inventory' ? 'none' : '';
}

/** Render lưới các thẻ KPI tóm tắt số liệu cho báo cáo đang chọn. */
function renderKpiCards(cards) {
    return `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--space-3);margin-bottom:var(--space-4);">
            ${cards
                .map(
                    (c) => `
                <div class="admin-datatable" style="padding:var(--space-4);">
                    <div class="text-muted" style="font-size:12px;margin-bottom:4px;">${escapeHtml(c.label)}</div>
                    <div style="font-size:var(--font-size-xl);font-weight:700;color:${c.color || 'var(--text-primary)'};">${escapeHtml(c.value)}</div>
                </div>
            `
                )
                .join('')}
        </div>
    `;
}

/** Khởi tạo một bảng DataTable con cho từng khối thống kê chi tiết trong trang báo cáo. */
function mountSimpleTable(container, { title, columns, rows, emptyText = 'Không có dữ liệu trong khoảng thời gian này.' }) {
    const section = document.createElement('section');
    section.className = 'admin-datatable';
    section.style.padding = 'var(--space-4)';
    section.style.marginBottom = 'var(--space-4)';
    section.innerHTML = `<h3 style="margin:0 0 var(--space-3);font-size:var(--font-size-base);">${escapeHtml(title)}</h3><div class="rpt-tbl-mount"></div>`;
    container.appendChild(section);

    const tbl = new DataTable({
        container: section.querySelector('.rpt-tbl-mount'),
        searchable: false,
        pageSize: 10,
        emptyTitle: emptyText,
        emptyDescription: '',
        columns
    });
    tbl.setData(rows);
}

/** Gọi GET /api/reports/:tab theo bộ lọc ngày và render KPI cùng các bảng chi tiết tương ứng. */
async function loadReport() {
    const errEl = document.getElementById('rptDateError');
    if (errEl) errEl.textContent = '';

    if (state.tab !== 'inventory') {
        if (!state.from || !state.to) {
            if (errEl) errEl.textContent = 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.';
            return;
        }
        if (state.from > state.to) {
            if (errEl) errEl.textContent = 'Ngày bắt đầu không được lớn hơn ngày kết thúc.';
            return;
        }
    }

    syncFiltersToUrl();
    const area = document.getElementById('rptContentArea');
    if (!area) return;
    area.innerHTML = '<div class="admin-datatable" style="padding:var(--space-5);"><div class="skeleton" style="height:180px;"></div></div>';

    const seq = ++state.requestSeq;
    try {
        const qs = state.tab === 'inventory' ? '' : `?from=${encodeURIComponent(state.from)}&to=${encodeURIComponent(state.to)}`;
        const res = await api.get(`/reports/${state.tab}${qs}`);
        if (seq !== state.requestSeq) return;
        const d = res?.data || {};
        area.innerHTML = '';

        if (state.tab === 'visits') {
            area.innerHTML = renderKpiCards([
                { label: 'Tổng lượt khám hoàn tất', value: formatNumber(d.totalVisits || 0), color: 'var(--primary)' },
                { label: 'Số chuyên khoa có lượt khám', value: formatNumber((d.bySpecialty || []).length) },
                { label: 'Số bác sĩ có lượt khám', value: formatNumber((d.byDoctor || []).length) }
            ]);
            mountSimpleTable(area, {
                title: 'Lượt khám theo ngày (UTC+7)',
                columns: [
                    { key: 'date', label: 'Ngày', render: (v) => escapeHtml(formatDate(v)) },
                    { key: 'count', label: 'Số lượt khám', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: d.byDate || []
            });
            mountSimpleTable(area, {
                title: 'Lượt khám theo chuyên khoa',
                columns: [
                    { key: 'specialtyName', label: 'Chuyên khoa', render: (v) => escapeHtml(v) },
                    { key: 'count', label: 'Số lượt khám', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: d.bySpecialty || []
            });
            mountSimpleTable(area, {
                title: 'Lượt khám theo bác sĩ',
                columns: [
                    { key: 'doctorName', label: 'Bác sĩ', render: (v) => escapeHtml(v) },
                    { key: 'specialtyName', label: 'Chuyên khoa', render: (v) => escapeHtml(v) },
                    { key: 'count', label: 'Số lượt khám', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: d.byDoctor || []
            });
        } else if (state.tab === 'appointments') {
            const st = d.byStatus || {};
            area.innerHTML = renderKpiCards([
                { label: 'Tổng lịch hẹn', value: formatNumber(d.totalAppointments || 0), color: 'var(--primary)' },
                { label: 'Hoàn thành', value: formatNumber(st.completed || 0), color: 'var(--success)' },
                { label: 'Hủy / Vắng mặt', value: formatNumber((st.cancelled || 0) + (st.no_show || 0)), color: 'var(--danger)' },
                { label: 'Tỷ lệ hủy / vắng', value: `${Number(d.cancellationRatePercent || 0).toFixed(1)}%`, color: 'var(--warning)' }
            ]);
            mountSimpleTable(area, {
                title: 'Lịch hẹn theo trạng thái',
                columns: [
                    { key: 'status', label: 'Trạng thái', render: (v) => escapeHtml(STATUS_LABELS[v] || v) },
                    { key: 'count', label: 'Số lượng', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: Object.entries(st).map(([status, count]) => ({ status, count }))
            });
            mountSimpleTable(area, {
                title: 'Lịch hẹn theo kênh đặt',
                columns: [
                    { key: 'source', label: 'Kênh đặt', render: (v) => escapeHtml(SOURCE_LABELS[v] || v) },
                    { key: 'count', label: 'Số lượng', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: d.bySource || []
            });
            mountSimpleTable(area, {
                title: 'Lịch hẹn theo ngày (UTC+7)',
                columns: [
                    { key: 'date', label: 'Ngày', render: (v) => escapeHtml(formatDate(v)) },
                    { key: 'count', label: 'Số lịch hẹn', render: (v) => `<strong>${formatNumber(v)}</strong>` }
                ],
                rows: d.byDate || []
            });
        } else if (state.tab === 'revenue') {
            area.innerHTML = renderKpiCards([
                { label: 'Doanh thu thuần (Thực thu - Hoàn)', value: formatCurrency(d.netRevenue ?? d.totalCollected ?? 0), color: 'var(--success)' },
                { label: 'Tổng thực thu từ bệnh nhân', value: formatCurrency(d.grossCollected ?? d.totalCollected ?? 0), color: 'var(--primary)' },
                { label: 'Tổng hoàn tiền (Refunds)', value: formatCurrency(d.totalRefunded ?? 0), color: 'var(--danger)' },
                { label: `Chờ BHXH thanh toán (${formatNumber(d.bhytInvoiceCount || 0)} HĐ BHYT)`, value: formatCurrency(d.bhytPendingClaim || 0), color: 'var(--warning)' }
            ]);
            mountSimpleTable(area, {
                title: 'Doanh thu theo ngày (UTC+7)',
                columns: [
                    { key: 'date', label: 'Ngày', render: (v) => escapeHtml(formatDate(v)) },
                    { key: 'collected', label: 'Thực thu', render: (v) => escapeHtml(formatCurrency(v || 0)) },
                    { key: 'refunded', label: 'Hoàn tiền', render: (v) => escapeHtml(formatCurrency(v || 0)) },
                    { key: 'netRevenue', label: 'Doanh thu thuần', render: (v) => `<strong>${escapeHtml(formatCurrency(v || 0))}</strong>` }
                ],
                rows: d.byDate || []
            });
            mountSimpleTable(area, {
                title: 'Thực thu theo phương thức thanh toán',
                columns: [
                    { key: 'method', label: 'Phương thức', render: (v) => escapeHtml(METHOD_LABELS[v] || v) },
                    { key: 'transactionCount', label: 'Số giao dịch', render: (v) => formatNumber(v || 0) },
                    { key: 'amount', label: 'Số tiền', render: (v) => `<strong>${escapeHtml(formatCurrency(v || 0))}</strong>` }
                ],
                rows: d.byPaymentMethod || []
            });
            mountSimpleTable(area, {
                title: 'Cơ cấu hóa đơn (Dịch vụ / Thuốc)',
                columns: [
                    { key: 'itemType', label: 'Nhóm', render: (v) => (v === 'medicine' ? 'Thuốc' : 'Dịch vụ') },
                    { key: 'amount', label: 'Giá trị', render: (v) => `<strong>${escapeHtml(formatCurrency(v || 0))}</strong>` }
                ],
                rows: d.byItemType || []
            });
        } else if (state.tab === 'inventory') {
            const s = d.summary || {};
            area.innerHTML = renderKpiCards([
                { label: 'Thuốc đang kinh doanh', value: formatNumber(s.totalActiveMedicines || 0) },
                { label: 'Thuốc dưới định mức', value: formatNumber(s.lowStockCount || 0), color: 'var(--warning)' },
                { label: 'Lô sắp hết hạn (<=30d)', value: formatNumber(s.expiring30DaysCount || 0), color: 'var(--warning)' },
                { label: 'Lô đã hết hạn còn tồn', value: formatNumber(s.expiredWithStockCount || 0), color: 'var(--danger)' },
                { label: 'Giá trị tồn kho khả dụng', value: formatCurrency(s.usableStockValue || 0), color: 'var(--primary)' }
            ]);
            mountSimpleTable(area, {
                title: 'Thuốc dưới định mức tồn kho',
                columns: [
                    { key: 'code', label: 'Mã thuốc', render: (v) => escapeHtml(v) },
                    { key: 'name', label: 'Tên thuốc', render: (v) => `<strong>${escapeHtml(v)}</strong>` },
                    { key: 'usableStock', label: 'Tồn khả dụng', render: (v) => `<strong style="color:var(--danger);">${formatNumber(v)}</strong>` },
                    { key: 'minStock', label: 'Định mức tối thiểu', render: (v) => formatNumber(v) }
                ],
                rows: d.lowStockMedicines || []
            });
            mountSimpleTable(area, {
                title: 'Lô thuốc sắp hết hạn / đã hết hạn còn tồn',
                columns: [
                    { key: 'batchNo', label: 'Số lô', render: (v) => `<strong>${escapeHtml(v)}</strong>` },
                    { key: 'medicineName', label: 'Thuốc', render: (v) => escapeHtml(v) },
                    { key: 'expiryDate', label: 'HSD', render: (v) => escapeHtml(formatDate(v)) },
                    { key: 'daysLeft', label: 'Còn lại', render: (v) => (Number(v) < 0 ? `<span class="badge badge-danger">Hết hạn ${Math.abs(v)}d</span>` : `<span class="badge badge-warning">${v} ngày</span>`) },
                    { key: 'qtyRemaining', label: 'Tồn kho', render: (v) => formatNumber(v) }
                ],
                rows: d.expiringOrExpiredBatches || []
            });
        }
    } catch (err) {
        if (seq !== state.requestSeq) return;
        area.innerHTML = `
            <div class="admin-datatable" style="padding:var(--space-5);text-align:center;" role="alert">
                <p style="color:var(--danger);font-weight:600;">${escapeHtml(err?.message || 'Không thể tải báo cáo.')}</p>
                <button type="button" class="btn btn-primary btn-sm" id="btnRetryRpt">Thử lại</button>
            </div>
        `;
        document.getElementById('btnRetryRpt')?.addEventListener('click', loadReport);
    }
}

// Khởi tạo trang Báo cáo Admin khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', async () => {
    if (!(await initAdminShell({ activePage: 'reports' }))) return;
    readFiltersFromUrl();
    renderShell();
    syncControls();
    await loadReport();
});
