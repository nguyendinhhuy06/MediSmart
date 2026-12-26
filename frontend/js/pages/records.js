/**
 * MediSmart - Patient Medical Records Page (ES Module)
 * Bệnh nhân CHỈ XEM (read-only) hồ sơ khám, đơn thuốc, hóa đơn của chính mình.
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

const PAGE_SIZE = 3;

// Dữ liệu y tế chỉ giữ trong bộ nhớ trang (RAM)
const state = {
    records: [],
    profileSummary: { allergies: [], chronicDiseases: [] },
    clinicSettings: {},
    selectedRecord: null,
    mobileDetailOpen: false,

    // Bộ lọc & phân trang
    searchQuery: '',
    specialtyFilter: 'all',
    fromDate: '',
    toDate: '',
    visibleCount: PAGE_SIZE,

    // Trạng thái ?id= bị từ chối hoặc không tồn tại
    accessDeniedOrNotFound: false
};

export async function initRecordsPage() {
    const allowed = await initPatientShell({ activePage: 'records' });
    if (!allowed) return;

    bindFilterEvents();
    await loadRecordsData();
}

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

async function loadRecordsData() {
    const listArea = document.getElementById('recordsListArea');
    const detailArea = document.getElementById('recordsDetailPanel');
    const healthAlertArea = document.getElementById('healthAlertContainer');

    if (listArea) renderSkeleton(listArea, 3);
    if (detailArea) renderSkeleton(detailArea, 2);

    const params = new URLSearchParams(window.location.search);
    const paramApptId = params.get('id') ? Number(params.get('id')) : null;

    try {
        const user = getUserDisplay();
        const requests = [
            api.get(`/records?patientId=${encodeURIComponent(user.patientId || user.id || 1)}`),
            api.get('/clinic-settings')
        ];
        if (paramApptId) {
            requests.push(api.get(`/records/${encodeURIComponent(paramApptId)}`));
        }

        const [recordsRes, settingsRes, detailRes] = await Promise.all(requests);

        if (!recordsRes.success || !recordsRes.data) {
            throw new Error(recordsRes.message || 'Không tải được hồ sơ khám.');
        }

        state.records = recordsRes.data.records || [];
        state.profileSummary = recordsRes.data.profileSummary || { allergies: [], chronicDiseases: [] };
        state.clinicSettings = settingsRes.success ? (settingsRes.data || {}) : {};
        state.accessDeniedOrNotFound = false;

        renderHealthAlertCard(healthAlertArea);
        populateSpecialtyFilter();

        if (paramApptId) {
            if (!detailRes || !detailRes.success || !detailRes.data) {
                state.accessDeniedOrNotFound = true;
                state.selectedRecord = null;
                state.mobileDetailOpen = true;
            } else {
                state.selectedRecord = detailRes.data;
                state.mobileDetailOpen = true;
            }
        } else if (state.records.length > 0) {
            state.selectedRecord = state.records[0];
            state.mobileDetailOpen = false;
        }

        renderVisitList();
        renderDetailPanel();
    } catch (err) {
        // Nếu truy cập ?id= không hợp lệ hoặc không thuộc bệnh nhân hiện tại -> hiển thị CÙNG MỘT thông báo
        if (paramApptId && (err.statusCode === 403 || err.statusCode === 404 || String(err.message).includes('Không có quyền'))) {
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

/* ============================================================
   KHỐI "DỊ ỨNG & BỆNH NỀN" NỔI BẬT Ở ĐẦU TRANG
   ============================================================ */
