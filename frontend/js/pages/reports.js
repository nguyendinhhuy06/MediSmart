/**
 * MediSmart - Admin Reports Page (ES Module)
 * Báo cáo thống kê CHỈ ĐỌC, chỉ hiển thị số liệu TỔNG HỢP.
 * Không hiển thị tên/mã bệnh nhân, chẩn đoán, đơn thuốc hay dữ liệu y tế.
 */

import { initAdminShell } from './admin-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency, formatDate, formatNumber } from '../utils/helpers.js';
import { addDaysVn, diffDaysVn, getMonthBoundsVn, suggestGroupBy, toVnDateStr } from '../utils/reports.js';

const STATUS_LABELS = {
    pending: 'Chờ xác nhận',
    confirmed: 'Đã xác nhận',
    checked_in: 'Đã check-in',
    in_progress: 'Đang khám',
    completed: 'Hoàn thành',
    cancelled: 'Đã hủy',
    no_show: 'Vắng mặt'
};

const VALID_TABS = new Set(['visits', 'appointments', 'revenue', 'inventory', 'waiting']);

const state = {
    tab: 'visits',
    from: '',
    to: '',
    groupBy: 'day',
    specialtyId: 'all',
    doctorId: 'all',
    chart: null,
    lastReportData: null,
    requestSeq: 0
};

function getDefaultRange() {
    const today = toVnDateStr();
    return { from: addDaysVn(today, -29), to: today };
}

function formatPct(val) {
    if (val === null || val === undefined || isNaN(Number(val))) return '–';
    return `${Number(val).toFixed(1)}%`;
}

function safeDivDisplay(num, den) {
    if (!den || Number(den) <= 0 || isNaN(Number(num))) return '–';
    return formatNumber(Math.round((Number(num) / Number(den)) * 10) / 10);
}

function readFiltersFromUrl() {
    const def = getDefaultRange();
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    state.tab = VALID_TABS.has(tabParam) ? tabParam : 'visits';
    state.from = params.get('from') || def.from;
    state.to = params.get('to') || def.to;
    const gb = params.get('groupBy');
    state.groupBy = ['day', 'week', 'month'].includes(gb) ? gb : suggestGroupBy(state.from, state.to);
    state.specialtyId = params.get('specialtyId') || 'all';
    state.doctorId = params.get('doctorId') || 'all';
}

function syncFiltersToUrl() {
    const params = new URLSearchParams();
    if (state.tab !== 'visits') params.set('tab', state.tab);
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
    if (state.groupBy) params.set('groupBy', state.groupBy);
    if (state.specialtyId && state.specialtyId !== 'all') params.set('specialtyId', state.specialtyId);
    if (state.doctorId && state.doctorId !== 'all') params.set('doctorId', state.doctorId);

    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
}

function updateActiveQuickRange() {
    const today = toVnDateStr();
    const d7 = addDaysVn(today, -6);
    const d30 = addDaysVn(today, -29);
    const thisMonth = getMonthBoundsVn(0, today);
    const lastMonth = getMonthBoundsVn(-1, today);

    let active = '';
    if (state.from === today && state.to === today) active = 'today';
    else if (state.from === d7 && state.to === today) active = '7d';
    else if (state.from === d30 && state.to === today) active = '30d';
    else if (state.from === thisMonth.from && state.to === thisMonth.to) active = 'this_month';
    else if (state.from === lastMonth.from && state.to === lastMonth.to) active = 'last_month';

    document.querySelectorAll('#rptFilterCard .audit-range-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.range === active);
    });
}

function applyStateToControls() {
    document.querySelectorAll('[data-report-tab]').forEach((btn) => {
        const active = btn.dataset.reportTab === state.tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.setAttribute('tabindex', active ? '0' : '-1');
    });

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    };
    setVal('rptFrom', state.from);
    setVal('rptTo', state.to);
    setVal('rptGroupBy', state.groupBy);
    setVal('rptSpecialty', state.specialtyId);
    setVal('rptDoctor', state.doctorId);

    // Ẩn bộ lọc thời gian/khoa ở tab Kho thuốc & Thời gian chờ nếu không áp dụng
    const filterCard = document.getElementById('rptFilterCard');
    if (filterCard) {
        filterCard.style.display = state.tab === 'waiting' ? 'none' : '';
    }
    updateActiveQuickRange();
}

