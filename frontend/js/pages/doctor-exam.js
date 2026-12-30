/**
 * MediSmart - Doctor Exam & Prescription Controller (ES Module)
 * Vai trò: doctor.
 * - Thông tin bệnh nhân đầy đủ + AllergyBanner nổi bật (đầu trang & trước khu vực kê đơn)
 * - Thanh tiến trình 5 bước rõ ràng, chia khu vực dễ thao tác
 * - Thông tin khám hiện tại + Sinh tồn (validation + cảnh báo ngưỡng), Khám lâm sàng theo cơ quan, Chẩn đoán chính/phụ + ICD-10, Chỉ định dịch vụ (tính tổng chi phí)
 * - Kê đơn thuốc (tìm từ Mock Medicines, cảnh báo trùng/dị ứng/thuốc ngừng/không có trong danh mục, không tự trừ tồn kho)
 * - Lưu nháp tự động + thủ công (không mất dữ liệu khi tải lại), Xem trước hồ sơ, Hoàn tất khám (khóa + chốt đơn + cập nhật hàng chờ), Addendum, In phiếu khám
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { buildAllergyBannerHtml } from '../components/allergy-banner.js';
import { openFormDrawer } from '../components/form-drawer.js';
import { confirmDialog } from '../components/modal.js';
import { promptReason } from '../components/reason-dialog.js';
import { Toast } from '../components/toast.js';
import { checkPrescriptionSafety, checkVitalSignsWarnings, searchIcd10, inferMedicineClinicalMeta } from '../utils/doctor-clinical.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';
import { formatAge } from '../utils/formatters.js';

const state = {
    appointmentId: null,
    exam: null,
    patient: null,
    prescription: null,
    medicinesCatalog: [],
    servicesCatalog: [],
    icd10Catalog: [],
    draftRxItems: [],
    rxInstructions: 'Uống thuốc đúng giờ theo chỉ dẫn của bác sĩ.',
    activeTab: 'exam',
    activeStep: 1,
    isDirty: false,
    autoSaveTimer: null
};

/**
 * Chuyển đổi bản ghi hồ sơ bệnh án từ Backend sang cấu trúc dữ liệu phục vụ giao diện Khám bệnh
 */
function mapBeRecordToExam(rec, existingLocal = null) {
    const vitalsRaw = rec?.vitals || {};
    const diagnoses = Array.isArray(rec?.diagnoses) ? rec.diagnoses : [];
    const primaryDiag = diagnoses.find((d) => d.isPrimary) || diagnoses[0] || null;
    const secondaryDiags = diagnoses.filter((d) => d !== primaryDiag);
    const labOrders = Array.isArray(rec?.labOrders) ? rec.labOrders : [];
    const revisions = Array.isArray(rec?.revisions) ? rec.revisions : [];

    return {
        ...(existingLocal || {}),
        id: rec.id,
        code: `BA-${rec.id}`,
        appointmentId: rec.appointmentId || existingLocal?.appointmentId || null,
        patientId: rec.patientId,
        patientName: rec.patientName || existingLocal?.patientName || '',
        doctorId: rec.doctorId,
        doctorName: rec.doctorName || '',
        specialty: rec.specialtyName || '',
        date: rec.visitDate ? String(rec.visitDate).slice(0, 10) : '',
        examStatus: rec.status || 'draft',
        reason: rec.chiefComplaint || '',
        symptoms: rec.symptoms || '',
        symptomOnset: vitalsRaw.symptomOnset || existingLocal?.symptomOnset || '',
        medicalHistory: vitalsRaw.medicalHistory || existingLocal?.medicalHistory || '',
        vitalSigns: {
            pulse: vitalsRaw.pulse ?? '',
            systolic: vitalsRaw.systolic ?? '',
            diastolic: vitalsRaw.diastolic ?? '',
            temperature: vitalsRaw.temperature ?? '',
            spO2: vitalsRaw.spO2 ?? '',
            weight: vitalsRaw.weight ?? '',
            height: vitalsRaw.height ?? ''
        },
        clinicalExam: vitalsRaw.clinicalExam || existingLocal?.clinicalExam || {},
        icd10List: diagnoses.map((d) => ({ id: d.id, code: d.icd10Code, name: d.icd10Name, isPrimary: d.isPrimary })),
        primaryIcd10: primaryDiag?.icd10Code || '',
        diagnosis: primaryDiag ? `${primaryDiag.icd10Code} - ${primaryDiag.icd10Name}` : (vitalsRaw.diagnosisText || existingLocal?.diagnosis || ''),
        secondaryDiagnosis: secondaryDiags.map((d) => `${d.icd10Code} - ${d.icd10Name}`).join('; ') || (vitalsRaw.secondaryDiagnosis || ''),
        clinicalNotes: vitalsRaw.clinicalNotes || '',
        conclusion: rec.conclusion || '',
        treatmentPlan: rec.plan || '',
        advice: vitalsRaw.advice || '',
        orderedServices: labOrders.map((lo) => ({
            labOrderId: lo.id,
            serviceId: lo.serviceId,
            name: lo.serviceName,
            category: lo.category || 'Dịch vụ',
            price: Number(lo.servicePrice || 0),
            quantity: 1,
            status: lo.status
        })),
        addendums: revisions.map((rv) => ({
            at: rv.revisedAt,
            reason: rv.reason,
            content: rv.snapshot?.plan || rv.snapshot?.conclusion || 'Đã cập nhật hồ sơ'
        }))
    };
}

/**
 * Chuyển đổi dữ liệu đơn thuốc từ Backend sang định dạng hiển thị trên tab Kê đơn
 */
function mapBePrescriptionToUi(rx) {
    if (!rx) return null;
    const items = Array.isArray(rx.items) ? rx.items : [];
    return {
        id: rx.id,
        code: `DT-${rx.id}`,
        status: rx.status,
        instructions: rx.note || '',
        medicines: items.map((it) => ({
            id: it.medicineId,
            name: it.medicineName,
            unit: it.unitName || 'Viên',
            unitPrice: Number(it.unitPrice || 0),
            dosage: it.dosage || '',
            days: it.days || 1,
            quantity: Number(it.quantity || 1),
            route: '',
            note: ''
        }))
    };
}

/**
 * Tạo payload PATCH /api/exams/:id từ dữ liệu biểu mẫu khám hiện tại trên giao diện
 */
function buildBeExamPatchPayload(localPayload) {
    const planParts = [];
    if (localPayload.treatmentPlan?.trim()) planParts.push(localPayload.treatmentPlan.trim());
    if (localPayload.advice?.trim()) planParts.push(`Dặn dò: ${localPayload.advice.trim()}`);
    return {
        chiefComplaint: localPayload.reason?.trim() || null,
        symptoms: localPayload.symptoms?.trim() || null,
        vitals: {
            ...localPayload.vitalSigns,
            symptomOnset: localPayload.symptomOnset || '',
            medicalHistory: localPayload.medicalHistory || '',
            clinicalExam: localPayload.clinicalExam || {},
            diagnosisText: localPayload.diagnosis || '',
            secondaryDiagnosis: localPayload.secondaryDiagnosis || '',
            clinicalNotes: localPayload.clinicalNotes || '',
            advice: localPayload.advice || ''
        },
        conclusion: localPayload.conclusion?.trim() || null,
        plan: planParts.join('\n') || null
    };
}

/**
 * Đánh dấu biểu mẫu có thay đổi chưa lưu và đặt lịch tự động lưu nháp sau 1.2 giây
 */
function markDirty(val = true) {
    state.isDirty = Boolean(val);
    if (state.isDirty && state.exam && state.exam.examStatus !== 'confirmed') {
        clearTimeout(state.autoSaveTimer);
        state.autoSaveTimer = setTimeout(() => {
            autoSaveDraftSilent();
        }, 1200);
    }
}

/**
 * Tự động lưu nháp hồ sơ khám ở chế độ nền (silent) khi bác sĩ ngừng nhập liệu
 */
async function autoSaveDraftSilent() {
    if (!state.exam || state.exam.examStatus === 'confirmed' || !state.isDirty) return;
    try {
        const localPayload = collectExamFormPayload();
        const res = await api.patch(`/exams/${state.exam.id}`, buildBeExamPatchPayload(localPayload));
        if (res?.data) state.exam = mapBeRecordToExam(res.data, { ...state.exam, ...localPayload });
        state.isDirty = false;
        const badge = document.getElementById('examDraftSyncBadge');
        if (badge) badge.textContent = 'Đã tự động lưu nháp';
    } catch (e) {
        // Silent background save
    }
}

/**
 * Chuyển mảng đối tượng dị ứng/bệnh nền thành chuỗi phân cách bằng dấu phẩy
 */
function formatTagsCsv(list = []) {
    return (Array.isArray(list) ? list : [])
        .map((x) => (typeof x === 'string' ? x : x?.name || ''))
        .filter(Boolean)
        .join(', ');
}

/**
 * Tách chuỗi phân cách bằng dấu phẩy thành mảng tên dị ứng/bệnh nền đã làm sạch
 */
