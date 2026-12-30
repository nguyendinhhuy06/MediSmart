/**
 * MediSmart - Patient Medical Records Page (ES Module)
 * Nối BE thật: GET /api/patients/me, GET /api/patients/me/records, GET /api/patients/me/records/:id.
 * Bệnh nhân CHỈ XEM (read-only) hồ sơ khám đã xác nhận, cận lâm sàng, đơn thuốc và hóa đơn của mình & người thân.
 * QUY TẮC BẢO MẬT: KHÔNG lưu dữ liệu y tế vào localStorage hoặc sessionStorage.
 */

import { initPatientShell } from './patient-shell.js';
import { api } from '../api.js';
import { getUserDisplay } from '../auth.js';
import { refreshIcons } from '../app.js';
import { formatDate, formatDateTime, formatCurrency, escapeHtml } from '../utils/helpers.js';
import {
    renderSkeleton,
    renderEmptyState,
    renderErrorState
} from '../components/portal-ui.js';

const PAGE_SIZE = 5;

const state = {
    records: [],
    profileSummary: { allergies: [], conditions: [] },
    clinicSettings: {},
    selectedRecord: null,
    mobileDetailOpen: false,

    searchQuery: '',
    specialtyFilter: 'all',
    fromDate: '',
    toDate: '',
    visibleCount: PAGE_SIZE,

    accessDeniedOrNotFound: false
};

/** Chuyển chuỗi ngày/giờ ISO sang định dạng YYYY-MM-DD theo múi giờ Việt Nam. */
function toVnDateIso(isoStr) {
    if (!isoStr) return '';
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date(isoStr));
    } catch {
        return String(isoStr).slice(0, 10);
    }
}

/** Lấy tiêu đề chẩn đoán chính (ưu tiên mã ICD-10 chính) để hiển thị trên thẻ lượt khám. */
function getDiagnosisTitle(rec) {
    const diags = Array.isArray(rec.diagnoses) ? rec.diagnoses : [];
    const primary = diags.find((d) => d.isPrimary) || diags[0];
    if (primary) {
        return `${primary.icd10Name}${primary.icd10Code ? ` (${primary.icd10Code})` : ''}`;
    }
    return rec.conclusion || rec.chiefComplaint || `Hồ sơ khám BA-${rec.id}`;
}

/** Khởi tạo trang Hồ sơ khám bệnh (chỉ xem) cho bệnh nhân. */
export async function initRecordsPage() {
    const allowed = await initPatientShell({ activePage: 'records' });
    if (!allowed) return;

    bindFilterEvents();
    await loadRecordsData();
}

/** Gắn sự kiện cho ô tìm kiếm và các bộ lọc chuyên khoa, khoảng ngày. */
function bindFilterEvents() {
    document.getElementById('recordSearchInput')?.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        state.visibleCount = PAGE_SIZE;
        renderVisitList();
    });

    document.getElementById('recordSpecialtyFilter')?.addEventListener('change', (e) => {
        state.specialtyFilter = e.target.value;
        state.visibleCount = PAGE_SIZE;
        renderVisitList();
    });

    document.getElementById('recordFromDate')?.addEventListener('change', (e) => {
        state.fromDate = e.target.value;
        state.visibleCount = PAGE_SIZE;
        renderVisitList();
    });

    document.getElementById('recordToDate')?.addEventListener('change', (e) => {
        state.toDate = e.target.value;
        state.visibleCount = PAGE_SIZE;
        renderVisitList();
    });
}