function validateDateRange() {
    const errEl = document.getElementById('rptDateError');
    const clearErr = () => {
        if (errEl) {
            errEl.textContent = '';
            errEl.style.display = 'none';
        }
    };
    if (state.tab === 'inventory' || state.tab === 'waiting') {
        clearErr();
        return true;
    }
    if (!state.from || !state.to) {
        if (errEl) {
            errEl.textContent = 'Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.';
            errEl.style.display = 'block';
        }
        return false;
    }
    if (state.from > state.to) {
        if (errEl) {
            errEl.textContent = 'Ngày bắt đầu không được lớn hơn ngày kết thúc.';
            errEl.style.display = 'block';
        }
        return false;
    }
    if (diffDaysVn(state.from, state.to) > 366) {
        if (errEl) {
            errEl.textContent = 'Khoảng thời gian báo cáo tối đa 366 ngày.';
            errEl.style.display = 'block';
        }
        return false;
    }
    clearErr();
    return true;
}

async function populateDimensionFilters() {
    try {
        const [specRes, docRes] = await Promise.all([
            api.get('/specialties?includeInactive=1'),
            api.get('/doctors?includeInactive=1')
        ]);
        const specs = specRes?.data || [];
        const docs = docRes?.data || [];

        const specSelect = document.getElementById('rptSpecialty');
        if (specSelect) {
            specSelect.innerHTML = [
                '<option value="all">Tất cả chuyên khoa</option>',
                ...specs.map((s) => {
                    const label = s.status === 'inactive' ? `${s.name} (đã ngừng)` : s.name;
                    return `<option value="${escapeHtml(String(s.id))}">${escapeHtml(label)}</option>`;
                })
            ].join('');
            specSelect.value = state.specialtyId;
        }

        const docSelect = document.getElementById('rptDoctor');
        if (docSelect) {
            docSelect.innerHTML = [
                '<option value="all">Tất cả bác sĩ</option>',
                ...docs.map((d) => {
                    const label = d.status === 'inactive' ? `${d.name} (đã ngừng)` : d.name;
                    return `<option value="${escapeHtml(String(d.id))}">${escapeHtml(label)}</option>`;
                })
            ].join('');
            docSelect.value = state.doctorId;
        }
    } catch (e) {}
}

function destroyActiveChart() {
    if (state.chart) {
        state.chart.destroy();
        state.chart = null;
    }
}

function renderSkeleton() {
    destroyActiveChart();
    const root = document.getElementById('rptContentRoot');
    if (!root) return;
    root.innerHTML = `
        <div class="report-kpi-grid" aria-busy="true">
            ${[1, 2, 3, 4].map(() => `
                <div class="report-kpi-card">
                    <div class="skeleton" style="height: 14px; width: 60%; margin-bottom: 10px;"></div>
                    <div class="skeleton" style="height: 28px; width: 45%;"></div>
                </div>
            `).join('')}
        </div>
        <div class="report-chart-card">
            <div class="skeleton" style="height: 240px; width: 100%;"></div>
        </div>
    `;
}

function renderError(message) {
    destroyActiveChart();
    const root = document.getElementById('rptContentRoot');
    if (!root) return;
    root.innerHTML = `
        <div class="admin-placeholder-card" role="alert">
            <h2 style="font-size: var(--font-size-lg); margin-bottom: var(--space-2);">Không thể tải báo cáo</h2>
            <p style="margin-bottom: var(--space-4); color: var(--text-secondary);">${escapeHtml(message || 'Đã có lỗi xảy ra.')}</p>
            <button type="button" class="btn btn-primary btn-sm" id="rptRetryBtn">Thử lại</button>
        </div>
    `;
    document.getElementById('rptRetryBtn')?.addEventListener('click', loadCurrentReport);
}

