/**
 * MediSmart - Doctor Patient History (ES Module)
 * Vai trò: doctor. Xem lịch sử khám thuộc phạm vi phân quyền của bác sĩ.
 * Dùng chung Mock Data với doctor/exam.html và Patient Portal.
 * Không sửa hồ sơ đã hoàn thành, không xóa bệnh án.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderEmptyState, renderErrorState } from '../components/portal-ui.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';
import { formatAge } from '../utils/formatters.js';

const RECORD_STATUS_MAP = {
    confirmed: { label: 'Đã hoàn thành', variant: 'success' },
    draft: { label: 'Bản nháp', variant: 'warning' }
};

let recordsState = [];
let specialtiesState = [];
let selectedPatientObj = null;
let viewMode = 'list'; // 'list' | 'timeline'
let dataTableInstance = null;
let activeTrigger = null;

const filterState = {
    q: '',
    patientId: '',
    date: '',
    from: '',
    to: '',
    specialtyId: 'all'
};

/**
 * Đóng ngăn kéo chi tiết lần khám và trả focus về nút kích hoạt trước đó
 */
function closeDetailDrawer() {
    document.getElementById('histDrawerBackdrop')?.remove();
    document.getElementById('histDrawerPanel')?.remove();
    if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
    }
    activeTrigger = null;
}

/**
 * Đổ nội dung hồ sơ lần khám vào vùng in ẩn (historyPrintArea) trước khi gọi window.print()
 */