/** Tải danh sách hồ sơ khám, thông tin dị ứng/bệnh nền, cấu hình phòng khám (và chi tiết nếu có ?id= trên URL). */
async function loadRecordsData() {
    const listArea = document.getElementById('recordsListArea');
    const detailArea = document.getElementById('recordsDetailPanel');
    const healthAlertArea = document.getElementById('healthAlertContainer');

    if (listArea) renderSkeleton(listArea, 3);
    if (detailArea) renderSkeleton(detailArea, 2);

    const params = new URLSearchParams(window.location.search);
    const paramRecordId = params.get('id') ? Number(params.get('id')) : null;

    try {
        const requests = [
            api.get('/patients/me/records'),
            api.get('/patients/me').catch(() => ({ success: false, data: null })),
            api.get('/clinic-settings').catch(() => ({ success: false, data: {} }))
        ];
        if (paramRecordId) {
            requests.push(api.get(`/patients/me/records/${encodeURIComponent(paramRecordId)}`));
        }

        const [recordsRes, meRes, settingsRes, detailRes] = await Promise.all(requests);

        if (!recordsRes.success) {
            throw new Error(recordsRes.message || 'Không tải được hồ sơ khám.');
        }

        state.records = (Array.isArray(recordsRes.data) ? recordsRes.data : []).map((r) => ({
            ...r,
            date: toVnDateIso(r.visitDate),
            specialty: r.specialtyName || 'Đa khoa',
            diagnosisTitle: getDiagnosisTitle(r)
        }));
        state.profileSummary = {
            allergies: meRes?.data?.allergies || [],
            conditions: meRes?.data?.conditions || []
        };
        state.clinicSettings = settingsRes?.success ? (settingsRes.data || {}) : {};
        state.accessDeniedOrNotFound = false;

        renderHealthAlertCard(healthAlertArea);
        populateSpecialtyFilter();

        if (paramRecordId) {
            if (!detailRes || !detailRes.success || !detailRes.data) {
                state.accessDeniedOrNotFound = true;
                state.selectedRecord = null;
                state.mobileDetailOpen = true;
            } else {
                state.selectedRecord = detailRes.data;
                state.mobileDetailOpen = true;
            }
            renderVisitList();
            renderDetailPanel();
        } else if (state.records.length > 0) {
            renderVisitList();
            await openRecordDetail(state.records[0].id, null, { openMobile: false });
        } else {
            state.selectedRecord = null;
            renderVisitList();
            renderDetailPanel();
        }
    } catch (err) {
        if (
            paramRecordId &&
            (err.statusCode === 403 || err.statusCode === 404 || String(err.message).includes('Không'))
        ) {
            state.accessDeniedOrNotFound = true;
            state.selectedRecord = null;
            state.mobileDetailOpen = true;
            renderUnifiedForbiddenOrNotFound();
            return;
        }

        if (listArea) {
            renderErrorState(listArea, {
                message: err.message || 'Không thể tải danh sách hồ sơ khám.',
                onRetry: loadRecordsData
            });
        }
        if (detailArea) detailArea.innerHTML = '';
    }
}

/** Hiển thị trạng thái thống nhất khi hồ sơ không tồn tại hoặc không thuộc quyền truy cập của người dùng. */
function renderUnifiedForbiddenOrNotFound() {
    const mainWrap = document.getElementById('recordsContentWrapper');
    const target = mainWrap || document.getElementById('recordsDetailPanel');
    if (!target) return;

    renderEmptyState(target, {
        icon: 'shield-alert',
        title: 'Không có quyền truy cập hoặc không tìm thấy',
        description: 'Hồ sơ khám này không tồn tại hoặc không thuộc tài khoản của bạn.',
        actionText: 'Quay lại danh sách hồ sơ',
        actionHref: 'records.html'
    });
}