function parseCsvTags(str) {
    return String(str || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Lấy tên hiển thị ưu tiên của bệnh nhân từ hồ sơ chi tiết hoặc phiếu khám
 */
function resolveExamPatientName() {
    const pName = state.patient?.fullName;
    if (pName && pName !== 'Bệnh nhân') return pName;
    const eName = state.exam?.patientName;
    if (eName && eName !== 'Bệnh nhân') return eName;
    return 'Không tìm thấy hồ sơ';
}

/**
 * Render thẻ thông tin hành chính và tiền sử bệnh của bệnh nhân ở đầu trang khám
 */
function renderPatientInfoCard() {
    const box = document.getElementById('examPatientInfoCard');
    if (!box || !state.patient) return;
    const p = state.patient;
    const ageStr = p.dob ? formatAge(p.dob) : '—';

    box.innerHTML = `
        <div class="exam-section-heading" style="margin-bottom:var(--space-2);">
            <span>Thông tin bệnh nhân</span>
            <span class="badge badge-neutral">${escapeHtml(p.code || `BN-${p.id}`)}</span>
        </div>
        <div class="exam-patient-grid">
            <div><span class="text-muted">Họ tên:</span> <strong>${escapeHtml(resolveExamPatientName())}</strong></div>
            <div><span class="text-muted">Ngày sinh / Tuổi:</span> <strong>${escapeHtml(p.dob ? formatDate(p.dob) : '—')} (${escapeHtml(ageStr)})</strong></div>
            <div><span class="text-muted">Giới tính:</span> <strong>${escapeHtml(p.gender || '—')}</strong></div>
            <div><span class="text-muted">Điện thoại:</span> <strong>${escapeHtml(p.phone || '—')}</strong></div>
            <div style="grid-column: span 2;"><span class="text-muted">Tiền sử bệnh:</span> <span>${escapeHtml(p.medicalHistory || state.exam?.medicalHistory || 'Chưa ghi nhận tiền sử đặc biệt')}</span></div>
        </div>
    `;
}

/**
 * Render banner cảnh báo dị ứng & bệnh nền và gắn drawer cho phép bác sĩ xác nhận/chỉnh sửa
 */
function renderAllergySection() {
    const box = document.getElementById('examAllergyArea');
    const rxBox = document.getElementById('rxAllergyBannerArea');
    if (!state.patient) return;

    const bannerHtml = buildAllergyBannerHtml({
        allergies: state.patient.allergies || [],
        chronicDiseases: state.patient.chronicDiseases || []
    });

    if (box) {
        box.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap;">
                <div style="flex: 1 1 320px;">${bannerHtml}</div>
                <button type="button" class="btn btn-outline btn-sm no-print" id="btnEditClinicalAllergies" style="min-height: 44px;">
                    Xác nhận / Chỉnh dị ứng
                </button>
            </div>
        `;
    }
    if (rxBox) {
        rxBox.innerHTML = bannerHtml;
    }

    document.getElementById('btnEditClinicalAllergies')?.addEventListener('click', () => {
        const prevAllergies = (state.patient.allergies || []).map((a) => (typeof a === 'string' ? a : a.name).toLowerCase());
        openFormDrawer({
            title: 'Xác nhận / Chỉnh dị ứng & Bệnh nền',
            subtitle: 'Mục chỉnh sửa sẽ được đánh dấu nguồn "bác sĩ xác nhận"',
            submitText: 'Lưu xác nhận',
            fields: [
                { name: 'allergies', label: 'Dị ứng (phân cách bằng dấu phẩy)', type: 'text' },
                { name: 'chronicDiseases', label: 'Bệnh nền (phân cách bằng dấu phẩy)', type: 'text' }
            ],
            initialValues: {
                allergies: formatTagsCsv(state.patient.allergies),
                chronicDiseases: formatTagsCsv(state.patient.chronicDiseases)
            },
            onSubmit: async (values) => {
                const nextAllergies = parseCsvTags(values.allergies);
                const nextLower = new Set(nextAllergies.map((s) => s.toLowerCase()));
                const removedAny = prevAllergies.some((oldName) => oldName && !nextLower.has(oldName));

                let reason = 'Bác sĩ xác nhận dị ứng / bệnh nền khi khám';
                if (removedAny) {
                    reason = await promptReason({
                        title: 'Lý do xóa dị ứng đã ghi nhận',
                        message: 'Việc xóa dị ứng đã có bắt buộc ghi nhận lý do vào nhật ký:',
                        placeholder: 'Ví dụ: Bệnh nhân xác nhận không dị ứng thuốc này...',
                        confirmText: 'Xác nhận xóa'
                    });
                    if (!reason) return false;
                }

                const existingAllergies = Array.isArray(state.patient.allergies) ? state.patient.allergies : [];
                const existingConds = Array.isArray(state.patient.chronicDiseases) ? state.patient.chronicDiseases : [];
                const nextConds = parseCsvTags(values.chronicDiseases);

                // Sync allergies via Step 4 APIs
                for (const a of existingAllergies) {
                    if (a.id && !nextLower.has(String(a.name || '').toLowerCase())) {
                        await api.delete(`/patients/${state.patient.id}/allergies/${a.id}`);
                    }
                }
                const oldAlgSet = new Set(existingAllergies.map((a) => String(a.name || '').toLowerCase()));
                for (const name of nextAllergies) {
                    if (!oldAlgSet.has(name.toLowerCase())) {
                        await api.post(`/patients/${state.patient.id}/allergies`, { allergen: name, severity: 'moderate' });
                    }
                }

                // Sync conditions via Step 4 APIs
                const nextCondSet = new Set(nextConds.map((s) => s.toLowerCase()));
                for (const c of existingConds) {
                    if (c.id && !nextCondSet.has(String(c.name || '').toLowerCase())) {
                        await api.delete(`/patients/${state.patient.id}/conditions/${c.id}`);
                    }
                }
                const oldCondSet = new Set(existingConds.map((c) => String(c.name || '').toLowerCase()));
                for (const cname of nextConds) {
                    if (!oldCondSet.has(cname.toLowerCase())) {
                        await api.post(`/patients/${state.patient.id}/conditions`, { conditionName: cname });
                    }
                }

                const freshPat = await api.get(`/patients/${state.patient.id}`);
                if (freshPat?.data) {
                    state.patient = {
                        ...freshPat.data,
                        code: freshPat.data.patientCode,
                        dob: freshPat.data.dateOfBirth,
                        allergies: (freshPat.data.allergies || []).map((a) => ({ id: a.id, name: a.allergen, severity: a.severity || 'moderate' })),
                        chronicDiseases: (freshPat.data.conditions || []).map((c) => ({ id: c.id, name: c.conditionName }))
                    };
                }
                Toast.success('Đã cập nhật thông tin dị ứng & bệnh nền.');
                renderPatientInfoCard();
                renderAllergySection();
                renderRxSafetyBox();
                return true;
            }
        });
    });
}

/**
 * Thu thập toàn bộ giá trị từ các ô nhập liệu của biểu mẫu khám lâm sàng và sinh tồn
 */
function collectExamFormPayload() {
    const orderedServices = Array.isArray(state.exam?.orderedServices) ? state.exam.orderedServices : [];
    const servicesTotal = orderedServices.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    return {
        reason: document.getElementById('examReason')?.value || '',
        symptoms: document.getElementById('examSymptoms')?.value || '',
        symptomOnset: document.getElementById('examSymptomOnset')?.value || '',
        medicalHistory: document.getElementById('examMedicalHistory')?.value || '',
        vitalSigns: {
            pulse: document.getElementById('vitalPulse')?.value || '',
            systolic: document.getElementById('vitalSys')?.value || '',
            diastolic: document.getElementById('vitalDia')?.value || '',
            temperature: document.getElementById('vitalTemp')?.value || '',
            spO2: document.getElementById('vitalSpo2')?.value || '',
            weight: document.getElementById('vitalWeight')?.value || '',
            height: document.getElementById('vitalHeight')?.value || ''
        },
        clinicalExam: {
            general: document.getElementById('clinGeneral')?.value || '',
            cardiovascular: document.getElementById('clinCardio')?.value || '',
            respiratory: document.getElementById('clinResp')?.value || '',
            digestive: document.getElementById('clinDigest')?.value || '',
            neurological: document.getElementById('clinNeuro')?.value || '',
            other: document.getElementById('clinOther')?.value || ''
        },
        icd10List: state.exam?.icd10List || [],
        primaryIcd10: state.exam?.primaryIcd10 || '',
        diagnosis: document.getElementById('examDiagnosis')?.value || '',
        secondaryDiagnosis: document.getElementById('examSecondaryDiagnosis')?.value || '',
        clinicalNotes: document.getElementById('examClinicalNotes')?.value || '',
        orderedServices,
        servicesTotal,
        conclusion: document.getElementById('examConclusion')?.value || '',
        treatmentPlan: document.getElementById('examTreatment')?.value || '',
        advice: document.getElementById('examAdvice')?.value || ''
    };
}

/**
 * Tính chỉ số BMI và phân loại thể trạng từ cân nặng (kg) và chiều cao (cm)
 */
function computeBmiInfo(weightRaw, heightRaw) {
    const w = Number(weightRaw);
    const h = Number(heightRaw);
    if (!weightRaw || !heightRaw || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        return { text: '—', abnormal: false };
    }
    const hm = h / 100;
    const bmi = w / (hm * hm);
    if (!Number.isFinite(bmi)) return { text: '—', abnormal: false };
    const val = bmi.toFixed(1);
    let label = 'Bình thường';
    let abnormal = false;
    if (bmi < 18.5) { label = 'Thiếu cân'; abnormal = true; }
    else if (bmi >= 25 && bmi < 30) { label = 'Thừa cân'; abnormal = true; }
    else if (bmi >= 30) { label = 'Béo phì'; abnormal = true; }
    return { text: `${val} (${label})`, abnormal };
}

/**
 * Kiểm tra tính hợp lệ (khoảng giá trị sinh lý và huyết áp tâm thu > tâm trương) của các chỉ số sinh tồn
 */
function validateVitalInputs() {
    const fields = [
        { id: 'vitalPulse', label: 'Nhịp tim', min: 20, max: 260 },
        { id: 'vitalSys', label: 'Huyết áp tâm thu', min: 40, max: 300 },
        { id: 'vitalDia', label: 'Huyết áp tâm trương', min: 20, max: 200 },
        { id: 'vitalTemp', label: 'Nhiệt độ', min: 30, max: 44 },
        { id: 'vitalSpo2', label: 'SpO2', min: 30, max: 100 },
        { id: 'vitalWeight', label: 'Cân nặng', min: 0.5, max: 350 },
        { id: 'vitalHeight', label: 'Chiều cao', min: 30, max: 250 }
    ];
    for (const f of fields) {
        const raw = document.getElementById(f.id)?.value;
        if (raw === '' || raw === undefined || raw === null) continue;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < f.min || num > f.max) {
            return `${f.label} không hợp lệ (cần trong khoảng ${f.min}–${f.max}).`;
        }
    }
    const sysRaw = document.getElementById('vitalSys')?.value;
    const diaRaw = document.getElementById('vitalDia')?.value;
    if (sysRaw !== '' && diaRaw !== '' && Number(sysRaw) <= Number(diaRaw)) {
        return 'Huyết áp tâm thu phải lớn hơn huyết áp tâm trương.';
    }
    return '';
}

/**
 * Tính lại BMI và hiển thị cảnh báo ngưỡng sinh tồn bất thường theo thời gian thực
 */
function updateVitalWarnings() {
    const wVal = document.getElementById('vitalWeight')?.value;
    const hVal = document.getElementById('vitalHeight')?.value;
    const bmiEl = document.getElementById('vitalBmiDisplay');
    if (bmiEl) {
        const bmiInfo = computeBmiInfo(wVal, hVal);
        bmiEl.value = bmiInfo.text;
    }

    const box = document.getElementById('examVitalWarnings');
    if (!box) return [];
    const invalidErr = validateVitalInputs();
    const warnings = checkVitalSignsWarnings({
        pulse: document.getElementById('vitalPulse')?.value,
        systolic: document.getElementById('vitalSys')?.value,
        diastolic: document.getElementById('vitalDia')?.value,
        temperature: document.getElementById('vitalTemp')?.value,
        spO2: document.getElementById('vitalSpo2')?.value,
        weight: wVal,
        height: hVal
    });
    if (!invalidErr && !warnings.length) {
        box.style.display = 'none';
        box.innerHTML = '';
        return [];
    }
    box.style.display = 'block';
    box.innerHTML = `
        ${invalidErr ? `<div style="color:var(--danger);font-weight:600;margin-bottom:4px;">${escapeHtml(invalidErr)}</div>` : ''}
        ${warnings.length ? `<strong>Cảnh báo sinh tồn bất thường:</strong><ul style="margin: 4px 0 0 18px;">${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>` : ''}
    `;
    return warnings;
}

/**
 * Render danh sách thẻ mã bệnh ICD-10 đã chọn kèm nút chọn chẩn đoán chính hoặc xóa
 */
function renderIcdTags() {
    const tagsEl = document.getElementById('examIcdTags');
    const diagInput = document.getElementById('examDiagnosis');
    if (!tagsEl || !state.exam) return;
    const list = state.exam.icd10List || [];
    if (!list.length) {
        tagsEl.innerHTML = `<span style="font-size: 12px; color: var(--text-secondary);">Chưa chọn mã ICD-10</span>`;
        return;
    }
    tagsEl.innerHTML = list.map((item) => {
        const isPrimary = state.exam.primaryIcd10 === item.code;
        return `
            <span class="badge ${isPrimary ? 'badge-primary' : 'badge-neutral'}" style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px;">
                <span>${escapeHtml(item.code)} – ${escapeHtml(item.name)} ${isPrimary ? '(Chính)' : ''}</span>
                ${state.exam.examStatus !== 'confirmed' ? `
                    <button type="button" data-icd-primary="${escapeHtml(item.code)}" style="border:none;background:none;cursor:pointer;font-size:11px;text-decoration:underline;">Chọn chính</button>
                    <button type="button" data-icd-remove="${escapeHtml(item.code)}" aria-label="Xóa ${escapeHtml(item.code)}" style="border:none;background:none;cursor:pointer;">&times;</button>
                ` : ''}
            </span>
        `;
    }).join('');

    if (diagInput && !diagInput.value.trim()) {
        const prim = list.find((x) => x.code === state.exam.primaryIcd10) || list[0];
        if (prim) diagInput.value = `${prim.name} (${prim.code})`;
    }
}

/**
 * Render danh sách dịch vụ cận lâm sàng đã chỉ định và tính tổng chi phí dịch vụ
 */
function renderOrderedServices() {
    const listEl = document.getElementById('examOrderedServicesList');
    const totalEl = document.getElementById('examServicesTotal');
    if (!listEl || !state.exam) return;

    const services = Array.isArray(state.exam.orderedServices) ? state.exam.orderedServices : [];
    const total = services.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
    const isConfirmed = state.exam.examStatus === 'confirmed';

    if (!services.length) {
        listEl.innerHTML = `<div class="text-muted" style="font-size:13px;">Chưa chỉ định dịch vụ cận lâm sàng / xét nghiệm nào.</div>`;
    } else {
        listEl.innerHTML = services.map((sv, idx) => `
            <div class="admin-mobile-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                    <strong>${escapeHtml(sv.name)}</strong>
                    <span class="badge badge-neutral" style="margin-left:6px;">${escapeHtml(sv.categoryLabel || sv.category || 'Dịch vụ')}</span>
                    <div class="text-muted" style="font-size:12px;">Đơn giá: ${escapeHtml(formatCurrency(sv.price || 0))} × ${sv.quantity || 1} = <strong>${escapeHtml(formatCurrency((sv.price || 0) * (sv.quantity || 1)))}</strong></div>
                </div>
                ${!isConfirmed ? `<button type="button" class="btn btn-sm btn-outline" data-svc-remove="${idx}" style="min-height:36px;color:var(--danger);">Xóa</button>` : ''}
            </div>
        `).join('');
    }
    if (totalEl) totalEl.textContent = formatCurrency(total);
}

/**
 * Kiểm tra an toàn đơn thuốc (dị ứng, trùng hoạt chất, thuốc ngừng dùng/ngoài danh mục) và hiển thị cảnh báo
 */
function renderRxSafetyBox() {
    const box = document.getElementById('rxSafetyWarningBox');
    if (!box) return { hasWarnings: false };
    const safety = checkPrescriptionSafety({
        medicines: state.draftRxItems,
        allergies: state.patient?.allergies || [],
        drugCatalog: state.medicinesCatalog
    });
    if (!safety.hasWarnings) {
        box.style.display = 'none';
        box.innerHTML = '';
        return safety;
    }
    box.style.display = 'block';
    box.innerHTML = `
        <div style="background: var(--danger-light); border: 2px solid var(--danger); border-radius: var(--radius-md); padding: var(--space-3); color: var(--text-primary);" role="alert">
            <strong style="color: var(--danger);">CẢNH BÁO AN TOÀN ĐƠN THUỐC:</strong>
            ${safety.allergyMatches.map((m) => `<div>• <strong>${escapeHtml(m.medicineName)}</strong> trùng dị ứng đã khai báo (<em>${escapeHtml(m.matchedAllergy)}</em>)!</div>`).join('')}
            ${safety.duplicateIngredients.map((d) => `<div>• Trùng hoạt chất <strong>${escapeHtml(d.ingredient)}</strong> giữa ${escapeHtml(d.medicines.join(' & '))}!</div>`).join('')}
            ${(safety.discontinuedMedicines || []).map((m) => `<div>• Thuốc <strong>${escapeHtml(m.medicineName)}</strong> đã ngừng sử dụng trong danh mục!</div>`).join('')}
            ${(safety.missingFromCatalog || []).map((m) => `<div>• Thuốc <strong>${escapeHtml(m.medicineName)}</strong> không có trong danh mục thuốc hiện hành!</div>`).join('')}
            <div style="font-size: 12px; margin-top: 4px;">Nếu vẫn muốn giữ, bác sĩ bắt buộc nhập lý do khi lưu đơn thuốc.</div>
        </div>
    `;
    return safety;
}

/**
 * Render danh sách thuốc đang kê trong đơn tạm và cập nhật lại hộp cảnh báo an toàn đơn thuốc
 */
function renderRxItemsTable() {
    const listEl = document.getElementById('rxItemsList');
    if (!listEl) return;
    const locked = state.prescription?.dispenseStatus === 'dispensed';

    if (!state.draftRxItems.length) {
        listEl.innerHTML = `<p style="font-size: 13px; color: var(--text-secondary);">Chưa có thuốc nào trong đơn.</p>`;
    } else {
        listEl.innerHTML = state.draftRxItems.map((it, idx) => `
            <div class="admin-mobile-card" style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                    <strong>${escapeHtml(it.name)}</strong>
                    ${it.activeIngredient ? `<span class="badge badge-neutral" style="margin-left:4px;">${escapeHtml(it.activeIngredient)}</span>` : ''}
                    ${it.strength ? `<span> • ${escapeHtml(it.strength)}</span>` : ''}
                    ${it.dosageForm ? `<span> (${escapeHtml(it.dosageForm)})</span>` : ''}
                    — <strong>${escapeHtml(String(it.quantity))} ${escapeHtml(it.unit)}</strong> (${escapeHtml(formatCurrency((it.unitPrice || 0) * (it.quantity || 1)))})
                    <div style="font-size: 12px; color: var(--text-secondary); margin-top:2px;">
                        Liều: ${escapeHtml(it.dosage)} • ${escapeHtml(it.frequency)} • Đường dùng: ${escapeHtml(it.route)} • ${escapeHtml(String(it.days))} ngày
                        ${it.note ? ` • Hướng dẫn: ${escapeHtml(it.note)}` : ''}
                    </div>
                </div>
                ${!locked ? `<button type="button" class="btn btn-danger btn-sm" data-rx-remove="${idx}" style="min-height: 44px;">Xóa</button>` : ''}
            </div>
        `).join('');
    }
    renderRxSafetyBox();
}

/**
 * Mở modal xem trước toàn bộ hồ sơ khám và đơn thuốc trước khi hoàn tất hoặc in phiếu
 */
function openPreviewModal() {
    if (!state.exam) return;
    const payload = state.exam.examStatus === 'confirmed' ? state.exam : { ...state.exam, ...collectExamFormPayload() };
    const v = payload.vitalSigns || {};
    const clin = payload.clinicalExam || {};
    const services = Array.isArray(payload.orderedServices) ? payload.orderedServices : [];
    const servicesTotal = services.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);

    document.getElementById('examPreviewModal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'examPreviewModal';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'var(--z-modal, 1010)';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    backdrop.innerHTML = `
        <div class="modal show" style="max-width:680px;width:calc(100% - 24px);">
            <div class="modal-header">
                <h3 class="modal-title">Xem trước Hồ sơ khám ${escapeHtml(state.exam.code)}</h3>
                <button type="button" class="btn-icon" id="examPreviewCloseBtn" aria-label="Đóng xem trước">
                    <i data-lucide="x" style="width:18px;height:18px;"></i>
                </button>
            </div>
            <div class="modal-body" style="max-height:70vh;overflow-y:auto;display:flex;flex-direction:column;gap:12px;font-size:13px;">
                <div><strong>Bệnh nhân:</strong> ${escapeHtml(resolveExamPatientName())} (${escapeHtml(state.patient?.code || '')})</div>
                <div><strong>Lý do & Triệu chứng:</strong> ${escapeHtml(payload.reason || '—')} • ${escapeHtml(payload.symptoms || '—')} ${payload.symptomOnset ? `(Khởi phát: ${escapeHtml(payload.symptomOnset)})` : ''}</div>
                <div><strong>Sinh tồn:</strong> Mạch ${escapeHtml(v.pulse || '—')} bpm | HA ${escapeHtml(v.systolic || '—')}/${escapeHtml(v.diastolic || '—')} | Nhiệt độ ${escapeHtml(v.temperature || '—')}°C | SpO2 ${escapeHtml(v.spO2 || '—')}% | Cân nặng ${escapeHtml(v.weight || '—')} kg | Cao ${escapeHtml(v.height || '—')} cm</div>
                <div><strong>Khám lâm sàng:</strong> Toàn trạng: ${escapeHtml(clin.general || '—')}; Tim mạch: ${escapeHtml(clin.cardiovascular || '—')}; Hô hấp: ${escapeHtml(clin.respiratory || '—')}</div>
                <div><strong>Chẩn đoán chính:</strong> ${escapeHtml(payload.diagnosis || '—')} ${payload.secondaryDiagnosis ? `| <strong>Phụ:</strong> ${escapeHtml(payload.secondaryDiagnosis)}` : ''}</div>
                <div><strong>Kết luận & Xử trí:</strong> ${escapeHtml(payload.conclusion || '—')} • ${escapeHtml(payload.treatmentPlan || '—')}</div>
                <div><strong>Dịch vụ chỉ định (${services.length}):</strong> ${services.map(s => `${escapeHtml(s.name)} (${escapeHtml(formatCurrency(s.price))})`).join(', ') || 'Không có'} — Tổng: <strong>${escapeHtml(formatCurrency(servicesTotal))}</strong></div>
                <div><strong>Đơn thuốc (${state.draftRxItems.length} thuốc):</strong> ${state.draftRxItems.map(m => `${escapeHtml(m.name)} (${m.quantity} ${escapeHtml(m.unit)})`).join(', ') || 'Chưa kê đơn'}</div>
            </div>
            <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" class="btn btn-outline" id="examPreviewPrintBtn" style="min-height:44px;">In phiếu khám</button>
                <button type="button" class="btn btn-primary" id="examPreviewDoneBtn" style="min-height:44px;">Đóng</button>
            </div>
        </div>
    `;
    document.body.appendChild(backdrop);
    refreshIcons();

    const closePreview = () => backdrop.remove();
    backdrop.querySelector('#examPreviewCloseBtn')?.addEventListener('click', closePreview);
    backdrop.querySelector('#examPreviewDoneBtn')?.addEventListener('click', closePreview);
    backdrop.querySelector('#examPreviewPrintBtn')?.addEventListener('click', () => {
        if (state.exam?.examStatus !== 'confirmed') {
            Toast.warning('Bản nháp chưa hoàn tất, không thể in như hồ sơ chính thức. Vui lòng hoàn tất khám trước khi in.');
            return;
        }
        closePreview();
        window.print();
    });
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closePreview(); });
}

/**
 * Render toàn bộ không gian làm việc Khám bệnh 5 bước (Hồ sơ khám & Kê đơn thuốc)
 */
function renderExamWorkspace() {
    const root = document.getElementById('staffPageContent');
    if (!root || !state.exam) return;

    const e = state.exam;
    const isConfirmed = e.examStatus === 'confirmed';
    const disabledAttr = isConfirmed ? 'disabled' : '';
    const v = e.vitalSigns || {};
    const clin = e.clinicalExam || {};
    const rxLocked = state.prescription?.dispenseStatus === 'dispensed';

    root.innerHTML = `
        <div class="admin-page-toolbar no-print">
            <div>
                <h2 class="admin-section-title">Khám bệnh: ${escapeHtml(resolveExamPatientName())} (${escapeHtml(e.code)})</h2>
                <p class="admin-section-desc" style="color: var(--text-secondary);">
                    Lịch: ${escapeHtml(e.appointmentCode)} • ${escapeHtml(formatDate(e.date))} • ${escapeHtml(e.specialty)}
                    ${isConfirmed ? ' • <span class="badge badge-success">Đã xác nhận (Khóa)</span>' : ' • <span class="badge badge-warning">Bản nháp</span>'}
                    <span id="examDraftSyncBadge" class="badge badge-neutral" style="margin-left:6px;">${state.isDirty ? 'Chưa lưu' : 'Đã đồng bộ'}</span>
                </p>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <a href="history.html?patientId=${e.patientId}" class="btn btn-outline btn-sm" style="min-height: 44px; display: inline-flex; align-items: center;">Lịch sử BN</a>
                <button type="button" class="btn btn-outline btn-sm" id="btnPreviewExam" style="min-height: 44px;">Xem trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="btnPrintExam" style="min-height: 44px;" ${!isConfirmed ? 'title="Chỉ in chính thức sau khi hoàn tất khám"' : ''}>${isConfirmed ? 'In phiếu khám / đơn' : 'In (chờ hoàn tất)'}</button>
            </div>
        </div>

        <section id="examPatientInfoCard" class="exam-patient-card" aria-label="Thông tin bệnh nhân"></section>
        <div id="examAllergyArea" style="margin-bottom: var(--space-4);"></div>

        <!-- Thanh 5 bước tích hợp điều hướng Hồ sơ khám & Đơn thuốc -->
        <nav class="exam-stepper no-print" role="tablist" aria-label="Tiến trình khám bệnh 5 bước">
            <button type="button" role="tab" class="exam-step-btn ${state.activeTab === 'exam' && state.activeStep === 1 ? 'is-active' : ''}" id="tabClinicalExam" data-step-jump="1" data-step-tab="exam" data-scroll-target="secExamInfo" aria-selected="${state.activeTab === 'exam' && state.activeStep === 1}">
                <span>1. Sinh tồn & Lý do</span>
            </button>
            <button type="button" role="tab" class="exam-step-btn ${state.activeTab === 'exam' && state.activeStep === 2 ? 'is-active' : ''}" data-step-jump="2" data-step-tab="exam" data-scroll-target="secClinicalBody" aria-selected="${state.activeTab === 'exam' && state.activeStep === 2}">
                <span>2. Khám lâm sàng</span>
            </button>
            <button type="button" role="tab" class="exam-step-btn ${state.activeTab === 'exam' && state.activeStep === 3 ? 'is-active' : ''}" data-step-jump="3" data-step-tab="exam" data-scroll-target="secDiagnosisServices" aria-selected="${state.activeTab === 'exam' && state.activeStep === 3}">
                <span>3. Chẩn đoán & DV</span>
            </button>
            <button type="button" role="tab" class="exam-step-btn ${state.activeTab === 'rx' ? 'is-active' : ''}" id="tabClinicalRx" data-step-jump="4" data-step-tab="rx" data-scroll-target="panelClinicalRx" aria-selected="${state.activeTab === 'rx'}">
                <span>4. Kê đơn thuốc ${state.prescription ? `(${escapeHtml(state.prescription.code)})` : ''}</span>
            </button>
            <button type="button" class="exam-step-btn ${isConfirmed ? 'is-done' : ''}" id="btnStepPreview" data-step-jump="5">
                <span>5. Hoàn tất (${isConfirmed ? 'Xong' : 'Chờ'})</span>
            </button>
        </nav>

        <section id="panelClinicalExam" style="display: ${state.activeTab === 'exam' ? 'block' : 'none'};">
            <!-- Khu vực 1: Thông tin khám hiện tại & Sinh tồn -->
            <div class="exam-section-card" id="secExamInfo">
                <h3 class="exam-section-heading"><span>1. Thông tin khám hiện tại & Dấu hiệu sinh tồn</span></h3>
                <div class="exam-two-col">
                    <div class="form-group">
                        <label for="examReason" class="form-label">Lý do khám</label>
                        <input type="text" id="examReason" class="form-input" value="${escapeHtml(e.reason || '')}" ${disabledAttr}>
                    </div>
                    <div class="form-group">
                        <label for="examSymptomOnset" class="form-label">Thời gian xuất hiện triệu chứng</label>
                        <input type="text" id="examSymptomOnset" class="form-input" placeholder="Ví dụ: Cách đây 3 ngày" value="${escapeHtml(e.symptomOnset || '')}" ${disabledAttr}>
                    </div>
                </div>
                <div class="exam-two-col">
                    <div class="form-group">
                        <label for="examSymptoms" class="form-label">Triệu chứng</label>
                        <textarea id="examSymptoms" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.symptoms || '')}</textarea>
                    </div>
                    <div class="form-group">
                        <label for="examMedicalHistory" class="form-label">Tiền sử bệnh đợt này</label>
                        <textarea id="examMedicalHistory" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.medicalHistory || state.patient?.medicalHistory || '')}</textarea>
                    </div>
                </div>

                <div class="exam-vitals-grid" style="margin-top: var(--space-2); margin-bottom: var(--space-2);">
                    <div class="form-group" style="margin: 0;"><label for="vitalPulse" class="form-label">Mạch (bpm)</label><input type="number" min="1" id="vitalPulse" class="form-input" value="${escapeHtml(String(v.pulse ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalSys" class="form-label">HA tâm thu</label><input type="number" min="1" id="vitalSys" class="form-input" value="${escapeHtml(String(v.systolic ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalDia" class="form-label">HA tâm trương</label><input type="number" min="1" id="vitalDia" class="form-input" value="${escapeHtml(String(v.diastolic ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalTemp" class="form-label">Nhiệt độ (°C)</label><input type="number" min="25" max="45" step="0.1" id="vitalTemp" class="form-input" value="${escapeHtml(String(v.temperature ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalSpo2" class="form-label">SpO2 (%)</label><input type="number" min="1" max="100" id="vitalSpo2" class="form-input" value="${escapeHtml(String(v.spO2 ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalWeight" class="form-label">Cân nặng (kg)</label><input type="number" min="0.5" step="0.1" id="vitalWeight" class="form-input" value="${escapeHtml(String(v.weight ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalHeight" class="form-label">Chiều cao (cm)</label><input type="number" min="30" step="0.5" id="vitalHeight" class="form-input" value="${escapeHtml(String(v.height ?? ''))}" ${disabledAttr}></div>
                    <div class="form-group" style="margin: 0;"><label for="vitalBmiDisplay" class="form-label">BMI (tự tính)</label><input type="text" id="vitalBmiDisplay" class="form-input" value="${escapeHtml(computeBmiInfo(v.weight, v.height).text)}" readonly aria-readonly="true" style="background:var(--bg);font-weight:600;"></div>
                </div>
                <div id="examVitalWarnings" style="display: none; background: var(--warning-light); border: 1px solid var(--warning); border-radius: var(--radius-md); padding: var(--space-3); font-size: 13px;"></div>
            </div>

            <!-- Khu vực 2: Khám lâm sàng (tùy chọn từng mục) -->
            <div class="exam-section-card" id="secClinicalBody">
                <h3 class="exam-section-heading">
                    <span>2. Khám lâm sàng</span>
                    <span class="text-muted" style="font-size:12px;font-weight:400;">Không bắt buộc nhập toàn bộ các mục không phù hợp</span>
                </h3>
                <div class="exam-two-col">
                    <div class="form-group"><label for="clinGeneral" class="form-label">Toàn trạng</label><input type="text" id="clinGeneral" class="form-input" placeholder="Tỉnh táo, tiếp xúc tốt..." value="${escapeHtml(clin.general || '')}" ${disabledAttr}></div>
                    <div class="form-group"><label for="clinCardio" class="form-label">Khám tim mạch</label><input type="text" id="clinCardio" class="form-input" placeholder="Nhịp tim đều, T1 T2 rõ..." value="${escapeHtml(clin.cardiovascular || '')}" ${disabledAttr}></div>
                    <div class="form-group"><label for="clinResp" class="form-label">Khám hô hấp</label><input type="text" id="clinResp" class="form-input" placeholder="Phổi trong, rì rào phế nang êm dịu..." value="${escapeHtml(clin.respiratory || '')}" ${disabledAttr}></div>
                    <div class="form-group"><label for="clinDigest" class="form-label">Khám tiêu hóa</label><input type="text" id="clinDigest" class="form-input" placeholder="Bụng mềm, không điểm đau khu trú..." value="${escapeHtml(clin.digestive || '')}" ${disabledAttr}></div>
                    <div class="form-group"><label for="clinNeuro" class="form-label">Khám thần kinh</label><input type="text" id="clinNeuro" class="form-input" placeholder="Không dấu thần kinh khu trú..." value="${escapeHtml(clin.neurological || '')}" ${disabledAttr}></div>
                    <div class="form-group"><label for="clinOther" class="form-label">Các kết quả khám khác</label><input type="text" id="clinOther" class="form-input" placeholder="Tai mũi họng, da liễu, cơ xương khớp..." value="${escapeHtml(clin.other || '')}" ${disabledAttr}></div>
                </div>
            </div>

            <!-- Khu vực 3: Chẩn đoán & Chỉ định dịch vụ -->
            <div class="exam-section-card" id="secDiagnosisServices">
                <h3 class="exam-section-heading"><span>3. Chẩn đoán & Chỉ định dịch vụ</span></h3>

                <div class="form-group no-print">
                    <label for="examIcdSearch" class="form-label">Tìm &amp; chọn mã ICD-10</label>
                    <input type="search" id="examIcdSearch" class="form-input" placeholder="Nhập mã hoặc tên bệnh (VD: J06.9, Tăng huyết áp)..." ${disabledAttr}>
                    <div id="examIcdResults" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;"></div>
                </div>
                <div id="examIcdTags" style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: var(--space-3);"></div>

                <div class="exam-two-col">
                    <div class="form-group">
                        <label for="examDiagnosis" class="form-label">Chẩn đoán chính <span class="required">*</span></label>
                        <input type="text" id="examDiagnosis" class="form-input" value="${escapeHtml(e.diagnosis || '')}" ${disabledAttr}>
                    </div>
                    <div class="form-group">
                        <label for="examSecondaryDiagnosis" class="form-label">Chẩn đoán phụ</label>
                        <input type="text" id="examSecondaryDiagnosis" class="form-input" value="${escapeHtml(e.secondaryDiagnosis || '')}" ${disabledAttr}>
                    </div>
                </div>

                <div class="form-group">
                    <label for="examClinicalNotes" class="form-label">Ghi chú chuyên môn</label>
                    <textarea id="examClinicalNotes" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.clinicalNotes || '')}</textarea>
                </div>

                <!-- Chỉ định dịch vụ cận lâm sàng / xét nghiệm / CĐHA -->
                <div style="border-top:1px solid var(--border);padding-top:var(--space-3);margin-top:var(--space-3);">
                    <div class="exam-section-heading" style="margin-bottom:var(--space-2);">
                        <span>Chỉ định dịch vụ (Xét nghiệm / CĐHA / Cận lâm sàng / Chuyên môn)</span>
                        <span class="badge badge-info">Tổng chi phí DV: <strong id="examServicesTotal">0₫</strong></span>
                    </div>
                    ${!isConfirmed ? `
                        <div class="no-print" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:var(--space-3);">
                            <input type="search" id="examServiceSearch" class="form-input" placeholder="Tìm dịch vụ..." style="flex:1 1 180px;min-height:44px;">
                            <select id="examServiceSelect" class="form-select" style="flex:2 1 240px;min-height:44px;">
                                ${state.servicesCatalog.filter(s => s.isActive !== false).map(s => `<option value="${s.id}">${escapeHtml(s.name)} • ${escapeHtml(s.category || 'Dịch vụ')} (${escapeHtml(formatCurrency(s.price))})</option>`).join('')}
                            </select>
                            <button type="button" class="btn btn-outline" id="btnAddExamService" style="min-height:44px;">+ Chỉ định dịch vụ</button>
                        </div>
                    ` : ''}
                    <div id="examOrderedServicesList" style="display:flex;flex-direction:column;gap:8px;margin-bottom:var(--space-4);"></div>
                </div>

                <div class="form-group">
                    <label for="examConclusion" class="form-label">Kết luận <span class="required">*</span></label>
                    <textarea id="examConclusion" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.conclusion || '')}</textarea>
                </div>
                <div class="exam-two-col">
                    <div class="form-group">
                        <label for="examTreatment" class="form-label">Hướng xử trí</label>
                        <textarea id="examTreatment" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.treatmentPlan || '')}</textarea>
                    </div>
                    <div class="form-group">
                        <label for="examAdvice" class="form-label">Dặn dò bệnh nhân</label>
                        <textarea id="examAdvice" class="form-textarea" rows="2" ${disabledAttr}>${escapeHtml(e.advice || '')}</textarea>
                    </div>
                </div>

                <div class="no-print" style="display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; margin-top: var(--space-4);">
                    ${!isConfirmed ? `
                        <button type="button" class="btn btn-outline" id="btnSaveExamDraft" style="min-height: 44px;">Lưu nháp</button>
                        <button type="button" class="btn btn-outline" id="btnGoToRxTab" style="min-height: 44px;">Chuyển sang Kê đơn →</button>
                        <button type="button" class="btn btn-primary" id="btnCompleteExam" style="min-height: 44px;">Hoàn tất khám</button>
                    ` : `
                        <button type="button" class="btn btn-primary" id="btnAddExamAddendum" style="min-height: 44px;">Bổ sung hồ sơ (Addendum)</button>
                    `}
                </div>

                ${Array.isArray(e.addendums) && e.addendums.length ? `
                    <div style="margin-top: var(--space-5); border-top: 1px solid var(--border); padding-top: var(--space-4);">
                        <h3 style="font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-2);">Lịch sử bổ sung sau xác nhận</h3>
                        ${e.addendums.map((ad) => `
                            <div style="border: 1px solid var(--border-light); border-radius: var(--radius-md); padding: 8px 12px; margin-bottom: 6px; font-size: 13px;">
                                <div><strong>${escapeHtml(ad.authorName)}</strong> • ${escapeHtml(ad.createdAt)} • Lý do: <em>${escapeHtml(ad.reason)}</em></div>
                                <div style="margin-top: 4px;">${escapeHtml(ad.content)}</div>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
            </div>
        </section>

        <section id="panelClinicalRx" style="display: ${state.activeTab === 'rx' ? 'block' : 'none'};">
            <div id="rxAllergyBannerArea" style="margin-bottom: var(--space-3);"></div>
            <div class="exam-section-card">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: var(--space-3);">
                    <div>
                        <h3 style="margin: 0; font-size: var(--font-size-base); font-weight: 600;">Kê đơn thuốc</h3>
                        <span style="font-size: 12px; color: var(--text-secondary);">Lưu ý: <strong>Chưa kiểm tra tương tác thuốc phức tạp</strong> • Không tự trừ tồn kho</span>
                    </div>
                    ${state.prescription ? `
                        <span class="badge ${state.prescription.dispenseStatus === 'dispensed' ? 'badge-success' : 'badge-warning'}">
                            ${state.prescription.dispenseStatus === 'dispensed' ? 'Đã cấp phát' : 'Chưa cấp phát'}
                        </span>
                    ` : ''}
                </div>

                ${state.prescription?.bypassedWarnings ? `
                    <div class="badge badge-warning" style="margin-bottom: var(--space-3);">Đơn mang nhãn: Đã bỏ qua cảnh báo (${escapeHtml(state.prescription.bypassWarningReason)})</div>
                ` : ''}

                <div id="rxSafetyWarningBox" style="display: none; margin-bottom: var(--space-4);"></div>

                ${!rxLocked ? `
                    <div class="no-print" style="border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3); background: var(--bg); margin-bottom: var(--space-4);">
                        <div class="form-group" style="margin-bottom: var(--space-2);">
                            <label for="rxMedSearch" class="form-label">Tìm thuốc theo tên hoặc hoạt chất</label>
                            <input type="search" id="rxMedSearch" class="form-input" placeholder="Nhập tên thuốc / hoạt chất (VD: Paracetamol, Amoxicillin)...">
                        </div>
                        <div class="report-filter-grid">
                            <div class="form-group" style="margin: 0;">
                                <label for="rxMedSelect" class="form-label">Chọn thuốc</label>
                                <select id="rxMedSelect" class="form-select">
                                    ${state.medicinesCatalog.map((m) => `<option value="${m.id}">${escapeHtml(m.name)} (${escapeHtml(m.unit)} • Tồn: ${m.stock} • ${escapeHtml(formatCurrency(m.price))})${m.status === 'inactive' ? ' [Ngừng dùng]' : ''}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-group" style="margin: 0;">
                                <label for="rxDosePerTime" class="form-label">Liều dùng / lần</label>
                                <input type="number" min="1" id="rxDosePerTime" class="form-input" value="1">
                            </div>
                            <div class="form-group" style="margin: 0;">
                                <label for="rxTimesPerDay" class="form-label">Số lần/ngày</label>
                                <input type="number" min="1" id="rxTimesPerDay" class="form-input" value="2">
                            </div>
                            <div class="form-group" style="margin: 0;">
                                <label for="rxDays" class="form-label">Số ngày</label>
                                <input type="number" min="1" id="rxDays" class="form-input" value="5">
                            </div>
                            <div class="form-group" style="margin: 0;">
                                <label for="rxQuantity" class="form-label">Số lượng</label>
                                <input type="number" min="1" id="rxQuantity" class="form-input" value="10">
                            </div>
                        </div>
                        <div class="report-filter-grid" style="margin-top: var(--space-2);">
                            <div class="form-group" style="margin: 0;">
                                <label for="rxRoute" class="form-label">Đường dùng</label>
                                <input type="text" id="rxRoute" class="form-input" value="Uống sau ăn">
                            </div>
                            <div class="form-group" style="margin: 0;">
                                <label for="rxMedNote" class="form-label">Hướng dẫn dùng thuốc</label>
                                <input type="text" id="rxMedNote" class="form-input" placeholder="Tùy chọn">
                            </div>
                            <div style="display: flex; align-items: flex-end;">
                                <button type="button" class="btn btn-outline" id="btnAddRxMed" style="min-height: 44px; width: 100%;">+ Thêm vào đơn</button>
                            </div>
                        </div>
                    </div>
                ` : ''}

                <div id="rxItemsList" style="display: flex; flex-direction: column; gap: 8px; margin-bottom: var(--space-4);"></div>

                <div class="form-group">
                    <label for="rxGeneralInstructions" class="form-label">Lời dặn dùng thuốc</label>
                    <textarea id="rxGeneralInstructions" class="form-textarea" rows="2" ${rxLocked ? 'disabled' : ''}>${escapeHtml(state.rxInstructions)}</textarea>
                </div>

                ${!rxLocked ? `
                    <div class="no-print" style="display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;">
                        <button type="button" class="btn btn-primary" id="btnSaveRx" style="min-height: 44px;">Lưu đơn thuốc</button>
                    </div>
                ` : ''}
            </div>
        </section>
    `;

    renderPatientInfoCard();
    renderAllergySection();
    renderIcdTags();
    renderOrderedServices();
    updateVitalWarnings();
    renderRxItemsTable();
    bindWorkspaceEvents();
}

/**
 * Gắn toàn bộ sự kiện chuyển bước, tìm ICD-10, chỉ định dịch vụ, lưu nháp, hoàn tất khám và kê đơn thuốc
 */
function bindWorkspaceEvents() {
    document.querySelectorAll('[data-exam-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (state.activeTab === 'exam' && state.exam && state.exam.examStatus !== 'confirmed') {
                Object.assign(state.exam, collectExamFormPayload());
            }
            if (state.activeTab === 'rx') {
                const instrEl = document.getElementById('rxGeneralInstructions');
                if (instrEl) state.rxInstructions = instrEl.value;
            }
            state.activeTab = btn.dataset.examTab;
            renderExamWorkspace();
        });
    });

    document.querySelectorAll('[data-step-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const step = Number(btn.getAttribute('data-step-jump'));
            if (step === 5) {
                openPreviewModal();
                return;
            }
            const targetTab = btn.getAttribute('data-step-tab') || 'exam';
            const scrollId = btn.getAttribute('data-scroll-target');
            if (state.activeTab !== targetTab) {
                if (state.activeTab === 'exam' && state.exam && state.exam.examStatus !== 'confirmed') {
                    Object.assign(state.exam, collectExamFormPayload());
                }
                state.activeTab = targetTab;
                state.activeStep = step;
                renderExamWorkspace();
            } else {
                state.activeStep = step;
            }
            if (scrollId) {
                document.getElementById(scrollId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });

    document.getElementById('btnGoToRxTab')?.addEventListener('click', () => {
        if (state.exam && state.exam.examStatus !== 'confirmed') {
            Object.assign(state.exam, collectExamFormPayload());
        }
        state.activeTab = 'rx';
        state.activeStep = 4;
        renderExamWorkspace();
    });

    document.getElementById('btnPreviewExam')?.addEventListener('click', openPreviewModal);
    document.getElementById('btnPrintExam')?.addEventListener('click', () => {
        if (state.exam?.examStatus !== 'confirmed') {
            Toast.warning('Bản nháp chưa hoàn tất, không thể in như hồ sơ chính thức. Vui lòng hoàn tất khám trước khi in.');
            return;
        }
        window.print();
    });
    updateVitalWarnings();

    [
        'examReason', 'examSymptomOnset', 'examSymptoms', 'examMedicalHistory',
        'vitalPulse', 'vitalSys', 'vitalDia', 'vitalTemp', 'vitalSpo2', 'vitalWeight', 'vitalHeight',
        'clinGeneral', 'clinCardio', 'clinResp', 'clinDigest', 'clinNeuro', 'clinOther',
        'examDiagnosis', 'examSecondaryDiagnosis', 'examClinicalNotes', 'examConclusion', 'examTreatment', 'examAdvice'
    ].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', () => {
            markDirty(true);
            if (id.startsWith('vital')) updateVitalWarnings();
        });
    });

    // Service search & ordering
    const svcSearch = document.getElementById('examServiceSearch');
    const svcSelect = document.getElementById('examServiceSelect');
    svcSearch?.addEventListener('input', (e) => {
        if (!svcSelect) return;
        const q = String(e.target.value || '').trim().toLowerCase();
        const filtered = state.servicesCatalog.filter(s => s.isActive !== false && (
            !q || String(s.name || '').toLowerCase().includes(q) || String(s.category || '').toLowerCase().includes(q)
        ));
        svcSelect.innerHTML = filtered.map(s => `<option value="${s.id}">${escapeHtml(s.name)} • ${escapeHtml(s.category || 'Dịch vụ')} (${escapeHtml(formatCurrency(s.price))})</option>`).join('');
    });

    document.getElementById('btnAddExamService')?.addEventListener('click', async () => {
        const sid = Number(svcSelect?.value);
        const svc = state.servicesCatalog.find(s => Number(s.id) === sid);
        if (!svc || !state.exam) return;
        const list = Array.isArray(state.exam.orderedServices) ? state.exam.orderedServices : [];
        if (list.some(x => Number(x.serviceId) === Number(svc.id))) {
            Toast.info(`Dịch vụ "${svc.name}" đã được chỉ định.`);
            return;
        }
        try {
            const res = await api.post(`/medical-records/${state.exam.id}/lab-orders`, { serviceId: svc.id });
            list.push({
                labOrderId: res?.data?.id || null,
                serviceId: svc.id,
                name: svc.name,
                category: svc.category || 'Dịch vụ',
                price: Number(svc.price || 0),
                quantity: 1
            });
            state.exam.orderedServices = list;
            renderOrderedServices();
            Toast.success(`Đã chỉ định dịch vụ "${svc.name}".`);
        } catch (err) {
            Toast.error(err?.message || 'Không thể chỉ định dịch vụ.');
        }
    });

    document.getElementById('examOrderedServicesList')?.addEventListener('click', (e) => {
        const rem = e.target.closest('[data-svc-remove]');
        if (!rem || !state.exam) return;
        Toast.info('Chỉ định đã lưu trong hệ thống không thể xóa trực tiếp tại đây.');
    });

    // ICD-10 search (live from GET /api/icd10)
    const icdSearch = document.getElementById('examIcdSearch');
    const icdResults = document.getElementById('examIcdResults');
    const renderIcdOptions = async (q) => {
        if (!icdResults) return;
        let matches = [];
        const qTrim = String(q || '').trim().toLowerCase();
        if (state.icd10Catalog.length > 0 && !qTrim) {
            matches = state.icd10Catalog.slice(0, 6);
        } else {
            try {
                const res = await api.get(`/icd10?q=${encodeURIComponent(qTrim)}&limit=8`);
                matches = Array.isArray(res?.data) ? res.data : [];
            } catch {
                matches = searchIcd10(q).slice(0, 6);
            }
        }
        icdResults.innerHTML = matches.map((m) => `
            <button type="button" class="btn btn-outline btn-sm" data-icd-add="${escapeHtml(m.code)}" data-icd-name="${escapeHtml(m.name)}">
                + ${escapeHtml(m.code)} ${escapeHtml(m.name)}
            </button>
        `).join('');
    };
    renderIcdOptions('');
    icdSearch?.addEventListener('input', (e) => renderIcdOptions(e.target.value));
    icdResults?.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-icd-add]');
        if (!btn) return;
        const code = btn.dataset.icdAdd;
        const name = btn.dataset.icdName;
        const list = state.exam.icd10List || [];
        if (list.some((x) => x.code === code)) return;

        const isPrimary = !state.exam.primaryIcd10;
        try {
            const res = await api.post(`/medical-records/${state.exam.id}/diagnoses`, {
                icd10Code: code,
                isPrimary
            });
            const createdDiag = Array.isArray(res?.data)
                ? res.data.find((d) => d.icd10Code === code)
                : res?.data;
            list.push({ id: createdDiag?.id, code, name, isPrimary });
            state.exam.icd10List = list;
            if (isPrimary) {
                state.exam.primaryIcd10 = code;
                const diagEl = document.getElementById('examDiagnosis');
                if (diagEl && !diagEl.value.trim()) diagEl.value = `${code} - ${name}`;
            }
            renderIcdTags();
        } catch (err) {
            Toast.error(err?.message || 'Không thể thêm chẩn đoán ICD-10.');
        }
    });

    document.getElementById('examIcdTags')?.addEventListener('click', async (e) => {
        const primBtn = e.target.closest('[data-icd-primary]');
        if (primBtn) {
            state.exam.primaryIcd10 = primBtn.dataset.icdPrimary;
            renderIcdTags();
            return;
        }
        const remBtn = e.target.closest('[data-icd-remove]');
        if (remBtn) {
            const c = remBtn.dataset.icdRemove;
            const found = (state.exam.icd10List || []).find((x) => x.code === c);
            if (found?.id) {
                try {
                    await api.delete(`/record-diagnoses/${found.id}`);
                } catch (err) {
                    Toast.error(err?.message || 'Không thể xóa chẩn đoán.');
                    return;
                }
            }
            state.exam.icd10List = (state.exam.icd10List || []).filter((x) => x.code !== c);
            if (state.exam.primaryIcd10 === c) {
                state.exam.primaryIcd10 = state.exam.icd10List[0]?.code || '';
            }
            renderIcdTags();
        }
    });

    document.getElementById('btnSaveExamDraft')?.addEventListener('click', async () => {
        const invalidErr = validateVitalInputs();
        if (invalidErr) {
            Toast.error(invalidErr);
            return;
        }
        try {
            const localPayload = collectExamFormPayload();
            const res = await api.patch(`/exams/${state.exam.id}`, buildBeExamPatchPayload(localPayload));
            if (res?.data) state.exam = mapBeRecordToExam(res.data, { ...state.exam, ...localPayload });
            markDirty(false);
            Toast.success('Đã lưu nháp hồ sơ khám.');
        } catch (err) {
            Toast.error(err?.message || 'Không thể lưu nháp.');
        }
    });

    document.getElementById('btnCompleteExam')?.addEventListener('click', async () => {
        const invalidErr = validateVitalInputs();
        if (invalidErr) {
            Toast.error(invalidErr);
            return;
        }
        const localPayload = collectExamFormPayload();
        if (!localPayload.diagnosis.trim() || !localPayload.conclusion.trim()) {
            Toast.error('Vui lòng nhập đầy đủ chẩn đoán và kết luận trước khi hoàn tất.');
            return;
        }
        const vitalWarn = updateVitalWarnings();
        if (vitalWarn.length > 0) {
            const okVital = await confirmDialog({
                title: 'Xác nhận dấu hiệu sinh tồn bất thường',
                message: `Có chỉ số ngoài ngưỡng bình thường: ${vitalWarn.join(' ')} Tiếp tục hoàn tất khám?`,
                confirmText: 'Xác nhận tiếp tục',
                type: 'warning'
            });
            if (!okVital) return;
        }

        const confirmed = await confirmDialog({
            title: 'Hoàn tất khám bệnh',
            message: 'Sau khi hoàn tất, hồ sơ sẽ được xác nhận và đồng bộ hoàn thành lịch hẹn / hàng chờ.',
            confirmText: 'Hoàn tất khám',
            type: 'primary'
        });
        if (!confirmed) return;

        try {
            await api.patch(`/exams/${state.exam.id}`, buildBeExamPatchPayload(localPayload));
            if (state.prescription?.id && state.prescription.status === 'draft') {
                const issuedRes = await api.post(`/prescriptions/${state.prescription.id}/issue`, {});
                if (issuedRes?.data) state.prescription = mapBePrescriptionToUi(issuedRes.data);
            }
            const res = await api.post(`/exams/${state.exam.id}/confirm`, {});
            if (res?.data) state.exam = mapBeRecordToExam(res.data, { ...state.exam, ...localPayload });
            markDirty(false);
            Toast.success('Đã hoàn tất khám bệnh.');
            renderExamWorkspace();
        } catch (err) {
            Toast.error(err?.message || 'Không thể hoàn tất khám.');
        }
    });

    document.getElementById('btnAddExamAddendum')?.addEventListener('click', async () => {
        const reason = await promptReason({
            title: 'Lý do đính chính / bổ sung hồ sơ đã xác nhận',
            message: 'Nhập lý do bổ sung (bản gốc được lưu vào lịch sử chỉnh sửa record_revisions):',
            placeholder: 'Ví dụ: Bổ sung kết quả xét nghiệm vừa có...',
            confirmText: 'Tiếp tục'
        });
        if (!reason) return;
        const content = await promptReason({
            title: 'Nội dung bổ sung hồ sơ',
            message: 'Nhập nội dung ghi chú bổ sung:',
            placeholder: 'Ví dụ: Bạch cầu 7.5 G/L trong giới hạn bình thường.',
            confirmText: 'Lưu bổ sung'
        });
        if (!content) return;

        try {
            const nextPlan = [state.exam.treatmentPlan, `[Bổ sung]: ${content}`].filter(Boolean).join('\n');
            const res = await api.patch(`/exams/${state.exam.id}`, { plan: nextPlan, reason });
            if (res?.data) state.exam = mapBeRecordToExam(res.data, state.exam);
            Toast.success('Đã bổ sung ghi chú vào hồ sơ (đã lưu phiên bản gốc).');
            renderExamWorkspace();
        } catch (err) {
            Toast.error(err?.message || 'Không thể bổ sung hồ sơ.');
        }
    });

    // Medicine search filter
    const medSearch = document.getElementById('rxMedSearch');
    const medSelect = document.getElementById('rxMedSelect');
    medSearch?.addEventListener('input', (e) => {
        if (!medSelect) return;
        const q = String(e.target.value || '').trim().toLowerCase();
        const filtered = state.medicinesCatalog.filter((m) => {
            const meta = inferMedicineClinicalMeta(m);
            return !q
                || String(m.name || '').toLowerCase().includes(q)
                || String(m.genericName || '').toLowerCase().includes(q)
                || meta.ingredient.includes(q);
        });
        medSelect.innerHTML = filtered.map((m) => `<option value="${m.id}">${escapeHtml(m.name)} (${escapeHtml(m.unit)} • Tồn: ${m.stock} • ${escapeHtml(formatCurrency(m.price))})${m.status === 'inactive' ? ' [Ngừng dùng]' : ''}</option>`).join('');
    });

    // Prescription auto quantity calculation
    const recalcQty = () => {
        const d = Number(document.getElementById('rxDosePerTime')?.value || 1);
        const t = Number(document.getElementById('rxTimesPerDay')?.value || 1);
        const days = Number(document.getElementById('rxDays')?.value || 1);
        const qtyInput = document.getElementById('rxQuantity');
        if (qtyInput) qtyInput.value = String(Math.max(1, d * t * days));
    };
    ['rxDosePerTime', 'rxTimesPerDay', 'rxDays'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', recalcQty);
    });

    document.getElementById('btnAddRxMed')?.addEventListener('click', () => {
        const medId = Number(document.getElementById('rxMedSelect')?.value);
        const catMed = state.medicinesCatalog.find((m) => Number(m.id) === medId);
        if (!catMed) return;
        const dose = Number(document.getElementById('rxDosePerTime')?.value || 1);
        const times = Number(document.getElementById('rxTimesPerDay')?.value || 1);
        const days = Number(document.getElementById('rxDays')?.value || 1);
        const qty = Number(document.getElementById('rxQuantity')?.value || 1);
        const route = document.getElementById('rxRoute')?.value?.trim() || 'Uống sau ăn';
        const note = document.getElementById('rxMedNote')?.value?.trim() || '';
        const meta = inferMedicineClinicalMeta(catMed);

        state.draftRxItems.push({
            id: catMed.id,
            name: catMed.name,
            genericName: catMed.genericName,
            activeIngredient: catMed.activeIngredient || meta.ingredient,
            strength: catMed.strength || '',
            dosageForm: catMed.dosageForm || catMed.unit || 'Viên',
            unit: catMed.unit || 'Viên',
            unitPrice: catMed.price,
            dosage: `${dose} ${catMed.unit || 'viên'}/lần`,
            frequency: `Ngày ${times} lần`,
            route,
            days,
            quantity: qty,
            note
        });
        renderRxItemsTable();
    });

    document.getElementById('rxItemsList')?.addEventListener('click', (e) => {
        const rem = e.target.closest('[data-rx-remove]');
        if (!rem) return;
        state.draftRxItems.splice(Number(rem.dataset.rxRemove), 1);
        renderRxItemsTable();
    });

    document.getElementById('btnSaveRx')?.addEventListener('click', async () => {
        if (!state.draftRxItems.length) {
            Toast.warning('Vui lòng thêm ít nhất 1 thuốc vào đơn.');
            return;
        }
        const instructions = document.getElementById('rxGeneralInstructions')?.value || '';
        state.rxInstructions = instructions;

        const itemsPayload = state.draftRxItems.map((it) => ({
            medicineId: Number(it.id),
            quantity: Number(it.quantity) || 1,
            dosage: [it.dosage, it.frequency, it.route, it.note].filter(Boolean).join(' • ').slice(0, 255) || 'Theo chỉ dẫn',
            days: Number(it.days) || 1
        }));

        const saveRx = async (allergyOverrideReason = null) => {
            if (state.prescription && state.prescription.status === 'draft') {
                return api.patch(`/prescriptions/${state.prescription.id}`, {
                    items: itemsPayload,
                    note: instructions,
                    ...(allergyOverrideReason ? { allergyOverrideReason } : {})
                });
            }
            return api.post('/prescriptions', {
                recordId: state.exam.id,
                items: itemsPayload,
                note: instructions,
                ...(allergyOverrideReason ? { allergyOverrideReason } : {})
            });
        };

        try {
            const res = await saveRx();
            state.prescription = mapBePrescriptionToUi(res.data);
            Toast.success(res.message || 'Đã lưu đơn thuốc nháp.');
            renderExamWorkspace();
        } catch (err) {
            if (err?.statusCode === 409) {
                const reason = await promptReason({
                    title: 'Cảnh báo dị ứng / trùng hoạt chất',
                    message: `${err.message} Nhập lý do chuyên môn nếu vẫn quyết định kê đơn:`,
                    placeholder: 'Ví dụ: Bệnh nhân dung nạp tốt trước đây / đã hội chẩn...',
                    confirmText: 'Lưu đơn thuốc'
                });
                if (!reason) return;
                try {
                    const res2 = await saveRx(reason);
                    state.prescription = mapBePrescriptionToUi(res2.data);
                    Toast.success(res2.message || 'Đã lưu đơn thuốc (có ghi nhận lý do vượt cảnh báo).');
                    renderExamWorkspace();
                } catch (err2) {
                    Toast.error(err2?.message || 'Không thể lưu đơn thuốc.');
                }
                return;
            }
            Toast.error(err?.message || 'Không thể lưu đơn thuốc.');
        }
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!(await initStaffShell({ allowedRoles: ['doctor', 'admin'], activePage: 'doctor-exam' }))) return;

    window.addEventListener('beforeunload', (e) => {
        if (state.isDirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    const params = new URLSearchParams(window.location.search);
    let apptId = params.get('appointmentId') ? Number(params.get('appointmentId')) : null;
    const paramRecordId = params.get('recordId') ? Number(params.get('recordId')) : null;
    let patientId = params.get('patientId') ? Number(params.get('patientId')) : null;

    const root = document.getElementById('staffPageContent');
    if (root) root.innerHTML = `<div class="skeleton" style="height: 220px; width: 100%;"></div>`;

    try {
        const [qRes, medRes, svcRes, icdRes] = await Promise.all([
            api.get('/doctor/queue').catch(() => ({ data: [] })),
            api.get('/medicines?limit=200').catch(() => ({ data: [] })),
            api.get('/services').catch(() => ({ data: [] })),
            api.get('/icd10?limit=100').catch(() => ({ data: [] }))
        ]);

        state.medicinesCatalog = (Array.isArray(medRes?.data) ? medRes.data : []).map((m) => ({
            ...m,
            unit: m.baseUnitName || 'Viên',
            stock: Number(m.usableStock || 0),
            price: Number(m.salePrice || 0),
            status: m.isActive ? 'active' : 'inactive'
        }));
        state.servicesCatalog = Array.isArray(svcRes?.data) ? svcRes.data : [];
        state.icd10Catalog = Array.isArray(icdRes?.data) ? icdRes.data : [];

        const tickets = Array.isArray(qRes?.data) ? qRes.data : [];
        let recordDetail = null;
        if (!paramRecordId && !apptId && !patientId) {
            const draftsRes = await api.get('/medical-records?status=draft&limit=10').catch(() => ({ data: [] }));
            const draftList = Array.isArray(draftsRes?.data) ? draftsRes.data : [];
            const activeTickets = tickets.filter((t) => ['in_progress', 'called', 'waiting'].includes(t.status));

            const statusLabelMap = {
                in_progress: { text: 'Đang khám', cls: 'badge-primary' },
                called: { text: 'Đang gọi', cls: 'badge-warning' },
                waiting: { text: 'Đang chờ', cls: 'badge-neutral' }
            };

            if (root) {
                root.innerHTML = `
                    <div class="exam-section-card" style="margin-bottom: var(--space-4);">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-3);">
                            <div>
                                <h2 style="margin:0;font-size:var(--font-size-lg);">Chưa chọn bệnh nhân khám</h2>
                                <p class="text-muted" style="margin:4px 0 0;font-size:var(--font-size-sm);">Vui lòng chọn một bệnh nhân từ hàng đợi hoặc tiếp tục hồ sơ nháp bên dưới.</p>
                            </div>
                            <a href="queue.html" class="btn btn-primary" style="min-height:42px;display:inline-flex;align-items:center;">Mở Hàng đợi khám</a>
                        </div>

                        <h3 style="font-size:var(--font-size-base);margin:var(--space-3) 0 var(--space-2);">Bệnh nhân trong hàng đợi hôm nay (${activeTickets.length})</h3>
                        ${activeTickets.length ? `
                            <div style="display:flex;flex-direction:column;gap:8px;">
                                ${activeTickets.map((t) => {
                                    const st = statusLabelMap[t.status] || { text: t.status, cls: 'badge-neutral' };
                                    const href = t.appointmentId
                                        ? `exam.html?appointmentId=${t.appointmentId}`
                                        : `exam.html?patientId=${t.patientId}`;
                                    return `
                                        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 14px;">
                                            <div>
                                                <strong>Số #${escapeHtml(String(t.queueNumber ?? '—'))} — ${escapeHtml(t.patientName || 'Bệnh nhân')}</strong>
                                                <span class="badge ${st.cls}" style="margin-left:8px;">${escapeHtml(st.text)}</span>
                                                <div class="text-muted" style="font-size:12px;margin-top:2px;">
                                                    ${escapeHtml(t.patientCode || '')}${t.patientPhone ? ` • ${escapeHtml(t.patientPhone)}` : ''}${t.reason ? ` • ${escapeHtml(t.reason)}` : ''}
                                                </div>
                                            </div>
                                            <a href="${href}" class="btn btn-sm btn-primary">Bắt đầu / Tiếp tục khám</a>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        ` : '<p class="text-muted" style="font-size:var(--font-size-sm);margin:0;">Hiện chưa có bệnh nhân nào trong hàng đợi hôm nay.</p>'}
                    </div>

                    <div class="exam-section-card">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-2);">
                            <h3 style="margin:0;font-size:var(--font-size-base);">Hồ sơ nháp đang khám dở (${draftList.length})</h3>
                            <a href="history.html" class="btn btn-sm btn-outline">Xem toàn bộ Lịch sử khám</a>
                        </div>
                        ${draftList.length ? `
                            <div style="display:flex;flex-direction:column;gap:8px;">
                                ${draftList.map((d) => `
                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 14px;">
                                        <div>
                                            <strong>BA-${escapeHtml(String(d.id))} — ${escapeHtml(d.patientName || 'Bệnh nhân')}</strong>
                                            <span class="badge badge-warning" style="margin-left:8px;">Bản nháp</span>
                                            <div class="text-muted" style="font-size:12px;margin-top:2px;">
                                                ${escapeHtml(d.patientCode || '')}${d.patientPhone ? ` • ${escapeHtml(d.patientPhone)}` : ''} • ${escapeHtml(formatDate(d.createdAt))}${d.chiefComplaint ? ` • ${escapeHtml(d.chiefComplaint)}` : ''}
                                            </div>
                                        </div>
                                        <a href="exam.html?recordId=${d.id}" class="btn btn-sm btn-outline">Tiếp tục khám</a>
                                    </div>
                                `).join('')}
                            </div>
                        ` : '<p class="text-muted" style="font-size:var(--font-size-sm);margin:0;">Không có hồ sơ nháp nào đang dang dở.</p>'}
                    </div>
                `;
            }
            return;
        }

        if (!recordDetail) {
            if (paramRecordId) {
                const r = await api.get(`/medical-records/${paramRecordId}`);
                recordDetail = r?.data;
            } else if (apptId) {
                const existingList = await api.get(`/medical-records?appointmentId=${apptId}&limit=1`);
                const existing = Array.isArray(existingList?.data) ? existingList.data[0] : null;
                if (existing?.id) {
                    const r = await api.get(`/medical-records/${existing.id}`);
                    recordDetail = r?.data;
                } else {
                    const apptRes = await api.get(`/appointments/${apptId}`);
                    const appt = apptRes?.data;
                    if (!appt) throw new Error('Không tìm thấy lịch hẹn để mở phiên khám.');
                    const created = await api.post('/exams', {
                        patientId: appt.patientId,
                        appointmentId: appt.id,
                        chiefComplaint: appt.reason || ''
                    });
                    recordDetail = created?.data;
                }
            } else if (patientId) {
                const existingDrafts = await api.get(
                    `/medical-records?patientId=${patientId}&status=draft&limit=1`
                );
                const existingDraft = Array.isArray(existingDrafts?.data) ? existingDrafts.data[0] : null;
                if (existingDraft?.id) {
                    const r = await api.get(`/medical-records/${existingDraft.id}`);
                    recordDetail = r?.data;
                } else {
                    const created = await api.post('/exams', { patientId });
                    recordDetail = created?.data;
                }
            }
        }

        if (!recordDetail) {
            if (root) {
                root.innerHTML = `
                    <div class="admin-placeholder-card">
                        <h3>Chưa chọn ca khám</h3>
                        <p>Mở <a href="queue.html">Hàng chờ khám</a> và bấm "Gọi vào khám" để bắt đầu phiên khám.</p>
                    </div>
                `;
            }
            return;
        }

        if (!paramRecordId && recordDetail.id) {
            const nextUrl = recordDetail.appointmentId
                ? `exam.html?appointmentId=${recordDetail.appointmentId}&recordId=${recordDetail.id}`
                : `exam.html?recordId=${recordDetail.id}`;
            window.history.replaceState({}, '', nextUrl);
        }

        state.appointmentId = recordDetail.appointmentId || apptId;
        state.exam = mapBeRecordToExam(recordDetail);
        state.prescription = mapBePrescriptionToUi(recordDetail.prescription);
        state.draftRxItems = state.prescription?.medicines ? [...state.prescription.medicines] : [];
        state.rxInstructions = state.prescription?.instructions || state.rxInstructions;

        // Tải tóm tắt lâm sàng & dị ứng của bệnh nhân từ BE thật
        const sumRes = await api.get(`/doctors/patients/${recordDetail.patientId}/summary`);
        const sum = sumRes?.data || {};
        const p = sum.patient || {};
        state.patient = {
            ...p,
            id: p.id || recordDetail.patientId,
            code: p.patientCode || `BN-${recordDetail.patientId}`,
            fullName: p.fullName || recordDetail.patientName || '',
            dob: p.dateOfBirth || '',
            gender: p.gender === 'male' ? 'Nam' : (p.gender === 'female' ? 'Nữ' : (p.gender === 'other' ? 'Khác' : '—')),
            allergies: (sum.allergies || []).map((a) => ({ id: a.id, name: a.allergen, severity: a.severity || 'moderate' })),
            chronicDiseases: (sum.conditions || []).map((c) => ({ id: c.id, name: c.conditionName }))
        };

        renderExamWorkspace();
    } catch (err) {
        if (root) {
            root.innerHTML = `
                <div class="admin-placeholder-card" role="alert">
                    <h3>Không thể mở màn hình khám</h3>
                    <p>${escapeHtml(err?.message || 'Đã có lỗi xảy ra.')}</p>
                </div>
            `;
        }
    }
});