function renderPrintArea(rec) {
    const printEl = document.getElementById('historyPrintArea');
    if (!printEl || !rec) return;

    const v = rec.vitalSigns || {};
    const clin = rec.clinicalExam || {};
    const services = Array.isArray(rec.orderedServices) ? rec.orderedServices : [];
    const meds = rec.prescription?.medicines || [];

    printEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1e40af;padding-bottom:12px;margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:12px;">
                <img src="../../assets/icons/medismart-logo.png" alt="MediSmart" style="width:44px;height:44px;border-radius:8px;">
                <div>
                    <div style="font-size:18px;font-weight:700;color:#1e40af;">PHÒNG KHÁM ĐA KHOA MEDISMART</div>
                    <div>HỒ SƠ LỊCH SỬ KHÁM BỆNH</div>
                </div>
            </div>
            <div style="text-align:right;">
                <div>Mã lần khám: <strong>${escapeHtml(rec.code)}</strong></div>
                <div>Ngày khám: ${escapeHtml(formatDate(rec.date))}</div>
            </div>
        </div>
        <div style="margin-bottom:12px;">
            <div><strong>Bệnh nhân:</strong> ${escapeHtml(rec.patientName)} (${escapeHtml(rec.patientCode || '')})</div>
            <div><strong>Bác sĩ:</strong> ${escapeHtml(rec.doctorName)} • <strong>Chuyên khoa:</strong> ${escapeHtml(rec.specialty)}</div>
        </div>
        <div style="margin-bottom:10px;"><strong>Triệu chứng:</strong> ${escapeHtml(rec.symptoms || '—')}</div>
        <div style="margin-bottom:10px;"><strong>Sinh tồn:</strong> Mạch ${escapeHtml(v.pulse || '—')} | HA ${escapeHtml(v.systolic || '—')}/${escapeHtml(v.diastolic || '—')} | Nhiệt độ ${escapeHtml(v.temperature || '—')}°C | SpO2 ${escapeHtml(v.spO2 || '—')}% | Cân nặng ${escapeHtml(v.weight || '—')} kg | Cao ${escapeHtml(v.height || '—')} cm</div>
        <div style="margin-bottom:10px;"><strong>Khám lâm sàng:</strong> Toàn trạng: ${escapeHtml(clin.general || '—')}; Tim mạch: ${escapeHtml(clin.cardiovascular || '—')}; Hô hấp: ${escapeHtml(clin.respiratory || '—')}</div>
        <div style="margin-bottom:10px;"><strong>Chẩn đoán:</strong> ${escapeHtml(rec.diagnosis || '—')} ${rec.secondaryDiagnosis ? `(Phụ: ${escapeHtml(rec.secondaryDiagnosis)})` : ''}</div>
        <div style="margin-bottom:10px;"><strong>Kết luận:</strong> ${escapeHtml(rec.conclusion || '—')}</div>
        <div style="margin-bottom:10px;"><strong>Dịch vụ chỉ định:</strong> ${services.length ? services.map(s => `${escapeHtml(s.name)} (${escapeHtml(formatCurrency(s.price || 0))})`).join(', ') : 'Không có'}</div>
        <div style="margin-bottom:10px;"><strong>Đơn thuốc:</strong> ${meds.length ? meds.map(m => `${escapeHtml(m.name)} (${m.quantity} ${escapeHtml(m.unit || 'Viên')})`).join(', ') : 'Không có'}</div>
        <div><strong>Ghi chú bác sĩ:</strong> ${escapeHtml(rec.clinicalNotes || rec.advice || '—')}</div>
    `;
}

/**
 * Kiểm tra hồ sơ đã hoàn tất chưa trước khi chuẩn bị vùng in và mở hộp thoại in trình duyệt
 */
function handlePrintRecord(rec) {
    if (rec?.examStatus === 'draft') {
        Toast.warning('Bản nháp chưa hoàn tất, không thể in như hồ sơ chính thức. Hãy bấm "Tiếp tục khám".');
        return;
    }
    renderPrintArea(rec);
    window.print();
}

/**
 * Tải chi tiết bệnh án và thông tin dị ứng bệnh nhân để mở drawer xem chi tiết lần khám
 */
async function openRecordDetailDrawer(recSummary, triggerEl) {
    closeDetailDrawer();
    activeTrigger = triggerEl || document.activeElement;

    let rec = recSummary;
    try {
        const [detailRes, sumRes] = await Promise.all([
            api.get(`/medical-records/${recSummary.id}`).catch(() => null),
            recSummary.patientId
                ? api.get(`/doctors/patients/${recSummary.patientId}/summary`).catch(() => null)
                : Promise.resolve(null)
        ]);
        const d = detailRes?.data;
        const p = sumRes?.data?.patient || {};
        const genderMap = { male: 'Nam', female: 'Nữ', other: 'Khác' };
        if (d) {
            const v = d.vitals || {};
            const diags = Array.isArray(d.diagnoses) ? d.diagnoses : [];
            const primary = diags.find(x => x.isPrimary) || diags[0];
            rec = {
                ...recSummary,
                ...d,
                code: `BA-${d.id}`,
                date: d.visitDate ? String(d.visitDate).slice(0, 10) : recSummary.date,
                specialty: d.specialtyName || recSummary.specialty,
                examStatus: d.status || recSummary.examStatus,
                vitalSigns: v,
                clinicalExam: v.clinicalExam || {},
                diagnosis: primary ? `${primary.icd10Code} - ${primary.icd10Name}` : (v.diagnosisText || '—'),
                secondaryDiagnosis: diags.filter(x => x !== primary).map(x => `${x.icd10Code} - ${x.icd10Name}`).join('; '),
                orderedServices: (d.labOrders || []).map(lo => ({ name: lo.serviceName, price: Number(lo.servicePrice || 0), quantity: 1 })),
                prescription: d.prescription ? {
                    code: `DT-${d.prescription.id}`,
                    medicines: (d.prescription.items || []).map(it => ({
                        name: it.medicineName,
                        quantity: it.quantity,
                        unit: it.unitName || 'Viên',
                        dosage: it.dosage || ''
                    }))
                } : null,
                patientCode: p.patientCode || d.patientCode || recSummary.patientCode,
                patientName: p.fullName || d.patientName || recSummary.patientName,
                patientPhone: p.phone || d.patientPhone || recSummary.patientPhone || '',
                patientDob: p.dateOfBirth || d.patientDob || recSummary.patientDob || '',
                patientGender: genderMap[p.gender || d.patientGender] || recSummary.patientGender || '—',
                patientAddress: p.address || '',
                allergies: (sumRes?.data?.allergies || []).map(a => ({ name: a.allergen, severity: a.severity })),
                chronicDiseases: (sumRes?.data?.conditions || []).map(c => ({ name: c.conditionName }))
            };
        }
    } catch {}

    const backdrop = document.createElement('div');
    backdrop.id = 'histDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'histDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'histDetailTitle');

    const v = rec.vitalSigns || {};
    const clin = rec.clinicalExam || {};
    const services = Array.isArray(rec.orderedServices) ? rec.orderedServices : [];
    const servicesTotal = services.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    const meds = rec.prescription?.medicines || [];
    const ageStr = rec.patientDob ? formatAge(rec.patientDob) : '—';

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="histDetailTitle">Chi tiết lần khám ${escapeHtml(rec.code)}</h3>
                <p class="admin-drawer-subtitle">${escapeHtml(formatDate(rec.date))} • ${escapeHtml(rec.doctorName)} (${escapeHtml(rec.specialty)})</p>
            </div>
            <button type="button" class="btn-icon" id="histDrawerCloseBtn" aria-label="Đóng chi tiết hồ sơ">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);font-size:var(--font-size-sm);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="text-muted">Trạng thái hồ sơ</span>
                <span>${renderStatusBadge(rec.examStatus || 'confirmed', { customMap: RECORD_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:120px 1fr;gap:4px;">
                <span class="text-muted">Bệnh nhân:</span><strong>${escapeHtml(rec.patientName)} (${escapeHtml(rec.patientCode)})</strong>
                <span class="text-muted">Ngày sinh / Tuổi:</span><span>${escapeHtml(rec.patientDob ? formatDate(rec.patientDob) : '—')} (${escapeHtml(ageStr)}) • ${escapeHtml(rec.patientGender || '—')}</span>
                <span class="text-muted">Điện thoại:</span><strong>${escapeHtml(rec.patientPhone || '—')}</strong>
                ${rec.patientAddress ? `<span class="text-muted">Địa chỉ:</span><span>${escapeHtml(rec.patientAddress)}</span>` : ''}
            </div>

            ${rec.examStatus === 'draft' ? `
                <div style="display:flex;justify-content:flex-end;">
                    <a href="exam.html?recordId=${encodeURIComponent(String(rec.id))}" class="btn btn-primary btn-sm">Tiếp tục khám &amp; Hoàn tất hồ sơ này</a>
                </div>
            ` : ''}

            ${buildAllergyBannerHtml({ allergies: rec.allergies || [], chronicDiseases: rec.chronicDiseases || [], compact: true })}

            <div><strong>Triệu chứng:</strong> ${escapeHtml(rec.symptoms || '—')} ${rec.symptomOnset ? `(Khởi phát: ${escapeHtml(rec.symptomOnset)})` : ''}</div>
            <div><strong>Sinh tồn:</strong> Mạch ${escapeHtml(v.pulse || '—')} bpm | HA ${escapeHtml(v.systolic || '—')}/${escapeHtml(v.diastolic || '—')} | Nhiệt độ ${escapeHtml(v.temperature || '—')}°C | SpO2 ${escapeHtml(v.spO2 || '—')}% | Cân nặng ${escapeHtml(v.weight || '—')} kg | Cao ${escapeHtml(v.height || '—')} cm</div>
            <div><strong>Khám lâm sàng:</strong> Toàn trạng: ${escapeHtml(clin.general || '—')}; Tim mạch: ${escapeHtml(clin.cardiovascular || '—')}; Hô hấp: ${escapeHtml(clin.respiratory || '—')}; Tiêu hóa: ${escapeHtml(clin.digestive || '—')}; Thần kinh: ${escapeHtml(clin.neurological || '—')}</div>
            <div><strong>Chẩn đoán chính:</strong> ${escapeHtml(rec.diagnosis || '—')}</div>
            ${rec.secondaryDiagnosis ? `<div><strong>Chẩn đoán phụ:</strong> ${escapeHtml(rec.secondaryDiagnosis)}</div>` : ''}
            <div><strong>Kết luận:</strong> ${escapeHtml(rec.conclusion || '—')}</div>

            <div>
                <strong>Chỉ định dịch vụ (${services.length}):</strong>
                ${services.length ? `
                    <ul style="margin:4px 0 0 18px;">
                        ${services.map(s => `<li>${escapeHtml(s.name)} — ${escapeHtml(formatCurrency(s.price || 0))}</li>`).join('')}
                    </ul>
                    <div style="margin-top:4px;">Tổng dịch vụ: <strong>${escapeHtml(formatCurrency(servicesTotal))}</strong></div>
                ` : ' Không có'}
            </div>

            <div>
                <strong>Đơn thuốc ${rec.prescription ? `(${escapeHtml(rec.prescription.code)})` : ''}:</strong>
                ${meds.length ? `
                    <ul style="margin:4px 0 0 18px;">
                        ${meds.map(m => `<li><strong>${escapeHtml(m.name)}</strong> — ${escapeHtml(String(m.quantity))} ${escapeHtml(m.unit || 'Viên')} (${escapeHtml(m.dosage || '')} ${escapeHtml(m.frequency || '')})</li>`).join('')}
                    </ul>
                ` : ' Không có'}
            </div>

            <div><strong>Ghi chú bác sĩ / Dặn dò:</strong> ${escapeHtml(rec.clinicalNotes || rec.advice || '—')}</div>

            ${Array.isArray(rec.addendums) && rec.addendums.length ? `
                <div style="border-top:1px dashed var(--border);padding-top:8px;">
                    <strong>Bổ sung sau xác nhận:</strong>
                    ${rec.addendums.map(ad => `<div>• ${escapeHtml(ad.content)} <em>(${escapeHtml(ad.reason)})</em></div>`).join('')}
                </div>
            ` : ''}
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);flex-wrap:wrap;">
            ${rec.examStatus === 'draft' && rec.appointmentId ? `
                <a href="exam.html?appointmentId=${encodeURIComponent(String(rec.appointmentId))}" class="btn btn-primary" style="min-height:44px;display:inline-flex;align-items:center;">
                    <span>Tiếp tục khám</span>
                </a>
            ` : ''}
            <button type="button" class="btn ${rec.examStatus === 'draft' ? 'btn-outline' : 'btn-primary'}" id="histDrawerPrintBtn" style="min-height:44px;">
                <i data-lucide="printer" style="width:16px;height:16px;"></i>
                <span>${rec.examStatus === 'draft' ? 'In (chờ hoàn tất)' : 'In hồ sơ'}</span>
            </button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#histDrawerCloseBtn')?.addEventListener('click', closeDetailDrawer);
    panel.querySelector('#histDrawerPrintBtn')?.addEventListener('click', () => handlePrintRecord(rec));
    panel.querySelector('#histDrawerCloseBtn')?.focus();
}

/**
 * Render danh sách lịch sử khám theo chế độ Danh sách (DataTable) hoặc Dòng thời gian (Timeline)
 */
function renderRecordsView() {
    const listWrap = document.getElementById('docHistoryListWrap');
    const timelineWrap = document.getElementById('docHistoryTimelineWrap');
    const patientBannerWrap = document.getElementById('docHistoryPatientBanner');

    if (patientBannerWrap) {
        if (selectedPatientObj) {
            patientBannerWrap.innerHTML = `
                <div class="hist-card">
                    <div style="margin-bottom:var(--space-2);font-size:var(--font-size-lg);font-weight:700;">
                        ${escapeHtml(selectedPatientObj.code || '')} – ${escapeHtml(selectedPatientObj.fullName || selectedPatientObj.name || 'Bệnh nhân')}
                    </div>
                    ${buildAllergyBannerHtml({ allergies: selectedPatientObj.allergies || [], chronicDiseases: selectedPatientObj.chronicDiseases || [] })}
                </div>
            `;
        } else {
            patientBannerWrap.innerHTML = '';
        }
    }

    if (viewMode === 'list') {
        if (listWrap) listWrap.style.display = 'block';
        if (timelineWrap) timelineWrap.style.display = 'none';
        if (dataTableInstance) {
            dataTableInstance.setData(recordsState);
        }
    } else {
        if (listWrap) listWrap.style.display = 'none';
        if (timelineWrap) {
            timelineWrap.style.display = 'block';
            if (!recordsState.length) {
                renderEmptyState(timelineWrap, {
                    icon: 'file-text',
                    title: 'Không tìm thấy dữ liệu lịch sử khám',
                    message: 'Không có lần khám nào phù hợp với bộ lọc hoặc phạm vi phân quyền.'
                });
            } else {
                timelineWrap.innerHTML = `
                    <div class="hist-timeline" id="docHistoryTimelineList">
                        ${recordsState.map((r) => `
                            <article class="hist-timeline-item">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                                    <div>
                                        <strong>${escapeHtml(r.code)} • ${escapeHtml(formatDate(r.date))}</strong>
                                        <span class="badge badge-neutral" style="margin-left:6px;">${escapeHtml(r.patientCode)} – ${escapeHtml(r.patientName)}</span>
                                    </div>
                                    <div style="display:flex;align-items:center;gap:6px;">
                                        ${renderStatusBadge(r.examStatus || 'confirmed', { customMap: RECORD_STATUS_MAP })}
                                        ${r.examStatus === 'draft' && r.appointmentId ? `<a href="exam.html?appointmentId=${encodeURIComponent(String(r.appointmentId))}" class="btn btn-sm btn-primary">Tiếp tục khám</a>` : ''}
                                        <button type="button" class="btn btn-sm btn-outline hist-btn-detail" data-rec-id="${escapeHtml(String(r.id))}">Chi tiết</button>
                                        <button type="button" class="btn btn-sm btn-outline hist-btn-print" data-rec-id="${escapeHtml(String(r.id))}">In</button>
                                    </div>
                                </div>
                                <div style="font-size:var(--font-size-sm);color:var(--text-secondary);">
                                    <span>${escapeHtml(r.doctorName)} (${escapeHtml(r.specialty)})</span>
                                    <div><strong>Chẩn đoán:</strong> ${escapeHtml(r.diagnosis || '—')}</div>
                                    <div><strong>Kết luận:</strong> ${escapeHtml(r.conclusion || '—')}</div>
                                </div>
                            </article>
                        `).join('')}
                    </div>
                `;
            }
        }
    }
}

/**
 * Gọi API GET /api/doctor/history và GET /api/doctors/patients/:id/summary theo bộ lọc hiện tại
 */
async function loadHistoryData() {
    const contentErrEl = document.getElementById('docHistoryErrorWrap');
    if (contentErrEl) contentErrEl.innerHTML = '';

    try {
        const params = new URLSearchParams({ limit: '100' });
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.patientId) params.set('patientId', filterState.patientId);
        if (filterState.date) {
            params.set('from', filterState.date);
            params.set('to', filterState.date);
        } else {
            if (filterState.from) params.set('from', filterState.from);
            if (filterState.to) params.set('to', filterState.to);
        }

        const [histRes, sumRes] = await Promise.all([
            api.get(`/doctor/history?${params.toString()}`),
            filterState.patientId
                ? api.get(`/doctors/patients/${filterState.patientId}/summary`).catch(() => null)
                : Promise.resolve(null)
        ]);

        if (sumRes?.data?.patient) {
            const p = sumRes.data.patient;
            selectedPatientObj = {
                ...p,
                code: p.patientCode,
                dob: p.dateOfBirth,
                allergies: (sumRes.data.allergies || []).map((a) => ({ name: a.allergen, severity: a.severity })),
                chronicDiseases: (sumRes.data.conditions || []).map((c) => ({ name: c.conditionName }))
            };
        } else {
            selectedPatientObj = null;
        }

        const rawList = Array.isArray(histRes?.data) ? histRes.data : [];
        recordsState = rawList.map((r) => {
            const v = r.vitals || {};
            const diags = Array.isArray(r.diagnoses) ? r.diagnoses : [];
            const primaryDiag = diags.find((d) => d.isPrimary) || diags[0];
            return {
                ...r,
                code: `BA-${r.id}`,
                date: r.visitDate ? String(r.visitDate).slice(0, 10) : '',
                specialty: r.specialtyName || '',
                examStatus: r.status || 'confirmed',
                vitalSigns: v,
                clinicalExam: v.clinicalExam || {},
                diagnosis: primaryDiag ? `${primaryDiag.icd10Code} - ${primaryDiag.icd10Name}` : (v.diagnosisText || '—'),
                secondaryDiagnosis: diags.filter((d) => d !== primaryDiag).map((d) => `${d.icd10Code} - ${d.icd10Name}`).join('; '),
                advice: r.plan || v.advice || '',
                patientCode: r.patientCode || selectedPatientObj?.code || `BN-${r.patientId}`,
                patientPhone: r.patientPhone || selectedPatientObj?.phone || '',
                patientDob: r.patientDob || selectedPatientObj?.dob || '',
                patientGender: r.patientGender === 'male' ? 'Nam' : (r.patientGender === 'female' ? 'Nữ' : (r.patientGender === 'other' ? 'Khác' : (selectedPatientObj?.gender || ''))),
                allergies: selectedPatientObj?.allergies || [],
                chronicDiseases: selectedPatientObj?.chronicDiseases || []
            };
        });

        renderRecordsView();
    } catch (err) {
        recordsState = [];
        selectedPatientObj = null;
        if (contentErrEl) {
            renderErrorState(contentErrEl, {
                message: err?.message || 'Bạn không có quyền truy cập hồ sơ bệnh nhân này.',
                onRetry: () => loadHistoryData()
            });
        }
        renderRecordsView();
    }
}

/**
 * Render khung giao diện trang Lịch sử Khám bệnh, thanh lọc, bảng DataTable và gắn sự kiện
 */
function renderShell() {
    const root = document.getElementById('staffPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Lịch sử Khám bệnh Nhân</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">Tra cứu hồ sơ khám thuộc phạm vi phân quyền của bạn. Hồ sơ đã hoàn thành không thể chỉnh sửa hoặc xóa.</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="btnViewModeList" style="min-height:44px;">Danh sách</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnViewModeTimeline" style="min-height:44px;">Dòng thời gian</button>
            </div>
        </div>

        <div id="docHistoryPatientBanner"></div>
        <div id="docHistoryErrorWrap"></div>

        <section class="hist-card">
            <div class="hist-filters">
                <div class="form-group" style="margin:0;">
                    <label for="docHistSearchInput" class="form-label">Tìm kiếm (Tên, SĐT, Mã BN, Chẩn đoán)</label>
                    <input type="text" id="docHistSearchInput" class="form-input" placeholder="Nhập tên, SĐT, mã BN, chẩn đoán...">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="docHistoryPatientSelect" class="form-label">Bệnh nhân hàng chờ</label>
                    <select id="docHistoryPatientSelect" class="form-select"></select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="docHistSpecialtyFilter" class="form-label">Chuyên khoa</label>
                    <select id="docHistSpecialtyFilter" class="form-select">
                        <option value="all">Tất cả chuyên khoa</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="docHistFromInput" class="form-label">Từ ngày</label>
                    <input type="date" id="docHistFromInput" class="form-input">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="docHistToInput" class="form-label">Đến ngày</label>
                    <input type="date" id="docHistToInput" class="form-input">
                </div>
                <button type="button" class="btn btn-outline" id="docHistClearFiltersBtn">Xóa lọc</button>
            </div>

            <div class="form-group" style="max-width:240px;margin-bottom:var(--space-3);">
                <label for="docHistDateInput" class="form-label">Hoặc lọc chính xác ngày khám</label>
                <input type="date" id="docHistDateInput" class="form-input" style="min-height:40px;">
            </div>

            <div id="docHistoryListWrap"></div>
            <div id="docHistoryTimelineWrap" style="display:none;"></div>
        </section>
    `;

    const listWrap = document.getElementById('docHistoryListWrap');
    dataTableInstance = new DataTable({
        container: listWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không tìm thấy dữ liệu lịch sử khám',
        emptyDescription: 'Không có hồ sơ phù hợp với bộ lọc hoặc phạm vi phân quyền.',
        columns: [
            {
                key: 'code',
                label: 'Mã lần khám',
                render: (_v, row) => `<strong>${escapeHtml(row.code)}</strong>`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) => `
                    <strong>${escapeHtml(row.patientName)}</strong>
                    <div class="text-muted" style="font-size:11px;">
                        ${escapeHtml(row.patientCode)}${row.patientPhone ? ` • ${escapeHtml(row.patientPhone)}` : ''}${row.patientDob ? ` • NS: ${escapeHtml(formatDate(row.patientDob))}` : ''}
                    </div>
                `
            },
            {
                key: 'date',
                label: 'Ngày khám',
                render: (_v, row) => escapeHtml(formatDate(row.date))
            },
            {
                key: 'doctorName',
                label: 'Bác sĩ & Khoa',
                render: (_v, row) => `<div>${escapeHtml(row.doctorName)}</div><div class="text-muted" style="font-size:11px;">${escapeHtml(row.specialty)}</div>`
            },
            {
                key: 'diagnosis',
                label: 'Chẩn đoán',
                render: (_v, row) => escapeHtml(row.diagnosis || '—')
            },
            {
                key: 'examStatus',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.examStatus || 'confirmed', { customMap: RECORD_STATUS_MAP })
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => `
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${row.examStatus === 'draft' ? `<a href="exam.html?recordId=${encodeURIComponent(String(row.id))}" class="btn btn-sm btn-primary" style="white-space:nowrap;">Tiếp tục khám</a>` : ''}
                        <button type="button" class="btn btn-sm btn-outline hist-btn-detail" data-rec-id="${escapeHtml(String(row.id))}" style="white-space:nowrap;">Chi tiết</button>
                        <button type="button" class="btn btn-sm btn-outline hist-btn-print" data-rec-id="${escapeHtml(String(row.id))}" style="white-space:nowrap;">In</button>
                    </div>
                `
            }
        ]
    });

    root.addEventListener('click', (e) => {
        const detailBtn = e.target.closest('.hist-btn-detail');
        if (detailBtn) {
            const rec = recordsState.find(r => String(r.id) === detailBtn.getAttribute('data-rec-id'));
            if (rec) openRecordDetailDrawer(rec, detailBtn);
            return;
        }
        const printBtn = e.target.closest('.hist-btn-print');
        if (printBtn) {
            const rec = recordsState.find(r => String(r.id) === printBtn.getAttribute('data-rec-id'));
            if (rec) handlePrintRecord(rec);
        }
    });

    document.getElementById('btnViewModeList')?.addEventListener('click', () => {
        viewMode = 'list';
        document.getElementById('btnViewModeList').className = 'btn btn-primary btn-sm';
        document.getElementById('btnViewModeTimeline').className = 'btn btn-outline btn-sm';
        renderRecordsView();
    });
    document.getElementById('btnViewModeTimeline')?.addEventListener('click', () => {
        viewMode = 'timeline';
        document.getElementById('btnViewModeTimeline').className = 'btn btn-primary btn-sm';
        document.getElementById('btnViewModeList').className = 'btn btn-outline btn-sm';
        renderRecordsView();
    });

    document.getElementById('docHistSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        loadHistoryData();
    });
    document.getElementById('docHistSpecialtyFilter')?.addEventListener('change', (e) => {
        filterState.specialtyId = e.target.value;
        loadHistoryData();
    });
    document.getElementById('docHistDateInput')?.addEventListener('change', (e) => {
        filterState.date = e.target.value;
        loadHistoryData();
    });
    document.getElementById('docHistFromInput')?.addEventListener('change', (e) => {
        filterState.from = e.target.value;
        loadHistoryData();
    });
    document.getElementById('docHistToInput')?.addEventListener('change', (e) => {
        filterState.to = e.target.value;
        loadHistoryData();
    });
    document.getElementById('docHistClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.patientId = '';
        filterState.date = '';
        filterState.from = '';
        filterState.to = '';
        filterState.specialtyId = 'all';
        document.getElementById('docHistSearchInput').value = '';
        document.getElementById('docHistoryPatientSelect').value = '';
        document.getElementById('docHistSpecialtyFilter').value = 'all';
        document.getElementById('docHistDateInput').value = '';
        document.getElementById('docHistFromInput').value = '';
        document.getElementById('docHistToInput').value = '';
        loadHistoryData();
    });
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('histDrawerPanel')) {
        closeDetailDrawer();
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    if (!(await initStaffShell({ allowedRoles: ['doctor'], activePage: 'doctor-history' }))) return;

    renderShell();

    const params = new URLSearchParams(window.location.search);
    const paramPid = params.get('patientId') ? String(params.get('patientId')) : '';
    if (paramPid) filterState.patientId = paramPid;

    try {
        const qRes = await api.get('/doctor/queue');
        const tickets = qRes?.data?.tickets || [];
        const sel = document.getElementById('docHistoryPatientSelect');
        if (sel) {
            sel.innerHTML = [
                '<option value="">-- Tất cả bệnh nhân thuộc phạm vi --</option>',
                ...tickets.map((t) => `<option value="${t.patientId}" ${paramPid === String(t.patientId) ? 'selected' : ''}>${escapeHtml(t.ticketCode)} – ${escapeHtml(t.patientName)}</option>`)
            ].join('');
            sel.addEventListener('change', (e) => {
                filterState.patientId = e.target.value;
                loadHistoryData();
            });
        }
        await loadHistoryData();
    } catch (e) {
        await loadHistoryData();
    }
});