/** Render thẻ cảnh báo Dị ứng & Bệnh nền ở đầu trang hồ sơ khám. */
function renderHealthAlertCard(container) {
    if (!container) return;

    const allergies = state.profileSummary.allergies || [];
    const conditions = state.profileSummary.conditions || [];
    const severityLabelMap = { mild: 'Nhẹ', moderate: 'Vừa', severe: 'Nặng' };

    const allergyBadges =
        allergies.length > 0
            ? allergies
                  .map((a) => {
                      const name = a.allergen || a.name || '';
                      const sevText = a.severity ? ` (${severityLabelMap[a.severity] || a.severity})` : '';
                      return `<span class="badge badge-danger"><i data-lucide="alert-triangle" style="width: 12px; height: 12px;" aria-hidden="true"></i> Dị ứng: ${escapeHtml(name + sevText)}</span>`;
                  })
                  .join('')
            : '<span class="badge badge-secondary">Chưa ghi nhận dị ứng</span>';

    const conditionBadges =
        conditions.length > 0
            ? conditions
                  .map((c) => {
                      const name = c.conditionName || c.name || '';
                      return `<span class="badge badge-warning">Bệnh nền: ${escapeHtml(name)}</span>`;
                  })
                  .join('')
            : '<span class="badge badge-secondary">Không có bệnh nền ghi nhận</span>';

    container.innerHTML = `
        <section class="records-health-alert-card" aria-labelledby="healthAlertTitle">
            <div class="records-health-alert-card__top">
                <h2 class="records-health-alert-card__title" id="healthAlertTitle">
                    <i data-lucide="shield-alert" style="color: var(--danger); width: 20px; height: 20px;" aria-hidden="true"></i>
                    <span>Dị ứng &amp; Bệnh nền</span>
                </h2>
                <a href="profile.html" class="btn btn-outline btn-sm">Cập nhật thông tin</a>
            </div>
            <div class="records-health-tags">
                ${allergyBadges}
                ${conditionBadges}
            </div>
        </section>
    `;
    refreshIcons(container);
}

/** Tạo danh sách lựa chọn chuyên khoa cho bộ lọc dựa trên các hồ sơ hiện có. */
function populateSpecialtyFilter() {
    const select = document.getElementById('recordSpecialtyFilter');
    if (!select) return;

    const specs = Array.from(new Set(state.records.map((r) => r.specialty).filter(Boolean)));
    select.innerHTML = [
        '<option value="all">Tất cả chuyên khoa</option>',
        ...specs.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
    ].join('');
    select.value = state.specialtyFilter;
}

/** Lọc danh sách lượt khám theo chuyên khoa, khoảng ngày và từ khóa tìm kiếm. */
function getFilteredRecords() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.records.filter((r) => {
        if (state.specialtyFilter !== 'all' && r.specialty !== state.specialtyFilter) {
            return false;
        }
        if (state.fromDate && r.date < state.fromDate) {
            return false;
        }
        if (state.toDate && r.date > state.toDate) {
            return false;
        }
        if (q) {
            const diagMatch = (r.diagnosisTitle || '').toLowerCase().includes(q);
            const docMatch = (r.doctorName || '').toLowerCase().includes(q);
            const reasonMatch = (r.chiefComplaint || '').toLowerCase().includes(q);
            const patMatch = (r.patientName || '').toLowerCase().includes(q);
            if (!diagMatch && !docMatch && !reasonMatch && !patMatch) return false;
        }
        return true;
    });
}