function renderEmpty(note = '') {
    destroyActiveChart();
    const root = document.getElementById('rptContentRoot');
    if (!root) return;
    root.innerHTML = `
        <div class="admin-placeholder-card">
            <h2 style="font-size: var(--font-size-lg); margin-bottom: var(--space-2);">Không có dữ liệu trong kỳ này</h2>
            <p style="margin-bottom: var(--space-4); color: var(--text-secondary);">
                ${escapeHtml(note || 'Không tìm thấy bản ghi tổng hợp nào khớp với khoảng thời gian hoặc bộ lọc đã chọn.')}
            </p>
            <button type="button" class="btn btn-primary btn-sm" id="rptEmptyChangeRangeBtn">Đổi khoảng thời gian (30 ngày)</button>
        </div>
    `;
    document.getElementById('rptEmptyChangeRangeBtn')?.addEventListener('click', () => {
        const def = getDefaultRange();
        state.from = def.from;
        state.to = def.to;
        state.groupBy = suggestGroupBy(state.from, state.to);
        state.specialtyId = 'all';
        state.doctorId = 'all';
        applyStateToControls();
        loadCurrentReport();
    });
}

function renderChartCanvas(canvasId, { type, labels, datasets, title, yLabel, ariaSummary, valueFormatter }) {
    const ctx = document.getElementById(canvasId);
    if (!ctx || typeof Chart === 'undefined') return;
    destroyActiveChart();

    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.color = '#475569';

    ctx.setAttribute('role', 'img');
    ctx.setAttribute('aria-label', ariaSummary || title);

    state.chart = new Chart(ctx, {
        type,
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: true, position: 'top' },
                title: { display: false },
                tooltip: {
                    callbacks: {
                        label: (c) => {
                            const raw = c.parsed?.y ?? c.raw ?? 0;
                            const formatted = valueFormatter ? valueFormatter(raw) : formatNumber(raw);
                            return `${c.dataset.label}: ${formatted}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'Thời gian / Nhóm' },
                    grid: { display: false }
                },
                y: {
                    beginAtZero: true,
                    title: { display: true, text: yLabel || 'Giá trị' },
                    ticks: {
                        callback: (v) => (valueFormatter ? valueFormatter(v) : formatNumber(v))
                    }
                }
            }
        }
    });
}

function renderVisitsTab(data) {
    state.lastReportData = { tab: 'visits', data };
    if (!data || data.totalVisits === 0) {
        renderEmpty('Không có lượt khám hoàn tất hoặc đang xử lý trong khoảng thời gian đã chọn.');
        return;
    }

    const root = document.getElementById('rptContentRoot');
    root.innerHTML = `
        <div class="report-kpi-grid">
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Tổng số lượt khám</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.totalVisits))}</div>
                <div class="report-kpi-card__sub">${escapeHtml(formatDate(data.from))} – ${escapeHtml(formatDate(data.to))}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Trung bình mỗi mốc (${escapeHtml(data.groupBy)})</div>
                <div class="report-kpi-card__value">${escapeHtml(data.avgPerBucket == null ? '–' : String(data.avgPerBucket))}</div>
                <div class="report-kpi-card__sub">Số lượt / mốc thời gian</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Số chuyên khoa có lượt khám</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.bySpecialty.length))}</div>
                <div class="report-kpi-card__sub">Bao gồm cả khoa đã ngừng</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Thời gian chờ trung bình</div>
                <div class="report-kpi-card__value" style="font-size: var(--font-size-lg);"><span class="badge badge-info">Sắp có</span></div>
                <div class="report-kpi-card__sub">Chờ dữ liệu mốc giờ check-in</div>
            </div>
        </div>

        <section class="report-chart-card">
            <div class="report-chart-card__header">
                <h2 class="report-chart-card__title">Biểu đồ lượt khám theo thời gian</h2>
                <span style="font-size: var(--font-size-xs); color: var(--text-secondary);">Múi giờ Asia/Ho_Chi_Minh</span>
            </div>
            <div class="report-chart-scroll">
                <div class="report-chart-canvas-wrap">
                    <canvas id="rptMainChart"></canvas>
                </div>
            </div>
        </section>

        <div class="report-tables-grid">
            <div class="report-table-card">
                <div class="report-table-card__header">Lượt khám theo chuyên khoa</div>
                <div id="rptVisitsSpecTable"></div>
            </div>
            <div class="report-table-card">
                <div class="report-table-card__header">Lượt khám theo bác sĩ</div>
                <div id="rptVisitsDocTable"></div>
            </div>
        </div>

        <div class="report-note-box">
            <strong>Ghi chú cách tính:</strong> Tính các lịch hẹn có trạng thái đã check-in, đang khám hoặc hoàn thành theo giờ Việt Nam (Asia/Ho_Chi_Minh). Nhóm dưới 3 lượt được gộp bảo mật để tránh nhận diện cá nhân.
        </div>
    `;

    renderChartCanvas('rptMainChart', {
        type: 'bar',
        labels: data.series.map((s) => s.label),
        datasets: [{
            label: 'Lượt khám',
            data: data.series.map((s) => s.count),
            backgroundColor: 'rgba(37, 99, 235, 0.78)',
            borderColor: '#2563EB',
            borderWidth: 1,
            borderRadius: 6
        }],
        title: 'Biểu đồ lượt khám theo thời gian',
        yLabel: 'Số lượt khám',
        ariaSummary: `Biểu đồ lượt khám từ ${data.from} đến ${data.to}, tổng cộng ${data.totalVisits} lượt.`
    });

    new DataTable({
        container: '#rptVisitsSpecTable',
        searchable: false,
        pageSize: 20,
        data: data.bySpecialty,
        columns: [
            { key: 'name', label: 'Chuyên khoa' },
            { key: 'count', label: 'Số lượt', align: 'right', render: (v) => formatNumber(v) },
            { key: 'share', label: 'Tỷ trọng', align: 'right', render: (v) => formatPct(v) }
        ]
    });

    new DataTable({
        container: '#rptVisitsDocTable',
        searchable: false,
        pageSize: 20,
        data: data.byDoctor,
        columns: [
            { key: 'name', label: 'Bác sĩ' },
            { key: 'count', label: 'Số lượt', align: 'right', render: (v) => formatNumber(v) },
            { key: 'share', label: 'Tỷ trọng', align: 'right', render: (v) => formatPct(v) }
        ]
    });
}

function renderAppointmentsTab(data) {
    state.lastReportData = { tab: 'appointments', data };
    if (!data || data.total === 0) {
        renderEmpty('Không có lịch hẹn nào trong khoảng thời gian đã chọn.');
        return;
    }

    const root = document.getElementById('rptContentRoot');
    root.innerHTML = `
        <div class="report-kpi-grid">
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Tổng lịch hẹn trong kỳ</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.total))}</div>
                <div class="report-kpi-card__sub">Đã qua: ${escapeHtml(formatNumber(data.pastTotal))} lịch</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Tỷ lệ hủy (trên lịch đã qua)</div>
                <div class="report-kpi-card__value">${escapeHtml(formatPct(data.cancelRate))}</div>
                <div class="report-kpi-card__sub">Chia cho 0 hiển thị –</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Tỷ lệ vắng mặt (No-show)</div>
                <div class="report-kpi-card__value">${escapeHtml(formatPct(data.noShowRate))}</div>
                <div class="report-kpi-card__sub">Tính trên tổng lịch đã qua</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Lịch phòng khám đổi giờ</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.clinicRescheduledCount))}</div>
                <div class="report-kpi-card__sub">Do thay đổi lịch bác sĩ</div>
            </div>
        </div>

        <section class="report-chart-card">
            <div class="report-chart-card__header">
                <h2 class="report-chart-card__title">Phân bổ lịch hẹn theo 7 trạng thái</h2>
            </div>
            <div class="report-chart-scroll">
                <div class="report-chart-canvas-wrap">
                    <canvas id="rptMainChart"></canvas>
                </div>
            </div>
        </section>

        <div class="report-table-card" style="margin-bottom: var(--space-4);">
            <div class="report-table-card__header">Bảng chi tiết theo trạng thái</div>
            <div id="rptApptStatusTable"></div>
        </div>

        <div class="report-note-box">
            <strong>Ghi chú cách tính:</strong> Tỷ lệ hủy và vắng mặt (no-show) tính trên tổng số lịch hẹn có ngày khám ≤ hôm nay (theo Asia/Ho_Chi_Minh). Nếu tổng lịch đã qua = 0 sẽ hiển thị "–".
        </div>
    `;

    renderChartCanvas('rptMainChart', {
        type: 'bar',
        labels: data.byStatus.map((s) => STATUS_LABELS[s.status] || s.status),
        datasets: [{
            label: 'Số lịch hẹn',
            data: data.byStatus.map((s) => s.count),
            backgroundColor: '#0D9488',
            borderRadius: 6
        }],
        title: 'Phân bổ lịch hẹn theo trạng thái',
        yLabel: 'Số lượng lịch hẹn',
        ariaSummary: `Biểu đồ 7 trạng thái lịch hẹn, tổng cộng ${data.total} lịch, tỷ lệ hủy ${formatPct(data.cancelRate)}.`
    });

    new DataTable({
        container: '#rptApptStatusTable',
        searchable: false,
        pageSize: 10,
        data: data.byStatus,
        columns: [
            { key: 'status', label: 'Trạng thái', render: (v) => escapeHtml(STATUS_LABELS[v] || v) },
            { key: 'count', label: 'Số lượng', align: 'right', render: (v) => formatNumber(v) },
            { key: 'share', label: 'Tỷ trọng', align: 'right', render: (v) => formatPct(v) }
        ]
    });
}

function renderRevenueTab(data) {
    state.lastReportData = { tab: 'revenue', data };
    if (!data || (data.totalRevenue === 0 && data.unpaid.count === 0 && data.totalRefunded === 0)) {
        renderEmpty('Không có hóa đơn phát sinh trong khoảng thời gian đã chọn.');
        return;
    }

    const root = document.getElementById('rptContentRoot');
    root.innerHTML = `
        <div class="report-kpi-grid">
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Tổng doanh thu thực thu</div>
                <div class="report-kpi-card__value">${escapeHtml(formatCurrency(data.totalRevenue))}</div>
                <div class="report-kpi-card__sub">Đã trừ hoàn tiền ${escapeHtml(formatCurrency(data.totalRefunded))}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Doanh thu Dịch vụ khám &amp; CLS</div>
                <div class="report-kpi-card__value">${escapeHtml(formatCurrency(data.byCategory[0]?.amount || 0))}</div>
                <div class="report-kpi-card__sub">${escapeHtml(formatPct(data.byCategory[0]?.share))} tổng doanh thu</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Doanh thu Thuốc</div>
                <div class="report-kpi-card__value">${escapeHtml(formatCurrency(data.byCategory[1]?.amount || 0))}</div>
                <div class="report-kpi-card__sub">${escapeHtml(formatPct(data.byCategory[1]?.share))} tổng doanh thu</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Hóa đơn chưa thanh toán</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.unpaid.count))} đơn</div>
                <div class="report-kpi-card__sub">Tổng giá trị: ${escapeHtml(formatCurrency(data.unpaid.totalAmount))}</div>
            </div>
        </div>

        <section class="report-chart-card">
            <div class="report-chart-card__header">
                <h2 class="report-chart-card__title">Biểu đồ doanh thu thực thu theo thời gian</h2>
            </div>
            <div class="report-chart-scroll">
                <div class="report-chart-canvas-wrap">
                    <canvas id="rptMainChart"></canvas>
                </div>
            </div>
        </section>

        <div class="report-tables-grid">
            <div class="report-table-card">
                <div class="report-table-card__header">Doanh thu theo nhóm</div>
                <div id="rptRevCatTable"></div>
            </div>
            <div class="report-table-card">
                <div class="report-table-card__header">Doanh thu theo chuyên khoa</div>
                <div id="rptRevSpecTable"></div>
            </div>
        </div>

        <div class="report-note-box">
            <strong>Ghi chú cách tính:</strong> Doanh thu chỉ tính hóa đơn đã thanh toán theo đúng đơn giá lưu tại thời điểm lập hóa đơn, đã trừ khoản hoàn tiền. Hóa đơn chưa thanh toán chỉ thống kê số lượng và tổng tiền (không hiển thị tên bệnh nhân).
        </div>
    `;

    renderChartCanvas('rptMainChart', {
        type: 'line',
        labels: data.series.map((s) => s.label),
        datasets: [{
            label: 'Doanh thu (VND)',
            data: data.series.map((s) => s.amount),
            borderColor: '#2563EB',
            backgroundColor: 'rgba(37, 99, 235, 0.12)',
            fill: true,
            tension: 0.3
        }],
        title: 'Biểu đồ doanh thu thực thu',
        yLabel: 'Số tiền (VND)',
        valueFormatter: (v) => formatCurrency(Number(v)),
        ariaSummary: `Biểu đồ doanh thu từ ${data.from} đến ${data.to}, tổng thực thu ${formatCurrency(data.totalRevenue)}.`
    });

    new DataTable({
        container: '#rptRevCatTable',
        searchable: false,
        pageSize: 10,
        data: data.byCategory,
        columns: [
            { key: 'name', label: 'Nhóm' },
            { key: 'amount', label: 'Doanh thu', align: 'right', render: (v) => formatCurrency(v) },
            { key: 'share', label: 'Tỷ trọng', align: 'right', render: (v) => formatPct(v) }
        ]
    });

    new DataTable({
        container: '#rptRevSpecTable',
        searchable: false,
        pageSize: 20,
        data: data.bySpecialty,
        columns: [
            { key: 'name', label: 'Chuyên khoa' },
            { key: 'amount', label: 'Doanh thu', align: 'right', render: (v) => formatCurrency(v) },
            { key: 'share', label: 'Tỷ trọng', align: 'right', render: (v) => formatPct(v) }
        ]
    });
}

function renderInventoryTab(data) {
    state.lastReportData = { tab: 'inventory', data };
    if (!data || data.totalItems === 0) {
        renderEmpty('Chưa có dữ liệu thuốc trong kho.');
        return;
    }

    const summaryRows = [
        { label: 'Mặt hàng dưới mức tồn tối thiểu', count: data.belowMinStock },
        { label: 'Lô sắp hết hạn trong 30 ngày', count: data.expiring30 },
        { label: 'Lô sắp hết hạn 31 – 60 ngày', count: data.expiring60 },
        { label: 'Lô sắp hết hạn 61 – 90 ngày', count: data.expiring90 },
        { label: 'Lô đã hết hạn', count: data.expired }
    ];

    const root = document.getElementById('rptContentRoot');
    root.innerHTML = `
        <div class="report-kpi-grid">
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Dưới mức tồn tối thiểu</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.belowMinStock))}</div>
                <div class="report-kpi-card__sub">Trên tổng ${escapeHtml(formatNumber(data.totalItems))} mặt hàng</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Sắp hết hạn ≤ 30 ngày</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.expiring30))}</div>
                <div class="report-kpi-card__sub">Tính tại ngày ${escapeHtml(formatDate(data.asOfDate))}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Sắp hết hạn 31 – 90 ngày</div>
                <div class="report-kpi-card__value">${escapeHtml(formatNumber(data.expiring60 + data.expiring90))}</div>
                <div class="report-kpi-card__sub">31–60 ngày: ${escapeHtml(formatNumber(data.expiring60))} | 61–90: ${escapeHtml(formatNumber(data.expiring90))}</div>
            </div>
            <div class="report-kpi-card">
                <div class="report-kpi-card__label">Lô đã hết hạn</div>
                <div class="report-kpi-card__value" style="color: var(--danger);">${escapeHtml(formatNumber(data.expired))}</div>
                <div class="report-kpi-card__sub"><span class="badge badge-neutral">Xem ở trang Dược: Sắp có</span></div>
            </div>
        </div>

        <section class="report-chart-card">
            <div class="report-chart-card__header">
                <h2 class="report-chart-card__title">Tổng hợp cảnh báo tồn kho &amp; hạn dùng thuốc</h2>
            </div>
            <div class="report-chart-scroll">
                <div class="report-chart-canvas-wrap">
                    <canvas id="rptMainChart"></canvas>
                </div>
            </div>
        </section>

        <div class="report-table-card" style="margin-bottom: var(--space-4);">
            <div class="report-table-card__header">Bảng tổng hợp kho thuốc</div>
            <div id="rptInvTable"></div>
        </div>

        <div class="report-note-box">
            <strong>Ghi chú cách tính:</strong> Chỉ hiển thị số liệu tổng hợp phục vụ điều hành (không bao gồm giá nhập, phiếu nhập/xuất chi tiết thuộc nghiệp vụ Dược sĩ).
        </div>
    `;

    renderChartCanvas('rptMainChart', {
        type: 'bar',
        labels: summaryRows.map((r) => r.label),
        datasets: [{
            label: 'Số mặt hàng / lô',
            data: summaryRows.map((r) => r.count),
            backgroundColor: ['#D97706', '#EA580C', '#2563EB', '#0D9488', '#DC2626'],
            borderRadius: 6
        }],
        title: 'Tổng hợp tồn kho và hạn dùng thuốc',
        yLabel: 'Số lượng',
        ariaSummary: `Tổng hợp kho thuốc: ${data.belowMinStock} mặt hàng dưới tồn tối thiểu, ${data.expired} lô hết hạn.`
    });

    new DataTable({
        container: '#rptInvTable',
        searchable: false,
        pageSize: 10,
        data: summaryRows,
        columns: [
            { key: 'label', label: 'Chỉ tiêu cảnh báo' },
            { key: 'count', label: 'Số lượng', align: 'right', render: (v) => formatNumber(v) }
        ]
    });
}

function renderWaitingTab() {
    destroyActiveChart();
    state.lastReportData = { tab: 'waiting', data: null };
    const root = document.getElementById('rptContentRoot');
    if (!root) return;
    root.innerHTML = `
        <div class="admin-placeholder-card">
            <span class="badge badge-info" style="margin-bottom: var(--space-3);">Sắp có</span>
            <h2 style="font-size: var(--font-size-lg); margin-bottom: var(--space-2);">Thời gian chờ trung bình (Check-in → Vào khám)</h2>
            <p style="color: var(--text-secondary); max-width: 560px; margin: 0 auto;">
                Báo cáo này sẽ tự động kích hoạt khi dữ liệu lịch hẹn lưu đầy đủ mốc thời gian check-in và thời điểm bác sĩ bắt đầu khám.
            </p>
        </div>
    `;
}

async function loadCurrentReport() {
    syncFiltersToUrl();
    if (!validateDateRange()) return;

    const reqId = ++state.requestSeq;
    const activeTab = state.tab;

    if (activeTab === 'waiting') {
        renderWaitingTab();
        return;
    }

    renderSkeleton();
    try {
        if (activeTab === 'inventory') {
            const res = await api.get('/reports/inventory');
            if (reqId !== state.requestSeq || activeTab !== state.tab) return;
            renderInventoryTab(res?.data);
            return;
        }

        const params = new URLSearchParams({
            from: state.from,
            to: state.to,
            groupBy: state.groupBy,
            specialtyId: state.specialtyId,
            doctorId: state.doctorId
        });

        const endpointMap = {
            visits: `/reports/visits?${params.toString()}`,
            appointments: `/reports/appointments?${params.toString()}`,
            revenue: `/reports/revenue?${params.toString()}`
        };

        const res = await api.get(endpointMap[activeTab]);
        if (reqId !== state.requestSeq || activeTab !== state.tab) return;
        if (activeTab === 'visits') renderVisitsTab(res?.data);
        else if (activeTab === 'appointments') renderAppointmentsTab(res?.data);
        else if (activeTab === 'revenue') renderRevenueTab(res?.data);
    } catch (err) {
        if (reqId !== state.requestSeq || activeTab !== state.tab) return;
        renderError(err?.message || 'Không thể tải dữ liệu báo cáo.');
    }
}

function sanitizeCsvCell(val) {
    let str = String(val ?? '');
    if (/^[=+\-@]/.test(str)) {
        str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
}

async function exportCurrentCsv() {
    const cur = state.lastReportData;
    if (!cur || !cur.data) {
        Toast.info('Không có dữ liệu báo cáo để xuất CSV.');
        return;
    }

    let rows = [];
    if (cur.tab === 'visits') {
        rows = [
            ['Nhóm', 'Tên', 'Số lượt', 'Tỷ trọng (%)'],
            ...cur.data.bySpecialty.map((s) => ['Chuyên khoa', s.name, s.count, s.share ?? '–']),
            ...cur.data.byDoctor.map((d) => ['Bác sĩ', d.name, d.count, d.share ?? '–'])
        ];
    } else if (cur.tab === 'appointments') {
        rows = [
            ['Trạng thái', 'Số lượng', 'Tỷ trọng (%)'],
            ...cur.data.byStatus.map((s) => [STATUS_LABELS[s.status] || s.status, s.count, s.share ?? '–'])
        ];
    } else if (cur.tab === 'revenue') {
        rows = [
            ['Nhóm', 'Tên', 'Doanh thu (VND)', 'Tỷ trọng (%)'],
            ...cur.data.byCategory.map((c) => ['Nhóm thu', c.name, c.amount, c.share ?? '–']),
            ...cur.data.bySpecialty.map((s) => ['Chuyên khoa', s.name, s.amount, s.share ?? '–'])
        ];
    } else if (cur.tab === 'inventory') {
        const d = cur.data;
        rows = [
            ['Chỉ tiêu kho thuốc', 'Số lượng'],
            ['Dưới tồn tối thiểu', d.belowMinStock],
            ['Sắp hết hạn <= 30 ngày', d.expiring30],
            ['Sắp hết hạn 31-60 ngày', d.expiring60],
            ['Sắp hết hạn 61-90 ngày', d.expiring90],
            ['Đã hết hạn', d.expired]
        ];
    }

    const csvBody = rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
    const nowTag = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const filename = `medismart-report-${cur.tab}-${nowTag}.csv`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    await api.post('/audit-logs', {
        action: 'EXPORT_REPORT',
        entity: 'setting',
        after: { tab: cur.tab, from: state.from, to: state.to },
        reason: `Xuất báo cáo ${cur.tab} dạng CSV`
    }).catch(() => {});

    Toast.success(`Đã xuất báo cáo ${filename}`);
}

function bindEvents() {
    const tabButtons = Array.from(document.querySelectorAll('[data-report-tab]'));
    tabButtons.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
            const next = btn.dataset.reportTab;
            if (!VALID_TABS.has(next) || next === state.tab) return;
            state.tab = next;
            applyStateToControls();
            loadCurrentReport();
        });
        btn.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const dir = e.key === 'ArrowRight' ? 1 : -1;
                const nextBtn = tabButtons[(idx + dir + tabButtons.length) % tabButtons.length];
                nextBtn?.focus();
                nextBtn?.click();
            }
        });
    });

    document.querySelectorAll('#rptFilterCard .audit-range-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const r = btn.dataset.range;
            const today = toVnDateStr();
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
                const b = getMonthBoundsVn(0, today);
                state.from = b.from;
                state.to = b.to;
            } else if (r === 'last_month') {
                const b = getMonthBoundsVn(-1, today);
                state.from = b.from;
                state.to = b.to;
            }
            state.groupBy = suggestGroupBy(state.from, state.to);
            applyStateToControls();
            loadCurrentReport();
        });
    });

    const onFilterChange = () => {
        state.from = document.getElementById('rptFrom')?.value || state.from;
        state.to = document.getElementById('rptTo')?.value || state.to;
        state.groupBy = document.getElementById('rptGroupBy')?.value || state.groupBy;
        state.specialtyId = document.getElementById('rptSpecialty')?.value || 'all';
        state.doctorId = document.getElementById('rptDoctor')?.value || 'all';
        updateActiveQuickRange();
        loadCurrentReport();
    };

    ['rptFrom', 'rptTo', 'rptGroupBy', 'rptSpecialty', 'rptDoctor'].forEach((id) => {
        document.getElementById(id)?.addEventListener('change', onFilterChange);
    });

    document.getElementById('rptResetBtn')?.addEventListener('click', () => {
        const def = getDefaultRange();
        state.from = def.from;
        state.to = def.to;
        state.groupBy = suggestGroupBy(state.from, state.to);
        state.specialtyId = 'all';
        state.doctorId = 'all';
        applyStateToControls();
        loadCurrentReport();
    });

    document.getElementById('rptExportCsvBtn')?.addEventListener('click', exportCurrentCsv);

    const mobileToggle = document.getElementById('rptMobileFilterToggle');
    const filtersBody = document.getElementById('rptFiltersBody');
    mobileToggle?.addEventListener('click', () => {
        const open = !filtersBody?.classList.contains('is-open');
        filtersBody?.classList.toggle('is-open', open);
        mobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
}

async function initReportsPage() {
    if (!initAdminShell({ activePage: 'reports' })) return;
    readFiltersFromUrl();
    bindEvents();
    await populateDimensionFilters();
    applyStateToControls();
    await loadCurrentReport();
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initReportsPage);
}