function renderHealthAlertCard(container) {
    if (!container) return;

    const allergies = state.profileSummary.allergies || [];
    const conditions = state.profileSummary.chronicDiseases || [];

    const severityLabelMap = { mild: 'Nhẹ', moderate: 'Vừa', severe: 'Nặng' };

    const allergyBadges = allergies.length > 0
        ? allergies.map(a => {
            const name = typeof a === 'string' ? a : a.name;
            const sevText = typeof a === 'object' && a.severity ? ` (${severityLabelMap[a.severity] || a.severity})` : '';
            return `<span class="badge badge-danger"><i data-lucide="alert-triangle" style="width: 12px; height: 12px;" aria-hidden="true"></i> Dị ứng: ${escapeHtml(name + sevText)}</span>`;
        }).join('')
        : '<span class="badge badge-secondary">Chưa ghi nhận dị ứng</span>';

    const conditionBadges = conditions.length > 0
        ? conditions.map(c => {
            const name = typeof c === 'string' ? c : c.name;
            return `<span class="badge badge-warning">Bệnh nền: ${escapeHtml(name)}</span>`;
        }).join('')
        : '<span class="badge badge-secondary">Không có bệnh nền ghi nhận</span>';

    container.innerHTML = `
        <section class="records-health-alert-card" aria-labelledby="healthAlertTitle">
            <div class="records-health-alert-card__top">
                <h2 class="records-health-alert-card__title" id="healthAlertTitle">
                    <i data-lucide="shield-alert" style="color: var(--danger); width: 20px; height: 20px;" aria-hidden="true"></i>
                    <span>Dị ứng & Bệnh nền</span>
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

function populateSpecialtyFilter() {
    const select = document.getElementById('recordSpecialtyFilter');
    if (!select) return;

    const specs = Array.from(new Set(state.records.map(r => r.specialty).filter(Boolean)));
    select.innerHTML = [
        '<option value="all">Tất cả chuyên khoa</option>',
        ...specs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
    ].join('');
    select.value = state.specialtyFilter;
}

/* ============================================================
   DANH SÁCH LƯỢT KHÁM (MỚI NHẤT TRƯỚC + LỌC + TẢI THÊM)
   ============================================================ */
function getFilteredRecords() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.records.filter(r => {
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
            const diagMatch = (r.diagnosis || '').toLowerCase().includes(q);
            const docMatch = (r.doctorName || '').toLowerCase().includes(q);
            const reasonMatch = (r.reason || '').toLowerCase().includes(q);
            if (!diagMatch && !docMatch && !reasonMatch) return false;
        }
        return true;
    });
}

function renderVisitList() {
    const listArea = document.getElementById('recordsListArea');
    if (!listArea) return;

    const dateErrEl = document.getElementById('recordsDateError');
    const fromEl = document.getElementById('recordFromDate');
    const toEl = document.getElementById('recordToDate');
    if (state.fromDate && state.toDate && state.fromDate > state.toDate) {
        if (dateErrEl) {
            dateErrEl.textContent = 'Ngày bắt đầu ("Từ ngày") không thể sau ngày kết thúc ("Đến ngày"). Vui lòng chọn lại khoảng thời gian.';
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

    const cardsHtml = visible.map(rec => {
        const isSelected = state.selectedRecord && Number(state.selectedRecord.appointmentId) === Number(rec.appointmentId);
        const shortDiagnosis = rec.diagnosisName && rec.icd10Code
            ? `${rec.diagnosisName} (${rec.icd10Code})`
            : rec.diagnosis;

        return `
            <button type="button"
                class="records-visit-card ${isSelected ? 'is-selected' : ''}"
                data-record-appt-id="${rec.appointmentId}"
                aria-pressed="${isSelected}">
                <div class="records-visit-card__top">
                    <span class="records-visit-card__date">
                        <i data-lucide="calendar" style="width: 13px; height: 13px; vertical-align: middle;" aria-hidden="true"></i>
                        ${formatDate(rec.date)} • ${escapeHtml(rec.appointmentCode || rec.code)}
                    </span>
                    <span class="badge badge-primary">${escapeHtml(rec.specialty)}</span>
                </div>
                <h3 class="records-visit-card__diag">${escapeHtml(shortDiagnosis)}</h3>
                <div class="records-visit-card__meta">
                    <strong>Bác sĩ:</strong> ${escapeHtml(rec.doctorName)}
                </div>
                <div class="records-visit-card__meta">
                    <strong>Lý do:</strong> ${escapeHtml(rec.reason || '')}
                </div>
            </button>
        `;
    }).join('');

    listArea.innerHTML = `
        <div class="records-visit-list">${cardsHtml}</div>
        ${hasMore ? `
            <div style="text-align: center; margin-top: var(--space-4);">
                <button type="button" class="btn btn-outline btn-sm" id="btnLoadMoreRecords" style="min-height: 44px;">
                    Tải thêm (${filtered.length - visible.length} lượt khám)
                </button>
            </div>
        ` : ''}
    `;
    refreshIcons(listArea);

    listArea.querySelectorAll('[data-record-appt-id]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const apptId = Number(btn.dataset.recordApptId);
            await openRecordDetail(apptId, btn);
        });
    });

    document.getElementById('btnLoadMoreRecords')?.addEventListener('click', () => {
        state.visibleCount += PAGE_SIZE;
        renderVisitList();
    });
}

let lastDetailApptId = null;

function closeMobileDetailPanel() {
    const panel = document.getElementById('recordsDetailPanel');
    state.mobileDetailOpen = false;
    panel?.classList.remove('is-mobile-open');
    if (lastDetailApptId !== null) {
        const trigger = document.querySelector(`[data-record-appt-id="${lastDetailApptId}"]`);
        if (trigger && typeof trigger.focus === 'function') {
            trigger.focus();
        }
    }
}

if (typeof document !== 'undefined') {
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.mobileDetailOpen) {
            e.preventDefault();
            closeMobileDetailPanel();
        }
    });
}

async function openRecordDetail(appointmentId, triggerEl = null) {
    lastDetailApptId = appointmentId;
    const detailArea = document.getElementById('recordsDetailPanel');
    if (detailArea) renderSkeleton(detailArea, 2);

    try {
        const res = await api.get(`/records/${encodeURIComponent(appointmentId)}`);
        if (!res.success || !res.data) {
            throw new Error('Không có quyền truy cập hoặc không tìm thấy');
        }
        state.selectedRecord = res.data;
        state.mobileDetailOpen = true;
        renderVisitList();
        renderDetailPanel();
        if (window.innerWidth < 1024) {
            setTimeout(() => document.getElementById('btnCloseMobileDetail')?.focus(), 30);
        }
    } catch (err) {
        state.accessDeniedOrNotFound = true;
        renderUnifiedForbiddenOrNotFound();
    }
}

/* ============================================================
   CHI TIẾT LƯỢT KHÁM & IN / LƯU PDF
   ============================================================ */
function renderDispenseBadge(status) {
    if (status === 'dispensed') {
        return '<span class="badge badge-success">Đã cấp thuốc</span>';
    }
    return '<span class="badge badge-warning">Chưa cấp thuốc</span>';
}

function renderInvoiceBadge(status) {
    if (status === 'paid') return '<span class="badge badge-success">Đã thanh toán</span>';
    if (status === 'refunded') return '<span class="badge badge-info">Đã hoàn tiền</span>';
    return '<span class="badge badge-warning">Chưa thanh toán</span>';
}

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
            description: 'Thông tin khám, dấu hiệu sinh tồn, đơn thuốc và hóa đơn sẽ hiển thị tại đây.'
        });
        return;
    }

    const rec = state.selectedRecord;
    const vitals = rec.vitalSigns || {};
    const user = getUserDisplay();
    const clinic = state.clinicSettings;
    const rebookUrl = `booking.html?doctorId=${encodeURIComponent(rec.doctorId || '')}&specialtyId=${encodeURIComponent(rec.specialtyId || '')}`;

    // Bản bổ sung (nếu có)
    const addendumsHtml = Array.isArray(rec.addendums) && rec.addendums.length > 0
        ? rec.addendums.map(a => `
            <div class="records-addendum-box">
                <strong>Đã bổ sung ngày ${formatDateTime(a.addedAt)} bởi ${escapeHtml(a.doctorName)}:</strong>
                <div style="margin-top: 4px;">${escapeHtml(a.note)}</div>
            </div>
        `).join('')
        : '';

    // Đơn thuốc
    let prescriptionHtml = `
        <p style="font-size: 16px; color: #475569; margin: 0;">
            Lượt khám này không có chỉ định đơn thuốc.
        </p>
    `;
    if (rec.prescription) {
        const p = rec.prescription;
        prescriptionHtml = `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: var(--space-3); font-size: 16px; color: #475569;">
                <span>Mã đơn: <strong>${escapeHtml(p.code)}</strong> • Thời gian dùng: <strong>${p.daysOfSupply} ngày</strong></span>
                ${renderDispenseBadge(p.dispenseStatus)}
            </div>
            <div class="records-med-list">
                ${(p.medicines || []).map((m, idx) => `
                    <div class="records-med-item">
                        <div class="records-med-item__top" style="font-size: 17px;">
                            <strong>${idx + 1}. ${escapeHtml(m.name)} ${escapeHtml(m.strength || '')}</strong>
                            <span class="badge badge-primary">${m.quantity} ${escapeHtml(m.unit)} • ${m.days || p.daysOfSupply} ngày</span>
                        </div>
                        <div style="font-size: 16px; color: #334155;">
                            <strong>Liều dùng:</strong> ${escapeHtml(m.dosage || '')} — <strong>Cách dùng:</strong> ${escapeHtml(m.frequency || '')}
                        </div>
                    </div>
                `).join('')}
            </div>
            ${p.instructions ? `
                <div style="margin-top: var(--space-3); font-size: 16px; color: #334155; background-color: var(--bg); padding: var(--space-3); border-radius: var(--radius-md);">
                    <strong>Lời dặn dùng thuốc:</strong> ${escapeHtml(p.instructions)}
                </div>
            ` : ''}
        `;
    }

    // Hóa đơn
    const inv = rec.invoice || { items: [], total: 0, status: 'pending' };
    const invoiceHtml = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: var(--space-3); font-size: var(--font-size-xs); color: var(--text-secondary);">
            <span>Mã hóa đơn: <strong>${escapeHtml(inv.code)}</strong>${inv.paymentMethod ? ` • Phương thức: <strong>${escapeHtml(inv.paymentMethod)}</strong>` : ''}</span>
            ${renderInvoiceBadge(inv.status)}
        </div>
        <div class="booking-summary-box" style="padding: var(--space-3) var(--space-4);">
            ${(inv.items || []).map(item => `
                <div class="booking-summary-row">
                    <span class="booking-summary-row__label">${escapeHtml(item.name)} (x${item.quantity} ${escapeHtml(item.unit)})</span>
                    <span class="booking-summary-row__value">${formatCurrency(item.amount)}</span>
                </div>
            `).join('')}
            <div class="booking-summary-row">
                <span class="booking-summary-row__label"><strong>Tổng cộng</strong></span>
                <span class="booking-summary-row__value" style="color: var(--primary); font-size: var(--font-size-md);">${formatCurrency(inv.total)}</span>
            </div>
        </div>
    `;

    panel.innerHTML = `
        <button type="button" class="btn btn-outline btn-sm records-detail-mobile-back no-print" id="btnCloseMobileDetail">
            <i data-lucide="arrow-left" aria-hidden="true"></i>
            <span>Quay lại danh sách</span>
        </button>

        <!-- Header chỉ hiển thị khi In / Lưu PDF -->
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
                <div><strong>Bệnh nhân:</strong> ${escapeHtml(rec.patientName || user.name)}</div>
                <div><strong>Mã hồ sơ:</strong> ${escapeHtml(rec.code)}</div>
                <div><strong>Ngày khám:</strong> ${formatDate(rec.date)}</div>
            </div>
        </div>

        <div class="records-detail-header">
            <div>
                <div style="font-size: var(--font-size-xs); color: var(--text-secondary); margin-bottom: 4px;">
                    Hồ sơ: <strong>${escapeHtml(rec.code)}</strong> • Lịch: <strong>${escapeHtml(rec.appointmentCode)}</strong> • Ngày khám: <strong>${formatDate(rec.date)}</strong>
                </div>
                <h2 style="font-size: var(--font-size-xl); font-weight: var(--font-weight-bold); margin: 0 0 4px 0;">
                    ${escapeHtml(rec.diagnosisName ? `${rec.diagnosisName} (${rec.icd10Code})` : rec.diagnosis)}
                </h2>
                <div style="font-size: var(--font-size-sm); color: var(--text-secondary);">
                    ${escapeHtml(rec.doctorName)} • ${escapeHtml(rec.specialty)} • ${escapeHtml(rec.room || '')}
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

        <!-- 1. Thông tin khám -->
        <section class="records-section" aria-label="Thông tin khám bệnh">
            <h3 class="records-section__title">1. Thông tin khám & Dấu hiệu sinh tồn</h3>
            <p style="font-size: 17px; margin: 0 0 8px 0;"><strong>Lý do khám:</strong> ${escapeHtml(rec.reason || '')}</p>
            <p style="font-size: 17px; margin: 0 0 8px 0;"><strong>Triệu chứng:</strong> ${escapeHtml(rec.symptoms || '')}</p>

            <div class="records-vitals-grid">
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Mạch</div>
                    <div class="records-vital-box__value">${escapeHtml(vitals.heartRate || '--')}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Huyết áp</div>
                    <div class="records-vital-box__value">${escapeHtml(vitals.bloodPressure || '--')}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Nhiệt độ</div>
                    <div class="records-vital-box__value">${escapeHtml(vitals.temperature || '--')}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">SpO2</div>
                    <div class="records-vital-box__value">${escapeHtml(vitals.spO2 || '--')}</div>
                </div>
                <div class="records-vital-box">
                    <div class="records-vital-box__label">Cân nặng</div>
                    <div class="records-vital-box__value">${escapeHtml(vitals.weight || '--')}</div>
                </div>
            </div>

            <p style="font-size: 17px; margin: 10px 0 8px 0;"><strong>Khám lâm sàng & Kết luận:</strong> ${escapeHtml(rec.clinicalNotes || '')}</p>
            <p style="font-size: 17px; margin: 0;"><strong>Hướng xử trí & Dặn dò:</strong> ${escapeHtml(rec.treatmentPlan || '')}</p>
            ${addendumsHtml}
        </section>

        <!-- 2. Đơn thuốc -->
        <section class="records-section" aria-label="Đơn thuốc">
            <h3 class="records-section__title">2. Đơn thuốc điện tử</h3>
            ${prescriptionHtml}
        </section>

        <!-- 3. Cận lâm sàng -->
        <section class="records-section" aria-label="Cận lâm sàng">
            <h3 class="records-section__title">
                <span>3. Kết quả cận lâm sàng</span>
                <span class="badge badge-secondary">Sắp có</span>
            </h3>
            <p style="font-size: 16px; color: #475569; margin: 0;">
                Kết quả xét nghiệm và chẩn đoán hình ảnh trực tuyến đang được phát triển. Hiện tại, bạn có thể nhận bản in trực tiếp tại quầy tiếp đón.
            </p>
        </section>

        <!-- 4. Hóa đơn -->
        <section class="records-section" aria-label="Hóa đơn khám và thuốc">
            <h3 class="records-section__title">4. Chi phí khám & Hóa đơn</h3>
            ${invoiceHtml}
        </section>
    `;

    refreshIcons(panel);

    document.getElementById('btnPrintRecord')?.addEventListener('click', () => {
        window.print();
    });

    document.getElementById('btnCloseMobileDetail')?.addEventListener('click', closeMobileDetailPanel);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initRecordsPage);
}