/** Render danh sách thẻ lượt khám ở cột trái kèm nút phân trang "Tải thêm". */
function renderVisitList() {
    const listArea = document.getElementById('recordsListArea');
    if (!listArea) return;

    const dateErrEl = document.getElementById('recordsDateError');
    const fromEl = document.getElementById('recordFromDate');
    const toEl = document.getElementById('recordToDate');
    if (state.fromDate && state.toDate && state.fromDate > state.toDate) {
        if (dateErrEl) {
            dateErrEl.textContent =
                'Ngày bắt đầu ("Từ ngày") không thể sau ngày kết thúc ("Đến ngày"). Vui lòng chọn lại khoảng thời gian.';
        }
        fromEl?.setAttribute('aria-invalid', 'true');
        toEl?.setAttribute('aria-invalid', 'true');
        renderEmptyState(listArea, {
            icon: 'calendar-x',
            title: 'Khoảng ngày lọc chưa hợp lệ',
            description: 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',
            actionText: 'Đặt lại ngày',
            onAction: () => {
                state.fromDate = '';
                state.toDate = '';
                if (fromEl) fromEl.value = '';
                if (toEl) toEl.value = '';
                renderVisitList();
            }
        });
        return;
    }
    if (dateErrEl) dateErrEl.textContent = '';
    fromEl?.removeAttribute('aria-invalid');
    toEl?.removeAttribute('aria-invalid');

    if (state.records.length === 0) {
        renderEmptyState(listArea, {
            icon: 'file-text',
            title: 'Chưa có lịch sử khám',
            description: 'Bạn chưa có lượt khám hoàn tất nào được ghi nhận.',
            actionText: 'Đặt lịch khám ngay',
            actionHref: 'booking.html'
        });
        return;
    }

    const filtered = getFilteredRecords();
    if (filtered.length === 0) {
        renderEmptyState(listArea, {
            icon: 'search-x',
            title: 'Không tìm thấy lượt khám phù hợp',
            description: 'Vui lòng thử lại với từ khóa hoặc khoảng thời gian khác.',
            actionText: 'Xóa bộ lọc',
            onAction: () => {
                state.searchQuery = '';
                state.specialtyFilter = 'all';
                state.fromDate = '';
                state.toDate = '';
                const sInput = document.getElementById('recordSearchInput');
                const sSelect = document.getElementById('recordSpecialtyFilter');
                const fDate = document.getElementById('recordFromDate');
                const tDate = document.getElementById('recordToDate');
                if (sInput) sInput.value = '';
                if (sSelect) sSelect.value = 'all';
                if (fDate) fDate.value = '';
                if (tDate) tDate.value = '';
                renderVisitList();
            }
        });
        return;
    }

    const visible = filtered.slice(0, state.visibleCount);
    const hasMore = filtered.length > visible.length;

    const cardsHtml = visible
        .map((rec) => {
            const isSelected = state.selectedRecord && Number(state.selectedRecord.id) === Number(rec.id);
            return `
            <button type="button"
                class="records-visit-card ${isSelected ? 'is-selected' : ''}"
                data-record-id="${rec.id}"
                aria-pressed="${isSelected}">
                <div class="records-visit-card__top">
                    <span class="records-visit-card__date">
                        <i data-lucide="calendar" style="width: 13px; height: 13px; vertical-align: middle;" aria-hidden="true"></i>
                        ${formatDate(rec.date)} • BA-${escapeHtml(String(rec.id))}
                    </span>
                    <span class="badge badge-primary">${escapeHtml(rec.specialty)}</span>
                </div>
                <h3 class="records-visit-card__diag">${escapeHtml(rec.diagnosisTitle)}</h3>
                <div class="records-visit-card__meta">
                    <strong>Bác sĩ:</strong> ${escapeHtml(rec.doctorName || '—')}
                </div>
                ${
                    rec.chiefComplaint
                        ? `<div class="records-visit-card__meta"><strong>Lý do:</strong> ${escapeHtml(rec.chiefComplaint)}</div>`
                        : ''
                }
            </button>
        `;
        })
        .join('');

    listArea.innerHTML = `
        <div class="records-visit-list">${cardsHtml}</div>
        ${
            hasMore
                ? `<div style="text-align: center; margin-top: var(--space-4);">
                <button type="button" class="btn btn-outline btn-sm" id="btnLoadMoreRecords" style="min-height: 44px;">
                    Tải thêm (${filtered.length - visible.length} lượt khám)
                </button>
            </div>`
                : ''
        }
    `;
    refreshIcons(listArea);

    listArea.querySelectorAll('[data-record-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const recordId = Number(btn.dataset.recordId);
            await openRecordDetail(recordId, btn, { openMobile: true });
        });
    });

    document.getElementById('btnLoadMoreRecords')?.addEventListener('click', () => {
        state.visibleCount += PAGE_SIZE;
        renderVisitList();
    });
}

let lastDetailRecordId = null;

/** Đóng panel chi tiết hồ sơ ở chế độ mobile và trả focus về thẻ lượt khám tương ứng. */
function closeMobileDetailPanel() {
    const panel = document.getElementById('recordsDetailPanel');
    state.mobileDetailOpen = false;
    panel?.classList.remove('is-mobile-open');
    if (lastDetailRecordId !== null) {
        const trigger = document.querySelector(`[data-record-id="${lastDetailRecordId}"]`);
        if (trigger && typeof trigger.focus === 'function') {
            trigger.focus();
        }
    }
}

// Đóng panel chi tiết mobile khi nhấn phím Escape
if (typeof document !== 'undefined') {
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.mobileDetailOpen) {
            e.preventDefault();
            closeMobileDetailPanel();
        }
    });
}

/**
 * Tải chi tiết một hồ sơ khám từ GET /api/patients/me/records/:id và hiển thị sang panel chi tiết.
 * @param {number} recordId - ID hồ sơ khám.
 * @param {HTMLElement|null} [_triggerEl=null] - Phần tử kích hoạt.
 * @param {Object} [options]
 * @param {boolean} [options.openMobile=true] - Có mở panel toàn màn hình trên mobile hay không.
 */
async function openRecordDetail(recordId, _triggerEl = null, { openMobile = true } = {}) {
    lastDetailRecordId = recordId;
    const detailArea = document.getElementById('recordsDetailPanel');
    if (detailArea) renderSkeleton(detailArea, 2);

    try {
        const res = await api.get(`/patients/me/records/${encodeURIComponent(recordId)}`);
        if (!res.success || !res.data) {
            throw new Error('Không có quyền truy cập hoặc không tìm thấy');
        }
        state.selectedRecord = res.data;
        state.mobileDetailOpen = openMobile;
        renderVisitList();
        renderDetailPanel();
        if (openMobile && window.innerWidth < 1024) {
            setTimeout(() => document.getElementById('btnCloseMobileDetail')?.focus(), 30);
        }
    } catch (err) {
        state.accessDeniedOrNotFound = true;
        renderUnifiedForbiddenOrNotFound();
    }
}

/** Trả về badge HTML hiển thị trạng thái cấp phát đơn thuốc. */
function renderDispenseBadge(status) {
    if (status === 'dispensed') return '<span class="badge badge-success">Đã cấp thuốc</span>';
    if (status === 'partially_dispensed') return '<span class="badge badge-info">Đã cấp một phần</span>';
    if (status === 'cancelled') return '<span class="badge badge-danger">Đã hủy</span>';
    return '<span class="badge badge-warning">Chờ cấp thuốc</span>';
}

/** Trả về badge HTML hiển thị trạng thái thanh toán hóa đơn. */
function renderInvoiceBadge(status) {
    if (status === 'paid') return '<span class="badge badge-success">Đã thanh toán</span>';
    if (status === 'partial') return '<span class="badge badge-info">Thanh toán một phần</span>';
    if (status === 'refunded') return '<span class="badge badge-danger">Đã hoàn tiền</span>';
    if (status === 'cancelled') return '<span class="badge badge-secondary">Đã hủy</span>';
    return '<span class="badge badge-warning">Chưa thanh toán</span>';
}

/** Render đầy đủ 4 phần chi tiết hồ sơ khám: sinh tồn & kết luận, đơn thuốc, cận lâm sàng, hóa đơn và nút in. */
function renderDetailPanel() {
    const panel = document.getElementById('recordsDetailPanel');
    if (!panel) return;

    const isMobileOpen = state.mobileDetailOpen && Boolean(state.selectedRecord);
    if (isMobileOpen) {
        const sosBar = document.querySelector('.portal-sos-bar');
        const sosBottom = sosBar ? Math.max(0, Math.round(sosBar.getBoundingClientRect().bottom)) : 138;
        panel.style.setProperty('--records-mobile-top', `${sosBottom}px`);
    }
    panel.classList.toggle('is-mobile-open', isMobileOpen);

    if (!state.selectedRecord) {
        renderEmptyState(panel, {
            icon: 'file-search',
            title: 'Chọn một lượt khám để xem chi tiết',
            description: 'Thông tin khám, dấu hiệu sinh tồn, cận lâm sàng, đơn thuốc và hóa đơn sẽ hiển thị tại đây.'
        });
        return;
    }

    const rec = state.selectedRecord;
    const vitals = rec.vitals || {};
    const user = getUserDisplay();
    const clinic = state.clinicSettings;
    const visitDateStr = toVnDateIso(rec.visitDate);
    const diagTitle = getDiagnosisTitle(rec);
    const rebookUrl = `booking.html?doctorId=${encodeURIComponent(rec.doctorId || '')}&specialtyId=${encodeURIComponent(rec.specialtyId || '')}`;

    const pulseVal = vitals.pulse ?? vitals.heartRate ?? '--';
    const bpVal =
        vitals.bpSys && vitals.bpDia
            ? `${vitals.bpSys}/${vitals.bpDia} mmHg`
            : (vitals.bloodPressure || '--');
    const tempVal = vitals.temp ?? vitals.temperature ?? '--';
    const spo2Val = vitals.spo2 ?? vitals.spO2 ?? '--';
    const weightVal = vitals.weight ?? '--';

    // Đơn thuốc
    let prescriptionHtml = `
        <p style="font-size: 16px; color: #475569; margin: 0;">
            Lượt khám này không có chỉ định đơn thuốc.
        </p>
    `;
    if (rec.prescription) {
        const p = rec.prescription;
        const rxItems = Array.isArray(p.items) ? p.items : [];
        prescriptionHtml = `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: var(--space-3); font-size: 16px; color: #475569;">
                <span>Mã đơn: <strong>DT-${escapeHtml(String(p.id).padStart(4, '0'))}</strong></span>
                ${renderDispenseBadge(p.status)}
            </div>
            <div class="records-med-list">
                ${rxItems
                    .map(
                        (m, idx) => `
                    <div class="records-med-item">
                        <div class="records-med-item__top" style="font-size: 17px;">
                            <strong>${idx + 1}. ${escapeHtml(m.medicineName || '')} ${escapeHtml(m.strength || '')}</strong>
                            <span class="badge badge-primary">${m.quantity} ${escapeHtml(m.unitName || 'đv')}${m.days ? ` • ${m.days} ngày` : ''}</span>
                        </div>
                        <div style="font-size: 16px; color: #334155;">
                            <strong>Cách dùng:</strong> ${escapeHtml(m.dosage || 'Theo chỉ dẫn bác sĩ')}
                        </div>
                    </div>
                `
                    )
                    .join('')}
            </div>
            ${
                p.note
                    ? `<div style="margin-top: var(--space-3); font-size: 16px; color: #334155; background-color: var(--bg); padding: var(--space-3); border-radius: var(--radius-md);">
                    <strong>Lời dặn dùng thuốc:</strong> ${escapeHtml(p.note)}
                </div>`
                    : ''
            }
        `;
    }

    // Cận lâm sàng thật từ labOrders
    const labOrders = Array.isArray(rec.labOrders) ? rec.labOrders : [];
    const labHtml =
        labOrders.length === 0
            ? '<p style="font-size: 15px; color: #475569; margin: 0;">Lượt khám này không có chỉ định cận lâm sàng.</p>'
            : `<div style="display:flex;flex-direction:column;gap:8px;">
                ${labOrders
                    .map(
                        (lo) => `
                    <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                            <strong>${escapeHtml(lo.serviceName || `Dịch vụ #${lo.serviceId}`)}</strong>
                            <span class="badge ${lo.status === 'completed' ? 'badge-success' : 'badge-warning'}">${lo.status === 'completed' ? 'Đã có kết quả' : 'Đang thực hiện'}</span>
                        </div>
                        ${lo.resultText ? `<div style="margin-top:4px;font-size:14px;">${escapeHtml(lo.resultText)}</div>` : ''}
                        ${lo.resultAt ? `<div class="text-muted" style="font-size:12px;margin-top:2px;">Thời gian trả KQ: ${escapeHtml(formatDateTime(lo.resultAt))}</div>` : ''}
                    </div>
                `
                    )
                    .join('')}
            </div>`;

    // Hóa đơn thật từ invoices[]
    const invoices = Array.isArray(rec.invoices) ? rec.invoices : [];
    const invoiceHtml =
        invoices.length === 0
            ? '<p style="font-size: 15px; color: #475569; margin: 0;">Chưa có hóa đơn gắn với lượt khám này.</p>'
            : invoices
                  .map(
                      (inv) => `
                <div style="margin-bottom:var(--space-3);">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: var(--space-2); font-size: var(--font-size-xs); color: var(--text-secondary);">
                        <span>Mã hóa đơn: <strong>${escapeHtml(inv.invoiceCode || `HD-${inv.id}`)}</strong></span>
                        ${renderInvoiceBadge(inv.status)}
                    </div>
                    <div class="booking-summary-box" style="padding: var(--space-3) var(--space-4);">
                        ${(inv.items || [])
                            .map(
                                (item) => `
                            <div class="booking-summary-row">
                                <span class="booking-summary-row__label">${escapeHtml(item.description || '')} (x${item.quantity})</span>
                                <span class="booking-summary-row__value">${formatCurrency(item.lineTotal || 0)}</span>
                            </div>
                        `
                            )
                            .join('')}
                        ${
                            Number(inv.discount || 0) > 0
                                ? `<div class="booking-summary-row">
                            <span class="booking-summary-row__label">Giảm giá</span>
                            <span class="booking-summary-row__value">-${formatCurrency(inv.discount)}</span>
                        </div>`
                                : ''
                        }
                        <div class="booking-summary-row">
                            <span class="booking-summary-row__label"><strong>Tổng cộng</strong></span>
                            <span class="booking-summary-row__value" style="color: var(--primary); font-size: var(--font-size-md);">${formatCurrency(inv.total || 0)}</span>
                        </div>
                    </div>
                </div>
            `
                  )
                  .join('');

    panel.innerHTML = `
        <button type="button" class="btn btn-outline btn-sm records-detail-mobile-back no-print" id="btnCloseMobileDetail">
            <i data-lucide="arrow-left" aria-hidden="true"></i>
            <span>Quay lại danh sách</span>
        </button>

        <div class="print-clinic-header">
            <div class="print-clinic-header__brand">
                <img src="../../assets/icons/medismart-logo.png" alt="MediSmart">
                <div>
                    <div style="font-size: 16px; font-weight: 700;">${escapeHtml(clinic.clinicName || 'Phòng khám Đa khoa Quốc tế MediSmart')}</div>
                    <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(clinic.address || '')}</div>
                    <div style="font-size: 12px; color: var(--text-secondary);">Hotline: ${escapeHtml(clinic.hotlineDisplay || '1900 1234')}</div>
                </div>
            </div>
            <div style="text-align: right; font-size: 12px;">
                <div><strong>Bệnh nhân:</strong> ${escapeHtml(rec.patientName || user.name)} (${escapeHtml(rec.patientCode || '')})</div>
                <div><strong>Mã hồ sơ:</strong> BA-${escapeHtml(String(rec.id))}</div>
                <div><strong>Ngày khám:</strong> ${formatDate(visitDateStr)}</div>
            </div>
        </div>

        <div class="records-detail-header">
            <div>
                <div style="font-size: var(--font-size-xs); color: var(--text-secondary); margin-bottom: 4px;">
                    Hồ sơ: <strong>BA-${escapeHtml(String(rec.id))}</strong> • Ngày khám: <strong>${formatDate(visitDateStr)}</strong>
                </div>
                <h2 style="font-size: var(--font-size-xl); font-weight: var(--font-weight-bold); margin: 0 0 4px 0;">
                    ${escapeHtml(diagTitle)}
                </h2>
                <div style="font-size: var(--font-size-sm); color: var(--text-secondary);">
                    ${escapeHtml(rec.doctorName || '—')} • ${escapeHtml(rec.specialtyName || 'Đa khoa')}
                </div>
            </div>

            <div class="records-detail-actions no-print">
                <button type="button" class="btn btn-outline btn-sm" id="btnPrintRecord">
                    <i data-lucide="printer" aria-hidden="true"></i>
                    <span>In / Lưu PDF</span>
                </button>
                <a href="${rebookUrl}" class="btn btn-primary btn-sm">
                    <i data-lucide="calendar-plus" aria-hidden="true"></i>
                    <span>Đặt tái khám</span>
                </a>
            </div>
        </div>

        <section class="records-section" aria-label="Thông tin khám bệnh">
            <h3 class="records-section__title">1. Thông tin khám &amp; Dấu hiệu sinh tồn</h3>
            <p style="font-size: 17px; margin: 0 0 8px 0;"><strong>Lý do khám:</strong> ${escapeHtml(rec.chiefComplaint || '—')}</p>
            <p style="font-size: 17px; margin: 0 0 8px 0;"><strong>Triệu chứng:</strong> ${escapeHtml(rec.symptoms || '—')}</p>

            <div class="records-vitals-grid">
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Mạch</div>
                    <div class="records-vital-box__value">${escapeHtml(String(pulseVal))}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Huyết áp</div>
                    <div class="records-vital-box__value">${escapeHtml(String(bpVal))}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Nhiệt độ</div>
                    <div class="records-vital-box__value">${escapeHtml(String(tempVal))}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">SpO2</div>
                    <div class="records-vital-box__value">${escapeHtml(String(spo2Val))}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Cân nặng</div>
                    <div class="records-vital-box__value">${escapeHtml(String(weightVal))}</div>
                </div>
            </div>

            <p style="font-size: 17px; margin: 10px 0 8px 0;"><strong>Kết luận:</strong> ${escapeHtml(rec.conclusion || '—')}</p>
            <p style="font-size: 17px; margin: 0;"><strong>Hướng xử trí &amp; Dặn dò:</strong> ${escapeHtml(rec.plan || '—')}</p>
            ${
                rec.followUpDate
                    ? `<p style="font-size: 15px; margin: 8px 0 0 0; color: var(--primary);"><strong>Ngày hẹn tái khám:</strong> ${formatDate(rec.followUpDate)}</p>`
                    : ''
            }
        </section>

        <section class="records-section" aria-label="Đơn thuốc">
            <h3 class="records-section__title">2. Đơn thuốc điện tử</h3>
            ${prescriptionHtml}
        </section>

        <section class="records-section" aria-label="Cận lâm sàng">
            <h3 class="records-section__title">3. Kết quả cận lâm sàng</h3>
            ${labHtml}
        </section>

        <section class="records-section" aria-label="Hóa đơn khám và thuốc">
            <h3 class="records-section__title">4. Chi phí khám &amp; Hóa đơn</h3>
            ${invoiceHtml}
        </section>
    `;

    refreshIcons(panel);
    document.getElementById('btnPrintRecord')?.addEventListener('click', () => window.print());
    document.getElementById('btnCloseMobileDetail')?.addEventListener('click', closeMobileDetailPanel);
}

// Tự động khởi tạo trang Hồ sơ khám bệnh khi DOM sẵn sàng
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initRecordsPage);
}
