/**
 * MediSmart - API Service Layer (ES Module)
 * Quản lý kết nối REST API tập trung với Backend Node.js / Express.js và MySQL
 * 
 * NGUYÊN TẮC:
 * 1. Toàn bộ HTTP request đều đi qua module này.
 * 2. Khi USE_MOCK = true: Giả lập RESTful API bằng dữ liệu mockData tập trung.
 * 3. Khi USE_MOCK = false: Gửi request tới Backend Express qua Fetch API kèm Bearer Token.
 * 4. Không để Frontend tự bịa số liệu rải rác ngoài module này.
 */

import mockData from './mock-data.js';
import { getStoredAuditLogs, writeAudit, writeAccessLog, maskSensitiveSnapshotForDisplay } from './utils/audit.js';
import { searchIcd10, checkPrescriptionSafety, inferMedicineClinicalMeta } from './utils/doctor-clinical.js';
import {
    REPORT_SEED_VER,
    MOCK_INVOICES_KEY,
    MOCK_INVOICES_VER_KEY,
    MOCK_MEDICINES_KEY,
    MOCK_MEDICINES_VER_KEY,
    toVnDateStr,
    addDaysVn,
    diffDaysVn,
    suggestGroupBy,
    buildReportSeedAppointments,
    buildReportSeedInvoices,
    buildReportSeedMedicines,
    aggregateVisitsReport,
    aggregateAppointmentsReport,
    aggregateRevenueReport,
    aggregateInventoryReport
} from './utils/reports.js';

// Cấu hình địa chỉ Backend tập trung
export const API_BASE_URL = "http://localhost:3000/api";

// Chế độ: true = dùng mock data nội bộ (khi chưa bật backend), false = gọi REST API thật
export const USE_MOCK = true;

/**
 * Lấy Bearer Token lưu trong LocalStorage
 */
export function getAuthToken() {
    return localStorage.getItem('medismart_token');
}

const APPOINTMENTS_STORAGE_KEY = 'medismart_mock_appointments';
const APPOINTMENTS_SEED_VER_KEY = 'medismart_mock_appointments_ver';
const APPOINTMENTS_SEED_VER = '4';
const BOOKED_SLOTS_STORAGE_KEY = 'medismart_mock_taken_slots';
const NOTIFICATIONS_STORAGE_KEY = 'medismart_mock_notifications';
const QUEUE_STORAGE_KEY = 'medismart_mock_queue';
// MOCK ONLY – xóa khi nối backend (chỉ giữ chỉnh sửa hồ sơ tạm trong phiên, xóa khi đăng xuất)
const MOCK_PATIENT_PROFILE_KEY = 'medismart_mock_patient_profile';
// MOCK ONLY – xóa khi nối backend
const MOCK_PATIENTS_KEY = 'medismart_mock_patients';
// MOCK ONLY – xóa khi nối backend (dữ liệu y tế giả lập cho phiên chạy thử)
const MOCK_EXAMS_KEY = 'medismart_mock_medical_records';
// MOCK ONLY – xóa khi nối backend (đơn thuốc giả lập dùng chung Bác sĩ - Dược sĩ - Bệnh nhân)
const MOCK_PRESCRIPTIONS_KEY = 'medismart_mock_prescriptions';
// MOCK ONLY – xóa khi nối backend (lô thuốc và lịch sử nhập/xuất kho Dược)
const MOCK_BATCHES_KEY = 'medismart_mock_batches';
const BATCHES_SEED_VER_KEY = 'medismart_mock_batches_ver';
const BATCHES_SEED_VER = '1';
const MOCK_STOCK_TX_KEY = 'medismart_mock_stock_tx';
const STOCK_TX_SEED_VER_KEY = 'medismart_mock_stock_tx_ver';
const STOCK_TX_SEED_VER = '1';

function buildSeedPharmacyBatches(medicines = []) {
    const today = toVnDateStr();
    return medicines.map((m, idx) => {
        const isIntentionalExpired = Number(m.id) === 104;
        const rawExp = m.expiryDate;
        const exp = isIntentionalExpired
            ? rawExp
            : (rawExp && rawExp >= today ? rawExp : addDaysVn(today, (idx % 4 === 0) ? 20 : (idx % 3 === 0 ? 48 : 240)));
        const importedAt = addDaysVn(today, -30 - idx * 3);
        const manufacturedAt = addDaysVn(importedAt, -60);
        const qty = Number(m.stock || 0);
        const exported = idx % 2 === 0 ? 20 : 10;
        const initialQty = qty + exported;
        const importPrice = Math.round(Number(m.price || 5000) * 0.7);
        return {
            id: 6100 + Number(m.id || idx + 1),
            batchCode: `LO-${String(m.code || m.id || idx + 1).replace(/^TH-/, '')}-A`,
            medicineId: Number(m.id),
            medicineCode: m.code || `TH-${m.id}`,
            medicineName: m.name,
            category: m.category || 'Thuốc khác',
            unit: m.unit || 'Viên',
            quantity: qty,
            initialQuantity: initialQty,
            exportedQuantity: exported,
            importPrice,
            manufacturedAt,
            expiryDate: exp,
            supplier: idx % 2 === 0 ? 'Công ty Dược Hậu Giang' : 'Công ty Dược phẩm Traphaco',
            importedAt,
            history: [
                {
                    id: 61000 + idx * 2,
                    type: 'in',
                    quantity: initialQty,
                    date: importedAt,
                    staffName: 'Lê Văn Dược Sĩ',
                    note: 'Nhập kho lô đầu kỳ'
                },
                {
                    id: 61001 + idx * 2,
                    type: 'out',
                    quantity: exported,
                    date: addDaysVn(today, -5),
                    staffName: 'Lê Văn Dược Sĩ',
                    note: 'Xuất cấp phát ngoại trú'
                }
            ]
        };
    });
}

function saveStoredPharmacyBatches(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_BATCHES_KEY, JSON.stringify(list));
    } catch (e) {}
}

function normalizeBatchRecord(b, todayStr = toVnDateStr()) {
    const qty = Number(b.quantity || 0);
    const exported = Number(b.exportedQuantity || 0);
    const initialQuantity = Number(b.initialQuantity ?? (qty + exported));
    const daysLeft = b.expiryDate ? diffDaysVn(todayStr, b.expiryDate) : 999;
    let status = 'active';
    if (b.expiryDate && b.expiryDate < todayStr) status = 'expired';
    else if (qty <= 0) status = 'out_of_stock';
    else if (daysLeft <= 30) status = 'expiring_30';
    else if (daysLeft <= 60) status = 'expiring_60';
    else if (qty <= 50) status = 'low_stock';

    return {
        ...b,
        quantity: qty,
        initialQuantity,
        exportedQuantity: exported,
        importPrice: Number(b.importPrice || 0),
        manufacturedAt: b.manufacturedAt || addDaysVn(b.importedAt || todayStr, -60),
        daysLeft,
        status,
        history: Array.isArray(b.history) ? b.history : []
    };
}

function getStoredPharmacyBatches(data) {
    const meds = getStoredReportMedicines(data);
    const seed = buildSeedPharmacyBatches(meds);
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const ver = localStorage.getItem(BATCHES_SEED_VER_KEY);
        const raw = localStorage.getItem(MOCK_BATCHES_KEY);
        if (!raw || ver !== BATCHES_SEED_VER) {
            const existing = raw ? JSON.parse(raw) : [];
            const custom = Array.isArray(existing)
                ? existing.filter(b => !seed.some(s => Number(s.id) === Number(b.id)))
                : [];
            const merged = [...custom, ...seed];
            localStorage.setItem(MOCK_BATCHES_KEY, JSON.stringify(merged));
            localStorage.setItem(BATCHES_SEED_VER_KEY, BATCHES_SEED_VER);
            return merged;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}

function buildSeedPharmacyStockTx(medicines = []) {
    const today = toVnDateStr();
    const txs = [];
    const cats = Array.from(new Set(medicines.map(m => m.category || 'Thuốc khác')));
    for (let mOffset = 5; mOffset >= 0; mOffset--) {
        const ref = addDaysVn(today, -mOffset * 30);
        const monthKey = ref.slice(0, 7);
        cats.forEach((cat, cIdx) => {
            const med = medicines.find(m => (m.category || 'Thuốc khác') === cat) || medicines[0];
            if (!med) return;
            txs.push({
                id: Number(`${6 - mOffset}${cIdx + 1}01`),
                type: 'in',
                medicineId: med.id,
                medicineName: med.name,
                category: cat,
                quantity: 120 + (5 - mOffset) * 20 + cIdx * 15,
                date: `${monthKey}-05`
            });
            txs.push({
                id: Number(`${6 - mOffset}${cIdx + 1}02`),
                type: 'out',
                medicineId: med.id,
                medicineName: med.name,
                category: cat,
                quantity: 70 + (5 - mOffset) * 15 + cIdx * 10,
                date: `${monthKey}-18`
            });
        });
    }
    return txs;
}

function getStoredPharmacyStockTx(data) {
    const meds = getStoredReportMedicines(data);
    const seed = buildSeedPharmacyStockTx(meds);
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const ver = localStorage.getItem(STOCK_TX_SEED_VER_KEY);
        const raw = localStorage.getItem(MOCK_STOCK_TX_KEY);
        if (!raw || ver !== STOCK_TX_SEED_VER) {
            const existing = raw ? JSON.parse(raw) : [];
            const custom = Array.isArray(existing)
                ? existing.filter(t => !seed.some(s => Number(s.id) === Number(t.id)))
                : [];
            const merged = [...custom, ...seed];
            localStorage.setItem(MOCK_STOCK_TX_KEY, JSON.stringify(merged));
            localStorage.setItem(STOCK_TX_SEED_VER_KEY, STOCK_TX_SEED_VER);
            return merged;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}
// MOCK ONLY – xóa khi nối backend (yêu cầu SOS giả lập dùng chung Lễ tân / Portal)
const MOCK_SOS_KEY = 'medismart_mock_sos';
const SOS_SEED_VER_KEY = 'medismart_mock_sos_ver';
const SOS_SEED_VER = '2';

const SOS_ALLOWED_TRANSITIONS = {
    new: ['contacting', 'confirmed', 'unreachable'],
    contacting: ['confirmed', 'unreachable', 'dispatched', 'completed'],
    confirmed: ['dispatched', 'completed', 'unreachable'],
    dispatched: ['completed', 'unreachable'],
    unreachable: ['contacting', 'confirmed', 'completed'],
    completed: []
};

const SOS_STATUS_LABELS = {
    new: 'Mới tiếp nhận',
    contacting: 'Đang liên hệ',
    confirmed: 'Đã xác nhận',
    dispatched: 'Đã điều phối hỗ trợ',
    completed: 'Hoàn thành',
    unreachable: 'Không liên lạc được'
};

function buildSeedSosRequests() {
    const now = Date.now();
    return [
        {
            id: 8101,
            code: 'SOS-001',
            patientName: 'Trần Văn Hùng',
            callerName: 'Trần Văn Hùng',
            phone: '0912345678',
            location: 'Phường Bến Nghé, Quận 1, TP.HCM',
            description: 'Đau tức ngực dữ dội, khó thở, vã mồ hôi',
            priority: 'critical',
            priorityLabel: 'Khẩn cấp cao',
            status: 'new',
            assignedStaffId: null,
            assignedStaffName: '',
            receivedAt: new Date(now - 6 * 60000).toISOString(),
            notes: [],
            history: [
                {
                    id: 810101,
                    fromStatus: null,
                    toStatus: 'new',
                    actionLabel: 'Tiếp nhận yêu cầu SOS mới',
                    staffId: null,
                    staffName: 'Hệ thống',
                    note: 'Khởi tạo từ cổng hỗ trợ khẩn cấp',
                    at: new Date(now - 6 * 60000).toISOString()
                }
            ]
        },
        {
            id: 8102,
            code: 'SOS-002',
            patientName: 'Nguyễn Thị Mai',
            callerName: 'Nguyễn Thị Mai',
            phone: '0987654321',
            location: 'Phường 12, Quận 3, TP.HCM',
            description: 'Sốt cao 39.8°C kèm co giật nhẹ ở trẻ 4 tuổi',
            priority: 'high',
            priorityLabel: 'Ưu tiên cao',
            status: 'contacting',
            assignedStaffId: 3,
            assignedStaffName: 'Nguyễn Thị Lễ Tân',
            receivedAt: new Date(now - 24 * 60000).toISOString(),
            notes: [
                {
                    id: 810201,
                    text: 'Đã gọi lần 1, người nhà đang bắt máy và mô tả tình trạng.',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    at: new Date(now - 20 * 60000).toISOString()
                }
            ],
            history: [
                {
                    id: 810200,
                    fromStatus: null,
                    toStatus: 'new',
                    actionLabel: 'Tiếp nhận yêu cầu SOS mới',
                    staffId: null,
                    staffName: 'Hệ thống',
                    note: '',
                    at: new Date(now - 24 * 60000).toISOString()
                },
                {
                    id: 810202,
                    fromStatus: 'new',
                    toStatus: 'contacting',
                    actionLabel: 'Chuyển trạng thái: Đang liên hệ',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Xác nhận tiếp nhận và gọi lại cho người nhà',
                    at: new Date(now - 20 * 60000).toISOString()
                }
            ]
        },
        {
            id: 8103,
            code: 'SOS-003',
            patientName: 'Lê Minh Khoa',
            callerName: 'Lê Minh Khoa',
            phone: '0903456123',
            location: 'Phường 5, Quận 10, TP.HCM',
            description: 'Té ngã chấn thương cổ chân, không tự đi lại được',
            priority: 'high',
            priorityLabel: 'Ưu tiên cao',
            status: 'confirmed',
            assignedStaffId: 3,
            assignedStaffName: 'Nguyễn Thị Lễ Tân',
            receivedAt: new Date(now - 45 * 60000).toISOString(),
            notes: [
                {
                    id: 810301,
                    text: 'Đã xác nhận địa chỉ chính xác và hướng dẫn cố định tạm thời.',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    at: new Date(now - 38 * 60000).toISOString()
                }
            ],
            history: [
                {
                    id: 810300,
                    fromStatus: null,
                    toStatus: 'new',
                    actionLabel: 'Tiếp nhận yêu cầu SOS mới',
                    staffId: null,
                    staffName: 'Hệ thống',
                    note: '',
                    at: new Date(now - 45 * 60000).toISOString()
                },
                {
                    id: 810302,
                    fromStatus: 'new',
                    toStatus: 'confirmed',
                    actionLabel: 'Chuyển trạng thái: Đã xác nhận',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Đã xác nhận thông tin liên hệ',
                    at: new Date(now - 38 * 60000).toISOString()
                }
            ]
        },
        {
            id: 8104,
            code: 'SOS-004',
            patientName: 'Phạm Hoàng Yến',
            callerName: 'Phạm Hoàng Yến',
            phone: '0938112233',
            location: '',
            description: 'Chóng mặt, tụt huyết áp sau khi đứng lâu',
            priority: 'medium',
            priorityLabel: 'Trung bình',
            status: 'completed',
            assignedStaffId: 3,
            assignedStaffName: 'Nguyễn Thị Lễ Tân',
            receivedAt: new Date(now - 120 * 60000).toISOString(),
            notes: [
                {
                    id: 810401,
                    text: 'Người nhà đã đưa bệnh nhân vào phòng khám an toàn.',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    at: new Date(now - 95 * 60000).toISOString()
                }
            ],
            history: [
                {
                    id: 810400,
                    fromStatus: null,
                    toStatus: 'new',
                    actionLabel: 'Tiếp nhận yêu cầu SOS mới',
                    staffId: null,
                    staffName: 'Hệ thống',
                    note: '',
                    at: new Date(now - 120 * 60000).toISOString()
                },
                {
                    id: 810402,
                    fromStatus: 'new',
                    toStatus: 'completed',
                    actionLabel: 'Chuyển trạng thái: Hoàn thành',
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Đã hỗ trợ tiếp nhận tại sảnh',
                    at: new Date(now - 95 * 60000).toISOString()
                }
            ]
        }
    ];
}

function normalizeSosRecord(item) {
    let status = item.status || 'new';
    if (status === 'in_progress') status = 'contacting';
    if (status === 'resolved') status = 'completed';
    return {
        id: item.id,
        code: item.code || `SOS-${item.id}`,
        patientName: item.patientName || item.callerName || 'Bệnh nhân',
        callerName: item.callerName || item.patientName || 'Bệnh nhân',
        phone: item.phone || '',
        location: item.location || '',
        description: item.description || '',
        priority: ['critical', 'high', 'medium'].includes(item.priority) ? item.priority : 'high',
        priorityLabel: item.priorityLabel || (item.priority === 'critical' ? 'Khẩn cấp cao' : item.priority === 'medium' ? 'Trung bình' : 'Ưu tiên cao'),
        status,
        assignedStaffId: item.assignedStaffId || null,
        assignedStaffName: item.assignedStaffName || '',
        receivedAt: item.receivedAt || new Date().toISOString(),
        notes: Array.isArray(item.notes) ? item.notes : [],
        history: Array.isArray(item.history) ? item.history : []
    };
}

function getStoredMockSos() {
    const seed = buildSeedSosRequests();
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const ver = localStorage.getItem(SOS_SEED_VER_KEY);
        const raw = localStorage.getItem(MOCK_SOS_KEY);
        if (!raw || ver !== SOS_SEED_VER) {
            const existing = raw ? JSON.parse(raw) : [];
            const custom = Array.isArray(existing)
                ? existing.filter(s => !seed.some(sd => Number(sd.id) === Number(s.id)))
                : [];
            const merged = [...custom, ...seed];
            localStorage.setItem(MOCK_SOS_KEY, JSON.stringify(merged));
            localStorage.setItem(SOS_SEED_VER_KEY, SOS_SEED_VER);
            return merged;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}



function saveStoredMockSos(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_SOS_KEY, JSON.stringify(list));
    } catch (e) {}
}

function getStoredMockMedicalRecords(data) {
    const seed = Array.isArray(data.medicalRecords) ? data.medicalRecords : [];
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const raw = localStorage.getItem(MOCK_EXAMS_KEY);
        if (!raw) return [...seed];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [...seed];
        const customIds = new Set(parsed.map(r => Number(r.id)));
        return [...parsed, ...seed.filter(s => !customIds.has(Number(s.id)))];
    } catch (e) {
        return [...seed];
    }
}

function saveStoredMockMedicalRecords(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_EXAMS_KEY, JSON.stringify(list));
    } catch (e) {}
}

function getStoredMockPrescriptions(data) {
    const seed = Array.isArray(data.prescriptions) ? data.prescriptions : [];
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const raw = localStorage.getItem(MOCK_PRESCRIPTIONS_KEY);
        if (!raw) return [...seed];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [...seed];
        const customIds = new Set(parsed.map(p => Number(p.id)));
        return [...parsed, ...seed.filter(s => !customIds.has(Number(s.id)))];
    } catch (e) {
        return [...seed];
    }
}

function saveStoredMockPrescriptions(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_PRESCRIPTIONS_KEY, JSON.stringify(list));
    } catch (e) {}
}
const MOCK_SPECIALTIES_KEY = 'medismart_mock_specialties'; // MOCK ONLY – xóa khi nối backend
const MOCK_DOCTORS_KEY = 'medismart_mock_doctors'; // MOCK ONLY – xóa khi nối backend
const MOCK_SERVICES_KEY = 'medismart_mock_services'; // MOCK ONLY – xóa khi nối backend
const MOCK_USERS_KEY = 'medismart_mock_users'; // MOCK ONLY – xóa khi nối backend; backend thật dùng bcrypt/argon2
const MOCK_CLINIC_SETTINGS_KEY = 'medismart_mock_clinic_settings'; // MOCK ONLY – xóa khi nối backend

const STANDARD_SLOTS = [
    { time: '08:00', period: 'morning' },
    { time: '08:30', period: 'morning' },
    { time: '09:00', period: 'morning' },
    { time: '09:30', period: 'morning' },
    { time: '10:00', period: 'morning' },
    { time: '10:30', period: 'morning' },
    { time: '11:00', period: 'morning' },
    { time: '13:30', period: 'afternoon' },
    { time: '14:00', period: 'afternoon' },
    { time: '14:30', period: 'afternoon' },
    { time: '15:00', period: 'afternoon' },
    { time: '15:30', period: 'afternoon' },
    { time: '16:00', period: 'afternoon' },
    { time: '16:30', period: 'afternoon' }
];

function getTodayVnDateStr() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

function getStoredAppointments(data) {
    const baseSeed = Array.isArray(data.appointments) ? data.appointments : [];
    const seed = buildReportSeedAppointments(baseSeed);
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const currentVer = localStorage.getItem(APPOINTMENTS_SEED_VER_KEY);
        const raw = localStorage.getItem(APPOINTMENTS_STORAGE_KEY);
        if (!raw || currentVer !== APPOINTMENTS_SEED_VER) {
            const existing = raw ? JSON.parse(raw) : [];
            const customBooked = Array.isArray(existing)
                ? existing.filter(a => String(a.code || '').startsWith('APT-') && !seed.some(s => s.code === a.code))
                : [];
            const merged = [...customBooked, ...seed];
            localStorage.setItem(APPOINTMENTS_STORAGE_KEY, JSON.stringify(merged));
            localStorage.setItem(APPOINTMENTS_SEED_VER_KEY, APPOINTMENTS_SEED_VER);
            return merged;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}



function getStoredReportInvoices(data) {
    const baseSeed = Array.isArray(data.invoices) ? data.invoices : [];
    const seed = buildReportSeedInvoices(baseSeed);
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const currentVer = localStorage.getItem(MOCK_INVOICES_VER_KEY);
        const raw = localStorage.getItem(MOCK_INVOICES_KEY);
        if (!raw || currentVer !== REPORT_SEED_VER) {
            const existing = raw ? JSON.parse(raw) : [];
            const customInv = Array.isArray(existing)
                ? existing.filter(inv => !seed.some(s => Number(s.id) === Number(inv.id)))
                : [];
            const merged = [...customInv, ...seed];
            localStorage.setItem(MOCK_INVOICES_KEY, JSON.stringify(merged));
            localStorage.setItem(MOCK_INVOICES_VER_KEY, REPORT_SEED_VER);
            return merged;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}

const RECEP_INVOICES_SEED_VER_KEY = 'medismart_mock_invoices_recep_ver';
const RECEP_INVOICES_SEED_VER = '1';

function buildReceptionSeedInvoices() {
    const today = toVnDateStr();
    const yesterday = addDaysVn(today, -1);
    return [
        {
            id: 9101,
            code: 'HD-2026-101',
            patientId: 1,
            patientCode: 'BN-001',
            patientName: 'Nguyễn Văn An',
            patientPhone: '0901234567',
            appointmentId: 2041,
            appointmentCode: 'APT-2041',
            specialtyId: 1,
            doctorId: 1,
            items: [
                { serviceId: 1, name: 'Khám Nội tổng quát', category: 'service', unitPrice: 300000, price: 300000, quantity: 1, amount: 300000 }
            ],
            total: 300000,
            paidAmount: 0,
            remainingAmount: 300000,
            status: 'unpaid',
            payments: [],
            createdById: 3,
            createdByName: 'Nguyễn Thị Lễ Tân',
            createdAt: `${today}T08:45:00+07:00`,
            paidAt: null
        },
        {
            id: 9102,
            code: 'HD-2026-102',
            patientId: 2,
            patientCode: 'BN-002',
            patientName: 'Trần Thị Mai',
            patientPhone: '0902345678',
            appointmentId: 2043,
            appointmentCode: 'APT-2043',
            specialtyId: 2,
            doctorId: 2,
            items: [
                { serviceId: 2, name: 'Khám Tim mạch chuyên sâu', category: 'service', unitPrice: 500000, price: 500000, quantity: 1, amount: 500000 },
                { serviceId: 6, name: 'Điện tâm đồ (ECG)', category: 'service', unitPrice: 150000, price: 150000, quantity: 1, amount: 150000 }
            ],
            total: 650000,
            paidAmount: 300000,
            remainingAmount: 350000,
            status: 'partially_paid',
            payments: [
                {
                    id: 91021,
                    amount: 300000,
                    method: 'cash',
                    paidAt: `${today}T09:10:00+07:00`,
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Tạm ứng đợt 1'
                }
            ],
            createdById: 3,
            createdByName: 'Nguyễn Thị Lễ Tân',
            createdAt: `${today}T09:05:00+07:00`,
            paidAt: null
        },
        {
            id: 9103,
            code: 'HD-2026-103',
            patientId: 3,
            patientCode: 'BN-003',
            patientName: 'Lê Thị Lan',
            patientPhone: '0903456789',
            appointmentId: null,
            appointmentCode: null,
            specialtyId: 3,
            doctorId: 3,
            items: [
                { serviceId: 3, name: 'Khám Nhi khoa', category: 'service', unitPrice: 400000, price: 400000, quantity: 1, amount: 400000 }
            ],
            total: 400000,
            paidAmount: 400000,
            remainingAmount: 0,
            status: 'paid',
            payments: [
                {
                    id: 91031,
                    amount: 400000,
                    method: 'transfer',
                    paidAt: `${today}T09:40:00+07:00`,
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Chuyển khoản QR Vietcombank'
                }
            ],
            createdById: 3,
            createdByName: 'Nguyễn Thị Lễ Tân',
            createdAt: `${today}T09:35:00+07:00`,
            paidAt: `${today}T09:40:00+07:00`
        },
        {
            id: 9104,
            code: 'HD-2026-104',
            patientId: 4,
            patientCode: 'BN-004',
            patientName: 'Phạm Minh Tuấn',
            patientPhone: '0904567890',
            appointmentId: null,
            appointmentCode: null,
            specialtyId: 1,
            doctorId: 1,
            items: [
                { serviceId: 1, name: 'Khám Nội tổng quát', category: 'service', unitPrice: 300000, price: 300000, quantity: 1, amount: 300000 },
                { serviceId: 7, name: 'Xét nghiệm công thức máu', category: 'service', unitPrice: 180000, price: 180000, quantity: 1, amount: 180000 },
                { serviceId: 8, name: 'Siêu âm ổ bụng tổng quát', category: 'service', unitPrice: 250000, price: 250000, quantity: 1, amount: 250000 },
                { serviceId: null, name: 'Phí vật tư tiêu hao phát sinh', category: 'extra', unitPrice: 50000, price: 50000, quantity: 2, amount: 100000 }
            ],
            total: 830000,
            paidAmount: 0,
            remainingAmount: 830000,
            status: 'unpaid',
            payments: [],
            createdById: 3,
            createdByName: 'Nguyễn Thị Lễ Tân',
            createdAt: `${yesterday}T14:20:00+07:00`,
            paidAt: null
        },
        {
            id: 9105,
            code: 'HD-2026-105',
            patientId: 2,
            patientCode: 'BN-002',
            patientName: 'Trần Thị Mai',
            patientPhone: '0902345678',
            appointmentId: null,
            appointmentCode: null,
            specialtyId: 4,
            doctorId: 4,
            items: [
                { serviceId: 4, name: 'Khám Sản phụ khoa', category: 'service', unitPrice: 500000, price: 500000, quantity: 1, amount: 500000 },
                { serviceId: 9, name: 'Siêu âm đầu dò', category: 'service', unitPrice: 350000, price: 350000, quantity: 1, amount: 350000 },
                { serviceId: null, name: 'Phí in phim & hồ sơ nhanh', category: 'extra', unitPrice: 100000, price: 100000, quantity: 1, amount: 100000 }
            ],
            total: 950000,
            paidAmount: 950000,
            remainingAmount: 0,
            status: 'paid',
            payments: [
                {
                    id: 91051,
                    amount: 400000,
                    method: 'cash',
                    paidAt: `${yesterday}T15:05:00+07:00`,
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Thanh toán đợt 1 tại quầy'
                },
                {
                    id: 91052,
                    amount: 550000,
                    method: 'transfer',
                    paidAt: `${yesterday}T16:15:00+07:00`,
                    staffId: 3,
                    staffName: 'Nguyễn Thị Lễ Tân',
                    note: 'Thanh toán phần còn lại qua chuyển khoản'
                }
            ],
            createdById: 3,
            createdByName: 'Nguyễn Thị Lễ Tân',
            createdAt: `${yesterday}T15:00:00+07:00`,
            paidAt: `${yesterday}T16:15:00+07:00`
        }
    ];
}

function getStoredInvoicesAll(data) {
    const baseList = getStoredReportInvoices(data);
    const recepSeeds = buildReceptionSeedInvoices();
    if (typeof localStorage === 'undefined') {
        const ids = new Set(baseList.map(i => Number(i.id)));
        return [...recepSeeds.filter(s => !ids.has(Number(s.id))), ...baseList];
    }
    try {
        const ver = localStorage.getItem(RECEP_INVOICES_SEED_VER_KEY);
        if (ver !== RECEP_INVOICES_SEED_VER) {
            const ids = new Set(baseList.map(i => Number(i.id)));
            const merged = [...recepSeeds.filter(s => !ids.has(Number(s.id))), ...baseList];
            localStorage.setItem(MOCK_INVOICES_KEY, JSON.stringify(merged));
            localStorage.setItem(RECEP_INVOICES_SEED_VER_KEY, RECEP_INVOICES_SEED_VER);
            return merged;
        }
        return baseList;
    } catch (e) {
        return baseList;
    }
}

function saveStoredInvoices(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_INVOICES_KEY, JSON.stringify(list));
    } catch (e) {}
}

function normalizeInvoiceRecord(inv, data) {
    const patients = getStoredMockPatients(data);
    const pMap = new Map(patients.map(p => [Number(p.id), p]));
    const pat = pMap.get(Number(inv.patientId));
    const items = Array.isArray(inv.items)
        ? inv.items.map(it => {
            const unitPrice = Number(it.unitPrice ?? it.price ?? 0);
            const quantity = Math.max(1, Number(it.quantity || 1));
            return {
                serviceId: it.serviceId ?? null,
                name: it.name || 'Dịch vụ',
                category: it.category || 'service',
                unitPrice,
                price: unitPrice,
                quantity,
                amount: Number(it.amount ?? (unitPrice * quantity))
            };
        })
        : [];
    const total = Number(inv.total ?? items.reduce((s, it) => s + it.amount, 0));

    let payments = Array.isArray(inv.payments) ? inv.payments.slice() : [];
    if (payments.length === 0 && inv.status === 'paid' && total > 0) {
        payments = [{
            id: Number(`${inv.id}1`),
            amount: total,
            method: inv.paymentMethod || 'cash',
            paidAt: inv.paidAt || inv.createdAt,
            staffId: inv.createdById || 3,
            staffName: inv.createdByName || 'Nguyễn Thị Lễ Tân',
            note: 'Thanh toán toàn bộ'
        }];
    }

    const paidAmount = inv.status === 'refunded'
        ? Math.max(0, total - Number(inv.refundAmount || 0))
        : payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const remainingAmount = inv.status === 'refunded' ? 0 : Math.max(0, total - paidAmount);

    let status = inv.status || 'unpaid';
    if (status === 'pending') status = 'unpaid';
    if (status !== 'refunded') {
        if (remainingAmount <= 0 && total > 0) status = 'paid';
        else if (paidAmount > 0 && remainingAmount > 0) status = 'partially_paid';
        else status = 'unpaid';
    }

    return {
        ...inv,
        code: inv.code || `HD-${inv.id}`,
        patientCode: inv.patientCode || pat?.code || `BN-${String(inv.patientId || 0).padStart(3, '0')}`,
        patientName: inv.patientName || pat?.fullName || `Bệnh nhân #${inv.patientId || '—'}`,
        patientPhone: inv.patientPhone || pat?.phone || '',
        appointmentCode: inv.appointmentCode || (inv.appointmentId ? `APT-${inv.appointmentId}` : null),
        items,
        total,
        paidAmount,
        remainingAmount,
        status,
        payments,
        createdByName: inv.createdByName || 'Nguyễn Thị Lễ Tân'
    };
}

function getStoredReportMedicines(data) {
    const baseSeed = Array.isArray(data.medicines) ? data.medicines : [];
    const seed = buildReportSeedMedicines(baseSeed);
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const currentVer = localStorage.getItem(MOCK_MEDICINES_VER_KEY);
        const raw = localStorage.getItem(MOCK_MEDICINES_KEY);
        if (!raw || currentVer !== REPORT_SEED_VER) {
            localStorage.setItem(MOCK_MEDICINES_KEY, JSON.stringify(seed));
            localStorage.setItem(MOCK_MEDICINES_VER_KEY, REPORT_SEED_VER);
            return [...seed];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}

const PHARMA_MED_VER_KEY = 'medismart_mock_medicines_pharma_ver';
const PHARMA_MED_VER = '1';

function inferMedicineCatalogFields(m = {}, idx = 0) {
    const nameStr = String(m.name || '');
    const strengthMatch = nameStr.match(/(\d+(?:[.,]\d+)?\s*(?:mg|g|ml|mcg|iu))/i);
    const meta = inferMedicineClinicalMeta(m);
    const activeIngredient = m.activeIngredient || m.genericName || (meta.ingredient ? meta.ingredient.charAt(0).toUpperCase() + meta.ingredient.slice(1) : nameStr.split(/\s+/)[0]);
    const strength = m.strength || (strengthMatch ? strengthMatch[1] : '500mg');
    const unit = m.unit || 'Viên';
    const dosageForm = m.dosageForm || (unit === 'Chai' || unit === 'Lọ' ? 'Dung dịch uống' : unit === 'Gói' ? 'Bột pha uống' : 'Viên nén');
    const route = m.route || (dosageForm.includes('tiêm') ? 'Tiêm tĩnh mạch' : 'Đường uống');
    return {
        ...m,
        code: m.code || `TH-${String(m.id || idx + 1).padStart(3, '0')}`,
        activeIngredient,
        strength,
        dosageForm,
        unit,
        route,
        category: m.category || 'Thuốc khác',
        stock: Number(m.stock || 0),
        minStock: Number(m.minStock || 50),
        price: Number(m.price || 0),
        status: m.status === 'inactive' ? 'inactive' : 'active',
        contraindications: m.contraindications || 'Quá mẫn với thành phần của thuốc.',
        allergyWarning: m.allergyWarning || (meta.drugClass ? `Thận trọng dị ứng nhóm ${meta.drugClass}` : ''),
        description: m.description || `${nameStr} (${dosageForm})`
    };
}

function buildExtraPharmaSeedMedicines() {
    const today = toVnDateStr();
    return [
        {
            id: 201, code: 'TH-201', name: 'Paracetamol 650mg', category: 'Giảm đau - Hạ sốt',
            activeIngredient: 'Paracetamol', strength: '650mg', dosageForm: 'Viên nén bao phim',
            unit: 'Viên', route: 'Đường uống', price: 2500, stock: 260, minStock: 100,
            expiryDate: addDaysVn(today, 220), status: 'active',
            contraindications: 'Suy gan nặng, thiếu hụt G6PD',
            allergyWarning: 'Thận trọng người dị ứng Acetaminophen/Paracetamol',
            description: 'Hàm lượng 650mg dùng cho người lớn.'
        },
        {
            id: 202, code: 'TH-202', name: 'Amoxicillin 250mg', category: 'Kháng sinh',
            activeIngredient: 'Amoxicillin', strength: '250mg', dosageForm: 'Gói bột pha hỗn dịch',
            unit: 'Gói', route: 'Đường uống', price: 4200, stock: 180, minStock: 80,
            expiryDate: addDaysVn(today, 180), status: 'active',
            contraindications: 'Tiền sử dị ứng nhóm Beta-lactam / Penicillin',
            allergyWarning: 'Cảnh báo dị ứng Penicillin, Amoxicillin',
            description: 'Dạng gói bột hàm lượng 250mg.'
        },
        {
            id: 203, code: 'TH-203', name: 'Cefuroxime 250mg', category: 'Kháng sinh',
            activeIngredient: 'Cefuroxime', strength: '250mg', dosageForm: 'Viên nén bao phim',
            unit: 'Viên', route: 'Đường uống', price: 7200, stock: 140, minStock: 60,
            expiryDate: addDaysVn(today, 150), status: 'active',
            contraindications: 'Dị ứng Cephalosporin',
            allergyWarning: 'Thận trọng dị ứng chéo nhóm Beta-lactam',
            description: 'Kháng sinh nhóm Cephalosporin thế hệ 2.'
        },
        {
            id: 204, code: 'TH-204', name: 'Chloramphenicol 250mg', category: 'Kháng sinh',
            activeIngredient: 'Chloramphenicol', strength: '250mg', dosageForm: 'Viên nang cứng',
            unit: 'Viên', route: 'Đường uống', price: 3500, stock: 30, minStock: 50,
            expiryDate: addDaysVn(today, 90), status: 'inactive',
            contraindications: 'Suy tủy xương, phụ nữ có thai và cho con bú',
            allergyWarning: 'Ngừng lưu hành tại quầy ngoại trú',
            description: 'Thuốc đã ngừng sử dụng trong danh mục kê đơn.'
        }
    ];
}

function getStoredPharmaMedicines(data) {
    const base = getStoredReportMedicines(data);
    const extras = buildExtraPharmaSeedMedicines();
    if (typeof localStorage === 'undefined') {
        const ids = new Set(base.map(m => Number(m.id)));
        return [...base, ...extras.filter(e => !ids.has(Number(e.id)))].map((m, i) => inferMedicineCatalogFields(m, i));
    }
    try {
        const ver = localStorage.getItem(PHARMA_MED_VER_KEY);
        if (ver !== PHARMA_MED_VER) {
            const ids = new Set(base.map(m => Number(m.id)));
            const merged = [...base, ...extras.filter(e => !ids.has(Number(e.id)))].map((m, i) => inferMedicineCatalogFields(m, i));
            localStorage.setItem(MOCK_MEDICINES_KEY, JSON.stringify(merged));
            localStorage.setItem(PHARMA_MED_VER_KEY, PHARMA_MED_VER);
            return merged;
        }
        return base.map((m, i) => inferMedicineCatalogFields(m, i));
    } catch (e) {
        return base.map((m, i) => inferMedicineCatalogFields(m, i));
    }
}

function saveStoredPharmaMedicines(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_MEDICINES_KEY, JSON.stringify(list));
    } catch (e) {}
}



function getStoredNotifications(data) {
    const seed = Array.isArray(data.patientNotifications) ? data.patientNotifications : [];
    if (typeof localStorage === 'undefined') return [...seed];
    try {
        const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
        if (!raw) {
            localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(seed));
            return [...seed];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...seed];
    } catch (e) {
        return [...seed];
    }
}



function saveStoredNotifications(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
}

function pushNotification(data, { type = 'appointment_update', title, message, link = 'appointments.html', patientId = 1 }) {
    const list = getStoredNotifications(data);
    list.unshift({
        id: Date.now(),
        patientId,
        type,
        title,
        message,
        time: 'Vừa xong',
        isRead: false,
        link,
        createdAt: new Date().toISOString()
    });
    saveStoredNotifications(list);
    return list;
}

function getPatientInitialsOnly(name) {
    if (!name) return 'BN';
    const parts = String(name).trim().split(/\s+/);
    return parts.map(p => `${p[0]?.toUpperCase() || ''}.`).join(' ');
}

const PRIORITY_LABELS = {
    normal: 'Thường',
    elderly: 'Người cao tuổi',
    pregnant: 'Thai phụ',
    child: 'Trẻ nhỏ'
};

const QUEUE_SEED_VER_KEY = 'medismart_mock_queue_ver';
const QUEUE_SEED_VER = '1';

function buildSeedQueueTickets() {
    const todayStr = toVnDateStr();
    const nowIso = new Date().toISOString();
    return [
        {
            id: 7001,
            ticketCode: 'A001',
            ticketNumber: 1,
            date: todayStr,
            doctorId: 1,
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            specialtyId: 1,
            specialty: 'Nội tổng quát',
            room: 'Phòng 101',
            appointmentId: 9000,
            appointmentCode: 'RPT-001',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            patientInitials: 'T. T. M.',
            priority: 'normal',
            priorityLabel: 'Thường',
            status: 'waiting',
            callCount: 0,
            orderIndex: 1,
            createdAt: nowIso,
            calledAt: null,
            updatedAt: nowIso
        },
        {
            id: 7002,
            ticketCode: 'A002',
            ticketNumber: 2,
            date: todayStr,
            doctorId: 1,
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            specialtyId: 1,
            specialty: 'Nội tổng quát',
            room: 'Phòng 101',
            appointmentId: 9005,
            appointmentCode: 'RPT-006',
            patientId: 2,
            patientName: 'Nguyễn Văn Hùng',
            patientInitials: 'N. V. H.',
            priority: 'elderly',
            priorityLabel: 'Người cao tuổi',
            status: 'waiting',
            callCount: 0,
            orderIndex: 2,
            createdAt: nowIso,
            calledAt: null,
            updatedAt: nowIso
        },
        {
            id: 7003,
            ticketCode: 'B001',
            ticketNumber: 1,
            date: todayStr,
            doctorId: 2,
            doctorName: 'TS.BS Trần Thị Lan',
            specialtyId: 2,
            specialty: 'Tim mạch',
            room: 'Phòng 102',
            appointmentId: 9001,
            appointmentCode: 'RPT-002',
            patientId: 3,
            patientName: 'Lê Thị Lan',
            patientInitials: 'L. T. L.',
            priority: 'normal',
            priorityLabel: 'Thường',
            status: 'waiting',
            callCount: 0,
            orderIndex: 1,
            createdAt: nowIso,
            calledAt: null,
            updatedAt: nowIso
        }
    ];
}

function getStoredQueueTickets() {
    if (typeof localStorage === 'undefined') return buildSeedQueueTickets();
    try {
        const ver = localStorage.getItem(QUEUE_SEED_VER_KEY);
        const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (ver !== QUEUE_SEED_VER || !Array.isArray(parsed) || parsed.length === 0) {
            const seed = buildSeedQueueTickets();
            const existing = Array.isArray(parsed) ? parsed : [];
            const existingIds = new Set(existing.map(x => Number(x.id)));
            const merged = [...existing, ...seed.filter(s => !existingIds.has(Number(s.id)))];
            localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(merged));
            localStorage.setItem(QUEUE_SEED_VER_KEY, QUEUE_SEED_VER);
            return merged;
        }
        return parsed;
    } catch (e) {
        return buildSeedQueueTickets();
    }
}

function saveStoredQueueTickets(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
}

function issueQueueTicket(data, appt, { priority = 'normal' } = {}) {
    const todayStr = toVnDateStr();
    const list = getStoredQueueTickets();
    const existing = list.find(q => Number(q.appointmentId) === Number(appt.id) && q.date === appt.date);
    if (existing) return existing;

    const specIdx = Math.max(0, (Number(appt.specialtyId) || 1) - 1);
    const prefix = String.fromCharCode(65 + (specIdx % 26));
    const sameDayPrefix = list.filter(q => q.date === (appt.date || todayStr) && String(q.ticketCode || '').startsWith(prefix));
    const nextSeq = sameDayPrefix.reduce((mx, q) => Math.max(mx, Number(q.ticketNumber || 0)), 0) + 1;
    const ticketCode = `${prefix}${String(nextSeq).padStart(3, '0')}`;
    const sameDoctorDay = list.filter(q => q.date === (appt.date || todayStr) && Number(q.doctorId) === Number(appt.doctorId));
    const maxOrder = sameDoctorDay.reduce((mx, q) => Math.max(mx, Number(q.orderIndex || 0)), 0);

    const ticket = {
        id: Date.now() + Math.floor(Math.random() * 100),
        ticketCode,
        ticketNumber: nextSeq,
        date: appt.date || todayStr,
        doctorId: Number(appt.doctorId),
        doctorName: appt.doctorName || 'Bác sĩ trực',
        specialtyId: Number(appt.specialtyId || 1),
        specialty: appt.specialty || 'Khám bệnh',
        room: appt.room || 'Phòng 101',
        appointmentId: Number(appt.id),
        appointmentCode: appt.code || '',
        patientId: Number(appt.patientId || 1),
        patientName: appt.patientName || 'Bệnh nhân',
        patientInitials: getPatientInitialsOnly(appt.patientName),
        priority: PRIORITY_LABELS[priority] ? priority : 'normal',
        priorityLabel: PRIORITY_LABELS[priority] || 'Thường',
        status: 'waiting',
        callCount: 0,
        orderIndex: maxOrder + 1,
        createdAt: new Date().toISOString(),
        calledAt: null,
        updatedAt: new Date().toISOString()
    };

    list.push(ticket);
    saveStoredQueueTickets(list);
    return ticket;
}

function saveStoredAppointments(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(APPOINTMENTS_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
        console.warn('[Mock Store] Không thể lưu lịch hẹn:', e);
    }
}

function getExtraTakenSlots() {
    if (typeof localStorage === 'undefined') return [];
    try {
        const raw = localStorage.getItem(BOOKED_SLOTS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        return [];
    }
}

function addExtraTakenSlot(doctorId, date, time) {
    if (typeof localStorage === 'undefined') return;
    try {
        const list = getExtraTakenSlots();
        const key = `${doctorId}|${date}|${time}`;
        if (!list.includes(key)) {
            list.push(key);
            localStorage.setItem(BOOKED_SLOTS_STORAGE_KEY, JSON.stringify(list));
        }
    } catch (e) {}
}

function normalizeProfileRecord(rawProfile, patientId) {
    const base = rawProfile || {
        patientId,
        code: 'BN-001',
        fullName: 'Trần Thị Mai',
        phone: '0912345678',
        email: 'mai.tran@gmail.com',
        dob: '1990-05-15',
        gender: 'Nữ',
        address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
        allergies: [],
        chronicDiseases: [],
        emergencyContact: { name: '', relationship: '', phone: '' }
    };

    const normalizeAllergies = (list = []) => list.map((item, idx) => {
        if (typeof item === 'string') {
            return {
                id: idx + 1,
                name: item,
                severity: 'moderate',
                note: '',
                source: 'do bệnh nhân khai báo',
                updatedAt: '2026-12-01T08:00:00Z'
            };
        }
        return {
            source: 'do bệnh nhân khai báo',
            updatedAt: item.updatedAt || '2026-12-01T08:00:00Z',
            ...item
        };
    });

    const normalizeConditions = (list = []) => list.map((item, idx) => {
        if (typeof item === 'string') {
            return {
                id: idx + 1,
                name: item,
                note: '',
                source: 'do bệnh nhân khai báo',
                updatedAt: '2026-12-01T08:00:00Z'
            };
        }
        return {
            source: 'do bệnh nhân khai báo',
            updatedAt: item.updatedAt || '2026-12-01T08:00:00Z',
            ...item
        };
    });

    return {
        ...base,
        allergies: normalizeAllergies(base.allergies),
        chronicDiseases: normalizeConditions(base.chronicDiseases),
        notificationSettings: {
            inAppEnabled: base.notificationSettings?.inAppEnabled !== false
        }
    };
}

// MOCK ONLY – xóa khi nối backend
function getStoredMockPatients(data) {
    const baseList = Array.isArray(data.patients) ? data.patients : [];
    const seed = baseList.map((p) => {
        const prof = Number(p.id) === 1 ? (data.patientProfiles?.[1] || {}) : {};
        return {
            id: Number(p.id),
            code: p.code || `BN-${String(p.id).padStart(3, '0')}`,
            fullName: p.fullName || p.name || '',
            name: p.name || p.fullName || '',
            phone: p.phone || '',
            email: p.email || '',
            dob: p.dob || '',
            gender: p.gender || 'Khác',
            address: p.address || '',
            bloodType: p.bloodType || prof.bloodType || '',
            insuranceId: p.insuranceId || prof.insuranceId || '',
            emergencyContact: p.emergencyContact || prof.emergencyContact || { name: '', relationship: '', phone: '' },
            allergies: Array.isArray(p.allergies)
                ? p.allergies
                : (Array.isArray(prof.allergies)
                    ? prof.allergies
                    : (Number(p.id) === 2
                        ? [{ id: 201, name: 'Dị ứng NSAID / Ibuprofen', severity: 'moderate', note: '', source: 'do bệnh nhân khai báo', updatedAt: '2026-12-01T08:00:00Z' }]
                        : [])),
            chronicDiseases: Array.isArray(p.chronicDiseases) ? p.chronicDiseases : (Array.isArray(prof.chronicDiseases) ? prof.chronicDiseases : []),
            portalUserId: p.portalUserId ?? (Number(p.id) === 1 ? 1 : null),
            status: p.status || 'active',
            inactiveReason: p.inactiveReason || '',
            createdAt: p.createdAt || '2024-01-10'
        };
    });
    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_PATIENTS_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_PATIENTS_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : seed;
    } catch (e) {
        return seed;
    }
}

function saveStoredMockPatients(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_PATIENTS_KEY, JSON.stringify(list));
    } catch (e) {}
}

function findPatientDuplicates(patients = [], { phone = '', fullName = '', dob = '', excludeId = null } = {}) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const cleanName = String(fullName || '').trim().toLowerCase();
    const cleanDob = String(dob || '').trim();
    return patients.filter((p) => {
        if (p.status === 'inactive') return false;
        if (excludeId !== null && Number(p.id) === Number(excludeId)) return false;
        const pPhone = String(p.phone || '').replace(/\D/g, '');
        const pName = String(p.fullName || p.name || '').trim().toLowerCase();
        const pDob = String(p.dob || '').trim();
        const phoneMatch = cleanPhone && pPhone && cleanPhone === pPhone;
        const identityMatch = cleanName && cleanDob && pName === cleanName && pDob === cleanDob;
        return phoneMatch || identityMatch;
    });
}

// MOCK ONLY – xóa khi nối backend
function getStoredMockPatientProfile(data, patientId) {
    const patients = getStoredMockPatients(data);
    const matchedPatient = patients.find((p) => Number(p.id) === Number(patientId) || Number(p.portalUserId) === Number(patientId));
    const seedBase = matchedPatient
        ? {
            ...(data.patientProfiles?.[matchedPatient.id] || data.patientProfiles?.[1] || {}),
            patientId: matchedPatient.id,
            code: matchedPatient.code,
            fullName: matchedPatient.fullName || matchedPatient.name,
            phone: matchedPatient.phone,
            email: matchedPatient.email,
            dob: matchedPatient.dob,
            gender: matchedPatient.gender,
            address: matchedPatient.address,
            emergencyContact: matchedPatient.emergencyContact || { name: '', relationship: '', phone: '' },
            allergies: matchedPatient.allergies || [],
            chronicDiseases: matchedPatient.chronicDiseases || []
        }
        : (data.patientProfiles?.[patientId] || data.patientProfiles?.[1]);

    const seedProfile = normalizeProfileRecord(seedBase, matchedPatient?.id || patientId);
    if (typeof sessionStorage === 'undefined') return seedProfile;
    try {
        const raw = sessionStorage.getItem(MOCK_PATIENT_PROFILE_KEY);
        if (!raw) return seedProfile;
        const parsed = JSON.parse(raw);
        if (Number(parsed.patientId) !== Number(seedProfile.patientId)) return seedProfile;
        return normalizeProfileRecord(parsed, seedProfile.patientId);
    } catch (e) {
        return seedProfile;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredMockPatientProfile(profile) {
    if (typeof sessionStorage === 'undefined') return;
    try {
        sessionStorage.setItem(MOCK_PATIENT_PROFILE_KEY, JSON.stringify(profile));
    } catch (e) {}
}

function getCurrentSessionPatientId() {
    if (typeof localStorage === 'undefined') return 1;
    try {
        const raw = localStorage.getItem('medismart_user');
        if (!raw) return 1;
        const parsed = JSON.parse(raw);
        return Number(parsed.patientId || parsed.id) || 1;
    } catch (e) {
        return 1;
    }
}

// MOCK ONLY – xóa khi nối backend
function buildDefaultSchedule(offWeekdays = [0]) {
    const offSet = new Set(Array.isArray(offWeekdays) ? offWeekdays.map(Number) : [0]);
    const weekdays = {};
    for (let d = 0; d <= 6; d += 1) {
        const works = !offSet.has(d);
        weekdays[d] = { morning: works, afternoon: works };
    }
    return {
        weekdays,
        durationMinutes: 30,
        maxPerSlot: 1
    };
}

function deriveOffWeekdaysFromSchedule(schedule) {
    const weekdays = schedule?.weekdays || {};
    const off = [];
    for (let d = 0; d <= 6; d += 1) {
        const cfg = weekdays[d] || weekdays[String(d)];
        if (!cfg || (!cfg.morning && !cfg.afternoon)) {
            off.push(d);
        }
    }
    return off;
}

// MOCK ONLY – xóa khi nối backend
function getStoredMockSpecialties(data) {
    const seed = (data.specialties || []).map((s) => ({
        ...s,
        status: s.status || 'active'
    }));
    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_SPECIALTIES_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_SPECIALTIES_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return seed;
        let migrated = false;
        const normalized = parsed.map((u) => {
            if (u && u.role === 'cashier') {
                migrated = true;
                return { ...u, role: 'receptionist', legacyRole: 'cashier' };
            }
            return u;
        });
        if (migrated) {
            localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(normalized));
        }
        return normalized;
    } catch (e) {
        return seed;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredMockSpecialties(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_SPECIALTIES_KEY, JSON.stringify(list));
    } catch (e) {}
}

// MOCK ONLY – xóa khi nối backend
function getStoredMockDoctors(data) {
    const seed = (data.doctors || []).map((doc) => ({
        ...doc,
        schedule: doc.schedule || buildDefaultSchedule(doc.offWeekdays),
        leaves: Array.isArray(doc.leaves) ? doc.leaves : []
    }));
    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_DOCTORS_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_DOCTORS_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
            ? parsed.map((doc) => ({
                ...doc,
                schedule: doc.schedule || buildDefaultSchedule(doc.offWeekdays),
                leaves: Array.isArray(doc.leaves) ? doc.leaves : []
            }))
            : seed;
    } catch (e) {
        return seed;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredMockDoctors(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_DOCTORS_KEY, JSON.stringify(list));
    } catch (e) {}
}

// MOCK ONLY – xóa khi nối backend
function getStoredMockServices(data) {
    const seed = (data.services || []).map((sv, idx) => ({
        ...sv,
        code: sv.code || `DV-${String(sv.id || idx + 1).padStart(3, '0')}`,
        status: sv.status || 'active',
        priceHistory: Array.isArray(sv.priceHistory) ? sv.priceHistory : []
    }));
    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_SERVICES_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_SERVICES_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return seed;
        let migrated = false;
        const normalized = parsed.map((u) => {
            if (u && u.role === 'cashier') {
                migrated = true;
                return { ...u, role: 'receptionist', legacyRole: 'cashier' };
            }
            return u;
        });
        if (migrated) {
            localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(normalized));
        }
        return normalized;
    } catch (e) {
        return seed;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredMockServices(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_SERVICES_KEY, JSON.stringify(list));
    } catch (e) {}
}

function generateTempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let pwd = 'MS@';
    for (let i = 0; i < 7; i += 1) {
        pwd += chars[Math.floor(Math.random() * chars.length)];
    }
    return pwd;
}

// MOCK ONLY – backend thật dùng bcrypt/argon2
function generateSalt(byteLength = 16) {
    const bytes = new Uint8Array(byteLength);
    if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < byteLength; i += 1) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// MOCK ONLY – dự phòng khi không có crypto.subtle (HTTP / môi trường cũ)
function fallbackDigestHex(input) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193);
        h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
    }
    const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
    const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return `${p1}${p2}`.repeat(4).slice(0, 64);
}

// MOCK ONLY – backend thật dùng bcrypt/argon2
async function hashPasswordWithSalt(plainPassword, salt) {
    const payload = `${salt}:${String(plainPassword)}`;
    if (globalThis.crypto?.subtle?.digest) {
        const encoded = new TextEncoder().encode(payload);
        const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }
    return fallbackDigestHex(payload);
}

function deriveTelFromDisplay(displayStr = '') {
    const raw = String(displayStr || '').replace(/[\s.\-()]/g, '');
    return raw.replace(/(?!^)\+/g, '').replace(/[^\d+]/g, '');
}

function isValidVietnamPhone(telStr = '') {
    return (
        /^1[89]00\d{4,6}$/.test(telStr) ||
        /^(0|\+84)(3|5|7|8|9)\d{8}$/.test(telStr) ||
        /^(0|\+84)2\d{8,9}$/.test(telStr)
    );
}

function buildDefaultSosSchedule() {
    const schedule = {
        0: { enabled: true, slots: [{ start: '07:30', end: '11:30' }] }
    };
    for (let d = 1; d <= 6; d += 1) {
        schedule[d] = {
            enabled: true,
            slots: [{ start: '07:00', end: '20:00' }]
        };
    }
    return schedule;
}

// MOCK ONLY – xóa khi nối backend
function getStoredClinicSettings(data) {
    const seed = {
        sosStartTime: '07:00',
        sosEndTime: '20:00',
        sosHours: 'T2–T7: 07:00–20:00 | CN: 07:30–11:30',
        sosSchedule: buildDefaultSosSchedule(),
        sosOffHoursMessage: 'Phòng khám hiện ngoài giờ trực, nếu khẩn cấp hãy gọi 115',
        openTime: '07:00',
        closeTime: '20:00',
        morningEnd: '12:00',
        afternoonStart: '13:30',
        minCancelHours: 2,
        ...(data.clinic_settings || {}),
        emergencyTel: '115'
    };
    seed.hotlineTel = deriveTelFromDisplay(seed.hotlineDisplay || seed.hotlineTel || '1900 1234');
    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_CLINIC_SETTINGS_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_CLINIC_SETTINGS_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        const merged = {
            ...seed,
            ...(parsed && typeof parsed === 'object' ? parsed : {}),
            emergencyTel: '115'
        };
        merged.hotlineTel = deriveTelFromDisplay(merged.hotlineDisplay || merged.hotlineTel || '1900 1234');
        return merged;
    } catch (e) {
        return seed;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredClinicSettings(settings) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_CLINIC_SETTINGS_KEY, JSON.stringify({
            ...settings,
            emergencyTel: '115'
        }));
    } catch (e) {}
}

function sanitizeUserPublic(u) {
    if (!u || typeof u !== 'object') return u;
    const { passwordHash, passwordSalt, ...rest } = u;
    return rest;
}

const DEFAULT_SEED_PASSWORDS = {
    admin: 'admin123',
    doctor: 'doctor123',
    receptionist: 'recep123',
    pharmacist: 'pharm123',
    cashier: 'cashier123',
    patient: 'patient123'
};

async function ensureSeededUsersWithHashes(data) {
    const list = getStoredMockUsers(data);
    let changed = false;
    for (let i = 0; i < list.length; i += 1) {
        if (!list[i].passwordHash || !list[i].passwordSalt) {
            const salt = generateSalt();
            const defaultPlain = DEFAULT_SEED_PASSWORDS[list[i].legacyRole || list[i].role] || 'staff123';
            const passwordHash = await hashPasswordWithSalt(defaultPlain, salt);
            list[i] = { ...list[i], passwordSalt: salt, passwordHash };
            changed = true;
        }
    }
    if (changed) {
        saveStoredMockUsers(list);
    }
    return list;
}

function getCurrentSessionUserId() {
    if (typeof localStorage === 'undefined') return null;
    try {
        const raw = localStorage.getItem('medismart_user');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed?.id !== undefined ? Number(parsed.id) : null;
    } catch (e) {
        return null;
    }
}

// MOCK ONLY – xóa khi nối backend (KHÔNG lưu mật khẩu vào storage)
function getStoredMockUsers(data) {
    const docs = getStoredMockDoctors(data);
    const seed = [
        { id: 99, fullName: 'Nguyễn Văn Admin', email: 'admin@medismart.vn', phone: '0901000099', role: 'admin', status: 'active', createdAt: '2024-01-01' },
        { id: 2, fullName: docs[0]?.name || 'PGS.TS Nguyễn Văn Minh', email: 'doctor@medismart.vn', phone: docs[0]?.phone || '0901234567', role: 'doctor', status: 'active', linkedDoctorId: 1, createdAt: '2024-01-05' },
        { id: 3, fullName: 'Nguyễn Thị Lễ Tân', email: 'receptionist@medismart.vn', phone: '0902000003', role: 'receptionist', status: 'active', createdAt: '2024-01-10' },
        { id: 4, fullName: 'Lê Văn Dược Sĩ', email: 'pharmacist@medismart.vn', phone: '0902000004', role: 'pharmacist', status: 'active', createdAt: '2024-01-12' },
        { id: 5, fullName: 'Phạm Thị Thu Ngân', email: 'cashier@medismart.vn', phone: '0902000005', role: 'receptionist', legacyRole: 'cashier', status: 'active', createdAt: '2024-01-15' },
        { id: 1, fullName: 'Trần Thị Mai', email: 'patient@medismart.vn', phone: '0912345678', role: 'patient', status: 'active', createdAt: '2024-01-20' },
        ...docs.slice(1).map((d, idx) => ({
            id: 101 + idx,
            fullName: d.name,
            email: d.email,
            phone: d.phone || '',
            role: 'doctor',
            status: d.status === 'inactive' ? 'locked' : 'active',
            linkedDoctorId: d.id,
            createdAt: '2024-02-01'
        })),
        { id: 201, fullName: 'Trần Minh Thư', email: 'thu.tran@medismart.vn', phone: '0909888777', role: 'receptionist', status: 'active', createdAt: '2026-12-01' }
    ];

    if (typeof localStorage === 'undefined') return seed;
    try {
        const raw = localStorage.getItem(MOCK_USERS_KEY);
        if (!raw) {
            localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(seed));
            return seed;
        }
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return seed;
        let migrated = false;
        const normalized = parsed.map((u) => {
            if (u && u.role === 'cashier') {
                migrated = true;
                return { ...u, role: 'receptionist', legacyRole: 'cashier' };
            }
            return u;
        });
        if (migrated) {
            localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(normalized));
        }
        return normalized;
    } catch (e) {
        return seed;
    }
}

// MOCK ONLY – xóa khi nối backend
function saveStoredMockUsers(list) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(list));
    } catch (e) {}
}

function findLinkedDoctorIdForUser(data, user) {
    if (!user) return null;
    if (user.linkedDoctorId) return Number(user.linkedDoctorId);
    const docs = getStoredMockDoctors(data);
    const matched = docs.find(d => Number(d.userAccountId) === Number(user.id) || (user.email && d.email && d.email.toLowerCase() === user.email.toLowerCase()));
    return matched ? Number(matched.id) : null;
}

/**
 * Hàm kiểm tra điều kiện xóa tài khoản dùng chung (chỉ xóa khi chưa từng có hoạt động nào)
 */
function checkUserDeletable(data, userId) {
    const users = getStoredMockUsers(data);
    const user = users.find(u => Number(u.id) === Number(userId));
    if (!user) return { allowed: false, reason: 'Không tìm thấy tài khoản.' };

    const sessionUserId = getCurrentSessionUserId();
    if (sessionUserId !== null && Number(userId) === sessionUserId) {
        return { allowed: false, reason: 'Không thể xóa tài khoản đang đăng nhập.' };
    }
    if (user.role === 'admin' && user.status === 'active') {
        const activeAdmins = users.filter(u => u.role === 'admin' && u.status === 'active');
        if (activeAdmins.length <= 1) {
            return { allowed: false, reason: 'Không thể xóa quản trị viên cuối cùng.' };
        }
    }

    const linkedDocId = findLinkedDoctorIdForUser(data, user);
    if (user.hasLoggedIn) {
        return { allowed: false, reason: 'Tài khoản đã từng đăng nhập; chỉ được khóa tài khoản.' };
    }

    const auditLogs = getStoredAuditLogs();
    const hasAudit = auditLogs.some(l =>
        Number(l.actor?.id) === Number(userId) ||
        (l.entity === 'user' && Number(l.entityId) === Number(userId) && !['CREATE_USER', 'UPDATE_USER'].includes(l.action))
    );
    if (hasAudit) {
        return { allowed: false, reason: 'Tài khoản đã có nhật ký hoạt động; chỉ được khóa tài khoản.' };
    }

    const appts = getStoredAppointments(data);
    const hasAppt = appts.some(a =>
        Number(a.patientId) === Number(userId) ||
        (linkedDocId && Number(a.doctorId) === linkedDocId)
    );
    if (hasAppt) {
        return { allowed: false, reason: 'Tài khoản đã phát sinh lịch hẹn; chỉ được khóa tài khoản.' };
    }

    const records = data.medicalRecords || [];
    const hasRecord = records.some(r =>
        Number(r.patientId) === Number(userId) ||
        (linkedDocId && Number(r.doctorId) === linkedDocId)
    );
    if (hasRecord) {
        return { allowed: false, reason: 'Tài khoản đã phát sinh hồ sơ khám; chỉ được khóa tài khoản.' };
    }

    return { allowed: true, reason: '' };
}

function generateSlotsFromSchedule(schedule, weekday) {
    const duration = Math.min(90, Math.max(10, Number(schedule?.durationMinutes) || 30));
    const dayCfg = schedule?.weekdays?.[weekday] || schedule?.weekdays?.[String(weekday)] || { morning: true, afternoon: true };
    const slots = [];

    const pushRange = (startMin, endMin, period) => {
        for (let m = startMin; m + duration <= endMin; m += duration) {
            const hh = String(Math.floor(m / 60)).padStart(2, '0');
            const mm = String(m % 60).padStart(2, '0');
            slots.push({ time: `${hh}:${mm}`, period });
        }
    };

    if (dayCfg.morning) pushRange(8 * 60, 11 * 60 + 30, 'morning');
    if (dayCfg.afternoon) pushRange(13 * 60 + 30, 17 * 60, 'afternoon');
    return slots;
}

function resolveDoctorEffectiveStatus(doc, todayStr = getTodayVnDateStr()) {
    if (!doc) return 'inactive';
    if (doc.status === 'inactive') return 'inactive';
    const todayLeave = (doc.leaves || []).find(l => l.startDate <= todayStr && todayStr <= l.endDate);
    if (todayLeave) return 'on_leave';
    return doc.status || 'active';
}

function enrichAppointmentHistoryLabels(data, appt) {
    const docs = getStoredMockDoctors(data);
    const specs = getStoredMockSpecialties(data);
    const svcs = getStoredMockServices(data);
    const users = getStoredMockUsers(data);

    const doc = docs.find(d => Number(d.id) === Number(appt.doctorId));
    const spec = specs.find(s => Number(s.id) === Number(appt.specialtyId || doc?.specialtyId));
    const svc = svcs.find(sv => Number(sv.id) === Number(appt.serviceId || doc?.serviceId || spec?.serviceId));
    const docUser = users.find(u =>
        (doc?.userAccountId && Number(u.id) === Number(doc.userAccountId)) ||
        Number(u.linkedDoctorId) === Number(appt.doctorId) ||
        (doc?.email && u.email && u.email.toLowerCase() === doc.email.toLowerCase())
    );
    const patientUser = users.find(u => Number(u.id) === Number(appt.patientId));

    const baseDocName = doc?.name || appt.doctorName || 'Bác sĩ';
    const baseSpecName = spec?.name || appt.specialty || 'Chuyên khoa';
    const baseSvcName = svc?.name || appt.serviceName || 'Dịch vụ khám';
    const basePatientName = patientUser?.fullName || appt.patientName || 'Bệnh nhân';

    const docLocked = docUser?.status === 'locked';
    const docInactive = doc?.status === 'inactive';
    const specInactive = spec?.status === 'inactive';
    const svcInactive = svc?.status === 'inactive';
    const patientLocked = patientUser?.status === 'locked';

    let finalDocName = baseDocName;
    if (docLocked && !finalDocName.includes('(đã khóa)')) finalDocName = `${finalDocName} (đã khóa)`;
    else if (docInactive && !finalDocName.includes('(đã ngừng)')) finalDocName = `${finalDocName} (đã ngừng)`;

    return {
        ...appt,
        patientName: patientLocked && !basePatientName.includes('(đã khóa)') ? `${basePatientName} (đã khóa)` : basePatientName,
        doctorName: finalDocName,
        specialty: specInactive && !baseSpecName.includes('(đã ngừng)') ? `${baseSpecName} (đã ngừng)` : baseSpecName,
        serviceName: svcInactive && !baseSvcName.includes('(đã ngừng)') ? `${baseSvcName} (đã ngừng)` : baseSvcName,
        doctorInactive: docInactive,
        specialtyInactive: specInactive,
        serviceInactive: svcInactive
    };
}

function buildRecordDetail(data, rec) {
    const services = getStoredMockServices(data);
    const medicines = getStoredReportMedicines(data);
    const prescriptions = getStoredMockPrescriptions(data);
    const docs = getStoredMockDoctors(data);
    const specs = getStoredMockSpecialties(data);
    const users = getStoredMockUsers(data);

    const doc = docs.find(d => Number(d.id) === Number(rec.doctorId));
    const spec = specs.find(s => Number(s.id) === Number(rec.specialtyId || doc?.specialtyId));
    const docUser = users.find(u =>
        (doc?.userAccountId && Number(u.id) === Number(doc.userAccountId)) ||
        Number(u.linkedDoctorId) === Number(rec.doctorId) ||
        (doc?.email && u.email && u.email.toLowerCase() === doc.email.toLowerCase())
    );
    const baseDocName = doc?.name || rec.doctorName || 'Bác sĩ';
    const baseSpecName = spec?.name || rec.specialty || 'Chuyên khoa';

    let doctorName = baseDocName;
    if (docUser?.status === 'locked' && !doctorName.includes('(đã khóa)')) doctorName = `${doctorName} (đã khóa)`;
    else if (doc?.status === 'inactive' && !doctorName.includes('(đã ngừng)')) doctorName = `${doctorName} (đã ngừng)`;

    const specialty = spec?.status === 'inactive' && baseSpecName && !baseSpecName.includes('(đã ngừng)')
        ? `${baseSpecName} (đã ngừng)`
        : baseSpecName;

    const serviceObj = services.find(s => Number(s.id) === Number(rec.serviceId)) || services[0] || {
        name: 'Khám bệnh',
        price: 300000
    };
    const serviceLabel = serviceObj.status === 'inactive' && !String(serviceObj.name).includes('(đã ngừng)')
        ? `${serviceObj.name} (đã ngừng)`
        : serviceObj.name;
    // Giữ giá lịch sử tại thời điểm tạo hóa đơn/hồ sơ, không tra lại giá hiện hành nếu đã lưu
    const historicalServicePrice = rec.invoice?.items?.[0]?.unitPrice ?? rec.servicePrice ?? serviceObj.price;

    const prescription = rec.hasPrescription && rec.prescriptionId
        ? prescriptions.find(p => Number(p.id) === Number(rec.prescriptionId)) || null
        : null;

    const invoiceItems = [
        {
            name: `${serviceLabel} (${specialty})`,
            quantity: 1,
            unit: 'Lượt',
            unitPrice: historicalServicePrice,
            amount: historicalServicePrice
        }
    ];

    if (prescription && Array.isArray(prescription.medicines)) {
        prescription.medicines.forEach(item => {
            const medInfo = medicines.find(m => Number(m.id) === Number(item.id));
            const unitPrice = item.unitPrice ?? (medInfo ? medInfo.price : 2000);
            const qty = Number(item.quantity) || 1;
            invoiceItems.push({
                name: `${item.name} ${item.strength || ''}`.trim(),
                quantity: qty,
                unit: item.unit || 'Viên',
                unitPrice,
                amount: unitPrice * qty
            });
        });
    }

    const total = invoiceItems.reduce((sum, i) => sum + i.amount, 0);

    return {
        ...rec,
        doctorName,
        specialty,
        prescription,
        invoice: {
            code: rec.invoice?.code || `HD-${rec.appointmentId}`,
            status: rec.invoice?.status || 'paid',
            paymentMethod: rec.invoice?.paymentMethod || null,
            items: invoiceItems,
            total
        }
    };
}

function getServicePrice(data, serviceId) {
    const services = getStoredMockServices(data);
    const found = services.find(s => Number(s.id) === Number(serviceId));
    return found ? Number(found.price) : 300000;
}

/**
 * Thực hiện HTTP request tổng quát
 * @param {string} endpoint - Ví dụ '/dashboard/overview', '/patients'
 * @param {Object} options - Các options chuẩn của Fetch API
 */
export async function request(endpoint, options = {}) {
    if (USE_MOCK) {
        return mockRequest(endpoint, options);
    }

    const url = `${API_BASE_URL}${endpoint}`;
    const token = getAuthToken();

    const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...options.headers,
    };

    const config = {
        ...options,
        headers,
    };

    if (config.body && typeof config.body === 'object') {
        config.body = JSON.stringify(config.body);
    }

    try {
        const response = await fetch(url, config);

        if (response.status === 401) {
            console.warn('[API] Phiên đăng nhập hết hạn hoặc không hợp lệ.');
            localStorage.removeItem('medismart_token');
            localStorage.removeItem('medismart_user');
            const isInsidePages = window.location.pathname.includes('/pages/');
            if (!window.location.pathname.endsWith('/login.html')) {
                window.location.href = isInsidePages ? '../auth/login.html' : 'pages/auth/login.html';
            }
            const errBody = await response.json().catch(() => ({}));
            throw new Error(errBody.message || 'Phiên đăng nhập không hợp lệ');
        }

        if (response.status === 403) {
            console.error('[API] Không có quyền thực hiện thao tác này (Kiểm tra bởi Backend).');
            throw new Error('Forbidden: Quyền truy cập bị từ chối');
        }

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            const err = new Error(errBody.message || `HTTP error ${response.status}`);
            err.statusCode = response.status;
            if (errBody.field) err.field = errBody.field;
            throw err;
        }

        if (response.status === 204) {
            return { success: true };
        }

        return await response.json();
    } catch (err) {
        console.error(`[API Error] ${endpoint}:`, err);
        throw err;
    }
}

/**
 * Giả lập mạng và route dữ liệu Mock Data tập trung
 */
async function mockRequest(endpoint, options = {}) {
    // Giả lập độ trễ mạng thực tế 300 - 600ms
    const latency = 300 + Math.floor(Math.random() * 301);
    await new Promise(r => setTimeout(r, latency));

    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(endpoint, 'http://localhost');
    const path = url.pathname;
    const query = Object.fromEntries(url.searchParams.entries());

    console.log(`[Mock API ${method}] ${path}`, query);

    const data = mockData || {};

    // Kiểm tra vô hiệu phiên nếu tài khoản hiện tại bị khóa, đổi vai trò, hoặc chưa đổi mật khẩu tạm
    const publicPaths = ['/auth/login', '/auth/register', '/auth/forgot-password', '/clinic-settings', '/queue/display'];
    const allowedWhileMustChange = [...publicPaths, '/auth/password', '/auth/logout'];
    if (!publicPaths.includes(path) && typeof localStorage !== 'undefined') {
        try {
            const rawToken = localStorage.getItem('medismart_token');
            const rawSessionUser = localStorage.getItem('medismart_user');
            if (rawToken && rawSessionUser) {
                const sessionUser = JSON.parse(rawSessionUser);
                if (sessionUser?.id !== undefined && sessionUser?.id !== null) {
                    const currentUsers = await ensureSeededUsersWithHashes(data);
                    const matchedUser = currentUsers.find(u => Number(u.id) === Number(sessionUser.id));
                    if (matchedUser && (matchedUser.status === 'locked' || (sessionUser.role && matchedUser.role !== sessionUser.role))) {
                        localStorage.removeItem('medismart_token');
                        localStorage.removeItem('medismart_user');
                        sessionStorage?.removeItem?.('medismart_mock_patient_profile');
                        if (typeof window !== 'undefined' && window.location && !String(window.location.pathname || '').includes('/auth/login.html')) {
                            window.location.href = '../auth/login.html';
                        }
                        throw Object.assign(
                            new Error(matchedUser.status === 'locked'
                                ? 'Tài khoản đã bị khóa, liên hệ quản trị'
                                : 'Vai trò tài khoản đã thay đổi. Vui lòng đăng nhập lại.'),
                            { statusCode: 401, sessionInvalidated: true }
                        );
                    }
                    // MOCK ONLY – backend thật phải chặn ép đổi mật khẩu ở server middleware
                    if ((matchedUser?.mustChangePassword || sessionUser.mustChangePassword) && !allowedWhileMustChange.includes(path)) {
                        if (typeof window !== 'undefined' && window.location && !String(window.location.pathname || '').includes('/auth/login.html')) {
                            window.location.href = '../auth/login.html?mustChangePassword=1';
                        }
                        throw Object.assign(
                            new Error('Vui lòng đổi mật khẩu tạm trước khi sử dụng hệ thống.'),
                            { statusCode: 403, mustChangePassword: true }
                        );
                    }
                }
            }
        } catch (err) {
            if (err?.sessionInvalidated || err?.mustChangePassword) throw err;
        }
    }

    // 1. Auth Endpoints (Đồng bộ hợp đồng với Backend /api/auth)
    if (path === '/auth/login' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const account = (body.username || body.email || '').trim().toLowerCase();
        const passwordInput = String(body.password || '');

        const usersList = await ensureSeededUsersWithHashes(data);
        const matchedIdx = usersList.findIndex(u =>
            String(u.email || '').toLowerCase() === account ||
            String(u.phone || '') === account ||
            String(u.email || '').toLowerCase().split('@')[0] === account
        );

        if (matchedIdx !== -1) {
            const u = usersList[matchedIdx];
            if (u.status === 'locked') {
                writeAccessLog({
                    actor: { id: u.id, name: u.fullName, role: u.role },
                    action: 'LOGIN_LOCKED_ATTEMPT',
                    entity: 'auth',
                    entityId: u.id,
                    after: { blocked: true },
                    reason: 'Tài khoản bị khóa cố đăng nhập'
                });
                throw Object.assign(new Error('Tài khoản đã bị khóa, liên hệ quản trị'), { statusCode: 403 });
            }
            const inputHash = await hashPasswordWithSalt(passwordInput, u.passwordSalt);
            if (inputHash !== u.passwordHash) {
                writeAccessLog({
                    actor: { id: u.id, name: u.fullName, role: u.role },
                    action: 'LOGIN_FAILED',
                    entity: 'auth',
                    entityId: u.id,
                    after: { reasonCode: 'wrong_password' },
                    reason: 'Sai mật khẩu'
                });
                throw Object.assign(new Error('Tài khoản hoặc mật khẩu không chính xác.'), { statusCode: 401 });
            }
            usersList[matchedIdx] = { ...u, hasLoggedIn: true };
            saveStoredMockUsers(usersList);

            writeAccessLog({
                actor: { id: u.id, name: u.fullName, role: u.role },
                action: 'LOGIN_SUCCESS',
                entity: 'auth',
                entityId: u.id,
                after: { channel: 'web' },
                reason: 'Đăng nhập thành công'
            });

            return {
                success: true,
                message: 'Đăng nhập thành công',
                data: {
                    token: 'mock-jwt-token-' + Date.now(),
                    user: {
                        id: u.id,
                        patientId: u.linkedPatientId || (u.role === 'patient' ? u.id : undefined),
                        username: String(u.email || '').split('@')[0] || `user${u.id}`,
                        email: u.email,
                        full_name: u.fullName,
                        name: u.fullName,
                        role: u.role === 'cashier' ? 'receptionist' : u.role,
                        mustChangePassword: Boolean(u.mustChangePassword),
                        avatar: null
                    }
                }
            };
        }

        let role = 'patient';
        let full_name = 'Bệnh nhân MediSmart';
        let username = body.username ? body.username.trim() : account.split('@')[0] || 'patient01';
        let email = account.includes('@') ? account : `${username}@medismart.vn`;

        if (account.includes('admin')) {
            role = 'admin';
            full_name = 'Nguyễn Văn Admin';
            username = 'admin';
            email = 'admin@medismart.vn';
        } else if (account.includes('doctor') || account === '0901234567') {
            role = 'doctor';
            full_name = 'PGS.TS Nguyễn Văn Minh';
            username = 'doctor01';
            email = 'doctor@medismart.vn';
        } else if (account.includes('receptionist') || account === '0902345678') {
            role = 'receptionist';
            full_name = 'Lê Thị Hoa';
            username = 'receptionist01';
            email = 'receptionist@medismart.vn';
        } else if (account.includes('patient') || account === '0903456789') {
            role = 'patient';
            full_name = 'Trần Thị Mai';
            username = 'patient01';
            email = 'patient@medismart.vn';
        } else if (account.includes('pharmacist')) {
            role = 'pharmacist';
            full_name = 'Phạm Văn Dược';
            username = 'pharmacist01';
            email = 'pharmacist@medismart.vn';
        } else if (account.includes('cashier')) {
            role = 'receptionist';
            full_name = 'Phạm Thị Thu Ngân';
            username = 'cashier01';
            email = 'cashier@medismart.vn';
        }

        return {
            success: true,
            message: 'Đăng nhập thành công',
            data: {
                token: 'mock-jwt-token-' + Date.now(),
                user: {
                    id: 1,
                    username,
                    email,
                    full_name,
                    name: full_name,
                    role,
                    avatar: null
                }
            }
        };
    }

    if (path === '/auth/register' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});

        if (!body.username || !body.full_name || !body.date_of_birth || !body.gender || !body.password) {
            throw new Error('Vui lòng điền đầy đủ các trường bắt buộc để đăng ký tài khoản bệnh nhân.');
        }

        const usersList = await ensureSeededUsersWithHashes(data);
        const patientsList = getStoredMockPatients(data);
        const cleanPhone = String(body.phone || '').replace(/\D/g, '');
        const matchedIdx = cleanPhone
            ? patientsList.findIndex((p) => p.status !== 'inactive' && String(p.phone || '').replace(/\D/g, '') === cleanPhone)
            : -1;

        const nextUid = usersList.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
        const salt = generateSalt();
        const passwordHash = await hashPasswordWithSalt(String(body.password), salt);

        let linkedPatient;
        if (matchedIdx !== -1) {
            linkedPatient = { ...patientsList[matchedIdx], portalUserId: nextUid };
            patientsList[matchedIdx] = linkedPatient;
            saveStoredMockPatients(patientsList);
        } else {
            const nextPid = patientsList.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0) + 1;
            linkedPatient = {
                id: nextPid,
                code: `BN-${String(nextPid).padStart(3, '0')}`,
                fullName: body.full_name.trim(),
                name: body.full_name.trim(),
                phone: body.phone || '',
                email: body.email || '',
                dob: body.date_of_birth,
                gender: body.gender,
                address: body.address || '',
                emergencyContact: { name: '', relationship: '', phone: '' },
                allergies: [],
                chronicDiseases: [],
                portalUserId: nextUid,
                status: 'active',
                createdAt: toVnDateStr()
            };
            patientsList.unshift(linkedPatient);
            saveStoredMockPatients(patientsList);
        }

        usersList.push({
            id: nextUid,
            fullName: body.full_name.trim(),
            email: body.email || `${body.username.trim()}@medismart.vn`,
            phone: body.phone || '',
            role: 'patient',
            linkedPatientId: linkedPatient.id,
            status: 'active',
            passwordSalt: salt,
            passwordHash,
            mustChangePassword: false,
            createdAt: toVnDateStr()
        });
        saveStoredMockUsers(usersList);

        return {
            success: true,
            message: 'Đăng ký tài khoản bệnh nhân thành công',
            data: {
                userId: nextUid,
                patientId: linkedPatient.id,
                username: body.username.trim(),
                email: body.email || null,
                phone: body.phone || null,
                full_name: body.full_name.trim(),
                patientCode: linkedPatient.code
            }
        };
    }

    if (path === '/auth/me' && method === 'GET') {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('medismart_user') : null;
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed) {
            throw new Error('Người dùng không tồn tại');
        }
        return {
            success: true,
            data: parsed
        };
    }

    if (path === '/auth/change-password' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        if (!body.oldPassword || !body.newPassword || body.newPassword !== body.confirmPassword) {
            throw new Error('Thông tin đổi mật khẩu không hợp lệ');
        }
        return {
            success: true,
            message: 'Đổi mật khẩu thành công'
        };
    }

    if (path === '/auth/forgot-password' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        if (!body.email || !body.email.includes('@')) {
            throw new Error('Vui lòng nhập email hợp lệ');
        }
        return {
            success: true,
            message: 'Đã gửi mã OTP đến email của bạn'
        };
    }

    if (path === '/auth/verify-otp' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const otp = String(body.otp || '').trim();
        if (!body.email || !/^\d{6}$/.test(otp)) {
            throw new Error('Mã OTP phải gồm 6 chữ số hợp lệ.');
        }
        return {
            success: true,
            message: 'Mã OTP hợp lệ'
        };
    }

    if (path === '/auth/reset-password' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const otp = String(body.otp || '').trim();
        if (!body.email || !/^\d{6}$/.test(otp)) {
            throw new Error('Không tìm thấy mã OTP hợp lệ hoặc mã đã hết hạn.');
        }
        if (!body.newPassword || body.newPassword !== body.confirmPassword) {
            throw new Error('Mật khẩu mới và xác nhận mật khẩu không khớp.');
        }
        return {
            success: true,
            message: 'Đặt lại mật khẩu thành công'
        };
    }

    // 2. Dashboard Endpoints (Được thiết kế rõ ràng theo yêu cầu)
    if (path === '/dashboard/overview' && method === 'GET') {
        const adminDb = data.adminDashboard || {};
        const allAppts = getStoredAppointments(data);
        const allInvoices = getStoredReportInvoices(data);
        const todayStr = toVnDateStr();
        const todayApptsReport = aggregateAppointmentsReport({
            appointments: allAppts,
            from: todayStr,
            to: todayStr
        });
        const todayVisitsReport = aggregateVisitsReport({
            appointments: allAppts,
            specialties: getStoredMockSpecialties(data),
            doctors: getStoredMockDoctors(data),
            from: todayStr,
            to: todayStr,
            groupBy: 'day'
        });
        const todayRevReport = aggregateRevenueReport({
            invoices: allInvoices,
            specialties: getStoredMockSpecialties(data),
            from: todayStr,
            to: todayStr,
            groupBy: 'day'
        });

        return {
            success: true,
            data: {
                totalPatients: {
                    value: adminDb.totalPatients || 1247,
                    growthRate: 12,
                    compareLabel: 'so với tháng trước'
                },
                todayAppointments: {
                    value: todayApptsReport.total,
                    pendingCount: todayApptsReport.byStatus.find(s => s.status === 'pending')?.count || 0,
                    compareLabel: 'lịch hẹn trong ngày'
                },
                completedVisits: {
                    value: todayVisitsReport.totalVisits,
                    growthRate: 8,
                    compareLabel: 'so với hôm qua'
                },
                todayRevenue: {
                    value: todayRevReport.totalRevenue,
                    monthRevenue: adminDb.revenue || 45600000,
                    growthRate: 15,
                    compareLabel: 'so với tháng trước'
                }
            }
        };
    }

    if (path === '/dashboard/revenue' && method === 'GET') {
        const period = query.period || '6m';
        const monthlyData = [
            { label: 'Tháng 6', value: 38.0 },
            { label: 'Tháng 7', value: 42.0 },
            { label: 'Tháng 8', value: 39.5 },
            { label: 'Tháng 9', value: 45.6 },
            { label: 'Tháng 10', value: 41.0 },
            { label: 'Tháng 11', value: 43.2 }
        ];

        return {
            success: true,
            data: {
                period,
                unit: 'triệu VNĐ',
                labels: monthlyData.map(d => d.label),
                values: monthlyData.map(d => d.value)
            }
        };
    }

    if (path === '/dashboard/visits' && method === 'GET') {
        const weeklyData = [
            { day: 'Thứ 2', visits: 22 },
            { day: 'Thứ 3', visits: 25 },
            { day: 'Thứ 4', visits: 28 },
            { day: 'Thứ 5', visits: 18 },
            { day: 'Thứ 6', visits: 30 },
            { day: 'Thứ 7', visits: 24 },
            { day: 'Chủ nhật', visits: 16 }
        ];

        return {
            success: true,
            data: {
                labels: weeklyData.map(d => d.day),
                values: weeklyData.map(d => d.visits)
            }
        };
    }

    if (path === '/dashboard/appointments' && method === 'GET') {
        let appts = [...(data.appointments || [])];
        if (query.status && query.status !== 'all') {
            appts = appts.filter(a => a.status === query.status);
        }
        if (query.q) {
            const q = query.q.toLowerCase().trim();
            appts = appts.filter(a =>
                (a.patientName && a.patientName.toLowerCase().includes(q)) ||
                (a.code && a.code.toLowerCase().includes(q)) ||
                (a.doctorName && a.doctorName.toLowerCase().includes(q))
            );
        }
        const limit = parseInt(query.limit, 10) || 10;
        return {
            success: true,
            data: appts.slice(0, limit),
            total: appts.length
        };
    }

    if (path === '/dashboard/activities' && method === 'GET') {
        return {
            success: true,
            data: data.recentActivities || []
        };
    }

    if (path === '/dashboard/alerts' && method === 'GET') {
        return {
            success: true,
            data: [
                {
                    id: 1,
                    type: 'danger',
                    icon: 'alert-triangle',
                    title: 'Thuốc Paracetamol 500mg',
                    desc: 'Lô TH-2401 sắp hết hạn (còn 12 ngày) - Tồn kho: 250 viên',
                    time: 'Hạn dùng: 28/11/2024'
                },
                {
                    id: 2,
                    type: 'warning',
                    icon: 'package',
                    title: 'Amoxicillin 500mg dưới mức tồn',
                    desc: 'Chỉ còn 35 hộp trong kho (Mức tối thiểu: 100 hộp)',
                    time: 'Cần nhập thêm hàng'
                },
                {
                    id: 3,
                    type: 'info',
                    icon: 'calendar-clock',
                    title: 'Lịch hẹn mới chờ xác nhận',
                    desc: 'Bệnh nhân đặt khám trực tuyến cần liên hệ xác nhận',
                    time: '15 phút trước'
                }
            ]
        };
    }

    // 3. Patient Portal Endpoints
    if (path === '/patient/overview' && method === 'GET') {
        let currentUserId = 1;
        let currentUserName = 'Trần Thị Mai';
        try {
            const rawUser = typeof localStorage !== 'undefined' ? localStorage.getItem('medismart_user') : null;
            if (rawUser) {
                const u = JSON.parse(rawUser);
                if (u.id) currentUserId = u.id;
                if (u.name) currentUserName = u.name;
            }
        } catch (e) {}

        const profile = (data.patientProfiles && data.patientProfiles[currentUserId]) || {
            patientId: currentUserId,
            code: 'BN-001',
            fullName: currentUserName,
            phone: '0912345678',
            email: 'mai.tran@gmail.com',
            dob: '1990-05-15',
            gender: 'Nữ',
            bloodType: 'A+',
            height: '162 cm',
            weight: '54 kg',
            bmi: '20.6',
            bmiCategory: 'Bình thường',
            bloodPressure: '125/82 mmHg',
            heartRate: '76 bpm',
            insuranceId: 'HS4010012345678',
            insuranceExpiry: '31/12/2025',
            address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
            allergies: ['Dị ứng kháng sinh nhóm Penicillin', 'Dị ứng phấn hoa nhẹ'],
            chronicDiseases: ['Tiền tăng huyết áp giai đoạn 1', 'Rối loạn lipid máu nhẹ'],
            emergencyContact: {
                name: 'Nguyễn Văn Nam',
                relationship: 'Chồng',
                phone: '0988776655',
                address: '123 Nguyễn Huệ, Quận 1, TP.HCM'
            }
        };

        const allAppts = data.appointments || [];
        const myAppts = allAppts.filter(a => a.patientId === currentUserId || (a.patientName && a.patientName.toLowerCase() === currentUserName.toLowerCase()));

        // Lịch khám sắp tới (confirmed hoặc pending)
        const upcomingAppts = myAppts.filter(a => ['confirmed', 'pending', 'checked-in', 'in-progress'].includes(a.status))
            .sort((a, b) => (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time));
        const nextAppointment = upcomingAppts.length > 0 ? upcomingAppts[0] : null;

        // Lịch sử khám gần nhất
        const completedAppts = myAppts.filter(a => a.status === 'completed');
        const myRecords = (data.medicalRecords || []).filter(r => r.patientId === currentUserId || r.patientName === currentUserName);
        const latestRecord = myRecords.length > 0 ? myRecords[0] : null;

        // Đơn thuốc đang sử dụng
        const myPrescriptions = (data.prescriptions || []).filter(p => p.patientId === currentUserId || p.patientName === currentUserName);
        const activePrescription = myPrescriptions.find(p => p.status === 'active') || null;

        // Thông báo chưa đọc
        const myNotifications = (data.patientNotifications || []).filter(n => !n.patientId || n.patientId === currentUserId);
        const unreadNotifs = myNotifications.filter(n => !n.isRead);

        return {
            success: true,
            data: {
                profile,
                nextAppointment,
                recentRecord: latestRecord,
                activePrescription,
                stats: {
                    upcomingCount: upcomingAppts.length,
                    completedCount: completedAppts.length || myRecords.length,
                    activePrescriptionsCount: myPrescriptions.filter(p => p.status === 'active').length,
                    unreadNotificationsCount: unreadNotifs.length
                },
                notifications: myNotifications.slice(0, 5),
                healthTips: (data.healthTips || []).slice(0, 3),
                emergency: {
                    clinicHotline: '1900 1234',
                    clinicEmergencyDirect: '028 3822 9999',
                    nationalAmbulance: '115',
                    relative: profile.emergencyContact
                }
            }
        };
    }

    if (path === '/patient/notifications' && method === 'GET') {
        const notifs = data.patientNotifications || [];
        return { success: true, data: notifs };
    }

    if (path === '/patient/notifications/read-all' && method === 'POST') {
        if (data.patientNotifications) {
            data.patientNotifications.forEach(n => { n.isRead = true; });
        }
        return { success: true, message: 'Đã đánh dấu tất cả thông báo là đã đọc' };
    }

    if (path.startsWith('/patient/appointments/') && path.endsWith('/cancel') && method === 'POST') {
        const parts = path.split('/');
        const apptId = parseInt(parts[3], 10);
        const appt = (data.appointments || []).find(a => a.id === apptId);
        if (appt) {
            appt.status = 'cancelled';
            appt.cancelledAt = new Date().toISOString();
        }
        return { success: true, message: 'Đã hủy lịch hẹn thành công' };
    }

    if (path === '/clinic-settings' && method === 'GET') {
        return {
            success: true,
            data: getStoredClinicSettings(data)
        };
    }

    // PATCH /clinic-settings
    if (path === '/clinic-settings' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const current = getStoredClinicSettings(data);

        if (body.emergencyTel !== undefined && String(body.emergencyTel).trim() !== '115') {
            throw Object.assign(new Error('Số cấp cứu 115 là cố định theo quy định, không thể thay đổi.'), { statusCode: 400, field: 'emergencyTel' });
        }

        const nextClinicName = body.clinicName !== undefined ? String(body.clinicName || '').trim() : current.clinicName;
        const nextHotlineDisplay = body.hotlineDisplay !== undefined ? String(body.hotlineDisplay || '').trim() : current.hotlineDisplay;
        const nextHotlineTel = deriveTelFromDisplay(nextHotlineDisplay);

        const nextOpenTime = body.openTime !== undefined ? String(body.openTime || '').trim() : current.openTime;
        const nextCloseTime = body.closeTime !== undefined ? String(body.closeTime || '').trim() : current.closeTime;
        const nextMorningEnd = body.morningEnd !== undefined ? String(body.morningEnd || '').trim() : current.morningEnd;
        const nextAfternoonStart = body.afternoonStart !== undefined ? String(body.afternoonStart || '').trim() : current.afternoonStart;

        const nextSosStart = body.sosStartTime !== undefined ? String(body.sosStartTime || '').trim() : current.sosStartTime;
        const nextSosEnd = body.sosEndTime !== undefined ? String(body.sosEndTime || '').trim() : current.sosEndTime;
        const nextSosSchedule = body.sosSchedule !== undefined ? body.sosSchedule : current.sosSchedule;
        const nextSosHours = (body.sosStartTime !== undefined || body.sosEndTime !== undefined)
            ? `${nextSosStart} – ${nextSosEnd}`
            : (body.sosHours !== undefined ? String(body.sosHours || '').trim() : current.sosHours);
        const nextSosOffMsg = body.sosOffHoursMessage !== undefined
            ? String(body.sosOffHoursMessage || '').trim()
            : current.sosOffHoursMessage;

        const nextWorkingHours = body.workingHours !== undefined ? String(body.workingHours || '').trim() : current.workingHours;
        const nextEmail = body.email !== undefined ? String(body.email || '').trim() : current.email;
        const nextAddress = body.address !== undefined ? String(body.address || '').trim() : current.address;
        const nextLicense = body.licenseNumber !== undefined ? String(body.licenseNumber || '').trim() : current.licenseNumber;
        const nextPolicy = body.cancellationPolicy !== undefined ? String(body.cancellationPolicy || '').trim() : current.cancellationPolicy;
        const nextMinCancelHours = body.minCancelHours !== undefined ? Number(body.minCancelHours) : Number(current.minCancelHours ?? 2);

        if (!nextClinicName) throw Object.assign(new Error('Vui lòng nhập tên phòng khám.'), { statusCode: 400, field: 'clinicName' });
        if (!nextHotlineDisplay || !isValidVietnamPhone(nextHotlineTel)) {
            throw Object.assign(new Error('Số hotline không đúng định dạng Việt Nam (di động, máy bàn hoặc 1800/1900).'), { statusCode: 400, field: 'hotlineDisplay' });
        }
        if (nextOpenTime && nextCloseTime && nextOpenTime >= nextCloseTime) {
            throw Object.assign(new Error('Giờ đóng cửa phải lớn hơn giờ mở cửa.'), { statusCode: 400, field: 'closeTime' });
        }
        if (nextMorningEnd && nextAfternoonStart && nextMorningEnd > nextAfternoonStart) {
            throw Object.assign(new Error('Ca chiều không được trùng/bắt đầu trước khi kết thúc ca sáng.'), { statusCode: 400, field: 'afternoonStart' });
        }
        if (nextSosStart && nextSosEnd && nextSosStart === nextSosEnd) {
            throw Object.assign(new Error('Giờ bắt đầu và kết thúc trực SOS không được trùng nhau.'), { statusCode: 400, field: 'sosEndTime' });
        }
        if (!nextSosOffMsg) {
            throw Object.assign(new Error('Vui lòng nhập thông báo ngoài giờ trực SOS.'), { statusCode: 400, field: 'sosOffHoursMessage' });
        }
        if (!Number.isInteger(nextMinCancelHours) || nextMinCancelHours < 0 || nextMinCancelHours > 168) {
            throw Object.assign(new Error('Số giờ hủy tối thiểu phải từ 0 đến 168 giờ.'), { statusCode: 400, field: 'minCancelHours' });
        }
        if (!nextPolicy) {
            throw Object.assign(new Error('Vui lòng nhập chính sách hủy lịch.'), { statusCode: 400, field: 'cancellationPolicy' });
        }

        let nextReasons = current.cancelReasons;
        if (Array.isArray(body.cancelReasons)) {
            const cleaned = body.cancelReasons.map(r => String(r || '').trim());
            if (cleaned.some(r => !r)) {
                throw Object.assign(new Error('Lý do hủy không được để trống.'), { statusCode: 400, field: 'cancelReasons' });
            }
            const lowerSet = new Set();
            for (const r of cleaned) {
                const key = r.toLowerCase();
                if (lowerSet.has(key)) {
                    throw Object.assign(new Error(`Lý do hủy "${r}" bị trùng lặp.`), { statusCode: 400, field: 'cancelReasons' });
                }
                lowerSet.add(key);
            }
            nextReasons = cleaned;
        }

        const hotlineOrSosChanged =
            nextHotlineDisplay !== current.hotlineDisplay ||
            nextHotlineTel !== current.hotlineTel ||
            nextSosStart !== current.sosStartTime ||
            nextSosEnd !== current.sosEndTime ||
            nextSosHours !== current.sosHours ||
            JSON.stringify(nextSosSchedule) !== JSON.stringify(current.sosSchedule) ||
            nextSosOffMsg !== current.sosOffHoursMessage;
        const reason = String(body.reason || '').trim();
        if (hotlineOrSosChanged && !reason) {
            throw Object.assign(new Error('Đổi hotline hoặc giờ trực SOS bắt buộc phải nhập lý do.'), { statusCode: 400, field: 'reason' });
        }

        const updated = {
            ...current,
            clinicName: nextClinicName,
            hotlineDisplay: nextHotlineDisplay,
            hotlineTel: nextHotlineTel,
            openTime: nextOpenTime,
            closeTime: nextCloseTime,
            morningEnd: nextMorningEnd,
            afternoonStart: nextAfternoonStart,
            sosStartTime: nextSosStart,
            sosEndTime: nextSosEnd,
            sosSchedule: nextSosSchedule,
            sosHours: nextSosHours,
            sosOffHoursMessage: nextSosOffMsg,
            workingHours: nextWorkingHours,
            email: nextEmail,
            address: nextAddress,
            licenseNumber: nextLicense,
            minCancelHours: nextMinCancelHours,
            cancellationPolicy: nextPolicy,
            cancelReasons: nextReasons,
            emergencyTel: '115',
            updatedAt: new Date().toISOString()
        };

        saveStoredClinicSettings(updated);
        writeAudit({
            action: hotlineOrSosChanged ? 'UPDATE_SOS_HOTLINE_SETTINGS' : 'UPDATE_CLINIC_SETTINGS',
            entity: 'setting',
            entityId: 1,
            before: current,
            after: updated,
            reason: reason || 'Cập nhật cấu hình hệ thống'
        });

        return { success: true, data: updated, message: 'Đã lưu cấu hình hệ thống.' };
    }

    // 4. Generic Entity & Booking Endpoints
    // Bệnh nhân (Lễ tân quản lý danh mục hành chính; Admin không xem bệnh án)
    const getSessionRole = () => {
        if (typeof localStorage === 'undefined') return null;
        try {
            const raw = localStorage.getItem('medismart_user');
            const r = raw ? JSON.parse(raw)?.role : null;
            return r === 'cashier' ? 'receptionist' : r;
        } catch (e) { return null; }
    };

    if (path === '/patients/duplicates' && method === 'GET') {
        if (!['receptionist', 'doctor'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền kiểm tra hồ sơ bệnh nhân.'), { statusCode: 403 });
        }
        const list = getStoredMockPatients(data);
        const dupes = findPatientDuplicates(list, {
            phone: query.phone || '',
            fullName: query.fullName || '',
            dob: query.dob || '',
            excludeId: query.excludeId ? Number(query.excludeId) : null
        });
        return { success: true, data: dupes };
    }

    const patDupIdMatch = path.match(/^\/patients\/(\d+)\/duplicates$/);
    if (patDupIdMatch && method === 'GET') {
        if (!['receptionist', 'doctor'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền kiểm tra hồ sơ bệnh nhân.'), { statusCode: 403 });
        }
        const pid = Number(patDupIdMatch[1]);
        const list = getStoredMockPatients(data);
        const target = list.find(p => Number(p.id) === pid);
        if (!target) throw Object.assign(new Error('Không tìm thấy hồ sơ bệnh nhân.'), { statusCode: 404 });
        const dupes = findPatientDuplicates(list, {
            phone: query.phone || target.phone,
            fullName: query.fullName || target.fullName,
            dob: query.dob || target.dob,
            excludeId: pid
        });
        return { success: true, data: dupes };
    }

    const patDetailMatch = path.match(/^\/patients\/(\d+)\/detail$/);
    if (patDetailMatch && method === 'GET') {
        if (!['receptionist', 'doctor', 'pharmacist'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền xem chi tiết bệnh nhân.'), { statusCode: 403 });
        }
        const pid = Number(patDetailMatch[1]);
        const list = getStoredMockPatients(data);
        const patient = list.find(p => Number(p.id) === pid);
        if (!patient) throw Object.assign(new Error('Không tìm thấy hồ sơ bệnh nhân.'), { statusCode: 404 });

        // Lễ tân không xem chẩn đoán/kết luận/đơn thuốc
        const appts = getStoredAppointments(data)
            .filter(a => Number(a.patientId) === pid)
            .slice(0, 10)
            .map(a => ({
                id: a.id,
                code: a.code,
                date: a.date,
                time: a.time,
                doctorName: a.doctorName || '—',
                specialty: a.specialty || '—',
                status: a.status
            }));
        const invoices = getStoredReportInvoices(data)
            .filter(inv => Number(inv.patientId) === pid)
            .slice(0, 10)
            .map(inv => ({
                id: inv.id,
                code: inv.code,
                total: Number(inv.total || 0),
                status: inv.status,
                createdAt: inv.createdAt
            }));

        return { success: true, data: { patient, appointments: appts, invoices } };
    }

    if (path === '/patients' && method === 'GET') {
        const role = getSessionRole();
        if (!['receptionist', 'doctor', 'pharmacist'].includes(role)) {
            throw Object.assign(new Error('Không có quyền tra cứu danh sách bệnh nhân.'), { statusCode: 403 });
        }
        let list = getStoredMockPatients(data);
        if (query.includeInactive !== '1') {
            list = list.filter(p => p.status !== 'inactive');
        }
        const qCode = String(query.code || '').trim().toLowerCase();
        const qPhone = String(query.phone || '').replace(/\D/g, '');
        const q = String(query.q || '').trim().toLowerCase();
        if (qCode) {
            list = list.filter(p => String(p.code || '').toLowerCase() === qCode || String(p.code || '').toLowerCase().includes(qCode));
        }
        if (qPhone) {
            list = list.filter(p => String(p.phone || '').replace(/\D/g, '').includes(qPhone));
        }
        if (q) {
            const qDigits = q.replace(/\D/g, '');
            const scored = [];
            list.forEach(p => {
                const codeL = String(p.code || '').toLowerCase();
                const phoneD = String(p.phone || '').replace(/\D/g, '');
                const nameL = String(p.fullName || p.name || '').toLowerCase();
                if (codeL === q || (qDigits && phoneD === qDigits)) {
                    scored.push({ score: 0, item: p });
                } else if (codeL.includes(q) || (qDigits && phoneD.includes(qDigits)) || nameL.includes(q)) {
                    scored.push({ score: 1, item: p });
                }
            });
            scored.sort((a, b) => a.score - b.score || Number(b.item.id) - Number(a.item.id));
            list = scored.map(s => s.item);
        } else {
            list.sort((a, b) => Number(b.id) - Number(a.id));
        }
        return { success: true, data: list };
    }

    if (path === '/patients' && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được tạo hồ sơ bệnh nhân.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const fullName = String(body.fullName || '').trim();
        const phone = String(body.phone || '').trim();
        const dob = String(body.dob || '').trim();
        const gender = String(body.gender || '').trim();
        if (!fullName) throw Object.assign(new Error('Vui lòng nhập họ tên.'), { statusCode: 400, field: 'fullName' });
        if (!/^(0|\+84)\d{8,10}$/.test(phone.replace(/\s+/g, ''))) {
            throw Object.assign(new Error('Số điện thoại Việt Nam không hợp lệ.'), { statusCode: 400, field: 'phone' });
        }
        if (!dob) throw Object.assign(new Error('Vui lòng nhập ngày sinh.'), { statusCode: 400, field: 'dob' });
        if (!gender) throw Object.assign(new Error('Vui lòng chọn giới tính.'), { statusCode: 400, field: 'gender' });

        const list = getStoredMockPatients(data);
        const dupes = findPatientDuplicates(list, { phone, fullName, dob });
        if (dupes.length > 0 && !body.forceCreate) {
            throw Object.assign(new Error('Phát hiện hồ sơ nghi trùng.'), { statusCode: 409, duplicates: dupes });
        }
        if (dupes.length > 0 && body.forceCreate && !String(body.reason || '').trim()) {
            throw Object.assign(new Error('Vui lòng nhập lý do khi vẫn tạo hồ sơ mới.'), { statusCode: 400, field: 'reason' });
        }

        const nextId = list.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0) + 1;
        const code = `BN-${String(nextId).padStart(3, '0')}`;
        const nowIso = new Date().toISOString();
        const mapWithReceptionSource = (items = []) => (Array.isArray(items) ? items : [])
            .map(s => typeof s === 'string' ? s.trim() : (s?.name || '').trim())
            .filter(Boolean)
            .map((name, i) => ({ id: Date.now() + i, name, severity: 'moderate', note: '', source: 'lễ tân nhập', updatedAt: nowIso }));

        const created = {
            id: nextId,
            code,
            fullName,
            name: fullName,
            phone,
            email: String(body.email || '').trim(),
            dob,
            gender,
            address: String(body.address || '').trim(),
            emergencyContact: body.emergencyContact || { name: '', relationship: '', phone: '' },
            allergies: mapWithReceptionSource(body.allergies),
            chronicDiseases: mapWithReceptionSource(body.chronicDiseases),
            portalUserId: null,
            status: 'active',
            inactiveReason: '',
            createdAt: toVnDateStr()
        };
        list.unshift(created);
        saveStoredMockPatients(list);

        writeAudit({
            action: 'CREATE_PATIENT',
            entity: 'patient',
            entityId: created.id,
            after: { code: created.code, fullName: created.fullName, phone: created.phone },
            reason: String(body.reason || (dupes.length > 0 ? 'Vẫn tạo mới dù có cảnh báo trùng' : 'Tạo hồ sơ bệnh nhân mới'))
        });
        return { success: true, data: created, message: `Đã tạo hồ sơ ${created.code}` };
    }

    const patPatchMatch = path.match(/^\/patients\/(\d+)$/);
    if (patPatchMatch && method === 'PATCH') {
        const curRole = getSessionRole();
        if (!['receptionist', 'doctor'].includes(curRole)) {
            throw Object.assign(new Error('Không có quyền cập nhật hồ sơ bệnh nhân.'), { statusCode: 403 });
        }
        const pid = Number(patPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockPatients(data);
        const idx = list.findIndex(p => Number(p.id) === pid);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ bệnh nhân.'), { statusCode: 404 });

        const before = list[idx];
        const nextFullName = body.fullName !== undefined ? String(body.fullName).trim() : before.fullName;
        const nextDob = body.dob !== undefined ? String(body.dob).trim() : before.dob;
        const nextGender = body.gender !== undefined ? String(body.gender).trim() : before.gender;
        const nextStatus = body.status !== undefined ? String(body.status) : before.status;
        const identityChanged = nextFullName !== before.fullName || nextDob !== before.dob || nextGender !== before.gender;
        const statusChanged = nextStatus !== before.status;

        if ((identityChanged || statusChanged) && !String(body.reason || '').trim()) {
            throw Object.assign(new Error('Vui lòng nhập lý do khi sửa thông tin định danh hoặc ngừng sử dụng hồ sơ.'), { statusCode: 400, field: 'reason' });
        }

        const nowIso = new Date().toISOString();
        const itemSource = getSessionRole() === 'doctor' ? 'bác sĩ xác nhận' : 'lễ tân nhập';
        const mergeReceptionItems = (prevList = [], incomingNames = null) => {
            if (!Array.isArray(incomingNames)) return prevList;
            return incomingNames
                .map(s => typeof s === 'string' ? s.trim() : (s?.name || '').trim())
                .filter(Boolean)
                .map((name, i) => {
                    const existing = prevList.find(x => String(x.name || '').toLowerCase() === name.toLowerCase());
                    if (existing) {
                        return getSessionRole() === 'doctor' ? { ...existing, source: 'bác sĩ xác nhận', updatedAt: nowIso } : existing;
                    }
                    return { id: Date.now() + i, name, severity: 'moderate', note: '', source: itemSource, updatedAt: nowIso };
                });
        };

        const updated = {
            ...before,
            fullName: nextFullName,
            name: nextFullName,
            dob: nextDob,
            gender: nextGender,
            phone: body.phone !== undefined ? String(body.phone).trim() : before.phone,
            email: body.email !== undefined ? String(body.email).trim() : before.email,
            address: body.address !== undefined ? String(body.address).trim() : before.address,
            emergencyContact: body.emergencyContact !== undefined ? body.emergencyContact : before.emergencyContact,
            allergies: mergeReceptionItems(before.allergies, body.allergies),
            chronicDiseases: mergeReceptionItems(before.chronicDiseases, body.chronicDiseases),
            status: nextStatus,
            inactiveReason: nextStatus === 'inactive' ? String(body.reason || before.inactiveReason || '') : ''
        };
        list[idx] = updated;
        saveStoredMockPatients(list);

        writeAudit({
            action: statusChanged ? 'DEACTIVATE_PATIENT' : 'UPDATE_PATIENT',
            entity: 'patient',
            entityId: pid,
            before: { fullName: before.fullName, dob: before.dob, gender: before.gender, phone: before.phone, status: before.status },
            after: { fullName: updated.fullName, dob: updated.dob, gender: updated.gender, phone: updated.phone, status: updated.status },
            reason: String(body.reason || 'Cập nhật thông tin liên hệ / dị ứng bệnh nhân')
        });
        return { success: true, data: updated, message: 'Đã cập nhật hồ sơ bệnh nhân.' };
    }

    const patPortalMatch = path.match(/^\/patients\/(\d+)\/portal-account$/);
    if (patPortalMatch && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được cấp tài khoản cổng bệnh nhân.'), { statusCode: 403 });
        }
        const pid = Number(patPortalMatch[1]);
        const list = getStoredMockPatients(data);
        const idx = list.findIndex(p => Number(p.id) === pid);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ bệnh nhân.'), { statusCode: 404 });
        const patient = list[idx];
        if (patient.portalUserId) {
            throw Object.assign(new Error('Hồ sơ này đã có tài khoản cổng bệnh nhân.'), { statusCode: 409 });
        }

        const usersList = await ensureSeededUsersWithHashes(data);
        const nextUid = usersList.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
        const tempPassword = generateTempPassword();
        const salt = generateSalt();
        const passwordHash = await hashPasswordWithSalt(tempPassword, salt);
        const accountEmail = patient.email || `${patient.code.toLowerCase()}@patient.medismart.vn`;

        usersList.push({
            id: nextUid,
            fullName: patient.fullName,
            email: accountEmail,
            phone: patient.phone,
            role: 'patient',
            linkedPatientId: patient.id,
            status: 'active',
            passwordSalt: salt,
            passwordHash,
            mustChangePassword: true,
            createdAt: toVnDateStr()
        });
        saveStoredMockUsers(usersList);

        list[idx] = { ...patient, portalUserId: nextUid, email: accountEmail };
        saveStoredMockPatients(list);

        writeAudit({
            action: 'CREATE_PATIENT_PORTAL_ACCOUNT',
            entity: 'patient',
            entityId: pid,
            after: { code: patient.code, portalUserId: nextUid },
            reason: 'Cấp tài khoản cổng bệnh nhân'
        });
        return {
            success: true,
            data: { patient: list[idx], email: accountEmail },
            tempPassword,
            message: 'Đã tạo tài khoản cổng bệnh nhân.'
        };
    }

    // GET /slots?doctorId=&specialtyId=&date= (Public quick booking slots)
    if (path === '/slots' && method === 'GET') {
        const date = (query.date || '').trim();
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            throw Object.assign(new Error('Ngày khám không hợp lệ.'), { statusCode: 400 });
        }
        const doctorId = query.doctorId ? Number(query.doctorId) : null;
        const specialtyId = query.specialtyId ? Number(query.specialtyId) : null;
        const STANDARD_SLOTS = [
            { time: '08:00', label: '08:00 - 09:00' },
            { time: '09:00', label: '09:00 - 10:00' },
            { time: '10:00', label: '10:00 - 11:00' },
            { time: '14:00', label: '14:00 - 15:00' },
            { time: '15:00', label: '15:00 - 16:00' },
            { time: '16:00', label: '16:00 - 17:00' },
            { time: '18:00', label: '18:00 - 19:00' }
        ];
        const todayStr = getTodayVnDateStr();
        const vnHm = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date()).split(':').map(Number);
        const nowMin = (vnHm[0] === 24 ? 0 : vnHm[0]) * 60 + vnHm[1];

        const [y, m, d] = date.split('-').map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

        const doctorsList = getStoredMockDoctors(data);
        let candidates = [];
        if (doctorId) {
            const doc = doctorsList.find(x => Number(x.id) === doctorId);
            if (doc && resolveDoctorEffectiveStatus(doc, date) === 'active') candidates = [doc];
        } else if (specialtyId) {
            candidates = doctorsList.filter(x =>
                Number(x.specialtyId) === specialtyId && resolveDoctorEffectiveStatus(x, date) === 'active'
            );
        }
        candidates = candidates.filter(doc => {
            const off = Array.isArray(doc.offWeekdays) ? doc.offWeekdays : deriveOffWeekdaysFromSchedule(doc.schedule);
            return !off.includes(weekday);
        });

        const allAppts = getStoredAppointments(data);
        const result = STANDARD_SLOTS.map(s => {
            const [sh, sm] = s.time.split(':').map(Number);
            const slotMin = sh * 60 + sm;
            if (date < todayStr || (date === todayStr && slotMin <= nowMin)) {
                return { time: s.time, label: s.label, available: false, reason: 'past' };
            }
            if (!candidates.length) {
                return { time: s.time, label: s.label, available: false, reason: 'no_doctor' };
            }
            const hasFree = candidates.some(doc =>
                !allAppts.some(a =>
                    Number(a.doctorId) === Number(doc.id) &&
                    a.date === date &&
                    a.time === s.time &&
                    a.status !== 'cancelled'
                )
            );
            return { time: s.time, label: s.label, available: hasFree, reason: hasFree ? null : 'full' };
        });
        return { success: true, data: result };
    }

    // GET /doctors/:id/slots?date=YYYY-MM-DD
    const slotsMatch = path.match(/^\/doctors\/(\d+)\/slots$/);
    if (slotsMatch && method === 'GET') {
        const doctorId = Number(slotsMatch[1]);
        const date = (query.date || '').trim();
        const doctorsList = getStoredMockDoctors(data);
        const doctor = doctorsList.find(d => Number(d.id) === doctorId);

        if (!doctor) {
            throw new Error('Không tìm thấy thông tin bác sĩ.');
        }
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            throw new Error('Ngày khám không hợp lệ.');
        }

        const nowRef = query.now ? new Date(query.now) : new Date();
        const todayStr = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(nowRef);
        if (date < todayStr) {
            return {
                success: true,
                data: { doctorId, date, isAvailable: false, reason: 'Không thể đặt lịch cho ngày trong quá khứ.', slots: [] }
            };
        }

        const vnTimeParts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(nowRef).split(':').map(Number);
        const curVnMinutes = (vnTimeParts[0] === 24 ? 0 : vnTimeParts[0]) * 60 + vnTimeParts[1];

        if (doctor.status !== 'active') {
            return {
                success: true,
                data: { doctorId, date, isAvailable: false, reason: doctor.leaveNote || 'Bác sĩ hiện đang nghỉ hoặc ngừng nhận lịch.', slots: [] }
            };
        }

        const activeLeave = (doctor.leaves || []).find(l => l.startDate <= date && date <= l.endDate);
        if (activeLeave) {
            return {
                success: true,
                data: {
                    doctorId,
                    date,
                    isAvailable: false,
                    reason: activeLeave.reason ? `Bác sĩ nghỉ phép: ${activeLeave.reason}` : 'Bác sĩ nghỉ phép trong ngày này.',
                    slots: []
                }
            };
        }

        const [y, m, d] = date.split('-').map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        const offWeekdays = Array.isArray(doctor.offWeekdays) ? doctor.offWeekdays : deriveOffWeekdaysFromSchedule(doctor.schedule);
        if (offWeekdays.includes(weekday)) {
            return {
                success: true,
                data: { doctorId, date, isAvailable: false, reason: 'Bác sĩ không có lịch làm việc vào ngày này.', slots: [] }
            };
        }

        const generatedSlots = generateSlotsFromSchedule(doctor.schedule, weekday);
        if (generatedSlots.length === 0) {
            return {
                success: true,
                data: { doctorId, date, isAvailable: false, reason: 'Bác sĩ không có ca khám vào ngày này.', slots: [] }
            };
        }

        const maxPerSlot = Math.max(1, Number(doctor.schedule?.maxPerSlot) || 1);
        const allAppts = getStoredAppointments(data);
        const extraTaken = getExtraTakenSlots();
        const activeStatuses = ['pending', 'confirmed', 'checked-in', 'checked_in', 'in-progress', 'in_progress', 'completed'];
        const excludeApptId = query.excludeAppointmentId ? Number(query.excludeAppointmentId) : null;
        const excludedAppt = excludeApptId ? allAppts.find(a => Number(a.id) === excludeApptId) : null;

        const slots = generatedSlots.map((slot, idx) => {
            const isOwnOldSlot = Boolean(
                excludedAppt &&
                Number(excludedAppt.doctorId) === doctorId &&
                excludedAppt.date === date &&
                excludedAppt.time === slot.time
            );
            const [sh, sm] = slot.time.split(':').map(Number);
            const slotMin = sh * 60 + sm;
            const isTooCloseOrPastToday = (date === todayStr) && (slotMin < curVnMinutes + 30);

            const bookedCount = allAppts.filter(a =>
                (!excludeApptId || Number(a.id) !== excludeApptId) &&
                Number(a.doctorId) === doctorId &&
                a.date === date &&
                a.time === slot.time &&
                activeStatuses.includes(a.status)
            ).length;
            const deterministicBusy = maxPerSlot === 1 && ((doctorId + d + idx) % 6 === 0);
            const wasRaceTaken = extraTaken.includes(`${doctorId}|${date}|${slot.time}`);
            const isBooked = isTooCloseOrPastToday || (!isOwnOldSlot && (bookedCount >= maxPerSlot || deterministicBusy || wasRaceTaken));
            const remainingCount = isBooked ? 0 : Math.max(0, maxPerSlot - bookedCount);

            return {
                time: slot.time,
                period: slot.period,
                status: isBooked ? 'booked' : 'available',
                available: !isBooked,
                expiredToday: isTooCloseOrPastToday,
                bookedCount,
                remainingCount,
                maxPerSlot
            };
        });

        const hasAnyAvailable = slots.some(s => s.available);
        if (date === todayStr && !hasAnyAvailable) {
            return {
                success: true,
                data: {
                    doctorId,
                    date,
                    durationMinutes: Number(doctor.schedule?.durationMinutes) || 30,
                    maxPerSlot,
                    isAvailable: false,
                    allExpiredToday: true,
                    reason: 'Hôm nay đã hết giờ khám. Vui lòng chọn ngày khác.',
                    slots
                }
            };
        }

        return {
            success: true,
            data: {
                doctorId,
                date,
                durationMinutes: Number(doctor.schedule?.durationMinutes) || 30,
                maxPerSlot,
                isAvailable: true,
                slots
            }
        };
    }

    // GET /doctors?specialtyId=&status=&q=
    if (path === '/doctors' && method === 'GET') {
        const specs = getStoredMockSpecialties(data);
        const todayStr = getTodayVnDateStr();
        let docs = getStoredMockDoctors(data).map(doc => {
            const spec = specs.find(s => Number(s.id) === Number(doc.specialtyId));
            const serviceId = doc.serviceId || spec?.serviceId || 1;
            const todayLeave = (doc.leaves || []).find(l => l.startDate <= todayStr && todayStr <= l.endDate);
            const effectiveStatus = resolveDoctorEffectiveStatus(doc, todayStr);
            return {
                ...doc,
                storedStatus: doc.status || 'active',
                status: effectiveStatus,
                leaveNote: todayLeave?.reason || doc.leaveNote || '',
                specialty: spec?.name || doc.specialty || '',
                serviceId,
                price: getServicePrice(data, serviceId),
                todayLeave: todayLeave || null
            };
        });
        const rawSpecId = query.specialty_id ?? query.specialtyId;
        if (rawSpecId && rawSpecId !== 'all') {
            const specId = Number(rawSpecId);
            docs = docs.filter(d => Number(d.specialtyId) === specId);
            if (query.specialty_id !== undefined) {
                docs = docs.filter(d => d.status === 'active');
            }
        }
        if (query.status && query.status !== 'all') {
            docs = docs.filter(d => d.status === query.status);
        }
        if (query.q) {
            const q = query.q.trim().toLowerCase();
            docs = docs.filter(d =>
                String(d.name || '').toLowerCase().includes(q) ||
                String(d.code || '').toLowerCase().includes(q) ||
                String(d.specialty || '').toLowerCase().includes(q)
            );
        }
        return { success: true, data: docs };
    }

    // POST /doctors
    if (path === '/doctors' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = String(body.name || '').trim();
        const specialtyId = Number(body.specialtyId);
        if (!name) throw Object.assign(new Error('Vui lòng nhập họ tên bác sĩ.'), { statusCode: 400, field: 'name' });
        if (!specialtyId) throw Object.assign(new Error('Vui lòng chọn chuyên khoa.'), { statusCode: 400, field: 'specialtyId' });

        const specs = getStoredMockSpecialties(data);
        const spec = specs.find(s => Number(s.id) === specialtyId);
        if (!spec) throw Object.assign(new Error('Chuyên khoa không tồn tại.'), { statusCode: 400, field: 'specialtyId' });

        const list = getStoredMockDoctors(data);
        const nextId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
        const newDoc = {
            id: nextId,
            code: body.code || `BS-${String(nextId).padStart(3, '0')}`,
            name,
            degree: String(body.degree || '').trim(),
            specialtyId,
            specialty: spec.name,
            experience: Number(body.experience) || 0,
            room: String(body.room || '').trim(),
            phone: String(body.phone || '').trim(),
            email: String(body.email || '').trim(),
            userAccountId: body.userAccountId || null,
            serviceId: spec.serviceId || 1,
            status: body.status || 'active',
            leaveNote: String(body.leaveNote || '').trim(),
            offWeekdays: [0],
            schedule: buildDefaultSchedule([0]),
            leaves: []
        };
        list.unshift(newDoc);
        saveStoredMockDoctors(list);
        writeAudit({ action: 'CREATE_DOCTOR', entity: 'doctor', entityId: newDoc.id, after: newDoc, reason: 'Thêm bác sĩ mới' });
        return { success: true, data: newDoc, message: 'Đã thêm bác sĩ mới.' };
    }

    // PATCH /doctors/:id
    const patchDoctorMatch = path.match(/^\/doctors\/(\d+)$/);
    if (patchDoctorMatch && method === 'PATCH') {
        const docId = Number(patchDoctorMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockDoctors(data);
        const idx = list.findIndex(d => Number(d.id) === docId);
        if (idx === -1) throw new Error('Không tìm thấy bác sĩ.');

        const before = { ...list[idx] };
        const specs = getStoredMockSpecialties(data);
        const nextSpecId = body.specialtyId ? Number(body.specialtyId) : Number(before.specialtyId);
        const spec = specs.find(s => Number(s.id) === nextSpecId);

        const updated = {
            ...before,
            ...body,
            id: docId,
            specialtyId: nextSpecId,
            specialty: spec?.name || before.specialty,
            serviceId: spec?.serviceId || before.serviceId || 1
        };
        list[idx] = updated;
        saveStoredMockDoctors(list);
        writeAudit({
            action: before.status !== updated.status ? 'CHANGE_DOCTOR_STATUS' : 'UPDATE_DOCTOR',
            entity: 'doctor',
            entityId: docId,
            before: { name: before.name, specialtyId: before.specialtyId, status: before.status, room: before.room },
            after: { name: updated.name, specialtyId: updated.specialtyId, status: updated.status, room: updated.room },
            reason: body.auditReason || 'Cập nhật thông tin bác sĩ'
        });
        return { success: true, data: updated, message: 'Đã cập nhật thông tin bác sĩ.' };
    }

    // PATCH /doctors/:id/schedule
    const docScheduleMatch = path.match(/^\/doctors\/(\d+)\/schedule$/);
    if (docScheduleMatch && method === 'PATCH') {
        const docId = Number(docScheduleMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockDoctors(data);
        const idx = list.findIndex(d => Number(d.id) === docId);
        if (idx === -1) throw new Error('Không tìm thấy bác sĩ.');

        const before = list[idx].schedule;
        const nextSchedule = {
            weekdays: body.weekdays || before.weekdays,
            durationMinutes: Math.min(90, Math.max(10, Number(body.durationMinutes) || 30)),
            maxPerSlot: Math.min(5, Math.max(1, Number(body.maxPerSlot) || 1))
        };
        list[idx] = {
            ...list[idx],
            schedule: nextSchedule,
            offWeekdays: deriveOffWeekdaysFromSchedule(nextSchedule)
        };
        saveStoredMockDoctors(list);
        writeAudit({
            action: 'UPDATE_DOCTOR_SCHEDULE',
            entity: 'doctor',
            entityId: docId,
            before,
            after: nextSchedule,
            reason: body.auditReason || 'Cập nhật lịch làm việc bác sĩ'
        });
        return { success: true, data: list[idx], message: 'Đã lưu lịch làm việc.' };
    }

    // POST /doctors/:id/leaves
    const docLeavesPostMatch = path.match(/^\/doctors\/(\d+)\/leaves$/);
    if (docLeavesPostMatch && method === 'POST') {
        const docId = Number(docLeavesPostMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const startDate = String(body.startDate || '').trim();
        const endDate = String(body.endDate || '').trim();
        const reason = String(body.reason || '').trim();
        if (!startDate) throw Object.assign(new Error('Chọn ngày bắt đầu.'), { statusCode: 400, field: 'startDate' });
        if (!endDate || endDate < startDate) throw Object.assign(new Error('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.'), { statusCode: 400, field: 'endDate' });
        if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do nghỉ phép.'), { statusCode: 400, field: 'reason' });

        const list = getStoredMockDoctors(data);
        const idx = list.findIndex(d => Number(d.id) === docId);
        if (idx === -1) throw new Error('Không tìm thấy bác sĩ.');

        const leave = {
            id: Date.now(),
            startDate,
            endDate,
            reason,
            createdAt: new Date().toISOString()
        };
        list[idx].leaves = [leave, ...(list[idx].leaves || [])];
        saveStoredMockDoctors(list);
        writeAudit({
            action: 'ADD_DOCTOR_LEAVE',
            entity: 'doctor',
            entityId: docId,
            after: leave,
            reason
        });
        return { success: true, data: list[idx], leave, message: 'Đã thêm lịch nghỉ cho bác sĩ.' };
    }

    // DELETE /doctors/:id/leaves/:leaveId
    const docLeaveDelMatch = path.match(/^\/doctors\/(\d+)\/leaves\/(\d+)$/);
    if (docLeaveDelMatch && method === 'DELETE') {
        const docId = Number(docLeaveDelMatch[1]);
        const leaveId = Number(docLeaveDelMatch[2]);
        const list = getStoredMockDoctors(data);
        const idx = list.findIndex(d => Number(d.id) === docId);
        if (idx === -1) throw new Error('Không tìm thấy bác sĩ.');

        const removed = (list[idx].leaves || []).find(l => Number(l.id) === leaveId) || null;
        list[idx].leaves = (list[idx].leaves || []).filter(l => Number(l.id) !== leaveId);
        saveStoredMockDoctors(list);
        writeAudit({
            action: 'DELETE_DOCTOR_LEAVE',
            entity: 'doctor',
            entityId: docId,
            before: removed,
            reason: 'Hủy lịch nghỉ phép bác sĩ'
        });
        return { success: true, data: list[idx], message: 'Đã xóa ngày nghỉ.' };
    }

    // GET /doctors/:id/affected-appointments
    const affectedMatch = path.match(/^\/doctors\/(\d+)\/affected-appointments$/);
    if (affectedMatch && method === 'GET') {
        const docId = Number(affectedMatch[1]);
        const todayStr = getTodayVnDateStr();
        const allAppts = getStoredAppointments(data);
        const docs = getStoredMockDoctors(data);
        const doc = docs.find(d => Number(d.id) === docId);
        const startDate = query.startDate || '';
        const endDate = query.endDate || '';

        const affected = allAppts.filter(a => {
            if (Number(a.doctorId) !== docId) return false;
            if (!['pending', 'confirmed'].includes(a.status)) return false;
            if (a.date < todayStr) return false;
            if (startDate && endDate) {
                return a.date >= startDate && a.date <= endDate;
            }
            if (query.checkSchedule === '1' && doc) {
                const [yy, mm, dd] = String(a.date).split('-').map(Number);
                const wd = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
                const cfg = doc.schedule?.weekdays?.[wd] || { morning: true, afternoon: true };
                const hour = Number(String(a.time || '08:00').split(':')[0]);
                const isMorning = hour < 12;
                const isLeave = (doc.leaves || []).some(l => l.startDate <= a.date && a.date <= l.endDate);
                return doc.status !== 'active' || isLeave || (isMorning ? !cfg.morning : !cfg.afternoon);
            }
            return true;
        });

        return { success: true, data: affected };
    }

    // POST /doctors/:id/notify-reschedule (KHÔNG tự hủy; chỉ đánh dấu cần đổi giờ & gửi thông báo)
    const notifyRescheduleMatch = path.match(/^\/doctors\/(\d+)\/notify-reschedule$/);
    if (notifyRescheduleMatch && method === 'POST') {
        const docId = Number(notifyRescheduleMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const ids = Array.isArray(body.appointmentIds) ? body.appointmentIds.map(Number) : [];
        const reason = String(body.reason || 'Bác sĩ có thay đổi lịch làm việc').trim();

        const allAppts = getStoredAppointments(data);
        let updatedCount = 0;
        allAppts.forEach((appt) => {
            if (Number(appt.doctorId) === docId && (ids.length === 0 || ids.includes(Number(appt.id))) && ['pending', 'confirmed'].includes(appt.status)) {
                appt.needsReschedule = true;
                appt.clinicNotice = `Cần đổi giờ khám: ${reason}`;
                updatedCount += 1;
                pushNotification(data, {
                    type: 'reschedule_needed',
                    title: `Lịch ${appt.code} cần đổi giờ khám`,
                    message: `${appt.doctorName || 'Bác sĩ'} thay đổi lịch (${reason}). Vui lòng chọn giờ khám khác.`,
                    link: `appointments.html`,
                    patientId: appt.patientId || 1
                });
            }
        });
        saveStoredAppointments(allAppts);
        writeAudit({
            action: 'MARK_AFFECTED_APPOINTMENTS',
            entity: 'doctor',
            entityId: docId,
            after: { updatedCount, appointmentIds: ids },
            reason
        });
        return { success: true, data: { updatedCount }, message: `Đã đánh dấu cần đổi giờ và gửi thông báo cho ${updatedCount} lịch hẹn.` };
    }

    // GET /specialties
    if (path === '/specialties' && method === 'GET') {
        const docs = getStoredMockDoctors(data);
        const svcs = getStoredMockServices(data);
        let specs = getStoredMockSpecialties(data).map(s => {
            const matchingDocs = docs.filter(d => Number(d.specialtyId) === Number(s.id));
            const activeDocs = matchingDocs.filter(d => d.status === 'active');
            const svc = svcs.find(sv => Number(sv.id) === Number(s.serviceId));
            return {
                ...s,
                status: s.status || 'active',
                doctorCount: matchingDocs.length,
                activeDoctorCount: activeDocs.length,
                serviceName: svc
                    ? (svc.status === 'inactive' ? `${svc.name} (đã ngừng)` : svc.name)
                    : 'Khám tổng quát',
                price: getServicePrice(data, s.serviceId)
            };
        });
        if (query.includeInactive !== '1') {
            specs = specs.filter(s => s.status === 'active');
        }
        return { success: true, data: specs };
    }

    // POST /specialties
    if (path === '/specialties' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = String(body.name || '').trim();
        if (!name) throw Object.assign(new Error('Vui lòng nhập tên chuyên khoa.'), { statusCode: 400, field: 'name' });

        const list = getStoredMockSpecialties(data);
        if (list.some(s => s.name.trim().toLowerCase() === name.toLowerCase())) {
            throw Object.assign(new Error('Tên chuyên khoa đã tồn tại.'), { statusCode: 400, field: 'name' });
        }
        const nextId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
        const created = {
            id: nextId,
            name,
            description: String(body.description || '').trim(),
            icon: body.icon || 'stethoscope',
            serviceId: Number(body.serviceId) || 1,
            status: body.status || 'active',
            doctorCount: 0
        };
        list.unshift(created);
        saveStoredMockSpecialties(list);
        writeAudit({ action: 'CREATE_SPECIALTY', entity: 'specialty', entityId: created.id, after: created, reason: 'Thêm chuyên khoa mới' });
        return { success: true, data: created, message: 'Đã thêm chuyên khoa.' };
    }

    // PATCH /specialties/:id
    const patchSpecMatch = path.match(/^\/specialties\/(\d+)$/);
    if (patchSpecMatch && method === 'PATCH') {
        const specId = Number(patchSpecMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockSpecialties(data);
        const idx = list.findIndex(s => Number(s.id) === specId);
        if (idx === -1) throw new Error('Không tìm thấy chuyên khoa.');

        const before = { ...list[idx] };
        if (body.name !== undefined) {
            const nextName = String(body.name || '').trim();
            if (!nextName) throw Object.assign(new Error('Tên chuyên khoa không được để trống.'), { statusCode: 400, field: 'name' });
            if (list.some(s => Number(s.id) !== specId && s.name.trim().toLowerCase() === nextName.toLowerCase())) {
                throw Object.assign(new Error('Tên chuyên khoa đã tồn tại.'), { statusCode: 400, field: 'name' });
            }
        }

        if (body.status === 'inactive' && before.status !== 'inactive') {
            const activeDoctors = getStoredMockDoctors(data).filter(d => Number(d.specialtyId) === specId && d.status === 'active');
            if (activeDoctors.length > 0) {
                throw Object.assign(
                    new Error(`Không thể ngừng chuyên khoa "${before.name}" vì vẫn còn ${activeDoctors.length} bác sĩ đang hoạt động thuộc khoa này.`),
                    { statusCode: 409, activeDoctorsCount: activeDoctors.length }
                );
            }
        }

        const updated = {
            ...before,
            ...body,
            id: specId,
            serviceId: body.serviceId ? Number(body.serviceId) : before.serviceId
        };
        list[idx] = updated;
        saveStoredMockSpecialties(list);

        if (before.name !== updated.name || before.serviceId !== updated.serviceId) {
            const docs = getStoredMockDoctors(data).map(d =>
                Number(d.specialtyId) === specId
                    ? { ...d, specialty: updated.name, serviceId: updated.serviceId }
                    : d
            );
            saveStoredMockDoctors(docs);
        }

        writeAudit({
            action: before.status !== updated.status ? 'TOGGLE_SPECIALTY_STATUS' : 'UPDATE_SPECIALTY',
            entity: 'specialty',
            entityId: specId,
            before,
            after: updated,
            reason: body.auditReason || 'Cập nhật chuyên khoa'
        });
        return { success: true, data: updated, message: 'Đã cập nhật chuyên khoa.' };
    }

    // GET /services
    if (path === '/services' && method === 'GET') {
        let list = getStoredMockServices(data);
        if (query.includeInactive !== '1') {
            list = list.filter(s => (s.status || 'active') === 'active');
        }
        if (query.category && query.category !== 'all') {
            list = list.filter(s => s.category === query.category);
        }
        if (query.status && query.status !== 'all') {
            list = list.filter(s => (s.status || 'active') === query.status);
        }
        if (query.q) {
            const q = query.q.trim().toLowerCase();
            list = list.filter(s =>
                String(s.name || '').toLowerCase().includes(q) ||
                String(s.code || '').toLowerCase().includes(q)
            );
        }
        return { success: true, data: list };
    }

    // POST /services
    if (path === '/services' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = String(body.name || '').trim();
        const category = String(body.category || '').trim();
        const priceNum = Number(body.price);

        if (!name) throw Object.assign(new Error('Vui lòng nhập tên dịch vụ.'), { statusCode: 400, field: 'name' });
        if (!category) throw Object.assign(new Error('Vui lòng chọn nhóm dịch vụ.'), { statusCode: 400, field: 'category' });
        if (body.price === '' || body.price === null || body.price === undefined || Number.isNaN(priceNum) || priceNum < 0) {
            throw Object.assign(new Error('Giá dịch vụ phải là số không âm.'), { statusCode: 400, field: 'price' });
        }

        const list = getStoredMockServices(data);
        if (list.some(s => s.name.trim().toLowerCase() === name.toLowerCase())) {
            throw Object.assign(new Error('Tên dịch vụ đã tồn tại.'), { statusCode: 400, field: 'name' });
        }
        const nextId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
        const created = {
            id: nextId,
            code: String(body.code || '').trim() || `DV-${String(nextId).padStart(3, '0')}`,
            name,
            category,
            description: String(body.description || '').trim(),
            duration: Number(body.duration) || 30,
            price: priceNum,
            status: body.status || 'active',
            priceHistory: [
                {
                    oldPrice: null,
                    newPrice: priceNum,
                    effectiveFrom: new Date().toISOString(),
                    changedBy: 'Quản trị viên',
                    reason: 'Khởi tạo bảng giá dịch vụ'
                }
            ]
        };
        list.unshift(created);
        saveStoredMockServices(list);
        writeAudit({ action: 'CREATE_SERVICE', entity: 'service', entityId: created.id, after: created, reason: 'Thêm dịch vụ mới' });
        return { success: true, data: created, message: 'Đã thêm dịch vụ mới.' };
    }

    // PATCH /services/:id/price
    const servicePriceMatch = path.match(/^\/services\/(\d+)\/price$/);
    if (servicePriceMatch && method === 'PATCH') {
        const serviceId = Number(servicePriceMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const priceNum = Number(body.price);
        const reason = String(body.reason || '').trim();

        if (body.price === '' || body.price === null || body.price === undefined || !Number.isFinite(priceNum) || priceNum < 0) {
            throw Object.assign(new Error('Giá mới phải là số hợp lệ và không âm.'), { statusCode: 400, field: 'price' });
        }
        if (!reason) {
            throw Object.assign(new Error('Vui lòng nhập lý do đổi giá.'), { statusCode: 400, field: 'reason' });
        }

        const list = getStoredMockServices(data);
        const idx = list.findIndex(s => Number(s.id) === serviceId);
        if (idx === -1) throw new Error('Không tìm thấy dịch vụ.');

        const oldPrice = Number(list[idx].price);
        let changedBy = 'Quản trị viên';
        try {
            const rawU = typeof localStorage !== 'undefined' ? localStorage.getItem('medismart_user') : null;
            if (rawU) {
                const u = JSON.parse(rawU);
                changedBy = u.fullName || u.name || changedBy;
            }
        } catch (e) {}

        const historyEntry = {
            oldPrice,
            newPrice: priceNum,
            effectiveFrom: new Date().toISOString(),
            changedBy,
            reason
        };

        list[idx] = {
            ...list[idx],
            price: priceNum,
            priceHistory: [historyEntry, ...(Array.isArray(list[idx].priceHistory) ? list[idx].priceHistory : [])]
        };
        saveStoredMockServices(list);
        writeAudit({
            action: 'UPDATE_SERVICE_PRICE',
            entity: 'service',
            entityId: serviceId,
            before: { price: oldPrice },
            after: { price: priceNum },
            reason
        });
        return { success: true, data: list[idx], message: 'Đã cập nhật giá dịch vụ.' };
    }

    // GET /services/:id/price-history
    const serviceHistoryMatch = path.match(/^\/services\/(\d+)\/price-history$/);
    if (serviceHistoryMatch && method === 'GET') {
        const serviceId = Number(serviceHistoryMatch[1]);
        const list = getStoredMockServices(data);
        const svc = list.find(s => Number(s.id) === serviceId);
        if (!svc) throw new Error('Không tìm thấy dịch vụ.');
        return { success: true, data: svc.priceHistory || [] };
    }

    // PATCH /services/:id
    const patchServiceMatch = path.match(/^\/services\/(\d+)$/);
    if (patchServiceMatch && method === 'PATCH') {
        const serviceId = Number(patchServiceMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockServices(data);
        const idx = list.findIndex(s => Number(s.id) === serviceId);
        if (idx === -1) throw new Error('Không tìm thấy dịch vụ.');

        const before = { ...list[idx] };
        if (body.name !== undefined) {
            const nextName = String(body.name || '').trim();
            if (!nextName) throw Object.assign(new Error('Tên dịch vụ không được để trống.'), { statusCode: 400, field: 'name' });
            if (list.some(s => Number(s.id) !== serviceId && s.name.trim().toLowerCase() === nextName.toLowerCase())) {
                throw Object.assign(new Error('Tên dịch vụ đã tồn tại.'), { statusCode: 400, field: 'name' });
            }
        }

        if (body.status === 'inactive' && before.status !== 'inactive') {
            const activeSpecsUsing = getStoredMockSpecialties(data).filter(
                sp => (sp.status || 'active') === 'active' && Number(sp.serviceId) === serviceId
            );
            if (activeSpecsUsing.length > 0) {
                const names = activeSpecsUsing.map(sp => sp.name).join(', ');
                throw Object.assign(
                    new Error(`Không thể ngừng dịch vụ "${before.name}" vì đang là dịch vụ khám mặc định của chuyên khoa đang hoạt động: ${names}.`),
                    { statusCode: 409 }
                );
            }
        }

        const updated = {
            ...before,
            ...body,
            id: serviceId,
            price: before.price // Giá chỉ đổi qua PATCH /services/:id/price để bắt buộc lý do & lưu lịch sử
        };
        list[idx] = updated;
        saveStoredMockServices(list);
        writeAudit({
            action: before.status !== updated.status ? 'TOGGLE_SERVICE_STATUS' : 'UPDATE_SERVICE',
            entity: 'service',
            entityId: serviceId,
            before: { name: before.name, category: before.category, status: before.status },
            after: { name: updated.name, category: updated.category, status: updated.status },
            reason: body.auditReason || 'Cập nhật thông tin dịch vụ'
        });
        return { success: true, data: updated, message: 'Đã cập nhật dịch vụ.' };
    }

    // GET /users (mặc định không trả tài khoản patient trừ khi includePatients=1; gắn điều kiện xóa)
    if (path === '/users' && method === 'GET') {
        const seeded = await ensureSeededUsersWithHashes(data);
        let users = seeded.map(u => {
            const delCheck = checkUserDeletable(data, u.id);
            return {
                ...sanitizeUserPublic(u),
                canDelete: delCheck.allowed,
                deleteBlockedReason: delCheck.reason
            };
        });
        if (query.includePatients !== '1') {
            users = users.filter(u => u.role !== 'patient');
        }
        if (query.role && query.role !== 'all') {
            users = users.filter(u => u.role === query.role);
        }
        if (query.status && query.status !== 'all') {
            users = users.filter(u => u.status === query.status);
        }
        if (query.q) {
            const q = query.q.trim().toLowerCase();
            users = users.filter(u =>
                String(u.fullName || '').toLowerCase().includes(q) ||
                String(u.email || '').toLowerCase().includes(q) ||
                String(u.phone || '').toLowerCase().includes(q)
            );
        }
        return { success: true, data: users };
    }

    // POST /users (tạo tài khoản mới, lưu băm SHA-256 + salt, trả mật khẩu tạm 1 lần)
    if (path === '/users' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const fullName = String(body.fullName || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const phone = String(body.phone || '').trim();
        const role = String(body.role || '').trim();

        if (!fullName) throw Object.assign(new Error('Vui lòng nhập họ tên.'), { statusCode: 400, field: 'fullName' });
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw Object.assign(new Error('Email không hợp lệ.'), { statusCode: 400, field: 'email' });
        }
        if (!role) throw Object.assign(new Error('Vui lòng chọn vai trò.'), { statusCode: 400, field: 'role' });

        const list = await ensureSeededUsersWithHashes(data);
        if (list.some(u => String(u.email || '').toLowerCase() === email)) {
            throw Object.assign(new Error('Email đã được sử dụng.'), { statusCode: 400, field: 'email' });
        }

        const nextId = list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
        const tempPassword = generateTempPassword();
        const passwordSalt = generateSalt();
        const passwordHash = await hashPasswordWithSalt(tempPassword, passwordSalt);

        const created = {
            id: nextId,
            fullName,
            email,
            phone,
            role,
            status: 'active',
            passwordSalt,
            passwordHash,
            mustChangePassword: true,
            hasLoggedIn: false,
            createdAt: getTodayVnDateStr()
        };

        list.unshift(created);
        saveStoredMockUsers(list);
        writeAudit({ action: 'CREATE_USER', entity: 'user', entityId: nextId, after: { fullName, email, role, status: 'active' }, reason: 'Tạo tài khoản mới' });
        return { success: true, data: sanitizeUserPublic(created), tempPassword, message: 'Đã tạo tài khoản mới.' };
    }

    // PATCH /users/:id/role
    const userRoleMatch = path.match(/^\/users\/(\d+)\/role$/);
    if (userRoleMatch && method === 'PATCH') {
        const userId = Number(userRoleMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const nextRole = String(body.role || '').trim();
        const reason = String(body.reason || '').trim();
        if (!nextRole) throw Object.assign(new Error('Vui lòng chọn vai trò.'), { statusCode: 400, field: 'role' });
        if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do đổi vai trò.'), { statusCode: 400, field: 'reason' });

        const sessionUserId = getCurrentSessionUserId();
        if (sessionUserId !== null && userId === sessionUserId) {
            throw Object.assign(new Error('Không thể tự thay đổi vai trò của chính mình.'), { statusCode: 403 });
        }

        const list = getStoredMockUsers(data);
        const idx = list.findIndex(u => Number(u.id) === userId);
        if (idx === -1) throw new Error('Không tìm thấy tài khoản.');

        const before = { ...list[idx] };
        if (before.role === 'admin' && nextRole !== 'admin') {
            const activeAdmins = list.filter(u => u.role === 'admin' && u.status === 'active');
            if (activeAdmins.length <= 1) {
                throw Object.assign(new Error('Không thể hạ quyền quản trị viên cuối cùng của hệ thống.'), { statusCode: 409 });
            }
        }

        if (before.role === 'doctor' && nextRole !== 'doctor') {
            const linkedDocId = findLinkedDoctorIdForUser(data, before);
            if (linkedDocId) {
                const pendingOrConfirmed = getStoredAppointments(data).filter(a =>
                    Number(a.doctorId) === linkedDocId && ['pending', 'confirmed'].includes(a.status)
                );
                if (pendingOrConfirmed.length > 0) {
                    throw Object.assign(
                        new Error(`Không thể đổi vai trò bác sĩ vì còn ${pendingOrConfirmed.length} lịch hẹn đang chờ xác nhận hoặc đã xác nhận.`),
                        { statusCode: 409, activeAppointmentsCount: pendingOrConfirmed.length }
                    );
                }
            }
        }

        list[idx] = { ...before, role: nextRole };
        saveStoredMockUsers(list);
        writeAudit({
            action: 'CHANGE_USER_ROLE',
            entity: 'user',
            entityId: userId,
            before: { fullName: before.fullName, role: before.role },
            after: { fullName: before.fullName, role: nextRole },
            reason
        });
        return { success: true, data: sanitizeUserPublic(list[idx]), message: 'Đã cập nhật vai trò.' };
    }

    // PATCH /users/:id/status
    const userStatusMatch = path.match(/^\/users\/(\d+)\/status$/);
    if (userStatusMatch && method === 'PATCH') {
        const userId = Number(userStatusMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const nextStatus = String(body.status || '').trim();
        const reason = String(body.reason || '').trim();

        const sessionUserId = getCurrentSessionUserId();
        if (sessionUserId !== null && userId === sessionUserId && nextStatus === 'locked') {
            throw Object.assign(new Error('Không thể tự khóa tài khoản của chính mình.'), { statusCode: 403 });
        }

        const list = getStoredMockUsers(data);
        const idx = list.findIndex(u => Number(u.id) === userId);
        if (idx === -1) throw new Error('Không tìm thấy tài khoản.');

        const before = { ...list[idx] };
        if (nextStatus === 'locked') {
            if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do khóa tài khoản.'), { statusCode: 400, field: 'reason' });
            if (before.role === 'admin' && before.status === 'active') {
                const activeAdmins = list.filter(u => u.role === 'admin' && u.status === 'active');
                if (activeAdmins.length <= 1) {
                    throw Object.assign(new Error('Không thể khóa quản trị viên cuối cùng của hệ thống.'), { statusCode: 409 });
                }
            }
        }

        list[idx] = { ...before, status: nextStatus };
        saveStoredMockUsers(list);
        writeAudit({
            action: nextStatus === 'locked' ? 'LOCK_ACCOUNT' : 'UNLOCK_ACCOUNT',
            entity: 'user',
            entityId: userId,
            before: { fullName: before.fullName, status: before.status },
            after: { fullName: before.fullName, status: nextStatus },
            reason: reason || 'Mở khóa tài khoản'
        });
        return { success: true, data: sanitizeUserPublic(list[idx]), message: nextStatus === 'locked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.' };
    }

    // POST /users/:id/reset-password
    const resetPwdMatch = path.match(/^\/users\/(\d+)\/reset-password$/);
    if (resetPwdMatch && method === 'POST') {
        const userId = Number(resetPwdMatch[1]);
        const list = await ensureSeededUsersWithHashes(data);
        const userIdx = list.findIndex(u => Number(u.id) === userId);
        if (userIdx === -1) throw new Error('Không tìm thấy tài khoản.');

        const tempPassword = generateTempPassword();
        const passwordSalt = generateSalt();
        const passwordHash = await hashPasswordWithSalt(tempPassword, passwordSalt);
        list[userIdx] = {
            ...list[userIdx],
            passwordSalt,
            passwordHash,
            mustChangePassword: true
        };
        saveStoredMockUsers(list);

        writeAudit({
            action: 'RESET_PASSWORD',
            entity: 'user',
            entityId: userId,
            after: { fullName: list[userIdx].fullName },
            reason: 'Đặt lại mật khẩu tạm thời'
        });
        return { success: true, tempPassword, message: 'Đã đặt lại mật khẩu tạm thời.' };
    }

    // PATCH /users/:id
    const patchUserMatch = path.match(/^\/users\/(\d+)$/);
    if (patchUserMatch && method === 'PATCH') {
        const userId = Number(patchUserMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockUsers(data);
        const idx = list.findIndex(u => Number(u.id) === userId);
        if (idx === -1) throw new Error('Không tìm thấy tài khoản.');

        const before = { ...list[idx] };
        const fullName = body.fullName !== undefined ? String(body.fullName || '').trim() : before.fullName;
        const email = body.email !== undefined ? String(body.email || '').trim().toLowerCase() : before.email;
        const phone = body.phone !== undefined ? String(body.phone || '').trim() : before.phone;

        if (!fullName) throw Object.assign(new Error('Họ tên không được để trống.'), { statusCode: 400, field: 'fullName' });
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw Object.assign(new Error('Email không hợp lệ.'), { statusCode: 400, field: 'email' });
        }
        if (list.some(u => Number(u.id) !== userId && String(u.email || '').toLowerCase() === email)) {
            throw Object.assign(new Error('Email đã được sử dụng.'), { statusCode: 400, field: 'email' });
        }

        list[idx] = { ...before, fullName, email, phone };
        saveStoredMockUsers(list);
        writeAudit({
            action: 'UPDATE_USER',
            entity: 'user',
            entityId: userId,
            before: { fullName: before.fullName, email: before.email, phone: before.phone },
            after: { fullName, email, phone },
            reason: 'Cập nhật thông tin tài khoản'
        });
        return { success: true, data: sanitizeUserPublic(list[idx]), message: 'Đã cập nhật tài khoản.' };
    }

    // DELETE /users/:id (xóa có điều kiện dùng chung checkUserDeletable)
    const delUserMatch = path.match(/^\/users\/(\d+)$/);
    if (delUserMatch && method === 'DELETE') {
        const userId = Number(delUserMatch[1]);
        const delCheck = checkUserDeletable(data, userId);
        if (!delCheck.allowed) {
            throw Object.assign(new Error(delCheck.reason), { statusCode: 409 });
        }
        const list = getStoredMockUsers(data);
        const target = list.find(u => Number(u.id) === userId);
        const nextList = list.filter(u => Number(u.id) !== userId);
        saveStoredMockUsers(nextList);
        writeAudit({
            action: 'DELETE_USER',
            entity: 'user',
            entityId: userId,
            before: target ? { fullName: target.fullName, email: target.email, role: target.role } : null,
            reason: 'Xóa tài khoản chưa phát sinh hoạt động'
        });
        return { success: true, message: 'Đã xóa tài khoản.' };
    }

    // GET /appointments (đọc từ mock store dùng chung localStorage, giữ đủ tên kể cả khoa/BS đã ngừng)
    if (path === '/appointments' && method === 'GET') {
        let appts = getStoredAppointments(data).map(a => enrichAppointmentHistoryLabels(data, a));
        if (query.patientId) {
            const pid = Number(query.patientId);
            appts = appts.filter(a => Number(a.patientId) === pid);
        }
        return { success: true, data: appts };
    }

    // POST /appointments (tạo lịch trạng thái pending, mã APT-xxxx)
    if (path === '/appointments' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        let doctorId = body.doctorId ? Number(body.doctorId) : 0;
        const specialtyId = body.specialtyId ? Number(body.specialtyId) : 0;
        const date = (body.date || '').trim();
        const time = (body.time || body.slotStart || '').trim().slice(0, 5);
        const reason = (body.reason || 'Khám tổng quát').trim();
        const normPhone = String(body.patientPhone || '').trim().replace(/[\s.-]/g, '');

        if (body.patientPhone !== undefined) {
            const pName = String(body.patientName || '').trim();
            if (pName.length < 2) {
                throw Object.assign(new Error('Họ và tên không hợp lệ (tối thiểu 2 ký tự).'), { statusCode: 400 });
            }
            if (!/^(0|\+84)[0-9]{8,10}$/.test(normPhone)) {
                throw Object.assign(new Error('Số điện thoại Việt Nam không hợp lệ.'), { statusCode: 400 });
            }
        }

        if ((!doctorId && !specialtyId) || !date || !time || !reason) {
            throw Object.assign(new Error('Vui lòng cung cấp đầy đủ thông tin đặt lịch.'), { statusCode: 400 });
        }

        const allAppts = getStoredAppointments(data);
        const activeStatuses = ['pending', 'confirmed', 'checked-in', 'checked_in', 'in-progress', 'in_progress'];

        if (normPhone) {
            const phoneConflict = allAppts.some(a =>
                String(a.patientPhone || '').replace(/[\s.-]/g, '') === normPhone &&
                a.date === date &&
                a.time === time &&
                a.status !== 'cancelled'
            );
            if (phoneConflict) {
                throw Object.assign(new Error('Số điện thoại này đã có lịch hẹn vào khung giờ này.'), { statusCode: 409 });
            }
        }

        const doctorsList = getStoredMockDoctors(data);
        const [y, m, d] = date.split('-').map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

        let doctor = null;
        if (doctorId) {
            doctor = doctorsList.find(x => Number(x.id) === doctorId);
            const effectiveStatus = resolveDoctorEffectiveStatus(doctor, date);
            if (!doctor || effectiveStatus !== 'active') {
                throw Object.assign(new Error('Bác sĩ hiện không khả dụng.'), { statusCode: 400 });
            }
            if (specialtyId && Number(doctor.specialtyId) !== specialtyId) {
                throw Object.assign(new Error('Bác sĩ không thuộc chuyên khoa đã chọn.'), { statusCode: 400 });
            }
        } else {
            const candidates = doctorsList.filter(x => {
                if (Number(x.specialtyId) !== specialtyId) return false;
                if (resolveDoctorEffectiveStatus(x, date) !== 'active') return false;
                const off = Array.isArray(x.offWeekdays) ? x.offWeekdays : deriveOffWeekdaysFromSchedule(x.schedule);
                if (off.includes(weekday)) return false;
                return !allAppts.some(a =>
                    Number(a.doctorId) === Number(x.id) &&
                    a.date === date &&
                    a.time === time &&
                    activeStatuses.includes(a.status)
                );
            });
            if (!candidates.length) {
                throw Object.assign(new Error('Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.'), { statusCode: 409 });
            }
            doctor = candidates[0];
            doctorId = Number(doctor.id);
        }

        // Mô phỏng lỗi "khung giờ vừa có người đặt"
        if (body.simulateSlotTaken) {
            addExtraTakenSlot(doctorId, date, time);
            throw Object.assign(new Error('Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.'), { statusCode: 409 });
        }

        const doctorSlotTaken = allAppts.some(a =>
            Number(a.doctorId) === doctorId &&
            a.date === date &&
            a.time === time &&
            activeStatuses.includes(a.status)
        );
        if (doctorSlotTaken) {
            throw Object.assign(new Error('Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.'), { statusCode: 409 });
        }

        let currentUserId = 1;
        let currentUserName = 'Bệnh nhân MediSmart';
        let sessionRole = null;
        try {
            const rawUser = typeof localStorage !== 'undefined' ? localStorage.getItem('medismart_user') : null;
            if (rawUser) {
                const u = JSON.parse(rawUser);
                if (u.id) currentUserId = u.id;
                if (u.full_name || u.name) currentUserName = u.full_name || u.name;
                sessionRole = u.role === 'cashier' ? 'receptionist' : u.role;
            }
        } catch (e) {}

        const targetPatientId = Number(body.patientId) || currentUserId;
        const patientSlotConflict = allAppts.some(a =>
            Number(a.patientId) === targetPatientId &&
            a.date === date &&
            a.time === time &&
            activeStatuses.includes(a.status)
        );
        if (patientSlotConflict) {
            throw Object.assign(new Error('Bệnh nhân đã có lịch hẹn khác trong khung giờ này.'), { statusCode: 409 });
        }

        const patientsList = getStoredMockPatients(data);
        const matchedPat = patientsList.find(p => Number(p.id) === targetPatientId);
        const resolvedPatientName = body.patientName || matchedPat?.fullName || matchedPat?.name || currentUserName;
        const initialStatus = (sessionRole === 'receptionist' && body.status === 'confirmed') ? 'confirmed' : 'pending';

        const specialtyObj = getStoredMockSpecialties(data).find(s => Number(s.id) === Number(doctor.specialtyId));
        const serviceId = doctor.serviceId || specialtyObj?.serviceId || 1;
        const serviceObj = getStoredMockServices(data).find(sv => Number(sv.id) === Number(serviceId));
        const price = getServicePrice(data, serviceId);
        const codeNum = Math.floor(1000 + Math.random() * 9000);

        const newAppt = {
            id: Date.now(),
            code: `APT-${codeNum}`,
            patientId: targetPatientId,
            patientName: resolvedPatientName,
            patientPhone: normPhone || '',
            doctorId,
            doctorName: doctor.name,
            specialtyId: doctor.specialtyId,
            specialty: specialtyObj?.name || doctor.specialty,
            serviceId,
            serviceName: serviceObj?.name || 'Khám bệnh',
            room: doctor.room || 'Phòng khám tổng quát',
            date,
            time,
            price,
            status: initialStatus,
            reason,
            notes: (body.notes || '').trim(),
            createdAt: new Date().toISOString()
        };

        allAppts.unshift(newAppt);
        saveStoredAppointments(allAppts);

        if (initialStatus === 'confirmed') {
            pushNotification(data, {
                type: 'appointment_confirmed',
                title: `Đã đặt lịch ${newAppt.code}`,
                message: `Lễ tân đã đặt lịch khám với ${newAppt.doctorName} lúc ${newAppt.time} ngày ${newAppt.date}.`,
                patientId: targetPatientId
            });
            writeAudit({
                action: 'CREATE_APPOINTMENT_BY_RECEPTION',
                entity: 'appointment',
                entityId: newAppt.id,
                after: { code: newAppt.code, patientId: targetPatientId, doctorId, date, time, status: initialStatus },
                reason
            });
        }

        return {
            success: true,
            message: 'Đặt lịch khám thành công',
            data: newAppt
        };
    }

    // PATCH /appointments/:id/cancel
    const cancelApptMatch = path.match(/^\/appointments\/(\d+)\/cancel$/);
    if (cancelApptMatch && method === 'PATCH') {
        const apptId = Number(cancelApptMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const reason = (body.reason || '').trim();
        if (!reason) {
            throw new Error('Vui lòng chọn hoặc nhập lý do hủy lịch.');
        }

        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) {
            throw new Error('Không tìm thấy lịch hẹn.');
        }
        if (['checked_in', 'checked-in', 'in_progress', 'in-progress', 'completed'].includes(appt.status)) {
            throw new Error('Không thể hủy lịch hẹn đang check-in, đang khám hoặc đã hoàn thành.');
        }

        // Kiểm tra chính sách hủy tối thiểu minCancelHours theo Asia/Ho_Chi_Minh (không áp dụng khi byClinic = true)
        if (!body.byClinic && appt.date) {
            const settings = getStoredClinicSettings(data);
            const minHours = Number(settings.minCancelHours ?? 2);
            if (minHours > 0) {
                const apptTimePart = /^\d{2}:\d{2}$/.test(String(appt.time || '')) ? appt.time : '00:00';
                const apptMs = new Date(`${appt.date}T${apptTimePart}:00+07:00`).getTime();
                const nowMs = body.now ? new Date(body.now).getTime() : Date.now();
                if (!Number.isNaN(apptMs) && !Number.isNaN(nowMs)) {
                    const diffHours = (apptMs - nowMs) / 3600000;
                    if (diffHours < minHours) {
                        throw Object.assign(
                            new Error(`Không thể hủy lịch trực tuyến khi còn dưới ${minHours} giờ trước giờ khám. Vui lòng gọi phòng khám (${settings.hotlineDisplay || '1900 1234'}) để được hỗ trợ.`),
                            { statusCode: 409, hotlineDisplay: settings.hotlineDisplay, hotlineTel: settings.hotlineTel }
                        );
                    }
                }
            }
        }

        appt.status = 'cancelled';
        appt.cancelReason = reason;
        appt.cancelledAt = new Date().toISOString();
        if (body.byClinic) {
            appt.clinicChanged = true;
            appt.clinicChangeType = 'cancelled';
            appt.clinicNotice = body.clinicNotice || `Phòng khám đã hủy lịch ${appt.code}: ${reason}`;
            pushNotification(data, {
                type: 'appointment_cancelled',
                title: `Lịch ${appt.code} đã bị hủy bởi phòng khám`,
                message: appt.clinicNotice,
                patientId: appt.patientId || 1
            });
        }

        saveStoredAppointments(allAppts);
        return {
            success: true,
            message: 'Đã hủy lịch hẹn thành công.',
            data: appt
        };
    }

    // PATCH /appointments/:id/reschedule
    const rescheduleMatch = path.match(/^\/appointments\/(\d+)\/reschedule$/);
    if (rescheduleMatch && method === 'PATCH') {
        const apptId = Number(rescheduleMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) {
            throw new Error('Không tìm thấy lịch hẹn.');
        }
        if (!['pending', 'confirmed'].includes(appt.status)) {
            throw new Error('Chỉ được đổi lịch khi lịch đang ở trạng thái chờ xác nhận hoặc đã xác nhận.');
        }

        const nextDoctorId = body.doctorId ? Number(body.doctorId) : Number(appt.doctorId);
        const nextDate = body.date ? String(body.date).trim() : appt.date;
        const nextTime = body.time ? String(body.time).trim() : appt.time;
        const activeStatuses = ['pending', 'confirmed', 'checked-in', 'checked_in', 'in-progress', 'in_progress'];

        const slotTaken = allAppts.some(a =>
            Number(a.id) !== apptId &&
            Number(a.doctorId) === nextDoctorId &&
            a.date === nextDate &&
            a.time === nextTime &&
            activeStatuses.includes(a.status)
        );
        if (slotTaken) {
            throw new Error('Khung giờ này vừa có người đặt. Vui lòng chọn khung giờ khác.');
        }

        const oldDate = appt.date;
        const oldTime = appt.time;

        if (body.doctorId) {
            const doctor = getStoredMockDoctors(data).find(d => Number(d.id) === nextDoctorId);
            const effectiveOnDate = resolveDoctorEffectiveStatus(doctor, nextDate);
            if (!doctor || effectiveOnDate !== 'active') {
                throw new Error('Bác sĩ được chọn hiện không khả dụng vào ngày này.');
            }
            appt.doctorId = doctor.id;
            appt.doctorName = doctor.name;
            appt.specialtyId = doctor.specialtyId;
            appt.specialty = doctor.specialty;
            appt.room = doctor.room || appt.room;
            appt.price = getServicePrice(data, doctor.serviceId);
        }

        appt.date = nextDate;
        appt.time = nextTime;
        if (typeof body.reason === 'string' && body.reason.trim()) {
            appt.reason = body.reason.trim();
        }
        if (typeof body.notes === 'string') {
            appt.notes = body.notes.trim();
        }
        delete appt.needsReschedule;
        if (!body.byClinic) {
            delete appt.clinicNotice;
        }
        appt.updatedAt = new Date().toISOString();

        if (body.byClinic) {
            appt.clinicChanged = true;
            appt.clinicChangeType = 'rescheduled';
            appt.clinicNotice = body.clinicNotice || `Phòng khám đã đổi giờ lịch ${appt.code} từ ${oldTime} (${oldDate}) sang ${appt.time} (${appt.date}).`;
            pushNotification(data, {
                type: 'appointment_rescheduled',
                title: `Phòng khám đổi giờ lịch ${appt.code}`,
                message: appt.clinicNotice,
                patientId: appt.patientId || 1
            });
        } else {
            // Bệnh nhân tự đổi lịch -> đưa về trạng thái pending để phòng khám xác nhận lại
            appt.status = 'pending';
            appt.clinicChanged = false;
            appt.clinicNotice = '';
            pushNotification(data, {
                type: 'appointment_rescheduled',
                title: `Đã đổi lịch ${appt.code}`,
                message: `Lịch ${appt.code} đã được đổi từ ${oldTime} (${oldDate}) sang ${appt.time} (${appt.date}).`,
                patientId: appt.patientId || 1
            });
        }

        saveStoredAppointments(allAppts);
        return {
            success: true,
            message: 'Đã đổi lịch hẹn thành công.',
            data: appt
        };
    }

    // PATCH /appointments/:id/confirm (Lễ tân xác nhận lịch pending)
    const confirmApptMatch = path.match(/^\/appointments\/(\d+)\/confirm$/);
    if (confirmApptMatch && method === 'PATCH') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được xác nhận lịch hẹn.'), { statusCode: 403 });
        }
        const apptId = Number(confirmApptMatch[1]);
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) throw Object.assign(new Error('Không tìm thấy lịch hẹn.'), { statusCode: 404 });
        if (appt.status !== 'pending') {
            throw Object.assign(new Error('Chỉ xác nhận được lịch ở trạng thái chờ xác nhận.'), { statusCode: 409 });
        }
        const beforeStatus = appt.status;
        appt.status = 'confirmed';
        appt.updatedAt = new Date().toISOString();
        saveStoredAppointments(allAppts);
        pushNotification(data, {
            type: 'appointment_confirmed',
            title: `Lịch ${appt.code} đã được xác nhận`,
            message: `Phòng khám đã xác nhận lịch hẹn với ${appt.doctorName} lúc ${appt.time} ngày ${appt.date}.`,
            patientId: appt.patientId || 1
        });
        writeAudit({
            action: 'CONFIRM_APPOINTMENT',
            entity: 'appointment',
            entityId: apptId,
            before: { status: beforeStatus },
            after: { status: 'confirmed' },
            reason: 'Lễ tân xác nhận lịch hẹn'
        });
        return { success: true, data: appt, message: `Đã xác nhận lịch ${appt.code}.` };
    }

    // PATCH /appointments/:id/reject (Lễ tân từ chối lịch pending)
    const rejectApptMatch = path.match(/^\/appointments\/(\d+)\/reject$/);
    if (rejectApptMatch && method === 'PATCH') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được từ chối lịch hẹn.'), { statusCode: 403 });
        }
        const apptId = Number(rejectApptMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const reason = String(body.reason || '').trim();
        if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do từ chối lịch hẹn.'), { statusCode: 400, field: 'reason' });

        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) throw Object.assign(new Error('Không tìm thấy lịch hẹn.'), { statusCode: 404 });
        if (appt.status !== 'pending') {
            throw Object.assign(new Error('Chỉ từ chối được lịch ở trạng thái chờ xác nhận.'), { statusCode: 409 });
        }
        appt.status = 'cancelled';
        appt.cancelReason = reason;
        appt.rejectedByClinic = true;
        appt.cancelledAt = new Date().toISOString();
        saveStoredAppointments(allAppts);
        pushNotification(data, {
            type: 'appointment_cancelled',
            title: `Lịch ${appt.code} không được tiếp nhận`,
            message: `Lịch hẹn ${appt.code} đã bị từ chối: ${reason}`,
            patientId: appt.patientId || 1
        });
        writeAudit({
            action: 'REJECT_APPOINTMENT',
            entity: 'appointment',
            entityId: apptId,
            before: { status: 'pending' },
            after: { status: 'cancelled' },
            reason
        });
        return { success: true, data: appt, message: `Đã từ chối lịch ${appt.code}.` };
    }

    // PATCH /appointments/:id/no-show (Đánh dấu vắng mặt sau giờ khám)
    const noShowMatch = path.match(/^\/appointments\/(\d+)\/no-show$/);
    if (noShowMatch && method === 'PATCH') {
        if (!['receptionist', 'doctor'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền đánh dấu vắng mặt.'), { statusCode: 403 });
        }
        const apptId = Number(noShowMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const reason = String(body.reason || '').trim();
        if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do đánh dấu vắng mặt.'), { statusCode: 400, field: 'reason' });

        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) throw Object.assign(new Error('Không tìm thấy lịch hẹn.'), { statusCode: 404 });
        if (!['pending', 'confirmed'].includes(appt.status)) {
            throw Object.assign(new Error('Chỉ đánh dấu vắng mặt cho lịch chờ xác nhận hoặc đã xác nhận.'), { statusCode: 409 });
        }
        const apptTimePart = /^\d{2}:\d{2}$/.test(String(appt.time || '')) ? appt.time : '00:00';
        const apptMs = new Date(`${appt.date}T${apptTimePart}:00+07:00`).getTime();
        const nowMs = body.now ? new Date(body.now).getTime() : Date.now();
        if (!Number.isNaN(apptMs) && nowMs < apptMs) {
            throw Object.assign(new Error('Chỉ được đánh dấu vắng mặt sau giờ hẹn khám.'), { statusCode: 409 });
        }

        const beforeStatus = appt.status;
        appt.status = 'no_show';
        appt.noShowReason = reason;
        appt.updatedAt = new Date().toISOString();
        saveStoredAppointments(allAppts);
        pushNotification(data, {
            type: 'appointment_no_show',
            title: `Lịch ${appt.code} ghi nhận vắng mặt`,
            message: `Lịch hẹn ${appt.code} ngày ${appt.date} lúc ${appt.time} được ghi nhận vắng mặt.`,
            patientId: appt.patientId || 1
        });
        writeAudit({
            action: 'MARK_NO_SHOW',
            entity: 'appointment',
            entityId: apptId,
            before: { status: beforeStatus },
            after: { status: 'no_show' },
            reason
        });
        return { success: true, data: appt, message: `Đã đánh dấu vắng mặt lịch ${appt.code}.` };
    }

    // POST /appointments/walk-in (Khách đến trực tiếp trong ngày)
    if (path === '/appointments/walk-in' && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được tiếp nhận khách walk-in.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const patientId = Number(body.patientId);
        const doctorId = Number(body.doctorId);
        const reason = String(body.reason || '').trim();
        const checkInNow = body.checkInNow !== false;
        const todayStr = toVnDateStr();
        const nowTimeParts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(new Date());
        const tMap = {};
        nowTimeParts.forEach((p) => { if (p.type !== 'literal') tMap[p.type] = p.value; });
        const timeStr = String(body.time || `${tMap.hour}:${tMap.minute}`).trim();

        if (!patientId || !doctorId || !reason) {
            throw Object.assign(new Error('Vui lòng chọn bệnh nhân, bác sĩ và nhập lý do khám.'), { statusCode: 400 });
        }

        const doctor = getStoredMockDoctors(data).find(d => Number(d.id) === doctorId);
        if (!doctor || resolveDoctorEffectiveStatus(doctor, todayStr) !== 'active') {
            throw Object.assign(new Error('Bác sĩ hiện không có ca trực hôm nay.'), { statusCode: 409 });
        }

        const patientsList = getStoredMockPatients(data);
        const patient = patientsList.find(p => Number(p.id) === patientId);
        if (!patient) throw Object.assign(new Error('Không tìm thấy hồ sơ bệnh nhân.'), { statusCode: 404 });

        const allAppts = getStoredAppointments(data);
        const activeStatuses = ['pending', 'confirmed', 'checked-in', 'checked_in', 'in-progress', 'in_progress'];
        const conflict = allAppts.some(a =>
            Number(a.patientId) === patientId &&
            a.date === todayStr &&
            a.time === timeStr &&
            activeStatuses.includes(a.status)
        );
        if (conflict) {
            throw Object.assign(new Error('Bệnh nhân đã có lịch hẹn trùng khung giờ hôm nay.'), { statusCode: 409 });
        }

        const specialtyObj = getStoredMockSpecialties(data).find(s => Number(s.id) === Number(doctor.specialtyId));
        const serviceId = doctor.serviceId || specialtyObj?.serviceId || 1;
        const serviceObj = getStoredMockServices(data).find(sv => Number(sv.id) === Number(serviceId));
        const price = getServicePrice(data, serviceId);
        const codeNum = Math.floor(1000 + Math.random() * 9000);
        const apptId = Date.now();
        const status = checkInNow ? 'checked_in' : 'confirmed';

        const created = {
            id: apptId,
            code: `APT-${codeNum}`,
            patientId,
            patientName: patient.fullName || patient.name,
            doctorId,
            doctorName: doctor.name,
            specialtyId: doctor.specialtyId,
            specialty: specialtyObj?.name || doctor.specialty,
            serviceId,
            serviceName: serviceObj?.name || 'Khám bệnh',
            room: doctor.room || 'Phòng khám tổng quát',
            date: todayStr,
            time: timeStr,
            price,
            status,
            isWalkIn: true,
            reason,
            createdAt: new Date().toISOString()
        };

        allAppts.unshift(created);
        saveStoredAppointments(allAppts);

        let queueTicket = null;
        if (checkInNow) {
            const t = issueQueueTicket(data, created, { priority: body.priority || 'normal' });
            queueTicket = t.ticketCode;
        }

        pushNotification(data, {
            type: 'appointment_confirmed',
            title: `Tiếp nhận khám trực tiếp ${created.code}`,
            message: checkInNow
                ? `Bạn đã được cấp số thứ tự ${queueTicket || 'mới'} tại ${created.room} (${created.doctorName}).`
                : `Đã tạo lượt khám với ${created.doctorName} hôm nay lúc ${created.time}.`,
            patientId
        });
        writeAudit({
            action: 'CREATE_WALKIN_APPOINTMENT',
            entity: 'appointment',
            entityId: apptId,
            after: { code: created.code, patientId, doctorId, status, queueTicket },
            reason
        });

        return { success: true, data: created, queueTicket, message: `Đã tiếp nhận ${created.code}.` };
    }

    // PATCH /appointments/:id/status (dev & mô phỏng xác nhận / check-in)
    const statusMatch = path.match(/^\/appointments\/(\d+)\/status$/);
    if (statusMatch && method === 'PATCH') {
        const apptId = Number(statusMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const nextStatus = body.status;
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) {
            throw new Error('Không tìm thấy lịch hẹn.');
        }

        appt.status = nextStatus;
        if (nextStatus === 'checked_in' || nextStatus === 'checked-in') {
            issueQueueTicket(data, appt, { priority: body.priority || 'normal' });
        }
        if (nextStatus === 'confirmed') {
            pushNotification(data, {
                type: 'appointment_confirmed',
                title: `Lịch ${appt.code} đã được xác nhận`,
                message: `Phòng khám đã xác nhận lịch hẹn với ${appt.doctorName} lúc ${appt.time}.`,
                patientId: appt.patientId || 1
            });
        }
        saveStoredAppointments(allAppts);
        return { success: true, message: 'Cập nhật trạng thái thành công.', data: appt };
    }

    // POST /queue/check-in (Lễ tân check-in lịch confirmed hôm nay -> cấp số thứ tự)
    if (path === '/queue/check-in' && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được thực hiện check-in.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const apptId = Number(body.appointmentId);
        const todayStr = toVnDateStr();
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) throw Object.assign(new Error('Không tìm thấy lịch hẹn.'), { statusCode: 404 });
        if (appt.status === 'cancelled' || appt.status === 'no_show') {
            throw Object.assign(new Error('Không thể check-in lịch đã hủy hoặc vắng mặt.'), { statusCode: 409 });
        }
        if (appt.status !== 'confirmed') {
            throw Object.assign(new Error('Chỉ được check-in lịch hẹn ở trạng thái Đã xác nhận.'), { statusCode: 409 });
        }
        if (appt.date !== todayStr) {
            throw Object.assign(new Error('Chỉ được check-in lịch hẹn trong ngày hôm nay.'), { statusCode: 409 });
        }
        const existingTicket = getStoredQueueTickets().find(q => Number(q.appointmentId) === apptId && q.date === todayStr);
        if (existingTicket) {
            throw Object.assign(new Error(`Lịch hẹn đã được cấp số ${existingTicket.ticketCode}.`), { statusCode: 409 });
        }

        const ticket = issueQueueTicket(data, appt, { priority: body.priority || 'normal' });
        appt.status = 'checked_in';
        appt.updatedAt = new Date().toISOString();
        saveStoredAppointments(allAppts);

        pushNotification(data, {
            type: 'queue_checkin',
            title: `Đã check-in – Số ${ticket.ticketCode}`,
            message: `Bạn đã được cấp số ${ticket.ticketCode} tại ${ticket.room} (${ticket.doctorName}).`,
            patientId: appt.patientId || 1
        });
        writeAudit({
            action: 'QUEUE_CHECK_IN',
            entity: 'appointment',
            entityId: apptId,
            before: { status: 'confirmed' },
            after: { status: 'checked_in', ticketCode: ticket.ticketCode, priority: ticket.priority },
            reason: 'Lễ tân check-in cấp số thứ tự'
        });
        return { success: true, data: ticket, message: `Đã cấp số ${ticket.ticketCode}.` };
    }

    // GET /queue?doctorId=&date=
    if (path === '/queue' && method === 'GET') {
        if (!['receptionist', 'doctor'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền xem danh sách hàng chờ.'), { statusCode: 403 });
        }
        const targetDate = query.date || toVnDateStr();
        const patientsList = getStoredMockPatients(data);
        let list = getStoredQueueTickets().filter(q => q.date === targetDate);
        if (query.doctorId && query.doctorId !== 'all') {
            list = list.filter(q => Number(q.doctorId) === Number(query.doctorId));
        }
        list.sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
        const enriched = list.map(q => {
            const p = patientsList.find(pt => Number(pt.id) === Number(q.patientId));
            return {
                ...q,
                hasAllergies: Boolean(p && Array.isArray(p.allergies) && p.allergies.length > 0)
            };
        });
        return { success: true, data: enriched };
    }

    // PATCH /queue/reorder
    if (path === '/queue/reorder' && method === 'PATCH') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân được đổi thứ tự hàng chờ.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const reason = String(body.reason || '').trim();
        const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number) : [];
        if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do đổi thứ tự hàng chờ.'), { statusCode: 400, field: 'reason' });
        if (!orderedIds.length) throw Object.assign(new Error('Danh sách thứ tự không hợp lệ.'), { statusCode: 400 });

        const list = getStoredQueueTickets();
        const beforeOrder = list
            .filter(q => orderedIds.includes(Number(q.id)))
            .sort((a, b) => a.orderIndex - b.orderIndex)
            .map(q => q.ticketCode);

        orderedIds.forEach((qid, idx) => {
            const target = list.find(q => Number(q.id) === qid);
            if (target) {
                target.orderIndex = idx + 1;
                target.updatedAt = new Date().toISOString();
            }
        });
        saveStoredQueueTickets(list);

        const afterOrder = orderedIds
            .map(qid => list.find(q => Number(q.id) === qid)?.ticketCode)
            .filter(Boolean);

        writeAudit({
            action: 'REORDER_QUEUE',
            entity: 'appointment',
            entityId: body.doctorId || null,
            before: { order: beforeOrder },
            after: { order: afterOrder },
            reason
        });
        return { success: true, message: 'Đã cập nhật thứ tự hàng chờ.' };
    }

    // PATCH /queue/:id/status (call, start, done, skip, requeue)
    const queueStatusPatchMatch = path.match(/^\/queue\/(\d+)\/status$/);
    if (queueStatusPatchMatch && method === 'PATCH') {
        if (!['receptionist', 'doctor'].includes(getSessionRole())) {
            throw Object.assign(new Error('Không có quyền cập nhật hàng chờ.'), { statusCode: 403 });
        }
        const qid = Number(queueStatusPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const action = String(body.action || '').trim();
        const reason = String(body.reason || '').trim();

        const list = getStoredQueueTickets();
        const idx = list.findIndex(q => Number(q.id) === qid);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy số thứ tự trong hàng chờ.'), { statusCode: 404 });

        const ticket = list[idx];
        const before = { status: ticket.status, callCount: ticket.callCount };
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === Number(ticket.appointmentId));

        if (action === 'call') {
            ticket.callCount = Number(ticket.callCount || 0) + 1;
            ticket.status = 'called';
            ticket.calledAt = new Date().toISOString();
            pushNotification(data, {
                type: 'queue_called',
                title: `Mời số ${ticket.ticketCode} vào khám`,
                message: `Xin mời số ${ticket.ticketCode} vào ${ticket.room} (${ticket.doctorName}).`,
                patientId: ticket.patientId || 1
            });
        } else if (action === 'start') {
            ticket.status = 'in_progress';
            if (appt) appt.status = 'in_progress';
        } else if (action === 'done') {
            ticket.status = 'done';
            if (appt) appt.status = 'completed';
        } else if (action === 'skip') {
            if (Number(ticket.callCount || 0) < 3 && !reason) {
                throw Object.assign(new Error('Cần gọi đủ 3 lần hoặc nhập lý do bỏ lượt.'), { statusCode: 409 });
            }
            ticket.status = 'skipped';
        } else if (action === 'requeue') {
            const maxOrder = list
                .filter(q => q.date === ticket.date && Number(q.doctorId) === Number(ticket.doctorId))
                .reduce((mx, q) => Math.max(mx, Number(q.orderIndex || 0)), 0);
            ticket.status = 'waiting';
            ticket.orderIndex = maxOrder + 1;
        } else {
            throw Object.assign(new Error('Thao tác hàng chờ không hợp lệ.'), { statusCode: 400 });
        }

        ticket.updatedAt = new Date().toISOString();
        list[idx] = ticket;
        saveStoredQueueTickets(list);
        if (appt) saveStoredAppointments(allAppts);

        writeAudit({
            action: `QUEUE_${action.toUpperCase()}`,
            entity: 'appointment',
            entityId: ticket.appointmentId,
            before,
            after: { status: ticket.status, callCount: ticket.callCount, ticketCode: ticket.ticketCode },
            reason: reason || `Thao tác hàng chờ: ${action}`
        });
        return { success: true, data: ticket };
    }

    // GET /queue/display?clinic=... (CÔNG KHAI, không cần đăng nhập, chỉ trả trường đã che)
    if (path === '/queue/display' && method === 'GET') {
        const todayStr = toVnDateStr();
        const docs = getStoredMockDoctors(data).filter(d => d.status === 'active');
        const tickets = getStoredQueueTickets().filter(q => q.date === todayStr);

        const boards = docs.map(doc => {
            const docTickets = tickets
                .filter(t => Number(t.doctorId) === Number(doc.id))
                .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
            const current = docTickets.find(t => t.status === 'called' || t.status === 'in_progress') || null;
            const nextList = docTickets.filter(t => t.status === 'waiting').slice(0, 5);
            return {
                doctorId: doc.id,
                doctorName: doc.name,
                specialty: doc.specialty,
                room: doc.room || 'Phòng khám',
                current: current ? {
                    ticketCode: current.ticketCode,
                    patientInitials: current.patientInitials,
                    status: current.status,
                    calledAt: current.calledAt || null
                } : null,
                next: nextList.map(n => ({
                    ticketCode: n.ticketCode,
                    patientInitials: n.patientInitials,
                    priorityLabel: n.priority !== 'normal' ? n.priorityLabel : null
                }))
            };
        });

        return {
            success: true,
            data: {
                date: todayStr,
                updatedAt: new Date().toISOString(),
                boards
            }
        };
    }

    // GET /queue/status?appointmentId= (Patient Portal đọc cùng nguồn medismart_mock_queue)
    if (path === '/queue/status' && method === 'GET') {
        const apptId = Number(query.appointmentId);
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === apptId);
        if (!appt) {
            throw new Error('Không tìm thấy lịch hẹn để tra cứu hàng chờ.');
        }

        const list = getStoredQueueTickets();
        const myTicket = list.find(q => Number(q.appointmentId) === apptId);
        if (!myTicket) {
            return {
                success: true,
                data: {
                    appointmentId: appt.id,
                    appointmentCode: appt.code,
                    patientInitials: getPatientInitialsOnly(appt.patientName),
                    ticketCode: null,
                    myNumber: 0,
                    currentNumber: 0,
                    currentTicketCode: null,
                    peopleAhead: 0,
                    queueStatus: 'Chưa check-in tại quầy',
                    room: appt.room || 'Phòng khám tổng quát',
                    doctorName: appt.doctorName,
                    updatedAt: new Date().toISOString()
                }
            };
        }

        const docTickets = list
            .filter(q => q.date === myTicket.date && Number(q.doctorId) === Number(myTicket.doctorId))
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
        const currentCalling = docTickets.find(q => q.status === 'called' || q.status === 'in_progress');
        const ahead = docTickets.filter(q =>
            ['waiting', 'called'].includes(q.status) &&
            Number(q.orderIndex) < Number(myTicket.orderIndex) &&
            Number(q.id) !== Number(myTicket.id)
        ).length;

        const queueStatusText =
            myTicket.status === 'called' || myTicket.status === 'in_progress'
                ? 'Đến lượt vào khám'
                : myTicket.status === 'done'
                    ? 'Đã khám xong'
                    : myTicket.status === 'skipped'
                        ? 'Đã bỏ lượt – vui lòng liên hệ lễ tân'
                        : (ahead <= 2 ? 'Sắp đến lượt' : 'Đang chờ gọi số');

        return {
            success: true,
            data: {
                appointmentId: appt.id,
                appointmentCode: appt.code,
                patientInitials: myTicket.patientInitials,
                ticketCode: myTicket.ticketCode,
                myNumber: myTicket.ticketNumber,
                currentNumber: currentCalling ? currentCalling.ticketNumber : 0,
                currentTicketCode: currentCalling ? currentCalling.ticketCode : null,
                peopleAhead: ahead,
                queueStatus: queueStatusText,
                room: myTicket.room,
                doctorName: myTicket.doctorName,
                updatedAt: new Date().toISOString()
            }
        };
    }

    // ═══════════════════════════════════════════════════════════
    // Doctor Portal Endpoints (/doctor/queue, /exams, /prescriptions, /icd10, /patients/:id/records)
    // ═══════════════════════════════════════════════════════════
    const requireDoctorContext = async () => {
        if (getSessionRole() !== 'doctor') {
            throw Object.assign(new Error('Chỉ Bác sĩ được truy cập chức năng khám chữa bệnh.'), { statusCode: 403 });
        }
        const uid = getCurrentSessionUserId();
        const users = await ensureSeededUsersWithHashes(data);
        const curUser = users.find(u => Number(u.id) === Number(uid));
        const linkedDoctorId = findLinkedDoctorIdForUser(data, curUser) || 1;
        return { curUser, doctorId: Number(linkedDoctorId) };
    };

    if (path === '/icd10' && method === 'GET') {
        if (getSessionRole() !== 'doctor') {
            throw Object.assign(new Error('Không có quyền tra cứu mã ICD-10.'), { statusCode: 403 });
        }
        return { success: true, data: searchIcd10(query.q || '') };
    }

    // GET /doctor/dashboard?date=YYYY-MM-DD (Chỉ trả dữ liệu trong phạm vi bác sĩ đăng nhập)
    if (path === '/doctor/dashboard' && method === 'GET') {
        const { doctorId } = await requireDoctorContext();
        const todayStr = toVnDateStr();
        const scheduleDate = query.date ? String(query.date).trim() : todayStr;

        const allAppts = getStoredAppointments(data);
        const docAppts = allAppts.filter(a => Number(a.doctorId) === doctorId);
        const allQueue = getStoredQueueTickets();
        const docQueueToday = allQueue
            .filter(q => (q.date || todayStr) === todayStr && Number(q.doctorId) === doctorId)
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
        const allRecords = getStoredMockMedicalRecords(data);
        const docRecords = allRecords.filter(r => Number(r.doctorId) === doctorId);
        const specialties = getStoredMockSpecialties(data);
        const specMap = new Map(specialties.map(s => [Number(s.id), s]));
        const patients = getStoredMockPatients(data);
        const patMap = new Map(patients.map(p => [Number(p.id), p]));

        const todayAppts = docAppts.filter(a => a.date === todayStr);
        const queueByAppt = new Map(
            allQueue
                .filter(q => Number(q.doctorId) === doctorId && q.appointmentId)
                .map(q => [Number(q.appointmentId), q])
        );

        const waitingTickets = docQueueToday.filter(q => q.status === 'waiting' || q.status === 'called');
        const inProgressTickets = docQueueToday.filter(q => q.status === 'in_progress');
        const doneTickets = docQueueToday.filter(q => q.status === 'done');

        const completedToday = Math.max(
            todayAppts.filter(a => a.status === 'completed').length,
            doneTickets.length
        );
        const inProgressToday = Math.max(
            todayAppts.filter(a => a.status === 'in_progress').length,
            inProgressTickets.length
        );
        const notArrivedToday = todayAppts.filter(a =>
            a.status === 'pending' || a.status === 'confirmed' || a.status === 'no_show'
        ).length;
        const upcomingToday = todayAppts.filter(a => a.status === 'pending' || a.status === 'confirmed').length;

        const schedule = docAppts
            .filter(a => a.date === scheduleDate)
            .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
            .map(a => {
                const q = queueByAppt.get(Number(a.id));
                const spec = specMap.get(Number(a.specialtyId));
                const pat = patMap.get(Number(a.patientId));
                return {
                    id: a.id,
                    code: a.code,
                    date: a.date,
                    time: a.time || '',
                    patientId: a.patientId,
                    patientName: a.patientName || pat?.fullName || 'Bệnh nhân',
                    specialtyId: a.specialtyId,
                    specialty: spec ? `${spec.name}${spec.isActive === false ? ' (đã ngừng)' : ''}` : (a.specialty || 'Chuyên khoa'),
                    reason: a.reason || 'Khám chuyên khoa',
                    status: a.status,
                    ticketCode: q ? q.ticketCode : null
                };
            });

        const nowMs = Date.now();
        const queue = docQueueToday
            .filter(q => q.status === 'waiting' || q.status === 'called' || q.status === 'in_progress')
            .map(q => {
                const pat = patMap.get(Number(q.patientId));
                const appt = docAppts.find(a => Number(a.id) === Number(q.appointmentId));
                const createdMs = q.createdAt ? new Date(q.createdAt).getTime() : nowMs;
                const waitMinutes = Number.isFinite(createdMs) ? Math.max(0, Math.round((nowMs - createdMs) / 60000)) : 0;
                return {
                    id: q.id,
                    ticketCode: q.ticketCode,
                    appointmentId: q.appointmentId,
                    patientId: q.patientId,
                    patientName: q.patientName || pat?.fullName || 'Bệnh nhân',
                    status: q.status,
                    priority: q.priority || 'normal',
                    priorityLabel: q.priorityLabel || 'Thường',
                    waitMinutes,
                    reason: appt?.reason || q.reason || 'Khám chuyên khoa',
                    hasAllergies: Array.isArray(pat?.allergies) && pat.allergies.length > 0
                };
            });

        // Dynamic doctor-scoped notifications
        const notifications = [];
        docQueueToday
            .filter(q => q.status === 'waiting' || q.status === 'called')
            .forEach(q => {
                notifications.push({
                    id: `chk-${q.id}`,
                    type: 'checked_in',
                    title: `Bệnh nhân vừa check-in (${q.ticketCode})`,
                    message: `${q.patientName || 'Bệnh nhân'} đang chờ khám.`,
                    time: q.createdAt || new Date().toISOString(),
                    link: 'queue.html'
                });
            });
        docRecords
            .filter(r => r.examStatus === 'draft')
            .forEach(r => {
                notifications.push({
                    id: `draft-${r.id}`,
                    type: 'draft_record',
                    title: `Hồ sơ cần hoàn thành (${r.code || `HS-${r.id}`})`,
                    message: `Hồ sơ khám của ${r.patientName || 'bệnh nhân'} đang ở trạng thái nháp.`,
                    time: r.updatedAt || r.createdAt || new Date().toISOString(),
                    link: r.appointmentId ? `exam.html?appointmentId=${r.appointmentId}` : 'queue.html'
                });
            });
        todayAppts
            .filter(a => a.status === 'pending' || a.status === 'confirmed')
            .slice(0, 5)
            .forEach(a => {
                notifications.push({
                    id: `new-${a.id}`,
                    type: 'new_appointment',
                    title: `Lịch khám sắp tới (${a.time || ''})`,
                    message: `${a.patientName || 'Bệnh nhân'} • ${a.reason || 'Khám chuyên khoa'}`,
                    time: a.createdAt || `${a.date}T07:00:00+07:00`,
                    link: `exam.html?appointmentId=${a.id}`
                });
            });
        docAppts
            .filter(a => a.status === 'cancelled')
            .slice(0, 5)
            .forEach(a => {
                notifications.push({
                    id: `can-${a.id}`,
                    type: 'cancelled',
                    title: `Lịch bị hủy (${a.code || `APT-${a.id}`})`,
                    message: `${a.patientName || 'Bệnh nhân'} • ${a.date} ${a.time || ''}`,
                    time: a.updatedAt || a.createdAt || new Date().toISOString(),
                    link: null
                });
            });

        // 7-day charts
        const dailySeries = [];
        for (let i = -6; i <= 0; i++) {
            const dStr = addDaysVn(todayStr, i);
            const [, mm, dd] = dStr.split('-');
            const dayAppts = docAppts.filter(a => a.date === dStr && a.status !== 'cancelled');
            const dayCompleted = dayAppts.filter(a => a.status === 'completed').length;
            dailySeries.push({
                key: dStr,
                label: `${dd}/${mm}`,
                total: dayAppts.length,
                completed: dayCompleted
            });
        }

        const weekAppts = docAppts.filter(a => a.date >= addDaysVn(todayStr, -6) && a.date <= todayStr && a.status !== 'cancelled');
        const weekCompleted = weekAppts.filter(a => a.status === 'completed').length;
        const completionRatePct = weekAppts.length > 0 ? Math.round((weekCompleted / weekAppts.length) * 1000) / 10 : 0;

        const specCountMap = new Map();
        docAppts.filter(a => a.status !== 'cancelled').forEach(a => {
            const sid = Number(a.specialtyId || 0);
            specCountMap.set(sid, (specCountMap.get(sid) || 0) + 1);
        });
        const bySpecialty = Array.from(specCountMap.entries()).map(([sid, count]) => {
            const spec = specMap.get(sid);
            return {
                specialtyId: sid,
                name: spec ? `${spec.name}${spec.isActive === false ? ' (đã ngừng)' : ''}` : 'Chuyên khoa',
                count
            };
        });

        return {
            success: true,
            data: {
                doctorId,
                today: todayStr,
                scheduleDate,
                todayStats: {
                    assignedTotal: todayAppts.filter(a => a.status !== 'cancelled').length,
                    waitingCount: waitingTickets.length,
                    inProgressCount: inProgressToday,
                    completedCount: completedToday,
                    notArrivedCount: notArrivedToday,
                    upcomingCount: upcomingToday
                },
                schedule,
                queue,
                notifications,
                charts: {
                    dailyVisits: dailySeries,
                    completionRate: {
                        completed: weekCompleted,
                        total: weekAppts.length,
                        ratePct: completionRatePct
                    },
                    bySpecialty
                }
            }
        };
    }

    if (path === '/doctor/queue' && method === 'GET') {
        const { doctorId } = await requireDoctorContext();
        const todayStr = query.date || toVnDateStr();
        const allTickets = getStoredQueueTickets().filter(q => q.date === todayStr && Number(q.doctorId) === doctorId);
        const patients = getStoredMockPatients(data);
        const appts = getStoredAppointments(data);
        const nowMs = Date.now();

        const enriched = allTickets
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0))
            .map(t => {
                const pat = patients.find(p => Number(p.id) === Number(t.patientId));
                const appt = appts.find(a => Number(a.id) === Number(t.appointmentId));
                const checkedInAt = t.createdAt || null;
                const createdMs = checkedInAt ? new Date(checkedInAt).getTime() : nowMs;
                const waitMinutes = Number.isFinite(createdMs) ? Math.max(0, Math.round((nowMs - createdMs) / 60000)) : 0;
                return {
                    ...t,
                    patientCode: pat?.code || `BN-${String(t.patientId || 0).padStart(3, '0')}`,
                    dob: pat?.dob || '',
                    gender: pat?.gender || '',
                    allergies: pat?.allergies || [],
                    chronicDiseases: pat?.chronicDiseases || [],
                    hasAllergies: Boolean(pat && Array.isArray(pat.allergies) && pat.allergies.length > 0),
                    checkedInAt,
                    waitMinutes,
                    isLongWait: waitMinutes >= 30 && ['waiting', 'called'].includes(t.status),
                    reason: appt?.reason || 'Khám theo hẹn'
                };
            });

        return {
            success: true,
            data: {
                doctorId,
                date: todayStr,
                waitingCount: enriched.filter(t => t.status === 'waiting' || t.status === 'called').length,
                calledCount: enriched.filter(t => t.status === 'called').length,
                inProgressCount: enriched.filter(t => t.status === 'in_progress').length,
                doneCount: enriched.filter(t => t.status === 'done').length,
                skippedCount: enriched.filter(t => t.status === 'skipped').length,
                tickets: enriched
            }
        };
    }

    const docQueueActMatch = path.match(/^\/doctor\/queue\/(\d+)\/(call|start|done|skip)$/);
    if (docQueueActMatch && method === 'POST') {
        const { doctorId } = await requireDoctorContext();
        const qid = Number(docQueueActMatch[1]);
        const action = docQueueActMatch[2];
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});

        const list = getStoredQueueTickets();
        const idx = list.findIndex(q => Number(q.id) === qid);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy lượt hàng chờ.'), { statusCode: 404 });
        const ticket = list[idx];
        if (Number(ticket.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền thao tác trên hàng chờ của bác sĩ khác.'), { statusCode: 403 });
        }

        if (action === 'call' || action === 'start') {
            const activeOther = list.find(q =>
                q.date === ticket.date &&
                Number(q.doctorId) === doctorId &&
                q.status === 'in_progress' &&
                Number(q.id) !== qid
            );
            if (activeOther && !body.confirmSwitch) {
                throw Object.assign(
                    new Error(`Đang có bệnh nhân ${activeOther.ticketCode} (${activeOther.patientName}) đang khám. Vui lòng hoàn tất hoặc xác nhận chuyển ca.`),
                    { statusCode: 409, activeTicket: activeOther }
                );
            }
        }

        const before = { status: ticket.status, callCount: ticket.callCount };
        const allAppts = getStoredAppointments(data);
        const appt = allAppts.find(a => Number(a.id) === Number(ticket.appointmentId));

        if (action === 'call') {
            ticket.callCount = Number(ticket.callCount || 0) + 1;
            ticket.status = 'called';
            ticket.calledAt = new Date().toISOString();
            pushNotification(data, {
                type: 'queue_called',
                title: `Mời số ${ticket.ticketCode} vào khám`,
                message: `Bác sĩ ${ticket.doctorName} mời số ${ticket.ticketCode} vào ${ticket.room}.`,
                patientId: ticket.patientId || 1
            });
        } else if (action === 'start') {
            ticket.status = 'in_progress';
            if (!ticket.calledAt) ticket.calledAt = new Date().toISOString();
            if (appt) appt.status = 'in_progress';
        } else if (action === 'done') {
            if (ticket.status === 'done') {
                return { success: true, data: ticket, message: 'Lượt khám đã hoàn thành.' };
            }
            ticket.status = 'done';
            if (appt) {
                appt.status = 'completed';
                appt.updatedAt = new Date().toISOString();
            }
        } else if (action === 'skip') {
            if (Number(ticket.callCount || 0) < 3 && !String(body.reason || '').trim()) {
                throw Object.assign(new Error('Cần gọi đủ 3 lần hoặc nhập lý do bỏ lượt.'), { statusCode: 409 });
            }
            ticket.status = 'skipped';
            ticket.skipReason = String(body.reason || '').trim() || 'Gọi quá 3 lần không có mặt';
        }

        ticket.updatedAt = new Date().toISOString();
        list[idx] = ticket;
        saveStoredQueueTickets(list);
        if (appt) saveStoredAppointments(allAppts);

        writeAudit({
            action: `DOCTOR_QUEUE_${action.toUpperCase()}`,
            entity: 'appointment',
            entityId: ticket.appointmentId,
            before,
            after: { status: ticket.status, callCount: ticket.callCount, ticketCode: ticket.ticketCode },
            reason: String(body.reason || `Bác sĩ ${action} số ${ticket.ticketCode}`)
        });
        return { success: true, data: ticket };
    }

    // POST /exams (tạo hoặc mở hồ sơ khám nháp từ appointmentId)
    if (path === '/exams' && method === 'POST') {
        const { doctorId } = await requireDoctorContext();
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const appointmentId = Number(body.appointmentId);
        const appts = getStoredAppointments(data);
        const appt = appts.find(a => Number(a.id) === appointmentId);
        if (!appt) throw Object.assign(new Error('Không tìm thấy lịch hẹn để khám.'), { statusCode: 404 });
        if (Number(appt.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền khám cho lịch hẹn của bác sĩ khác.'), { statusCode: 403 });
        }

        const records = getStoredMockMedicalRecords(data);
        let existing = records.find(r => Number(r.appointmentId) === appointmentId);
        if (!existing) {
            const nextId = records.reduce((mx, r) => Math.max(mx, Number(r.id) || 0), 0) + 1;
            const doc = getStoredMockDoctors(data).find(d => Number(d.id) === doctorId);
            const pat = getStoredMockPatients(data).find(p => Number(p.id) === Number(appt.patientId || 1));
            existing = {
                id: nextId,
                code: `BA-${toVnDateStr().slice(0, 4)}-${String(nextId).padStart(3, '0')}`,
                appointmentId,
                appointmentCode: appt.code,
                patientId: Number(appt.patientId || 1),
                patientName: pat?.fullName || (appt.patientName && appt.patientName !== 'Bệnh nhân' ? appt.patientName : '') || 'Bệnh nhân',
                date: appt.date || toVnDateStr(),
                doctorId,
                doctorName: doc?.name || appt.doctorName,
                specialtyId: Number(appt.specialtyId || doc?.specialtyId || 1),
                specialty: appt.specialty || doc?.specialty || 'Khám bệnh',
                room: appt.room || doc?.room || 'Phòng 101',
                serviceId: appt.serviceId || 1,
                servicePrice: appt.price || getServicePrice(data, appt.serviceId || 1),
                reason: appt.reason || '',
                symptoms: '',
                vitalSigns: { pulse: '', systolic: '', diastolic: '', temperature: '', spO2: '', weight: '' },
                icd10List: [],
                primaryIcd10: '',
                diagnosis: '',
                conclusion: '',
                treatmentPlan: '',
                advice: '',
                hasPrescription: false,
                prescriptionId: null,
                examStatus: 'draft',
                addendums: [],
                editHistory: [],
                createdAt: new Date().toISOString()
            };
            records.unshift(existing);
            saveStoredMockMedicalRecords(records);
        } else {
            const pat = getStoredMockPatients(data).find(p => Number(p.id) === Number(existing.patientId || appt.patientId));
            if (pat?.fullName && (!existing.patientName || existing.patientName === 'Bệnh nhân')) {
                existing.patientName = pat.fullName;
            }
            if ((!existing.reason || !String(existing.reason).trim()) && appt.reason) {
                existing.reason = appt.reason;
            }
        }

        writeAccessLog({
            action: 'VIEW_RECORD',
            entity: 'record',
            entityId: existing.id,
            reason: 'Bác sĩ mở màn hình khám bệnh'
        });

        const patients = getStoredMockPatients(data);
        const patient = patients.find(p => Number(p.id) === Number(existing.patientId));
        const prescriptions = getStoredMockPrescriptions(data);
        const prescription = existing.prescriptionId
            ? prescriptions.find(pr => Number(pr.id) === Number(existing.prescriptionId)) || null
            : null;

        return {
            success: true,
            data: { exam: existing, patient, prescription }
        };
    }

    // PATCH /exams/:id (Lưu nháp — chặn nếu đã xác nhận)
    const examPatchMatch = path.match(/^\/exams\/(\d+)$/);
    if (examPatchMatch && method === 'PATCH') {
        const { doctorId } = await requireDoctorContext();
        const examId = Number(examPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const records = getStoredMockMedicalRecords(data);
        const idx = records.findIndex(r => Number(r.id) === examId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ khám.'), { statusCode: 404 });
        const exam = records[idx];
        if (Number(exam.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền sửa hồ sơ của bác sĩ khác.'), { statusCode: 403 });
        }
        if (exam.examStatus !== 'draft') {
            throw Object.assign(new Error('Hồ sơ đã xác nhận chỉ được bổ sung có dấu vết, không được sửa trực tiếp.'), { statusCode: 409 });
        }

        const updated = {
            ...exam,
            reason: body.reason !== undefined ? body.reason : exam.reason,
            symptoms: body.symptoms !== undefined ? body.symptoms : exam.symptoms,
            symptomOnset: body.symptomOnset !== undefined ? body.symptomOnset : exam.symptomOnset,
            medicalHistory: body.medicalHistory !== undefined ? body.medicalHistory : exam.medicalHistory,
            vitalSigns: body.vitalSigns !== undefined ? body.vitalSigns : exam.vitalSigns,
            clinicalExam: body.clinicalExam !== undefined ? body.clinicalExam : exam.clinicalExam,
            icd10List: Array.isArray(body.icd10List) ? body.icd10List : exam.icd10List,
            primaryIcd10: body.primaryIcd10 !== undefined ? body.primaryIcd10 : exam.primaryIcd10,
            diagnosis: body.diagnosis !== undefined ? body.diagnosis : exam.diagnosis,
            secondaryDiagnosis: body.secondaryDiagnosis !== undefined ? body.secondaryDiagnosis : exam.secondaryDiagnosis,
            clinicalNotes: body.clinicalNotes !== undefined ? body.clinicalNotes : exam.clinicalNotes,
            orderedServices: Array.isArray(body.orderedServices) ? body.orderedServices : exam.orderedServices,
            servicesTotal: body.servicesTotal !== undefined ? Number(body.servicesTotal || 0) : exam.servicesTotal,
            conclusion: body.conclusion !== undefined ? body.conclusion : exam.conclusion,
            treatmentPlan: body.treatmentPlan !== undefined ? body.treatmentPlan : exam.treatmentPlan,
            advice: body.advice !== undefined ? body.advice : exam.advice,
            updatedAt: new Date().toISOString()
        };
        records[idx] = updated;
        saveStoredMockMedicalRecords(records);

        writeAudit({
            action: 'SAVE_EXAM_DRAFT',
            entity: 'record',
            entityId: examId,
            after: { code: updated.code, examStatus: 'draft' },
            reason: 'Bác sĩ lưu nháp hồ sơ khám'
        });
        return { success: true, data: updated, message: 'Đã lưu nháp hồ sơ khám.' };
    }

    // POST /exams/:id/complete (Hoàn tất khám -> khóa hồ sơ, appointment completed, queue done, thông báo BN)
    const examCompleteMatch = path.match(/^\/exams\/(\d+)\/complete$/);
    if (examCompleteMatch && method === 'POST') {
        const { doctorId } = await requireDoctorContext();
        const examId = Number(examCompleteMatch[1]);
        const records = getStoredMockMedicalRecords(data);
        const idx = records.findIndex(r => Number(r.id) === examId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ khám.'), { statusCode: 404 });
        const exam = records[idx];
        if (Number(exam.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền hoàn tất hồ sơ của bác sĩ khác.'), { statusCode: 403 });
        }
        if (!String(exam.diagnosis || '').trim() || !String(exam.conclusion || '').trim()) {
            throw Object.assign(new Error('Vui lòng nhập đầy đủ chẩn đoán và kết luận trước khi hoàn tất khám.'), { statusCode: 400 });
        }

        const v = exam.vitalSigns || {};
        const vitalSummary = {
            heartRate: v.pulse ? `${v.pulse} bpm` : (v.heartRate || '—'),
            bloodPressure: (v.systolic && v.diastolic) ? `${v.systolic}/${v.diastolic} mmHg` : (v.bloodPressure || '—'),
            temperature: v.temperature ? `${v.temperature}°C` : '—',
            spO2: v.spO2 ? `${v.spO2}%` : '—',
            weight: v.weight ? `${v.weight} kg` : '—'
        };

        const confirmedAt = new Date().toISOString();
        records[idx] = {
            ...exam,
            vitalSigns: { ...v, ...vitalSummary },
            examStatus: 'confirmed',
            confirmedAt,
            updatedAt: confirmedAt
        };
        saveStoredMockMedicalRecords(records);

        // Update appointment -> completed
        const appts = getStoredAppointments(data);
        const appt = appts.find(a => Number(a.id) === Number(exam.appointmentId));
        if (appt) {
            appt.status = 'completed';
            appt.updatedAt = confirmedAt;
            saveStoredAppointments(appts);
        }

        // Update queue ticket -> done
        const qList = getStoredQueueTickets();
        const qItem = qList.find(q => Number(q.appointmentId) === Number(exam.appointmentId));
        if (qItem) {
            qItem.status = 'done';
            qItem.updatedAt = confirmedAt;
            saveStoredQueueTickets(qList);
        }

        // Chốt đơn thuốc nếu có -> 'pending' (chưa cấp phát)
        if (exam.prescriptionId) {
            const pList = getStoredMockPrescriptions(data);
            const pIdx = pList.findIndex(p => Number(p.id) === Number(exam.prescriptionId));
            if (pIdx !== -1) {
                pList[pIdx] = { ...pList[pIdx], status: 'active', dispenseStatus: pList[pIdx].dispenseStatus || 'pending' };
                saveStoredMockPrescriptions(pList);
            }
        }

        pushNotification(data, {
            type: 'record_ready',
            title: `Kết quả khám ${exam.code} đã sẵn sàng`,
            message: `Bác sĩ ${exam.doctorName} đã hoàn tất khám. Bạn có thể xem tóm tắt và đơn thuốc tại mục Hồ sơ khám.`,
            link: `records.html?id=${exam.appointmentId}`,
            patientId: exam.patientId || 1
        });
        writeAudit({
            action: 'COMPLETE_EXAM',
            entity: 'record',
            entityId: examId,
            before: { examStatus: 'draft' },
            after: { examStatus: 'confirmed', code: exam.code },
            reason: 'Bác sĩ hoàn tất khám và xác nhận hồ sơ'
        });

        return { success: true, data: records[idx], message: 'Đã hoàn tất khám bệnh.' };
    }

    // POST /exams/:id/addendum (Bổ sung có dấu vết cho hồ sơ đã xác nhận)
    const examAddendumMatch = path.match(/^\/exams\/(\d+)\/addendum$/);
    if (examAddendumMatch && method === 'POST') {
        const { curUser, doctorId } = await requireDoctorContext();
        const examId = Number(examAddendumMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const reason = String(body.reason || '').trim();
        const content = String(body.content || '').trim();
        if (!reason || !content) {
            throw Object.assign(new Error('Vui lòng nhập đầy đủ lý do và nội dung bổ sung.'), { statusCode: 400 });
        }

        const records = getStoredMockMedicalRecords(data);
        const idx = records.findIndex(r => Number(r.id) === examId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ khám.'), { statusCode: 404 });
        const exam = records[idx];
        if (Number(exam.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền bổ sung hồ sơ của bác sĩ khác.'), { statusCode: 403 });
        }
        if (exam.examStatus !== 'confirmed') {
            throw Object.assign(new Error('Chỉ bổ sung cho hồ sơ đã xác nhận.'), { statusCode: 409 });
        }

        const entry = {
            id: Date.now(),
            authorId: curUser?.id || doctorId,
            authorName: curUser?.fullName || exam.doctorName,
            createdAt: new Date().toISOString(),
            reason,
            content
        };
        const addendums = [...(exam.addendums || []), entry];
        records[idx] = { ...exam, addendums };
        saveStoredMockMedicalRecords(records);

        writeAudit({
            action: 'ADD_EXAM_ADDENDUM',
            entity: 'record',
            entityId: examId,
            after: { code: exam.code, addendumId: entry.id },
            reason
        });
        return { success: true, data: records[idx], message: 'Đã bổ sung ghi chú vào hồ sơ.' };
    }

    // GET /patients/:id/records (Bác sĩ xem lịch sử khám — kiểm tra liên kết bác sĩ & ghi writeAccessLog)
    // GET /doctor/history (Danh sách lịch sử khám thuộc phạm vi phân quyền bác sĩ)
    if (path === '/doctor/history' && method === 'GET') {
        const { doctorId } = await requireDoctorContext();
        const todayStr = toVnDateStr();
        const appts = getStoredAppointments(data);
        const queue = getStoredQueueTickets();
        const records = getStoredMockMedicalRecords(data);
        const patients = getStoredMockPatients(data);
        const patMap = new Map(patients.map(p => [Number(p.id), p]));
        const specialties = getStoredMockSpecialties(data);
        const specMap = new Map(specialties.map(s => [Number(s.id), s]));

        // Authorized patient IDs for this doctor
        const allowedPatientIds = new Set();
        appts.filter(a => Number(a.doctorId) === doctorId && a.date === todayStr).forEach(a => allowedPatientIds.add(Number(a.patientId)));
        queue.filter(q => Number(q.doctorId) === doctorId && q.date === todayStr).forEach(q => allowedPatientIds.add(Number(q.patientId)));
        records.filter(r => Number(r.doctorId) === doctorId).forEach(r => allowedPatientIds.add(Number(r.patientId)));

        if (query.patientId) {
            const reqPid = Number(query.patientId);
            if (!allowedPatientIds.has(reqPid)) {
                throw Object.assign(new Error('Bệnh nhân không thuộc phạm vi khám hôm nay hoặc lịch sử khám của bạn.'), { statusCode: 403 });
            }
            writeAccessLog({
                action: 'VIEW_RECORD',
                entity: 'record',
                entityId: reqPid,
                reason: `Bác sĩ xem lịch sử hồ sơ bệnh nhân #${reqPid}`
            });
        }

        let list = records
            .filter(r => Number(r.doctorId) === doctorId || allowedPatientIds.has(Number(r.patientId)))
            .map(r => {
                const detail = buildRecordDetail(data, r);
                const pat = patMap.get(Number(r.patientId));
                const spec = specMap.get(Number(r.specialtyId));
                return {
                    ...detail,
                    patientCode: pat?.code || `BN-${String(r.patientId || 0).padStart(3, '0')}`,
                    patientName: pat?.fullName || (r.patientName && r.patientName !== 'Bệnh nhân' ? r.patientName : '') || 'Bệnh nhân',
                    patientPhone: pat?.phone || '',
                    patientDob: pat?.dob || '',
                    patientGender: pat?.gender || '',
                    allergies: pat?.allergies || [],
                    chronicDiseases: pat?.chronicDiseases || [],
                    specialty: spec ? `${spec.name}${spec.isActive === false ? ' (đã ngừng)' : ''}` : (r.specialty || 'Chuyên khoa'),
                    examStatus: r.examStatus || 'confirmed'
                };
            })
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

        if (query.patientId) {
            list = list.filter(r => Number(r.patientId) === Number(query.patientId));
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            list = list.filter(r =>
                String(r.code || '').toLowerCase().includes(q)
                || String(r.patientName || '').toLowerCase().includes(q)
                || String(r.patientCode || '').toLowerCase().includes(q)
                || String(r.diagnosis || '').toLowerCase().includes(q)
                || String(r.secondaryDiagnosis || '').toLowerCase().includes(q)
            );
        }
        if (query.date) {
            list = list.filter(r => r.date === String(query.date).trim());
        }
        if (query.from) {
            list = list.filter(r => String(r.date || '') >= String(query.from).trim());
        }
        if (query.to) {
            list = list.filter(r => String(r.date || '') <= String(query.to).trim());
        }
        if (query.specialtyId && query.specialtyId !== 'all') {
            list = list.filter(r => String(r.specialtyId || '') === String(query.specialtyId));
        }

        return {
            success: true,
            data: {
                records: list,
                specialties: specialties.map(s => ({ id: s.id, name: `${s.name}${s.isActive === false ? ' (đã ngừng)' : ''}` }))
            }
        };
    }

    const examDeleteMatch = path.match(/^\/(exams|records)\/(\d+)$/);
    if (examDeleteMatch && method === 'DELETE') {
        throw Object.assign(new Error('Không được phép xóa hồ sơ bệnh án.'), { statusCode: 405 });
    }

    const patRecordsMatch = path.match(/^\/patients\/(\d+)\/records$/);
    if (patRecordsMatch && method === 'GET') {
        const { doctorId } = await requireDoctorContext();
        const pid = Number(patRecordsMatch[1]);
        const todayStr = toVnDateStr();
        const appts = getStoredAppointments(data);
        const queue = getStoredQueueTickets();
        const records = getStoredMockMedicalRecords(data);

        const hasRelationship =
            appts.some(a => Number(a.patientId) === pid && Number(a.doctorId) === doctorId && a.date === todayStr) ||
            queue.some(q => Number(q.patientId) === pid && Number(q.doctorId) === doctorId && q.date === todayStr) ||
            records.some(r => Number(r.patientId) === pid && Number(r.doctorId) === doctorId);

        if (!hasRelationship) {
            throw Object.assign(new Error('Bệnh nhân không thuộc phạm vi khám hôm nay hoặc lịch sử khám của bạn.'), { statusCode: 403 });
        }

        writeAccessLog({
            action: 'VIEW_RECORD',
            entity: 'record',
            entityId: pid,
            reason: `Bác sĩ xem lịch sử hồ sơ bệnh nhân #${pid}`
        });

        const patients = getStoredMockPatients(data);
        const patient = patients.find(p => Number(p.id) === pid);
        const patRecords = records
            .filter(r => Number(r.patientId) === pid && r.examStatus !== 'draft')
            .map(r => buildRecordDetail(data, r))
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

        return {
            success: true,
            data: { patient, records: patRecords }
        };
    }

    // POST /prescriptions & PATCH /prescriptions/:id (Kiểm tra dị ứng & trùng hoạt chất ở API)
    if (path === '/prescriptions' && method === 'POST') {
        const { doctorId } = await requireDoctorContext();
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const examId = Number(body.examId);
        const records = getStoredMockMedicalRecords(data);
        const examIdx = records.findIndex(r => Number(r.id) === examId);
        if (examIdx === -1) throw Object.assign(new Error('Không tìm thấy hồ sơ khám.'), { statusCode: 404 });
        const exam = records[examIdx];
        if (Number(exam.doctorId) !== doctorId) {
            throw Object.assign(new Error('Không có quyền kê đơn cho hồ sơ của bác sĩ khác.'), { statusCode: 403 });
        }

        const patients = getStoredMockPatients(data);
        const patient = patients.find(p => Number(p.id) === Number(exam.patientId));
        const catalog = getStoredReportMedicines(data);
        const incomingMeds = Array.isArray(body.medicines) ? body.medicines : [];
        if (!incomingMeds.length) {
            throw Object.assign(new Error('Đơn thuốc phải có ít nhất 1 thuốc.'), { statusCode: 400 });
        }

        const safety = checkPrescriptionSafety({
            medicines: incomingMeds,
            allergies: patient?.allergies || [],
            drugCatalog: catalog
        });
        const bypassReason = String(body.bypassWarningReason || '').trim();
        if (safety.hasWarnings && !bypassReason) {
            throw Object.assign(new Error('Phát hiện cảnh báo dị ứng hoặc trùng hoạt chất. Vui lòng nhập lý do nếu vẫn kê.'), {
                statusCode: 409,
                safety
            });
        }

        const enrichedMeds = incomingMeds.map(m => {
            const cat = catalog.find(c => Number(c.id) === Number(m.id || m.medicineId)) || {};
            const meta = inferMedicineClinicalMeta({ ...cat, ...m });
            return {
                id: cat.id || m.id,
                name: cat.name || m.name,
                strength: m.strength || cat.strength || '',
                unit: m.unit || cat.unit || 'Viên',
                unitPrice: Number(cat.price ?? m.unitPrice ?? 2000),
                dosage: m.dosage || '1 viên/lần',
                frequency: m.frequency || 'Ngày 2 lần',
                route: m.route || 'Uống sau ăn',
                days: Number(m.days || 5),
                quantity: Number(m.quantity || 1),
                note: m.note || '',
                ingredient: meta.ingredient,
                drugClass: meta.drugClass
            };
        });

        const list = getStoredMockPrescriptions(data);
        const nextPid = list.reduce((mx, p) => Math.max(mx, Number(p.id) || 0), 0) + 1;
        const created = {
            id: nextPid,
            code: `DT-${toVnDateStr().slice(0, 4)}-${String(nextPid).padStart(3, '0')}`,
            recordId: exam.id,
            appointmentId: exam.appointmentId,
            patientId: exam.patientId,
            patientName: exam.patientName,
            doctorId,
            doctorName: exam.doctorName,
            date: exam.date || toVnDateStr(),
            diagnosis: exam.diagnosis || '',
            dispenseStatus: 'pending',
            status: 'active',
            instructions: String(body.instructions || '').trim(),
            medicines: enrichedMeds,
            bypassedWarnings: safety.hasWarnings,
            bypassWarningReason: safety.hasWarnings ? bypassReason : '',
            createdAt: new Date().toISOString()
        };
        list.unshift(created);
        saveStoredMockPrescriptions(list);

        records[examIdx] = { ...exam, hasPrescription: true, prescriptionId: created.id };
        saveStoredMockMedicalRecords(records);

        if (safety.hasWarnings) {
            writeAudit({
                action: 'BYPASS_PRESCRIPTION_WARNING',
                entity: 'record',
                entityId: exam.id,
                after: { prescriptionCode: created.code, safety },
                reason: bypassReason
            });
        }
        writeAudit({
            action: 'CREATE_PRESCRIPTION',
            entity: 'record',
            entityId: exam.id,
            after: { prescriptionCode: created.code, itemsCount: enrichedMeds.length },
            reason: 'Bác sĩ kê đơn thuốc'
        });

        return { success: true, data: created, message: `Đã lưu đơn thuốc ${created.code}.` };
    }

    const rxPatchMatch = path.match(/^\/prescriptions\/(\d+)$/);
    if (rxPatchMatch && method === 'PATCH') {
        const { doctorId } = await requireDoctorContext();
        const rxId = Number(rxPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredMockPrescriptions(data);
        const idx = list.findIndex(p => Number(p.id) === rxId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy đơn thuốc.'), { statusCode: 404 });
        const rx = list[idx];
        if (Number(rx.doctorId) !== doctorId && rx.doctorName !== getStoredMockDoctors(data).find(d => Number(d.id) === doctorId)?.name) {
            throw Object.assign(new Error('Không có quyền sửa đơn thuốc của bác sĩ khác.'), { statusCode: 403 });
        }
        if (rx.dispenseStatus === 'dispensed') {
            throw Object.assign(new Error('Đơn thuốc đã được dược sĩ cấp phát, không thể sửa.'), { statusCode: 409 });
        }

        const patients = getStoredMockPatients(data);
        const patient = patients.find(p => Number(p.id) === Number(rx.patientId));
        const catalog = getStoredReportMedicines(data);
        const incomingMeds = Array.isArray(body.medicines) ? body.medicines : rx.medicines;

        const safety = checkPrescriptionSafety({
            medicines: incomingMeds,
            allergies: patient?.allergies || [],
            drugCatalog: catalog
        });
        const bypassReason = String(body.bypassWarningReason || rx.bypassWarningReason || '').trim();
        if (safety.hasWarnings && !bypassReason) {
            throw Object.assign(new Error('Phát hiện cảnh báo dị ứng hoặc trùng hoạt chất. Vui lòng nhập lý do.'), { statusCode: 409, safety });
        }

        const enrichedMeds = incomingMeds.map(m => {
            const cat = catalog.find(c => Number(c.id) === Number(m.id || m.medicineId)) || {};
            const meta = inferMedicineClinicalMeta({ ...cat, ...m });
            return {
                id: cat.id || m.id,
                name: cat.name || m.name,
                strength: m.strength || cat.strength || '',
                unit: m.unit || cat.unit || 'Viên',
                unitPrice: Number(m.unitPrice ?? cat.price ?? 2000),
                dosage: m.dosage || '1 viên/lần',
                frequency: m.frequency || 'Ngày 2 lần',
                route: m.route || 'Uống sau ăn',
                days: Number(m.days || 5),
                quantity: Number(m.quantity || 1),
                note: m.note || '',
                ingredient: meta.ingredient,
                drugClass: meta.drugClass
            };
        });

        list[idx] = {
            ...rx,
            medicines: enrichedMeds,
            instructions: body.instructions !== undefined ? body.instructions : rx.instructions,
            bypassedWarnings: safety.hasWarnings,
            bypassWarningReason: safety.hasWarnings ? bypassReason : '',
            updatedAt: new Date().toISOString()
        };
        saveStoredMockPrescriptions(list);
        return { success: true, data: list[idx], message: 'Đã cập nhật đơn thuốc.' };
    }

    // GET /invoices, GET /invoices/:id, POST /invoices, POST /invoices/:id/payments (MOCK ONLY)
    if (path === '/invoices' && method === 'GET') {
        const role = getSessionRole();
        if (!['receptionist', 'admin'].includes(role)) {
            throw Object.assign(new Error('Không có quyền xem danh sách hóa đơn'), { statusCode: 403 });
        }
        let list = getStoredInvoicesAll(data)
            .map(inv => normalizeInvoiceRecord(inv, data))
            .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            list = list.filter(inv =>
                String(inv.code || '').toLowerCase().includes(q)
                || String(inv.patientName || '').toLowerCase().includes(q)
                || String(inv.patientCode || '').toLowerCase().includes(q)
                || String(inv.appointmentCode || '').toLowerCase().includes(q)
            );
        }
        if (query.date) {
            const d = String(query.date).trim();
            list = list.filter(inv => toVnDateStr(inv.createdAt) === d);
        }
        if (query.status && query.status !== 'all') {
            list = list.filter(inv => inv.status === query.status);
        }
        if (query.method && query.method !== 'all') {
            list = list.filter(inv => Array.isArray(inv.payments) && inv.payments.some(p => p.method === query.method));
        }

        const summary = {
            totalCount: list.length,
            totalAmount: list.reduce((s, inv) => s + Number(inv.total || 0), 0),
            paidAmount: list.reduce((s, inv) => s + Number(inv.paidAmount || 0), 0),
            remainingAmount: list.reduce((s, inv) => s + Number(inv.remainingAmount || 0), 0),
            unpaidCount: list.filter(inv => inv.status === 'unpaid').length,
            partialCount: list.filter(inv => inv.status === 'partially_paid').length,
            paidCount: list.filter(inv => inv.status === 'paid').length
        };

        return { success: true, data: list, summary };
    }

    const invoiceDetailMatch = path.match(/^\/invoices\/(\d+)$/);
    if (invoiceDetailMatch && method === 'GET') {
        const role = getSessionRole();
        if (!['receptionist', 'admin'].includes(role)) {
            throw Object.assign(new Error('Không có quyền xem chi tiết hóa đơn'), { statusCode: 403 });
        }
        const id = Number(invoiceDetailMatch[1]);
        const found = getStoredInvoicesAll(data).find(inv => Number(inv.id) === id);
        if (!found) throw Object.assign(new Error('Không tìm thấy hóa đơn.'), { statusCode: 404 });
        return { success: true, data: normalizeInvoiceRecord(found, data) };
    }

    if (path === '/invoices' && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân mới được lập hóa đơn'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const patientId = Number(body.patientId);
        if (!patientId) {
            throw Object.assign(new Error('Vui lòng chọn bệnh nhân.'), { statusCode: 400 });
        }
        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (rawItems.length === 0) {
            throw Object.assign(new Error('Hóa đơn phải có ít nhất 1 dịch vụ hoặc khoản phí.'), { statusCode: 400 });
        }

        const list = getStoredInvoicesAll(data);
        const appointmentId = body.appointmentId ? Number(body.appointmentId) : null;
        if (appointmentId) {
            const dup = list.find(inv => Number(inv.appointmentId) === appointmentId && inv.status !== 'refunded');
            if (dup) {
                throw Object.assign(
                    new Error(`Lịch khám này đã có hóa đơn ${dup.code}, không thể tạo trùng.`),
                    { statusCode: 409 }
                );
            }
        }

        const items = rawItems.map((it) => {
            const name = String(it.name || '').trim();
            const unitPrice = Number(it.unitPrice ?? it.price ?? 0);
            const quantity = Number(it.quantity ?? 1);
            if (!name) throw Object.assign(new Error('Tên dịch vụ/khoản phí không được để trống.'), { statusCode: 400 });
            if (!Number.isFinite(unitPrice) || unitPrice < 0) {
                throw Object.assign(new Error('Đơn giá không được âm.'), { statusCode: 400 });
            }
            if (!Number.isInteger(quantity) || quantity < 1) {
                throw Object.assign(new Error('Số lượng phải là số nguyên >= 1.'), { statusCode: 400 });
            }
            return {
                serviceId: it.serviceId ? Number(it.serviceId) : null,
                name,
                category: it.category || 'service',
                unitPrice,
                price: unitPrice,
                quantity,
                amount: unitPrice * quantity
            };
        });

        const total = items.reduce((s, it) => s + it.amount, 0);
        const patients = getStoredMockPatients(data);
        const pat = patients.find(p => Number(p.id) === patientId);
        const appts = getStoredAppointments(data);
        const appt = appointmentId ? appts.find(a => Number(a.id) === appointmentId) : null;

        let staffId = 3;
        let staffName = 'Nguyễn Thị Lễ Tân';
        try {
            const u = JSON.parse(localStorage.getItem('medismart_user') || '{}');
            if (u?.id) staffId = u.id;
            if (u?.fullName) staffName = u.fullName;
        } catch (e) {}

        const year = toVnDateStr().slice(0, 4);
        const seq = list.length + 101;
        const created = {
            id: Date.now(),
            code: `HD-${year}-${String(seq).padStart(3, '0')}`,
            patientId,
            patientCode: pat?.code || `BN-${String(patientId).padStart(3, '0')}`,
            patientName: pat?.fullName || body.patientName || `Bệnh nhân #${patientId}`,
            patientPhone: pat?.phone || '',
            appointmentId,
            appointmentCode: appt?.code || body.appointmentCode || (appointmentId ? `APT-${appointmentId}` : null),
            specialtyId: appt?.specialtyId || body.specialtyId || 1,
            doctorId: appt?.doctorId || body.doctorId || 1,
            items,
            total,
            paidAmount: 0,
            remainingAmount: total,
            status: 'unpaid',
            payments: [],
            createdById: staffId,
            createdByName: staffName,
            createdAt: new Date().toISOString(),
            paidAt: null
        };

        list.unshift(created);
        saveStoredInvoices(list);

        writeAudit({
            action: 'CREATE_INVOICE',
            entity: 'invoice',
            entityId: created.id,
            before: null,
            after: { code: created.code, total: created.total, status: created.status },
            reason: body.reason || 'Lập hóa đơn mới'
        });

        return { success: true, data: normalizeInvoiceRecord(created, data), message: `Đã tạo hóa đơn ${created.code}.` };
    }

    const invoicePayMatch = path.match(/^\/invoices\/(\d+)\/payments$/);
    if (invoicePayMatch && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân mới được thu tiền hóa đơn'), { statusCode: 403 });
        }
        const invoiceId = Number(invoicePayMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredInvoicesAll(data);
        const idx = list.findIndex(inv => Number(inv.id) === invoiceId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy hóa đơn.'), { statusCode: 404 });

        const current = normalizeInvoiceRecord(list[idx], data);
        if (body.idempotencyKey && current.payments.some(p => p.idempotencyKey === body.idempotencyKey)) {
            return { success: true, data: current, message: 'Giao dịch đã được ghi nhận.' };
        }
        if (current.status === 'paid' || current.status === 'refunded' || current.remainingAmount <= 0) {
            throw Object.assign(new Error('Hóa đơn đã hoàn tất thanh toán, không thể thanh toán thêm.'), { statusCode: 409 });
        }

        const amount = Number(body.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            throw Object.assign(new Error('Số tiền thanh toán phải lớn hơn 0 và không được âm.'), { statusCode: 400 });
        }
        if (amount > current.remainingAmount) {
            throw Object.assign(new Error(`Số tiền thanh toán vượt quá số tiền còn nợ (${current.remainingAmount}).`), { statusCode: 400 });
        }
        const methodVal = body.method === 'transfer' ? 'transfer' : (body.method === 'cash' ? 'cash' : null);
        if (!methodVal) {
            throw Object.assign(new Error('Phương thức thanh toán không hợp lệ (chỉ hỗ trợ tiền mặt hoặc chuyển khoản).'), { statusCode: 400 });
        }

        let staffId = 3;
        let staffName = 'Nguyễn Thị Lễ Tân';
        try {
            const u = JSON.parse(localStorage.getItem('medismart_user') || '{}');
            if (u?.id) staffId = u.id;
            if (u?.fullName) staffName = u.fullName;
        } catch (e) {}

        const nowIso = new Date().toISOString();
        const payment = {
            id: Date.now(),
            amount,
            method: methodVal,
            paidAt: nowIso,
            staffId,
            staffName,
            note: String(body.note || '').trim() || (amount === current.remainingAmount ? 'Thanh toán phần còn lại' : 'Thanh toán một phần'),
            idempotencyKey: body.idempotencyKey || null
        };

        const nextPayments = [...current.payments, payment];
        const nextPaidAmount = nextPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
        const nextRemaining = Math.max(0, current.total - nextPaidAmount);
        const nextStatus = nextRemaining === 0 ? 'paid' : 'partially_paid';

        const updated = {
            ...current,
            payments: nextPayments,
            paidAmount: nextPaidAmount,
            remainingAmount: nextRemaining,
            status: nextStatus,
            paidAt: nextStatus === 'paid' ? nowIso : current.paidAt
        };

        list[idx] = updated;
        saveStoredInvoices(list);

        writeAudit({
            action: 'PAY_INVOICE',
            entity: 'invoice',
            entityId: invoiceId,
            before: { status: current.status, paidAmount: current.paidAmount, remainingAmount: current.remainingAmount },
            after: { status: updated.status, paidAmount: updated.paidAmount, remainingAmount: updated.remainingAmount, method: methodVal, amount },
            reason: payment.note
        });

        return {
            success: true,
            data: updated,
            message: nextStatus === 'paid' ? 'Đã thanh toán hoàn tất hóa đơn.' : 'Đã ghi nhận thanh toán một phần.'
        };
    }

    // GET /pharmacy/batches, POST /pharmacy/batches, PATCH /pharmacy/batches/:id (MOCK ONLY)
    if (path === '/pharmacy/batches' && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền xem quản lý lô thuốc.'), { statusCode: 403 });
        }
        const todayStr = toVnDateStr();
        const meds = getStoredPharmaMedicines(data);
        const allBatches = getStoredPharmacyBatches(data).map(b => normalizeBatchRecord(b, todayStr));
        const suppliers = Array.from(new Set(allBatches.map(b => b.supplier).filter(Boolean))).sort();

        const summary = {
            totalBatches: allBatches.length,
            expiring30Count: allBatches.filter(b => b.status === 'expiring_30').length,
            expiring60Count: allBatches.filter(b => b.status === 'expiring_60').length,
            expiredCount: allBatches.filter(b => b.status === 'expired').length,
            lowStockCount: allBatches.filter(b => b.status === 'low_stock' || (b.quantity > 0 && b.quantity <= 50)).length,
            outOfStockCount: allBatches.filter(b => b.quantity <= 0).length
        };

        let list = allBatches;
        if (query.medicineId && query.medicineId !== 'all') {
            list = list.filter(b => String(b.medicineId) === String(query.medicineId));
        }
        if (query.supplier && query.supplier !== 'all') {
            list = list.filter(b => b.supplier === query.supplier);
        }
        if (query.status && query.status !== 'all') {
            if (query.status === 'low_stock') {
                list = list.filter(b => b.quantity > 0 && b.quantity <= 50);
            } else if (query.status === 'out_of_stock') {
                list = list.filter(b => b.quantity <= 0);
            } else {
                list = list.filter(b => b.status === query.status);
            }
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            list = list.filter(b =>
                String(b.batchCode || '').toLowerCase().includes(q)
                || String(b.medicineName || '').toLowerCase().includes(q)
                || String(b.supplier || '').toLowerCase().includes(q)
            );
        }

        // FEFO sorting: valid non-expired, in-stock batches sorted by nearest expiryDate first, then expired/empty
        list = list.slice().sort((a, b) => {
            const aEligible = a.status !== 'expired' && a.quantity > 0 ? 0 : 1;
            const bEligible = b.status !== 'expired' && b.quantity > 0 ? 0 : 1;
            if (aEligible !== bEligible) return aEligible - bEligible;
            return String(a.expiryDate || '').localeCompare(String(b.expiryDate || ''));
        });

        return {
            success: true,
            data: list,
            summary,
            suppliers,
            medicines: meds.filter(m => m.status !== 'inactive')
        };
    }

    if (path === '/pharmacy/batches' && method === 'POST') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được nhập lô thuốc.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const todayStr = toVnDateStr();
        const medicineId = Number(body.medicineId);
        const batchCode = String(body.batchCode || '').trim();
        const supplier = String(body.supplier || '').trim();
        const importedAt = String(body.importedAt || todayStr).trim();
        const manufacturedAt = String(body.manufacturedAt || '').trim();
        const expiryDate = String(body.expiryDate || '').trim();
        const initialQuantity = Number(body.initialQuantity);
        const importPrice = Number(body.importPrice ?? 0);

        const meds = getStoredPharmaMedicines(data);
        const medIdx = meds.findIndex(m => Number(m.id) === medicineId);
        if (medIdx === -1) throw Object.assign(new Error('Vui lòng chọn thuốc hợp lệ.'), { statusCode: 400 });
        if (!batchCode) throw Object.assign(new Error('Vui lòng nhập mã lô.'), { statusCode: 400 });
        if (!supplier) throw Object.assign(new Error('Vui lòng nhập nhà cung cấp.'), { statusCode: 400 });
        if (!Number.isInteger(initialQuantity) || initialQuantity <= 0) {
            throw Object.assign(new Error('Số lượng nhập phải lớn hơn 0.'), { statusCode: 400 });
        }
        if (!Number.isFinite(importPrice) || importPrice < 0) {
            throw Object.assign(new Error('Giá nhập không được âm.'), { statusCode: 400 });
        }
        if (!expiryDate) throw Object.assign(new Error('Vui lòng nhập hạn sử dụng.'), { statusCode: 400 });
        if (expiryDate <= importedAt) {
            throw Object.assign(new Error('Hạn sử dụng phải sau ngày nhập kho.'), { statusCode: 400 });
        }
        if (expiryDate <= todayStr) {
            throw Object.assign(new Error('Không nhận lô thuốc đã hết hạn sử dụng.'), { statusCode: 400 });
        }
        if (manufacturedAt && manufacturedAt > importedAt) {
            throw Object.assign(new Error('Ngày sản xuất không được sau ngày nhập.'), { statusCode: 400 });
        }

        const batches = getStoredPharmacyBatches(data);
        const dup = batches.find(b =>
            Number(b.medicineId) === medicineId && String(b.batchCode || '').trim().toLowerCase() === batchCode.toLowerCase()
        );
        if (dup) {
            throw Object.assign(new Error(`Mã lô "${batchCode}" đã tồn tại cho thuốc này.`), { statusCode: 409 });
        }

        const med = meds[medIdx];
        const staffName = 'Lê Văn Dược Sĩ';
        const created = {
            id: Date.now(),
            batchCode,
            medicineId,
            medicineCode: med.code,
            medicineName: med.name,
            category: med.category,
            unit: med.unit || 'Viên',
            quantity: initialQuantity,
            initialQuantity,
            exportedQuantity: 0,
            importPrice,
            manufacturedAt: manufacturedAt || addDaysVn(importedAt, -60),
            expiryDate,
            supplier,
            importedAt,
            history: [
                {
                    id: Date.now() + 1,
                    type: 'in',
                    quantity: initialQuantity,
                    date: importedAt,
                    staffName,
                    note: body.note || `Nhập lô mới từ ${supplier}`
                }
            ]
        };

        batches.unshift(created);
        saveStoredPharmacyBatches(batches);

        // Sync medicine stock
        meds[medIdx] = { ...med, stock: Number(med.stock || 0) + initialQuantity };
        saveStoredPharmaMedicines(meds);

        // Record stock transaction
        const txs = getStoredPharmacyStockTx(data);
        txs.unshift({
            id: Date.now() + 2,
            type: 'in',
            medicineId,
            medicineName: med.name,
            category: med.category,
            quantity: initialQuantity,
            date: importedAt
        });
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MOCK_STOCK_TX_KEY, JSON.stringify(txs));
        }

        writeAudit({
            action: 'IMPORT_MEDICINE_BATCH',
            entity: 'medicine_batch',
            entityId: created.id,
            before: null,
            after: { batchCode, medicineName: med.name, initialQuantity, expiryDate },
            reason: `Nhập lô ${batchCode}`
        });

        return { success: true, data: normalizeBatchRecord(created, todayStr), message: `Đã nhập lô ${batchCode} (${initialQuantity} ${med.unit}).` };
    }

    const batchPatchMatch = path.match(/^\/pharmacy\/batches\/(\d+)$/);
    if (batchPatchMatch && (method === 'PATCH' || method === 'PUT')) {
        throw Object.assign(new Error('Không được sửa trực tiếp tồn kho lô thuốc. Mọi thay đổi phải thực hiện qua giao dịch nhập/xuất.'), { statusCode: 403 });
    }

    // GET /pharmacy/dispenses, GET /pharmacy/dispenses/:id, POST /pharmacy/dispenses/:id/dispense, POST /pharmacy/dispenses/:id/unavailable
    const ensureDispenseSeedPrescriptions = () => {
        const list = getStoredMockPrescriptions(data);
        const seedVerKey = 'medismart_mock_rx_dispense_ver';
        const seedVer = '1';
        const todayStr = toVnDateStr();
        const extraSeeds = [
            {
                id: 9501,
                code: 'DT-2026-901',
                patientId: 1,
                patientName: 'Trần Thị Mai',
                doctorId: 1,
                doctorName: 'PGS.TS Nguyễn Văn Minh',
                date: todayStr,
                createdAt: `${todayStr}T08:30:00+07:00`,
                status: 'active',
                dispenseStatus: 'pending',
                instructions: 'Uống sau ăn no, tái khám nếu sốt cao.',
                medicines: [
                    { id: 1, name: 'Paracetamol 500mg', dosage: '1 viên/lần', frequency: 'Ngày 3 lần', days: 5, quantity: 15, unit: 'Viên', route: 'Đường uống', note: 'Khi sốt > 38.5°C' },
                    { id: 103, name: 'Loratadine 10mg', dosage: '1 viên/lần', frequency: 'Ngày 1 lần', days: 5, quantity: 5, unit: 'Viên', route: 'Đường uống', note: 'Uống buổi tối' }
                ],
                dispensedMap: {},
                dispenseHistory: []
            },
            {
                id: 9502,
                code: 'DT-2026-902',
                patientId: 2,
                patientName: 'Nguyễn Văn Hùng',
                doctorId: 2,
                doctorName: 'TS.BS Trần Thị Lan',
                date: todayStr,
                createdAt: `${todayStr}T09:00:00+07:00`,
                status: 'active',
                dispenseStatus: 'partially_dispensed',
                instructions: 'Uống đều đặn theo chỉ dẫn.',
                medicines: [
                    { id: 201, name: 'Paracetamol 650mg', dosage: '1 viên/lần', frequency: 'Ngày 2 lần', days: 5, quantity: 10, unit: 'Viên', route: 'Đường uống' },
                    { id: 203, name: 'Cefuroxime 250mg', dosage: '1 viên/lần', frequency: 'Ngày 2 lần', days: 5, quantity: 10, unit: 'Viên', route: 'Đường uống' }
                ],
                dispensedMap: { '201': 10 },
                dispenseHistory: [
                    {
                        id: 95021,
                        staffId: 4,
                        staffName: 'Lê Văn Dược Sĩ',
                        dispensedAt: `${todayStr}T09:20:00+07:00`,
                        note: 'Cấp trước Paracetamol 650mg',
                        items: [{ medicineId: 201, medicineName: 'Paracetamol 650mg', batchId: 6301, batchCode: 'LO-201-A', quantity: 10 }]
                    }
                ]
            },
            {
                id: 9503,
                code: 'DT-2026-903',
                patientId: 3,
                patientName: 'Lê Thị Lan',
                doctorId: 1,
                doctorName: 'PGS.TS Nguyễn Văn Minh',
                date: todayStr,
                createdAt: `${todayStr}T09:45:00+07:00`,
                status: 'active',
                dispenseStatus: 'pending',
                instructions: 'Đơn cần kiểm tra trạng thái thuốc.',
                medicines: [
                    { id: 204, name: 'Chloramphenicol 250mg', dosage: '1 viên/lần', frequency: 'Ngày 2 lần', days: 5, quantity: 10, unit: 'Viên', route: 'Đường uống' },
                    { id: 104, name: 'Cefuroxime 500mg', dosage: '1 viên/lần', frequency: 'Ngày 2 lần', days: 5, quantity: 10, unit: 'Viên', route: 'Đường uống' }
                ],
                dispensedMap: {},
                dispenseHistory: []
            }
        ];

        if (typeof localStorage === 'undefined') {
            const ids = new Set(list.map(p => Number(p.id)));
            return [...extraSeeds.filter(s => !ids.has(Number(s.id))), ...list];
        }
        try {
            if (localStorage.getItem(seedVerKey) !== seedVer) {
                const ids = new Set(list.map(p => Number(p.id)));
                const merged = [...extraSeeds.filter(s => !ids.has(Number(s.id))), ...list];
                saveStoredMockPrescriptions(merged);
                localStorage.setItem(seedVerKey, seedVer);
                return merged;
            }
        } catch (e) {}
        return list;
    };

    const enrichPrescriptionForDispense = (rx) => {
        const todayStr = toVnDateStr();
        const patients = getStoredMockPatients(data);
        const medicines = getStoredPharmaMedicines(data);
        const batches = getStoredPharmacyBatches(data);
        const pat = patients.find(p => Number(p.id) === Number(rx.patientId));
        const medMap = new Map(medicines.map(m => [Number(m.id), m]));
        const dispensedMap = rx.dispensedMap || {};

        const items = (Array.isArray(rx.medicines) ? rx.medicines : []).map(it => {
            const mid = Number(it.id || it.medicineId);
            const med = medMap.get(mid);
            const prescribedQty = Number(it.quantity || 1);
            const dispensedQty = rx.dispenseStatus === 'dispensed'
                ? prescribedQty
                : Number(dispensedMap[String(mid)] || 0);
            const remainingQty = Math.max(0, prescribedQty - dispensedQty);

            // FEFO batches: non-expired, stock > 0, sorted by nearest expiryDate
            const medBatches = batches
                .filter(b => Number(b.medicineId) === mid)
                .sort((a, b) => String(a.expiryDate || '').localeCompare(String(b.expiryDate || '')));
            const validFefoBatches = medBatches.filter(b =>
                Number(b.quantity || 0) > 0 && b.expiryDate && b.expiryDate >= todayStr
            );
            const availableStock = validFefoBatches.reduce((s, b) => s + Number(b.quantity || 0), 0);
            const hasExpiredBatchOnly = medBatches.length > 0 && validFefoBatches.length === 0 && medBatches.some(b => Number(b.quantity || 0) > 0);

            return {
                ...it,
                medicineId: mid,
                prescribedQty,
                dispensedQty,
                remainingQty,
                medicineStatus: med?.status || 'active',
                availableStock,
                hasExpiredBatchOnly,
                fefoBatches: validFefoBatches.map(b => ({
                    id: b.id,
                    batchCode: b.batchCode,
                    quantity: Number(b.quantity || 0),
                    expiryDate: b.expiryDate
                }))
            };
        });

        return {
            ...rx,
            code: rx.code || `DT-${rx.id}`,
            patientCode: pat?.code || `BN-${String(rx.patientId || 0).padStart(3, '0')}`,
            patientName: rx.patientName || pat?.fullName || 'Bệnh nhân',
            allergies: pat?.allergies || [],
            chronicDiseases: pat?.chronicDiseases || [],
            dispenseStatus: rx.dispenseStatus || 'pending',
            itemsCount: items.length,
            items,
            dispenseHistory: Array.isArray(rx.dispenseHistory) ? rx.dispenseHistory : []
        };
    };

    if (path === '/pharmacy/dispenses' && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền xem danh sách cấp phát.'), { statusCode: 403 });
        }
        let list = ensureDispenseSeedPrescriptions()
            .map(enrichPrescriptionForDispense)
            .sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));

        if (query.status && query.status !== 'all') {
            list = list.filter(rx => rx.dispenseStatus === query.status);
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            list = list.filter(rx =>
                String(rx.code || '').toLowerCase().includes(q)
                || String(rx.patientName || '').toLowerCase().includes(q)
                || String(rx.patientCode || '').toLowerCase().includes(q)
                || String(rx.doctorName || '').toLowerCase().includes(q)
            );
        }
        return { success: true, data: list };
    }

    const dispenseDetailMatch = path.match(/^\/pharmacy\/dispenses\/(\d+)$/);
    if (dispenseDetailMatch && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền xem chi tiết cấp phát.'), { statusCode: 403 });
        }
        const rxId = Number(dispenseDetailMatch[1]);
        const found = ensureDispenseSeedPrescriptions().find(p => Number(p.id) === rxId);
        if (!found) throw Object.assign(new Error('Không tìm thấy đơn thuốc.'), { statusCode: 404 });
        return { success: true, data: enrichPrescriptionForDispense(found) };
    }

    const dispenseActMatch = path.match(/^\/pharmacy\/dispenses\/(\d+)\/(dispense|unavailable)$/);
    if (dispenseActMatch && method === 'POST') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được thực hiện cấp phát thuốc.'), { statusCode: 403 });
        }
        const rxId = Number(dispenseActMatch[1]);
        const action = dispenseActMatch[2];
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const todayStr = toVnDateStr();

        const rxList = ensureDispenseSeedPrescriptions();
        const rxIdx = rxList.findIndex(p => Number(p.id) === rxId);
        if (rxIdx === -1) throw Object.assign(new Error('Không tìm thấy đơn thuốc.'), { statusCode: 404 });
        const rawRx = rxList[rxIdx];
        const enrichedRx = enrichPrescriptionForDispense(rawRx);

        const staffId = (() => {
            try { return JSON.parse(localStorage.getItem('medismart_user') || '{}')?.id || 4; } catch (e) { return 4; }
        })();
        const staffName = (() => {
            try { return JSON.parse(localStorage.getItem('medismart_user') || '{}')?.fullName || 'Lê Văn Dược Sĩ'; } catch (e) { return 'Lê Văn Dược Sĩ'; }
        })();

        if (action === 'unavailable') {
            if (enrichedRx.dispenseStatus === 'dispensed') {
                throw Object.assign(new Error('Đơn thuốc đã cấp phát hoàn tất.'), { statusCode: 409 });
            }
            const reason = String(body.reason || '').trim();
            if (!reason) throw Object.assign(new Error('Vui lòng nhập lý do không thể cấp phát.'), { statusCode: 400 });
            const nowIso = new Date().toISOString();
            const updatedRx = {
                ...rawRx,
                dispenseStatus: 'unavailable',
                issueReason: reason,
                dispenseHistory: [
                    ...(Array.isArray(rawRx.dispenseHistory) ? rawRx.dispenseHistory : []),
                    { id: Date.now(), staffId, staffName, dispensedAt: nowIso, note: `Không thể cấp phát: ${reason}`, items: [] }
                ],
                updatedAt: nowIso
            };
            rxList[rxIdx] = updatedRx;
            saveStoredMockPrescriptions(rxList);
            writeAudit({ action: 'MARK_RX_UNAVAILABLE', entity: 'prescription', entityId: rxId, after: { dispenseStatus: 'unavailable' }, reason });
            return { success: true, data: enrichPrescriptionForDispense(updatedRx), message: 'Đã đánh dấu đơn thuốc không thể cấp phát.' };
        }

        // Idempotency check (anti-duplicate transaction)
        if (body.idempotencyKey && enrichedRx.dispenseHistory.some(h => h.idempotencyKey === body.idempotencyKey)) {
            return { success: true, data: enrichedRx, message: 'Giao dịch cấp phát đã được ghi nhận.' };
        }
        if (enrichedRx.dispenseStatus === 'dispensed' || enrichedRx.dispenseStatus === 'unavailable') {
            throw Object.assign(new Error('Đơn thuốc đã hoàn tất hoặc đã đóng, không thể cấp phát thêm.'), { statusCode: 409 });
        }

        const reqItems = Array.isArray(body.items) ? body.items : [];
        if (!reqItems.length) {
            throw Object.assign(new Error('Vui lòng nhập ít nhất 1 thuốc để cấp phát.'), { statusCode: 400 });
        }

        // TRANSACTION PHASE 1: VALIDATE ALL BEFORE ANY MUTATION
        const medicines = getStoredPharmaMedicines(data);
        const batches = getStoredPharmacyBatches(data);
        const stockTx = getStoredPharmacyStockTx(data);

        const nextMedicines = medicines.map(m => ({ ...m }));
        const nextBatches = batches.map(b => ({ ...b, history: Array.isArray(b.history) ? [...b.history] : [] }));
        const nextDispensedMap = { ...(rawRx.dispensedMap || {}) };
        const committedLogItems = [];
        const newTxEntries = [];

        for (const req of reqItems) {
            const mid = Number(req.medicineId);
            const bid = Number(req.batchId);
            const qty = Number(req.quantity);

            if (!Number.isInteger(qty) || qty <= 0) {
                throw Object.assign(new Error('Số lượng cấp phải là số nguyên lớn hơn 0.'), { statusCode: 400 });
            }

            const rxItem = enrichedRx.items.find(i => Number(i.medicineId) === mid);
            if (!rxItem) {
                throw Object.assign(new Error(`Thuốc #${mid} không nằm trong đơn thuốc gốc.`), { statusCode: 400 });
            }
            const alreadyDispensed = Number(nextDispensedMap[String(mid)] || 0);
            if (alreadyDispensed + qty > rxItem.prescribedQty) {
                throw Object.assign(
                    new Error(`Không được cấp vượt số lượng kê cho ${rxItem.name} (còn cần ${rxItem.prescribedQty - alreadyDispensed}).`),
                    { statusCode: 400 }
                );
            }

            const medIdx = nextMedicines.findIndex(m => Number(m.id) === mid);
            if (medIdx === -1) {
                throw Object.assign(new Error(`Không tìm thấy thuốc ${rxItem.name} trong danh mục.`), { statusCode: 404 });
            }
            if (nextMedicines[medIdx].status === 'inactive') {
                throw Object.assign(
                    new Error(`Thuốc "${nextMedicines[medIdx].name}" đã ngừng sử dụng (inactive), không được phép cấp phát.`),
                    { statusCode: 409 }
                );
            }

            const batIdx = nextBatches.findIndex(b => Number(b.id) === bid && Number(b.medicineId) === mid);
            if (batIdx === -1) {
                throw Object.assign(new Error(`Không tìm thấy lô thuốc hợp lệ cho ${rxItem.name}.`), { statusCode: 400 });
            }
            const batch = nextBatches[batIdx];
            if (batch.exportLocked) {
                throw Object.assign(
                    new Error(`Lô ${batch.batchCode} (${rxItem.name}) đã bị khóa xuất, không được phép cấp phát.`),
                    { statusCode: 409 }
                );
            }
            if (batch.expiryDate && batch.expiryDate < todayStr) {
                throw Object.assign(
                    new Error(`Lô ${batch.batchCode} (${rxItem.name}) đã hết hạn sử dụng (${batch.expiryDate}), không được cấp phát.`),
                    { statusCode: 409 }
                );
            }
            if (Number(batch.quantity || 0) < qty) {
                throw Object.assign(
                    new Error(`Lô ${batch.batchCode} (${rxItem.name}) không đủ tồn kho (còn ${batch.quantity}, cần ${qty}).`),
                    { statusCode: 409 }
                );
            }

            // Stage mutations in working copies
            nextBatches[batIdx].quantity = Number(batch.quantity) - qty;
            nextBatches[batIdx].exportedQuantity = Number(batch.exportedQuantity || 0) + qty;
            nextBatches[batIdx].history.push({
                id: Date.now() + committedLogItems.length,
                type: 'out',
                quantity: qty,
                date: todayStr,
                staffName,
                note: `Xuất cấp phát theo đơn ${enrichedRx.code}`
            });

            nextMedicines[medIdx].stock = Math.max(0, Number(nextMedicines[medIdx].stock || 0) - qty);
            nextDispensedMap[String(mid)] = alreadyDispensed + qty;

            committedLogItems.push({
                medicineId: mid,
                medicineName: nextMedicines[medIdx].name,
                batchId: bid,
                batchCode: batch.batchCode,
                quantity: qty
            });
            newTxEntries.push({
                id: Date.now() + 100 + committedLogItems.length,
                type: 'out',
                medicineId: mid,
                medicineName: nextMedicines[medIdx].name,
                category: nextMedicines[medIdx].category || 'Thuốc khác',
                quantity: qty,
                date: todayStr
            });
        }

        // Determine new status: ONLY 'dispensed' if EVERY medicine in original prescription is fully dispensed
        const allCompleted = enrichedRx.items.every(it =>
            Number(nextDispensedMap[String(it.medicineId)] || 0) >= it.prescribedQty
        );
        const nextStatus = allCompleted ? 'dispensed' : 'partially_dispensed';
        const nowIso = new Date().toISOString();

        const updatedRx = {
            ...rawRx,
            dispenseStatus: nextStatus,
            dispensedMap: nextDispensedMap,
            dispensedAt: allCompleted ? nowIso : (rawRx.dispensedAt || null),
            updatedAt: nowIso,
            dispenseHistory: [
                ...enrichedRx.dispenseHistory,
                {
                    id: Date.now(),
                    staffId,
                    staffName,
                    dispensedAt: nowIso,
                    note: String(body.note || '').trim() || (allCompleted ? 'Cấp phát hoàn tất đơn thuốc' : 'Cấp phát một phần đơn thuốc'),
                    idempotencyKey: body.idempotencyKey || null,
                    items: committedLogItems
                }
            ]
        };

        // TRANSACTION PHASE 2: COMMIT ALL STORES TOGETHER
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MOCK_BATCHES_KEY, JSON.stringify(nextBatches));
            localStorage.setItem(MOCK_STOCK_TX_KEY, JSON.stringify([...newTxEntries, ...stockTx]));
        }
        saveStoredPharmaMedicines(nextMedicines);
        rxList[rxIdx] = updatedRx;
        saveStoredMockPrescriptions(rxList);

        writeAudit({
            action: 'DISPENSE_PRESCRIPTION',
            entity: 'prescription',
            entityId: rxId,
            before: { dispenseStatus: enrichedRx.dispenseStatus },
            after: { dispenseStatus: nextStatus, itemsCount: committedLogItems.length },
            reason: updatedRx.dispenseHistory[updatedRx.dispenseHistory.length - 1].note
        });

        return {
            success: true,
            data: enrichPrescriptionForDispense(updatedRx),
            message: allCompleted ? 'Đã cấp phát hoàn tất đơn thuốc.' : 'Đã ghi nhận cấp phát một phần.'
        };
    }

    // POST /pharmacy/batches/:id/lock-export (Khóa xuất lô hết hạn / có vấn đề)
    const lockBatchMatch = path.match(/^\/pharmacy\/batches\/(\d+)\/lock-export$/);
    if (lockBatchMatch && method === 'POST') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được khóa xuất lô thuốc.'), { statusCode: 403 });
        }
        const bid = Number(lockBatchMatch[1]);
        const batches = getStoredPharmacyBatches(data);
        const idx = batches.findIndex(b => Number(b.id) === bid);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy lô thuốc.'), { statusCode: 404 });

        const staffName = (() => {
            try { return JSON.parse(localStorage.getItem('medismart_user') || '{}')?.fullName || 'Lê Văn Dược Sĩ'; } catch (e) { return 'Lê Văn Dược Sĩ'; }
        })();

        const b = batches[idx];
        const nextHistory = Array.isArray(b.history) ? [...b.history] : [];
        nextHistory.push({
            id: Date.now(),
            type: 'out',
            quantity: 0,
            date: toVnDateStr(),
            staffName,
            note: 'Khóa xuất lô hết hạn / chờ tiêu hủy'
        });
        batches[idx] = { ...b, exportLocked: true, history: nextHistory };
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MOCK_BATCHES_KEY, JSON.stringify(batches));
        }
        writeAudit({
            action: 'LOCK_EXPIRED_BATCH',
            entity: 'batch',
            entityId: bid,
            before: { exportLocked: Boolean(b.exportLocked) },
            after: { exportLocked: true, batchCode: b.batchCode },
            reason: 'Khóa xuất lô thuốc hết hạn'
        });
        return { success: true, data: batches[idx], message: `Đã khóa xuất lô ${b.batchCode}.` };
    }

    // GET /pharmacy/alerts & PATCH /pharmacy/alerts/:key (Tự động tính từ Mock Data, chống trùng lặp)
    const MOCK_PHARMA_ALERTS_KEY = 'medismart_mock_pharmacy_alerts';
    const getAlertStatesMap = () => {
        if (typeof localStorage === 'undefined') return {};
        try {
            const raw = localStorage.getItem(MOCK_PHARMA_ALERTS_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) { return {}; }
    };
    const saveAlertStatesMap = (mapObj) => {
        if (typeof localStorage === 'undefined') return;
        try { localStorage.setItem(MOCK_PHARMA_ALERTS_KEY, JSON.stringify(mapObj)); } catch (e) {}
    };

    const buildDynamicPharmacyAlerts = () => {
        const todayStr = toVnDateStr();
        const medicines = getStoredPharmaMedicines(data);
        const batches = getStoredPharmacyBatches(data);
        const rxList = ensureDispenseSeedPrescriptions().map(enrichPrescriptionForDispense);
        const stateMap = getAlertStatesMap();
        const medMap = new Map(medicines.map(m => [Number(m.id), m]));

        const alertsMap = new Map();
        const addAlert = (raw) => {
            if (alertsMap.has(raw.key)) return; // Prevent duplicates
            const saved = stateMap[raw.key] || {};
            alertsMap.set(raw.key, {
                ...raw,
                status: saved.status || 'pending', // pending | acknowledged | resolved
                notes: Array.isArray(saved.notes) ? saved.notes : [],
                handledBy: saved.handledBy || '',
                updatedAt: saved.updatedAt || raw.createdAt
            });
        };

        // 1. Batch expiry & batch issues
        batches.forEach(b => {
            const qty = Number(b.quantity || 0);
            if (qty <= 0) return;
            const daysLeft = diffDaysVn(todayStr, b.expiryDate);
            const med = medMap.get(Number(b.medicineId));
            const medName = b.medicineName || med?.name || `Thuốc #${b.medicineId}`;
            const timeRef = b.importedAt ? `${b.importedAt}T08:00:00+07:00` : new Date().toISOString();

            if (b.expiryDate && b.expiryDate < todayStr) {
                addAlert({
                    key: `EXP_BATCH_${b.id}`,
                    code: `CB-EXP-${b.id}`,
                    type: 'expired',
                    typeLabel: 'Thuốc đã hết hạn',
                    severity: 'critical',
                    medicineId: b.medicineId,
                    medicineName: medName,
                    batchId: b.id,
                    batchCode: b.batchCode,
                    exportLocked: Boolean(b.exportLocked),
                    message: `Lô ${b.batchCode} đã hết hạn ngày ${b.expiryDate} (còn ${qty} ${b.unit || 'đơn vị'})${b.exportLocked ? ' [Đã khóa xuất]' : ' [Chưa khóa xuất]'}.`,
                    createdAt: timeRef,
                    targetPage: 'batches.html'
                });
            } else if (b.expiryDate && daysLeft <= 60) {
                addAlert({
                    key: `SOON_BATCH_${b.id}`,
                    code: `CB-HSD-${b.id}`,
                    type: 'expiring_soon',
                    typeLabel: 'Thuốc sắp hết hạn',
                    severity: daysLeft <= 30 ? 'critical' : 'warning',
                    medicineId: b.medicineId,
                    medicineName: medName,
                    batchId: b.id,
                    batchCode: b.batchCode,
                    exportLocked: Boolean(b.exportLocked),
                    message: `Lô ${b.batchCode} còn ${daysLeft} ngày đến HSD (${b.expiryDate}), SL tồn ${qty}.`,
                    createdAt: timeRef,
                    targetPage: 'batches.html'
                });
            }

            if (med && med.status === 'inactive') {
                addAlert({
                    key: `ISSUE_BATCH_${b.id}`,
                    code: `CB-LO-${b.id}`,
                    type: 'batch_issue',
                    typeLabel: 'Lô thuốc có vấn đề',
                    severity: 'warning',
                    medicineId: b.medicineId,
                    medicineName: medName,
                    batchId: b.id,
                    batchCode: b.batchCode,
                    exportLocked: Boolean(b.exportLocked),
                    message: `Lô ${b.batchCode} còn ${qty} ${b.unit || 'đơn vị'} nhưng thuốc đã ngừng sử dụng.`,
                    createdAt: timeRef,
                    targetPage: 'batches.html'
                });
            }
        });

        // 2. Medicine stock alerts
        medicines.forEach(m => {
            if (m.status === 'inactive') return;
            const stock = Number(m.stock || 0);
            const minStock = Number(m.minStock || 50);
            const timeRef = new Date().toISOString();

            if (stock <= 0) {
                addAlert({
                    key: `OOS_MED_${m.id}`,
                    code: `CB-HH-${m.id}`,
                    type: 'out_of_stock',
                    typeLabel: 'Thuốc hết tồn kho',
                    severity: 'critical',
                    medicineId: m.id,
                    medicineName: m.name,
                    batchId: null,
                    batchCode: null,
                    message: `Thuốc ${m.name} (${m.code}) đã hết tồn kho (0 ${m.unit}).`,
                    createdAt: timeRef,
                    targetPage: 'medicines.html'
                });
            } else if (stock <= minStock) {
                addAlert({
                    key: `LOW_MED_${m.id}`,
                    code: `CB-ST-${m.id}`,
                    type: 'low_stock',
                    typeLabel: 'Thuốc sắp hết tồn kho',
                    severity: 'warning',
                    medicineId: m.id,
                    medicineName: m.name,
                    batchId: null,
                    batchCode: null,
                    message: `Thuốc ${m.name} (${m.code}) chỉ còn ${stock}/${minStock} ${m.unit}.`,
                    createdAt: timeRef,
                    targetPage: 'medicines.html'
                });
            }
        });

        // 3. Prescription alerts
        rxList.forEach(rx => {
            if (rx.dispenseStatus === 'dispensed') return;
            const unavailItem = rx.items.find(it =>
                it.medicineStatus === 'inactive' || it.hasExpiredBatchOnly || (it.remainingQty > 0 && it.availableStock < it.remainingQty)
            );
            if (rx.dispenseStatus === 'unavailable' || unavailItem) {
                addAlert({
                    key: `RX_UNAVAIL_${rx.id}`,
                    code: `CB-DT-${rx.id}`,
                    type: 'rx_unavailable',
                    typeLabel: 'Đơn thuốc không thể cấp phát',
                    severity: 'critical',
                    medicineId: unavailItem?.medicineId || null,
                    medicineName: unavailItem?.name || rx.code,
                    batchId: null,
                    batchCode: null,
                    rxId: rx.id,
                    message: `Đơn ${rx.code} (${rx.patientName}) không thể cấp phát đủ: ${unavailItem ? unavailItem.name : (rx.issueReason || 'Đã đóng')}.`,
                    createdAt: rx.createdAt || new Date().toISOString(),
                    targetPage: 'dispense.html'
                });
            } else if (rx.bypassedWarnings) {
                addAlert({
                    key: `RX_INFO_${rx.id}`,
                    code: `CB-INFO-${rx.id}`,
                    type: 'rx_unavailable',
                    typeLabel: 'Đơn thuốc không thể cấp phát',
                    severity: 'info',
                    medicineId: null,
                    medicineName: rx.code,
                    batchId: null,
                    batchCode: null,
                    rxId: rx.id,
                    message: `Đơn ${rx.code} có lưu ý bỏ qua cảnh báo từ bác sĩ (${rx.bypassWarningReason || '—'}).`,
                    createdAt: rx.createdAt || new Date().toISOString(),
                    targetPage: 'dispense.html'
                });
            }
        });

        const severityOrder = { critical: 0, warning: 1, info: 2 };
        return Array.from(alertsMap.values()).sort((a, b) =>
            (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9)
        );
    };

    if (path === '/pharmacy/alerts' && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền xem cảnh báo kho.'), { statusCode: 403 });
        }
        const allAlerts = buildDynamicPharmacyAlerts();
        let filtered = allAlerts;
        if (query.type && query.type !== 'all') filtered = filtered.filter(a => a.type === query.type);
        if (query.severity && query.severity !== 'all') filtered = filtered.filter(a => a.severity === query.severity);
        if (query.status && query.status !== 'all') filtered = filtered.filter(a => a.status === query.status);
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            filtered = filtered.filter(a =>
                String(a.code || '').toLowerCase().includes(q)
                || String(a.medicineName || '').toLowerCase().includes(q)
                || String(a.batchCode || '').toLowerCase().includes(q)
                || String(a.message || '').toLowerCase().includes(q)
            );
        }

        return {
            success: true,
            data: filtered,
            summary: {
                total: allAlerts.length,
                criticalCount: allAlerts.filter(a => a.severity === 'critical' && a.status !== 'resolved').length,
                warningCount: allAlerts.filter(a => a.severity === 'warning' && a.status !== 'resolved').length,
                pendingCount: allAlerts.filter(a => a.status === 'pending').length,
                resolvedCount: allAlerts.filter(a => a.status === 'resolved').length
            }
        };
    }

    const alertPatchMatch = path.match(/^\/pharmacy\/alerts\/([^/]+)$/);
    if (alertPatchMatch && method === 'PATCH') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được xử lý cảnh báo kho.'), { statusCode: 403 });
        }
        const alertKey = decodeURIComponent(alertPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const action = body.action; // 'acknowledge' | 'resolve' | 'note'
        const allAlerts = buildDynamicPharmacyAlerts();
        const target = allAlerts.find(a => a.key === alertKey);
        if (!target) throw Object.assign(new Error('Không tìm thấy cảnh báo.'), { statusCode: 404 });

        // Rule: Cannot resolve expired alert if batch is still allowed for export
        if (action === 'resolve' && target.type === 'expired' && target.batchId) {
            const batches = getStoredPharmacyBatches(data);
            const batch = batches.find(b => Number(b.id) === Number(target.batchId));
            if (batch && Number(batch.quantity || 0) > 0 && !batch.exportLocked) {
                throw Object.assign(
                    new Error('Không thể đánh dấu hoàn thành cảnh báo hết hạn khi lô thuốc vẫn đang được phép xuất. Vui lòng khóa xuất lô trước.'),
                    { statusCode: 409 }
                );
            }
        }

        const staffName = (() => {
            try { return JSON.parse(localStorage.getItem('medismart_user') || '{}')?.fullName || 'Lê Văn Dược Sĩ'; } catch (e) { return 'Lê Văn Dược Sĩ'; }
        })();

        const stateMap = getAlertStatesMap();
        const prev = stateMap[alertKey] || { status: 'pending', notes: [] };
        const nowIso = new Date().toISOString();
        const noteText = String(body.note || '').trim();
        const nextNotes = noteText
            ? [...(prev.notes || []), { id: Date.now(), text: noteText, staffName, at: nowIso }]
            : (prev.notes || []);

        let nextStatus = prev.status || 'pending';
        if (action === 'acknowledge') nextStatus = 'acknowledged';
        else if (action === 'resolve') nextStatus = 'resolved';

        stateMap[alertKey] = {
            status: nextStatus,
            notes: nextNotes,
            handledBy: staffName,
            updatedAt: nowIso
        };
        saveAlertStatesMap(stateMap);

        writeAudit({
            action: `ALERT_${String(action || 'UPDATE').toUpperCase()}`,
            entity: 'alert',
            entityId: alertKey,
            before: { status: prev.status },
            after: { status: nextStatus },
            reason: noteText || `Cập nhật cảnh báo ${target.code}`
        });

        const updated = buildDynamicPharmacyAlerts().find(a => a.key === alertKey);
        return { success: true, data: updated, message: 'Đã cập nhật trạng thái cảnh báo.' };
    }

    // GET /pharmacy/dashboard (Tổng hợp động từ Mock Data cho Dược sĩ)
    if (path === '/pharmacy/dashboard' && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền truy cập tổng quan Nhà thuốc'), { statusCode: 403 });
        }
        const todayStr = toVnDateStr();
        const warnUntil = addDaysVn(todayStr, 90);
        const medicines = getStoredReportMedicines(data);
        const batches = getStoredPharmacyBatches(data);
        const prescriptions = getStoredMockPrescriptions(data);
        const stockTx = getStoredPharmacyStockTx(data);

        const medMap = new Map(medicines.map(m => [Number(m.id), m]));

        const totalMedicineTypes = medicines.length;
        const totalBatches = batches.length;
        const totalStockQuantity = batches.reduce((s, b) => s + Number(b.quantity || 0), 0);

        const expiringSoonBatches = batches.filter(b =>
            Number(b.quantity || 0) > 0 && b.expiryDate && b.expiryDate >= todayStr && b.expiryDate <= warnUntil
        );
        const expiredBatches = batches.filter(b =>
            Number(b.quantity || 0) > 0 && b.expiryDate && b.expiryDate < todayStr
        );

        const lowStockMedicines = medicines.filter(m => {
            const st = Number(m.stock || 0);
            const min = Number(m.minStock || 50);
            return st > 0 && st <= min;
        });
        const outOfStockMedicines = medicines.filter(m => Number(m.stock || 0) <= 0);

        const pendingPrescriptions = prescriptions.filter(p =>
            p.dispenseStatus === 'pending' || (!p.dispenseStatus && p.status === 'active')
        );
        const dispensedToday = prescriptions.filter(p =>
            p.dispenseStatus === 'dispensed' && toVnDateStr(p.dispensedAt || p.updatedAt || p.date) === todayStr
        );

        // Attention lists
        const lowStockList = medicines
            .filter(m => Number(m.stock || 0) <= Number(m.minStock || 50))
            .map(m => ({
                id: m.id,
                code: m.code || `TH-${m.id}`,
                name: m.name,
                category: m.category || 'Thuốc',
                stock: Number(m.stock || 0),
                minStock: Number(m.minStock || 50),
                unit: m.unit || 'Viên',
                isOutOfStock: Number(m.stock || 0) <= 0
            }))
            .sort((a, b) => a.stock - b.stock);

        const expiringBatchesList = [...expiredBatches, ...expiringSoonBatches]
            .map(b => ({
                id: b.id,
                batchCode: b.batchCode,
                medicineName: b.medicineName,
                quantity: Number(b.quantity || 0),
                unit: b.unit || 'Viên',
                expiryDate: b.expiryDate,
                daysLeft: diffDaysVn(todayStr, b.expiryDate),
                isExpired: b.expiryDate < todayStr
            }))
            .sort((a, b) => String(a.expiryDate).localeCompare(String(b.expiryDate)));

        const pendingPrescriptionsList = pendingPrescriptions
            .slice()
            .sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0))
            .map(p => ({
                id: p.id,
                code: p.code || `DT-${p.id}`,
                patientName: p.patientName || 'Bệnh nhân',
                doctorName: p.doctorName || 'Bác sĩ',
                itemsCount: Array.isArray(p.medicines) ? p.medicines.length : 0,
                createdAt: p.createdAt || p.date
            }));

        const problematicPrescriptionsList = prescriptions
            .filter(p => {
                if (p.bypassedWarnings || p.dispenseStatus === 'issue') return true;
                if (p.dispenseStatus !== 'dispensed' && Array.isArray(p.medicines)) {
                    return p.medicines.some(item => {
                        const med = medMap.get(Number(item.id || item.medicineId));
                        return !med || Number(med.stock || 0) < Number(item.quantity || 1);
                    });
                }
                return false;
            })
            .map(p => {
                const reasons = [];
                if (p.bypassedWarnings) reasons.push(`Bỏ qua cảnh báo: ${p.bypassWarningReason || 'Dị ứng/trùng hoạt chất'}`);
                if (p.dispenseStatus === 'issue') reasons.push(p.issueReason || 'Cần kiểm tra lại');
                if (p.dispenseStatus !== 'dispensed' && Array.isArray(p.medicines)) {
                    const shortage = p.medicines.find(item => {
                        const med = medMap.get(Number(item.id || item.medicineId));
                        return !med || Number(med.stock || 0) < Number(item.quantity || 1);
                    });
                    if (shortage) reasons.push(`Không đủ tồn kho: ${shortage.name}`);
                }
                return {
                    id: p.id,
                    code: p.code || `DT-${p.id}`,
                    patientName: p.patientName || 'Bệnh nhân',
                    doctorName: p.doctorName || 'Bác sĩ',
                    issueSummary: reasons.join(' • ')
                };
            });

        // Charts: last 6 months import/export
        const monthKeys = [];
        for (let i = 5; i >= 0; i--) {
            const dStr = addDaysVn(todayStr, -i * 30);
            const mk = dStr.slice(0, 7);
            if (!monthKeys.includes(mk)) monthKeys.push(mk);
        }
        const monthlyMap = new Map(monthKeys.map(mk => [mk, { key: mk, label: `${mk.slice(5, 7)}/${mk.slice(0, 4)}`, importQty: 0, exportQty: 0 }]));
        const categoryExportMap = new Map();

        stockTx.forEach(tx => {
            const mk = String(tx.date || '').slice(0, 7);
            const qty = Number(tx.quantity || 0);
            const bucket = monthlyMap.get(mk);
            if (bucket) {
                if (tx.type === 'in') bucket.importQty += qty;
                else if (tx.type === 'out') bucket.exportQty += qty;
            }
            if (tx.type === 'out') {
                const cat = tx.category || 'Thuốc khác';
                categoryExportMap.set(cat, (categoryExportMap.get(cat) || 0) + qty);
            }
        });

        const topExportedCategories = Array.from(categoryExportMap.entries())
            .map(([category, quantity]) => ({ category, quantity }))
            .sort((a, b) => b.quantity - a.quantity)
            .slice(0, 6);

        return {
            success: true,
            data: {
                today: todayStr,
                stats: {
                    totalMedicineTypes,
                    totalBatches,
                    totalStockQuantity,
                    expiringSoonCount: expiringSoonBatches.length,
                    expiredCount: expiredBatches.length,
                    lowStockCount: lowStockMedicines.length,
                    outOfStockCount: outOfStockMedicines.length,
                    pendingPrescriptionsCount: pendingPrescriptions.length,
                    dispensedTodayCount: dispensedToday.length
                },
                attention: {
                    lowStockList,
                    expiringBatchesList,
                    pendingPrescriptionsList,
                    problematicPrescriptionsList
                },
                charts: {
                    monthlyImportExport: Array.from(monthlyMap.values()),
                    topExportedCategories
                }
            }
        };
    }

    // GET /pharmacy/batches, POST /pharmacy/batches, PATCH /pharmacy/batches/:id (FEFO + Chặn sửa tồn trực tiếp)
    if (path === '/pharmacy/batches' && method === 'GET') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới có quyền xem lô thuốc.'), { statusCode: 403 });
        }
        const todayStr = toVnDateStr();
        const medicines = getStoredPharmaMedicines(data);
        const medMap = new Map(medicines.map(m => [Number(m.id), m]));
        const rawBatches = getStoredPharmacyBatches(data);

        const normalized = rawBatches.map(b => {
            const med = medMap.get(Number(b.medicineId));
            const qty = Math.max(0, Number(b.quantity || 0));
            const exportedQty = Math.max(0, Number(b.exportedQuantity || 0));
            const initialQty = Number(b.initialQuantity ?? (qty + exportedQty));
            const importedAt = b.importedAt || addDaysVn(todayStr, -30);
            const manufacturedAt = b.manufacturedAt || addDaysVn(importedAt, -60);
            const importPrice = Number(b.importPrice ?? Math.round(Number(med?.price || 5000) * 0.7));
            const daysLeft = diffDaysVn(todayStr, b.expiryDate);
            const minBatchThresh = Math.max(10, Math.round(Number(med?.minStock || 50) * 0.5));

            let status = 'active';
            if (b.expiryDate && b.expiryDate < todayStr) status = 'expired';
            else if (qty <= 0) status = 'out_of_stock';
            else if (daysLeft <= 30) status = 'expiring_30';
            else if (daysLeft <= 60) status = 'expiring_60';
            else if (qty <= minBatchThresh) status = 'low_stock';

            const history = Array.isArray(b.history) && b.history.length > 0
                ? b.history
                : [{
                    id: Number(`${b.id}01`),
                    type: 'in',
                    quantity: initialQty,
                    date: importedAt,
                    staffName: 'Lê Văn Dược Sĩ',
                    note: `Nhập lô từ ${b.supplier || 'Nhà cung cấp'}`
                }];

            return {
                ...b,
                medicineName: b.medicineName || med?.name || `Thuốc #${b.medicineId}`,
                unit: b.unit || med?.unit || 'Viên',
                supplier: b.supplier || 'Công ty Dược Hậu Giang',
                importedAt,
                manufacturedAt,
                initialQuantity: initialQty,
                exportedQuantity: exportedQty,
                quantity: qty,
                importPrice,
                daysLeft,
                status,
                history
            };
        });

        // FEFO sorting: valid non-expired with stock > 0 first ordered by nearest expiryDate
        normalized.sort((a, b) => {
            const aValid = a.status !== 'expired' && a.quantity > 0 ? 0 : 1;
            const bValid = b.status !== 'expired' && b.quantity > 0 ? 0 : 1;
            if (aValid !== bValid) return aValid - bValid;
            return String(a.expiryDate || '').localeCompare(String(b.expiryDate || ''));
        });

        let filtered = normalized;
        if (query.medicineId && query.medicineId !== 'all') {
            filtered = filtered.filter(b => Number(b.medicineId) === Number(query.medicineId));
        }
        if (query.supplier && query.supplier !== 'all') {
            filtered = filtered.filter(b => b.supplier === query.supplier);
        }
        if (query.status && query.status !== 'all') {
            filtered = filtered.filter(b => b.status === query.status);
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            filtered = filtered.filter(b =>
                String(b.batchCode || '').toLowerCase().includes(q)
                || String(b.medicineName || '').toLowerCase().includes(q)
                || String(b.supplier || '').toLowerCase().includes(q)
            );
        }

        const summary = {
            totalBatches: normalized.length,
            expiring30Count: normalized.filter(b => b.status === 'expiring_30').length,
            expiring60Count: normalized.filter(b => b.status === 'expiring_60').length,
            expiredCount: normalized.filter(b => b.status === 'expired').length,
            lowStockCount: normalized.filter(b => b.status === 'low_stock').length,
            outOfStockCount: normalized.filter(b => b.status === 'out_of_stock').length
        };

        const suppliers = Array.from(new Set(normalized.map(b => b.supplier).filter(Boolean))).sort();
        return {
            success: true,
            data: filtered,
            summary,
            suppliers,
            medicines: medicines.map(m => ({ id: m.id, code: m.code, name: m.name, unit: m.unit }))
        };
    }

    if (path === '/pharmacy/batches' && method === 'POST') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được nhập lô thuốc.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const todayStr = toVnDateStr();
        const medicineId = Number(body.medicineId);
        const batchCode = String(body.batchCode || '').trim();
        const supplier = String(body.supplier || '').trim();
        const importedAt = String(body.importedAt || todayStr).trim();
        const manufacturedAt = String(body.manufacturedAt || '').trim() || addDaysVn(importedAt, -60);
        const expiryDate = String(body.expiryDate || '').trim();
        const initialQuantity = Number(body.initialQuantity);
        const importPrice = Number(body.importPrice || 0);

        const medicines = getStoredPharmaMedicines(data);
        const medIdx = medicines.findIndex(m => Number(m.id) === medicineId);
        if (medIdx === -1) {
            throw Object.assign(new Error('Không tìm thấy thuốc được chọn.'), { statusCode: 404 });
        }
        if (!batchCode || !supplier || !expiryDate) {
            throw Object.assign(new Error('Vui lòng nhập đầy đủ mã lô, nhà cung cấp và hạn sử dụng.'), { statusCode: 400 });
        }
        if (!Number.isInteger(initialQuantity) || initialQuantity <= 0) {
            throw Object.assign(new Error('Số lượng nhập phải lớn hơn 0.'), { statusCode: 400 });
        }
        if (!Number.isFinite(importPrice) || importPrice < 0) {
            throw Object.assign(new Error('Đơn giá nhập không được âm.'), { statusCode: 400 });
        }
        if (expiryDate <= importedAt) {
            throw Object.assign(new Error('Hạn sử dụng phải sau ngày nhập kho.'), { statusCode: 400 });
        }
        if (expiryDate <= todayStr) {
            throw Object.assign(new Error('Không nhận lô thuốc đã hết hạn sử dụng.'), { statusCode: 400 });
        }

        const batches = getStoredPharmacyBatches(data);
        const dup = batches.find(b =>
            Number(b.medicineId) === medicineId &&
            String(b.batchCode || '').trim().toLowerCase() === batchCode.toLowerCase()
        );
        if (dup) {
            throw Object.assign(new Error(`Mã lô "${batchCode}" đã tồn tại cho thuốc ${medicines[medIdx].name}.`), { statusCode: 409 });
        }

        const staffName = (() => {
            try {
                return JSON.parse(localStorage.getItem('medismart_user') || '{}')?.fullName || 'Lê Văn Dược Sĩ';
            } catch (e) { return 'Lê Văn Dược Sĩ'; }
        })();

        const med = medicines[medIdx];
        const created = {
            id: Date.now(),
            batchCode,
            medicineId,
            medicineCode: med.code,
            medicineName: med.name,
            category: med.category,
            unit: med.unit || 'Viên',
            supplier,
            importedAt,
            manufacturedAt,
            expiryDate,
            initialQuantity,
            exportedQuantity: 0,
            quantity: initialQuantity,
            importPrice,
            history: [
                {
                    id: Date.now() + 1,
                    type: 'in',
                    quantity: initialQuantity,
                    date: importedAt,
                    staffName,
                    note: `Nhập lô mới từ ${supplier}`
                }
            ]
        };
        batches.unshift(created);
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MOCK_BATCHES_KEY, JSON.stringify(batches));
        }

        // Sync medicine stock & stock_tx
        medicines[medIdx] = { ...med, stock: Number(med.stock || 0) + initialQuantity };
        saveStoredPharmaMedicines(medicines);

        const txs = getStoredPharmacyStockTx(data);
        txs.unshift({
            id: Date.now() + 2,
            type: 'in',
            medicineId,
            medicineName: med.name,
            category: med.category,
            quantity: initialQuantity,
            date: importedAt
        });
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MOCK_STOCK_TX_KEY, JSON.stringify(txs));
        }

        writeAudit({
            action: 'IMPORT_MEDICINE_BATCH',
            entity: 'batch',
            entityId: created.id,
            before: { stock: med.stock },
            after: { batchCode: created.batchCode, quantity: initialQuantity, stock: medicines[medIdx].stock },
            reason: `Nhập lô ${batchCode} cho ${med.name}`
        });

        return { success: true, data: created, message: `Đã nhập lô ${batchCode} (${initialQuantity} ${med.unit}).` };
    }

    // GET /sos, POST /sos, PATCH /sos/:id/status, POST /sos/:id/notes, DELETE /sos/:id (MOCK ONLY)
    if (path === '/sos' && method === 'GET') {
        const role = getSessionRole();
        if (!['receptionist', 'admin', 'doctor'].includes(role)) {
            throw Object.assign(new Error('Không có quyền xem danh sách SOS'), { statusCode: 403 });
        }
        const allList = getStoredMockSos()
            .map(normalizeSosRecord)
            .sort((a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0));

        let filtered = allList;
        if (query.status && query.status !== 'all') {
            filtered = filtered.filter(s => s.status === query.status);
        }
        if (query.priority && query.priority !== 'all') {
            filtered = filtered.filter(s => s.priority === query.priority);
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            filtered = filtered.filter(s =>
                String(s.code || '').toLowerCase().includes(q)
                || String(s.patientName || '').toLowerCase().includes(q)
                || String(s.phone || '').toLowerCase().includes(q)
                || String(s.description || '').toLowerCase().includes(q)
            );
        }

        const summary = {
            total: allList.length,
            unhandledCount: allList.filter(s => s.status !== 'completed').length,
            newCount: allList.filter(s => s.status === 'new').length,
            newIds: allList.filter(s => s.status === 'new').map(s => Number(s.id)),
            contactingCount: allList.filter(s => s.status === 'contacting').length,
            confirmedCount: allList.filter(s => s.status === 'confirmed').length,
            dispatchedCount: allList.filter(s => s.status === 'dispatched').length,
            unreachableCount: allList.filter(s => s.status === 'unreachable').length,
            completedCount: allList.filter(s => s.status === 'completed').length
        };
        return { success: true, data: filtered, summary };
    }

    if (path === '/sos' && method === 'POST') {
        const role = getSessionRole();
        if (!['receptionist', 'patient', 'doctor', 'admin'].includes(role)) {
            throw Object.assign(new Error('Không có quyền tạo yêu cầu SOS'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const patientName = String(body.patientName || body.callerName || '').trim();
        const phone = String(body.phone || '').trim();
        const description = String(body.description || '').trim();
        if (!patientName || !phone) {
            throw Object.assign(new Error('Vui lòng nhập tên người gọi và số điện thoại'), { statusCode: 400 });
        }
        const priority = ['critical', 'high', 'medium'].includes(body.priority) ? body.priority : 'high';
        const priorityLabels = { critical: 'Khẩn cấp cao', high: 'Ưu tiên cao', medium: 'Trung bình' };
        const list = getStoredMockSos();
        const nextNum = list.length + 1;
        const nowIso = body.receivedAt || new Date().toISOString();
        const item = {
            id: Date.now(),
            code: body.code || `SOS-${String(nextNum).padStart(3, '0')}`,
            patientName,
            callerName: patientName,
            phone,
            location: String(body.location || '').trim(),
            description: description || 'Yêu cầu hỗ trợ khẩn cấp',
            priority,
            priorityLabel: body.priorityLabel || priorityLabels[priority] || 'Ưu tiên cao',
            status: 'new',
            assignedStaffId: null,
            assignedStaffName: '',
            receivedAt: nowIso,
            notes: [],
            history: [
                {
                    id: Date.now() + 1,
                    fromStatus: null,
                    toStatus: 'new',
                    actionLabel: 'Tiếp nhận yêu cầu SOS mới',
                    staffId: null,
                    staffName: 'Hệ thống',
                    note: '',
                    at: nowIso
                }
            ]
        };
        list.unshift(item);
        saveStoredMockSos(list);
        writeAudit({
            action: 'CREATE_SOS_REQUEST',
            entity: 'sos',
            entityId: item.id,
            before: null,
            after: { code: item.code, priority: item.priority, status: item.status },
            reason: body.reason || 'Tiếp nhận yêu cầu SOS mới'
        });
        return { success: true, data: normalizeSosRecord(item), message: 'Đã ghi nhận yêu cầu SOS.' };
    }

    const sosStatusMatch = path.match(/^\/sos\/(\d+)\/status$/);
    if (sosStatusMatch && method === 'PATCH') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân mới được cập nhật trạng thái SOS'), { statusCode: 403 });
        }
        const sosId = Number(sosStatusMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const toStatus = String(body.toStatus || '').trim();
        if (!SOS_STATUS_LABELS[toStatus]) {
            throw Object.assign(new Error('Trạng thái SOS không hợp lệ.'), { statusCode: 400 });
        }
        const list = getStoredMockSos();
        const idx = list.findIndex(s => Number(s.id) === sosId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy yêu cầu SOS.'), { statusCode: 404 });

        const current = normalizeSosRecord(list[idx]);
        const allowed = SOS_ALLOWED_TRANSITIONS[current.status] || [];
        if (!allowed.includes(toStatus)) {
            throw Object.assign(
                new Error(`Không thể chuyển từ "${SOS_STATUS_LABELS[current.status]}" sang "${SOS_STATUS_LABELS[toStatus]}".`),
                { statusCode: 409 }
            );
        }

        let staffId = 3;
        let staffName = 'Nguyễn Thị Lễ Tân';
        try {
            const u = JSON.parse(localStorage.getItem('medismart_user') || '{}');
            if (u?.id) staffId = u.id;
            if (u?.fullName) staffName = u.fullName;
        } catch (e) {}

        const nowIso = new Date().toISOString();
        const noteText = String(body.note || '').trim();
        const nextHistory = [
            ...current.history,
            {
                id: Date.now(),
                fromStatus: current.status,
                toStatus,
                actionLabel: `Chuyển trạng thái: ${SOS_STATUS_LABELS[toStatus]}`,
                staffId,
                staffName,
                note: noteText,
                at: nowIso
            }
        ];
        const nextNotes = noteText
            ? [
                ...current.notes,
                {
                    id: Date.now() + 1,
                    text: noteText,
                    staffId,
                    staffName,
                    at: nowIso
                }
            ]
            : current.notes;

        const updated = {
            ...current,
            status: toStatus,
            assignedStaffId: current.assignedStaffId || staffId,
            assignedStaffName: current.assignedStaffName || staffName,
            history: nextHistory,
            notes: nextNotes
        };
        list[idx] = updated;
        saveStoredMockSos(list);

        writeAudit({
            action: 'UPDATE_SOS_STATUS',
            entity: 'sos',
            entityId: sosId,
            before: { status: current.status },
            after: { status: updated.status, assignedStaffName: updated.assignedStaffName },
            reason: noteText || `Cập nhật trạng thái SOS ${current.code}`
        });

        return { success: true, data: updated, message: `Đã chuyển sang "${SOS_STATUS_LABELS[toStatus]}".` };
    }

    const sosNoteMatch = path.match(/^\/sos\/(\d+)\/notes$/);
    if (sosNoteMatch && method === 'POST') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân mới được thêm ghi chú SOS'), { statusCode: 403 });
        }
        const sosId = Number(sosNoteMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const text = String(body.text || '').trim();
        if (!text) {
            throw Object.assign(new Error('Vui lòng nhập nội dung ghi chú.'), { statusCode: 400 });
        }
        const list = getStoredMockSos();
        const idx = list.findIndex(s => Number(s.id) === sosId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy yêu cầu SOS.'), { statusCode: 404 });

        const current = normalizeSosRecord(list[idx]);
        let staffId = 3;
        let staffName = 'Nguyễn Thị Lễ Tân';
        try {
            const u = JSON.parse(localStorage.getItem('medismart_user') || '{}');
            if (u?.id) staffId = u.id;
            if (u?.fullName) staffName = u.fullName;
        } catch (e) {}

        const nowIso = new Date().toISOString();
        const updated = {
            ...current,
            assignedStaffId: current.assignedStaffId || staffId,
            assignedStaffName: current.assignedStaffName || staffName,
            notes: [
                ...current.notes,
                { id: Date.now(), text, staffId, staffName, at: nowIso }
            ],
            history: [
                ...current.history,
                {
                    id: Date.now() + 1,
                    fromStatus: current.status,
                    toStatus: current.status,
                    actionLabel: 'Thêm ghi chú xử lý',
                    staffId,
                    staffName,
                    note: text,
                    at: nowIso
                }
            ]
        };
        list[idx] = updated;
        saveStoredMockSos(list);

        writeAudit({
            action: 'ADD_SOS_NOTE',
            entity: 'sos',
            entityId: sosId,
            before: null,
            after: { code: current.code, noteAdded: true },
            reason: 'Bổ sung ghi chú xử lý SOS'
        });

        return { success: true, data: updated, message: 'Đã thêm ghi chú xử lý.' };
    }

    const sosDeleteMatch = path.match(/^\/sos\/(\d+)$/);
    if (sosDeleteMatch && method === 'DELETE') {
        throw Object.assign(new Error('Không được phép xóa yêu cầu SOS.'), { statusCode: 405 });
    }

    // GET /reception/dashboard (Tổng hợp động từ Mock Data cho Lễ tân)
    if (path === '/reception/dashboard' && method === 'GET') {
        if (getSessionRole() !== 'receptionist') {
            throw Object.assign(new Error('Chỉ Lễ tân / Thu ngân mới có quyền truy cập'), { statusCode: 403 });
        }
        const todayStr = toVnDateStr();
        const allAppts = getStoredAppointments(data);
        const doctors = getStoredMockDoctors(data);
        const specialties = getStoredMockSpecialties(data);
        const docMap = new Map(doctors.map(d => [Number(d.id), d]));
        const specMap = new Map(specialties.map(s => [Number(s.id), s]));

        const todayAppts = allAppts
            .filter(a => a.date === todayStr)
            .map(a => {
                const doc = docMap.get(Number(a.doctorId));
                const spec = specMap.get(Number(a.specialtyId));
                const docName = doc
                    ? `${doc.name}${doc.isActive === false ? ' (đã ngừng)' : ''}`
                    : (a.doctorName || 'Bác sĩ');
                const specName = spec
                    ? `${spec.name}${spec.isActive === false ? ' (đã ngừng)' : ''}`
                    : (a.specialty || 'Chuyên khoa');
                return {
                    id: a.id,
                    code: a.code,
                    patientId: a.patientId,
                    patientName: a.patientName || 'Bệnh nhân',
                    patientPhone: a.patientPhone || '',
                    doctorId: a.doctorId,
                    doctorName: docName,
                    specialtyId: a.specialtyId,
                    specialty: specName,
                    date: a.date,
                    time: a.time || '',
                    status: a.status,
                    reason: a.reason || '',
                    serviceName: a.serviceName || '',
                    fee: Number(a.fee || 0)
                };
            })
            .sort((a, b) => String(a.time).localeCompare(String(b.time)));

        const allQueue = getStoredQueueTickets();
        const todayQueue = allQueue
            .filter(q => (q.date || todayStr) === todayStr)
            .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

        const waitingTickets = todayQueue.filter(q => q.status === 'waiting' || q.status === 'called');
        const calledTickets = todayQueue.filter(q => q.status === 'called');
        const inProgressTickets = todayQueue.filter(q => q.status === 'in_progress');

        const pendingCount = todayAppts.filter(a => a.status === 'pending').length;
        const checkedInCount = todayAppts.filter(a => a.status === 'checked_in').length;
        const inProgressApptCount = todayAppts.filter(a => a.status === 'in_progress').length;
        const completedCount = todayAppts.filter(a => a.status === 'completed').length;
        const cancelledAndNoShowCount = todayAppts.filter(a => a.status === 'cancelled' || a.status === 'no_show').length;

        const invoices = getStoredInvoicesAll(data).map(inv => normalizeInvoiceRecord(inv, data));
        const todayRevenueReport = aggregateRevenueReport({
            invoices,
            specialties,
            from: todayStr,
            to: todayStr,
            groupBy: 'day'
        });
        const todayPaidInvoices = invoices.filter(inv => {
            const d = toVnDateStr(inv.paidAt || inv.createdAt);
            return d === todayStr && inv.status === 'paid';
        });
        const unpaidInvoices = invoices.filter(inv => inv.status === 'unpaid' || inv.status === 'partially_paid' || inv.status === 'pending');
        const unpaidInvoicesAmount = unpaidInvoices.reduce((s, inv) => s + Number(inv.remainingAmount ?? inv.total ?? 0), 0);

        const weekStart = addDaysVn(todayStr, -6);
        const weeklyReport = aggregateRevenueReport({
            invoices,
            specialties,
            from: weekStart,
            to: todayStr,
            groupBy: 'day'
        });

        const sosList = getStoredMockSos()
            .slice()
            .sort((a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0));

        return {
            success: true,
            data: {
                today: todayStr,
                overview: {
                    totalTodayAppointments: todayAppts.length,
                    pendingCount,
                    checkedInCount,
                    waitingQueueCount: waitingTickets.length,
                    inProgressCount: Math.max(inProgressTickets.length, inProgressApptCount),
                    completedCount,
                    cancelledAndNoShowCount,
                    todayRevenue: todayRevenueReport.totalRevenue,
                    paidInvoicesCount: todayPaidInvoices.length,
                    unpaidInvoicesCount: unpaidInvoices.length,
                    unpaidInvoicesAmount
                },
                todayAppointments: todayAppts,
                queueSummary: {
                    waitingCount: waitingTickets.length,
                    calledTickets,
                    inProgressTickets,
                    priorityTickets: todayQueue.filter(q => q.priority && q.priority !== 'normal' && q.status !== 'done' && q.status !== 'skipped')
                },
                sosRequests: sosList,
                weeklyRevenue: {
                    from: weekStart,
                    to: todayStr,
                    series: weeklyReport.series
                }
            }
        };
    }

    // GET /notifications & PATCH /notifications
    if (path === '/notifications' && method === 'GET') {
        const list = getStoredNotifications(data);
        const unreadCount = list.filter(n => !n.isRead).length;
        return { success: true, data: list, unreadCount };
    }

    if (path === '/notifications' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredNotifications(data);
        if (body.markAllRead) {
            list.forEach(n => { n.isRead = true; });
        } else if (body.id) {
            const target = list.find(n => Number(n.id) === Number(body.id));
            if (target) target.isRead = true;
        }
        saveStoredNotifications(list);
        const unreadCount = list.filter(n => !n.isRead).length;
        return { success: true, data: list, unreadCount };
    }

    // GET /records?patientId= (KHÔNG lưu dữ liệu y tế vào localStorage/sessionStorage)
    if (path === '/records' && method === 'GET') {
        const sessionPatientId = getCurrentSessionPatientId();
        const requestedPatientId = query.patientId ? Number(query.patientId) : sessionPatientId;

        if (requestedPatientId !== sessionPatientId) {
            throw Object.assign(new Error('Không có quyền truy cập hoặc không tìm thấy'), { statusCode: 403 });
        }

        const records = getStoredMockMedicalRecords(data)
            .filter(r => Number(r.patientId) === sessionPatientId && r.examStatus !== 'draft')
            .map(r => buildRecordDetail(data, r))
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

        const profile = getStoredMockPatientProfile(data, sessionPatientId);

        return {
            success: true,
            data: {
                profileSummary: {
                    allergies: profile.allergies || [],
                    chronicDiseases: profile.chronicDiseases || []
                },
                records
            }
        };
    }

    // GET /patients/me
    if (path === '/patients/me' && method === 'GET') {
        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        return { success: true, data: profile };
    }

    // PATCH /patients/me
    if (path === '/patients/me' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);

        const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const address = typeof body.address === 'string' ? body.address.trim() : '';
        const ec = body.emergencyContact || {};
        const ecName = typeof ec.name === 'string' ? ec.name.trim() : '';
        const ecPhone = typeof ec.phone === 'string' ? ec.phone.trim() : '';
        const ecRel = typeof ec.relationship === 'string' ? ec.relationship.trim() : '';

        if (!/^0\d{9}$/.test(phone)) {
            throw Object.assign(new Error('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng số 0.'), { statusCode: 400, field: 'phone' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw Object.assign(new Error('Địa chỉ email không đúng định dạng.'), { statusCode: 400, field: 'email' });
        }
        if (!address) {
            throw Object.assign(new Error('Vui lòng nhập địa chỉ liên hệ.'), { statusCode: 400, field: 'address' });
        }
        if (!ecName) {
            throw Object.assign(new Error('Vui lòng nhập tên người liên hệ khẩn cấp.'), { statusCode: 400, field: 'ecName' });
        }
        if (!/^0\d{9}$/.test(ecPhone)) {
            throw Object.assign(new Error('Số điện thoại khẩn cấp phải gồm 10 chữ số và bắt đầu bằng số 0.'), { statusCode: 400, field: 'ecPhone' });
        }
        if (!ecRel) {
            throw Object.assign(new Error('Vui lòng nhập mối quan hệ với người liên hệ khẩn cấp.'), { statusCode: 400, field: 'ecRelationship' });
        }

        profile.phone = phone;
        profile.email = email;
        profile.address = address;
        profile.emergencyContact = {
            ...profile.emergencyContact,
            name: ecName,
            phone: ecPhone,
            relationship: ecRel
        };
        profile.updatedAt = new Date().toISOString();
        saveStoredMockPatientProfile(profile);

        // Đồng bộ email/phone vào medismart_user để header portal cập nhật ngay
        if (typeof localStorage !== 'undefined') {
            try {
                const rawUser = localStorage.getItem('medismart_user');
                if (rawUser) {
                    const u = JSON.parse(rawUser);
                    u.email = email;
                    u.phone = phone;
                    localStorage.setItem('medismart_user', JSON.stringify(u));
                }
            } catch (e) {}
        }

        return { success: true, message: 'Đã cập nhật thông tin cá nhân.', data: profile };
    }

    // POST /patients/me/allergies
    if (path === '/patients/me/allergies' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const severity = ['mild', 'moderate', 'severe'].includes(body.severity) ? body.severity : 'moderate';
        const note = typeof body.note === 'string' ? body.note.trim() : '';

        if (!name) {
            throw Object.assign(new Error('Vui lòng nhập tên dị ứng.'), { statusCode: 400, field: 'allergyName' });
        }

        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        const newItem = {
            id: Date.now(),
            name,
            severity,
            note,
            source: 'do bệnh nhân khai báo',
            updatedAt: new Date().toISOString()
        };
        profile.allergies.unshift(newItem);
        saveStoredMockPatientProfile(profile);

        return { success: true, message: 'Đã thêm thông tin dị ứng.', data: newItem, profile };
    }

    // DELETE /patients/me/allergies/:id
    const delAllergyMatch = path.match(/^\/patients\/me\/allergies\/(\d+)$/);
    if (delAllergyMatch && method === 'DELETE') {
        const id = Number(delAllergyMatch[1]);
        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        profile.allergies = (profile.allergies || []).filter(a => Number(a.id) !== id);
        saveStoredMockPatientProfile(profile);
        return { success: true, message: 'Đã xóa mục dị ứng.', profile };
    }

    // POST /patients/me/conditions
    if (path === '/patients/me/conditions' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const note = typeof body.note === 'string' ? body.note.trim() : '';

        if (!name) {
            throw Object.assign(new Error('Vui lòng nhập tên bệnh nền.'), { statusCode: 400, field: 'conditionName' });
        }

        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        const newItem = {
            id: Date.now(),
            name,
            note,
            source: 'do bệnh nhân khai báo',
            updatedAt: new Date().toISOString()
        };
        profile.chronicDiseases.unshift(newItem);
        saveStoredMockPatientProfile(profile);

        return { success: true, message: 'Đã thêm bệnh nền.', data: newItem, profile };
    }

    // DELETE /patients/me/conditions/:id
    const delConditionMatch = path.match(/^\/patients\/me\/conditions\/(\d+)$/);
    if (delConditionMatch && method === 'DELETE') {
        const id = Number(delConditionMatch[1]);
        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        profile.chronicDiseases = (profile.chronicDiseases || []).filter(c => Number(c.id) !== id);
        saveStoredMockPatientProfile(profile);
        return { success: true, message: 'Đã xóa bệnh nền.', profile };
    }

    // PATCH /auth/password
    if (path === '/auth/password' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        const confirmPassword = String(body.confirmPassword || '');
        const sessionUid = getCurrentSessionUserId() || getCurrentSessionPatientId();

        const usersList = await ensureSeededUsersWithHashes(data);
        const uIdx = usersList.findIndex(u => Number(u.id) === Number(sessionUid));
        const targetUser = uIdx !== -1 ? usersList[uIdx] : null;

        if (!currentPassword) {
            throw Object.assign(new Error('Vui lòng nhập mật khẩu hiện tại.'), { statusCode: 400, field: 'currentPassword' });
        }
        if (targetUser) {
            const curHash = await hashPasswordWithSalt(currentPassword, targetUser.passwordSalt);
            if (curHash !== targetUser.passwordHash) {
                throw Object.assign(new Error('Mật khẩu hiện tại không đúng.'), { statusCode: 400, field: 'currentPassword' });
            }
        }
        if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
            throw Object.assign(new Error('Mật khẩu mới phải tối thiểu 8 ký tự, gồm cả chữ và số.'), { statusCode: 400, field: 'newPassword' });
        }
        if (newPassword === currentPassword) {
            throw Object.assign(new Error('Mật khẩu mới không được trùng mật khẩu hiện tại.'), { statusCode: 400, field: 'newPassword' });
        }
        if (newPassword !== confirmPassword) {
            throw Object.assign(new Error('Mật khẩu nhập lại không khớp.'), { statusCode: 400, field: 'confirmPassword' });
        }

        writeAccessLog({
            actor: targetUser
                ? { id: targetUser.id, name: targetUser.fullName, role: targetUser.role }
                : null,
            action: 'CHANGE_PASSWORD',
            entity: 'auth',
            entityId: sessionUid || null,
            before: { mustChangePassword: Boolean(targetUser?.mustChangePassword) },
            after: { mustChangePassword: false },
            reason: 'Người dùng đổi mật khẩu'
        });

        if (uIdx !== -1) {
            const newSalt = generateSalt();
            const newHash = await hashPasswordWithSalt(newPassword, newSalt);
            usersList[uIdx] = {
                ...usersList[uIdx],
                passwordSalt: newSalt,
                passwordHash: newHash,
                mustChangePassword: false
            };
            saveStoredMockUsers(usersList);
        }
        if (typeof localStorage !== 'undefined') {
            try {
                const rawU = localStorage.getItem('medismart_user');
                if (rawU) {
                    const parsedU = JSON.parse(rawU);
                    if (parsedU.mustChangePassword) {
                        parsedU.mustChangePassword = false;
                        localStorage.setItem('medismart_user', JSON.stringify(parsedU));
                    }
                }
            } catch (e) {}
        }
        return { success: true, message: 'Đổi mật khẩu thành công!' };
    }

    // PATCH /patients/me/notification-settings
    if (path === '/patients/me/notification-settings' && method === 'PATCH') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const sessionPatientId = getCurrentSessionPatientId();
        const profile = getStoredMockPatientProfile(data, sessionPatientId);
        profile.notificationSettings = {
            inAppEnabled: Boolean(body.inAppEnabled)
        };
        saveStoredMockPatientProfile(profile);
        return { success: true, message: 'Đã lưu cài đặt thông báo.', data: profile.notificationSettings };
    }

    // GET /records/:appointmentId (kiểm tra đúng bệnh nhân, trả 403/404 nếu không có quyền hoặc không thấy)
    const recordByApptMatch = path.match(/^\/records\/(\d+)$/);
    if (recordByApptMatch && method === 'GET') {
        const appointmentId = Number(recordByApptMatch[1]);
        const sessionPatientId = getCurrentSessionPatientId();
        const rec = getStoredMockMedicalRecords(data).find(r => Number(r.appointmentId) === appointmentId);

        if (!rec) {
            throw Object.assign(new Error('Không có quyền truy cập hoặc không tìm thấy'), { statusCode: 404 });
        }
        if (Number(rec.patientId) !== sessionPatientId) {
            throw Object.assign(new Error('Không có quyền truy cập hoặc không tìm thấy'), { statusCode: 403 });
        }

        return {
            success: true,
            data: buildRecordDetail(data, rec)
        };
    }

    // POST /auth/logout
    if (path === '/auth/logout' && method === 'POST') {
        const uid = getCurrentSessionUserId() || getCurrentSessionPatientId();
        let sessionUser = null;
        if (typeof localStorage !== 'undefined') {
            try {
                const raw = localStorage.getItem('medismart_user');
                sessionUser = raw ? JSON.parse(raw) : null;
            } catch (e) {}
        }
        writeAccessLog({
            actor: sessionUser ? { id: sessionUser.id ?? uid ?? null, name: sessionUser.full_name || sessionUser.name || sessionUser.email, role: sessionUser.role } : null,
            action: 'LOGOUT',
            entity: 'auth',
            entityId: sessionUser?.id ?? uid ?? null,
            reason: 'Đăng xuất khỏi hệ thống'
        });
        return { success: true, message: 'Đã đăng xuất.' };
    }

    // GET /audit-logs (Nhật ký thao tác & truy cập - MOCK ONLY, tra tên trên toàn bộ danh sách kể cả đã khóa/đã ngừng/đã xóa)
    if (path === '/audit-logs' && method === 'GET') {
        const users = getStoredMockUsers(data);
        const doctors = getStoredMockDoctors(data);
        const specialties = getStoredMockSpecialties(data);
        const services = getStoredMockServices(data);

        const ACCESS_ACTION_SET = new Set([
            'LOGIN_SUCCESS',
            'LOGIN_FAILED',
            'LOGIN_LOCKED_ATTEMPT',
            'LOGOUT',
            'CHANGE_PASSWORD',
            'VIEW_AUDIT_LOG'
        ]);

        const getActionGroup = (act) => {
            const a = String(act || '');
            if (ACCESS_ACTION_SET.has(a)) return 'access';
            if (a.includes('PRICE')) return 'pricing';
            if (a.includes('ROLE') || a.includes('LOCK') || a.includes('UNLOCK') || a.includes('PASSWORD') || a.includes('USER')) return 'account';
            if (a.includes('SETTING')) return 'settings';
            if (a.includes('DOCTOR') || a.includes('SPECIALTY') || a.includes('SERVICE') || a.includes('APPOINTMENT')) return 'clinic';
            if (a.includes('RECORD')) return 'record';
            return 'other';
        };

        const resolveEntityLabel = (item) => {
            const ent = String(item.entity || '');
            const eid = item.entityId;
            if (eid === null || eid === undefined || eid === '') {
                return ent === 'setting' ? 'Cấu hình phòng khám' : (item.after?.name || item.before?.name || '');
            }

            if (ent === 'user' || ent === 'auth') {
                const u = users.find(x => Number(x.id) === Number(eid));
                if (u) {
                    const locked = u.status === 'locked' ? ' (đã khóa)' : '';
                    return `${u.fullName}${locked}`;
                }
                const fallbackName = item.after?.fullName || item.before?.fullName || '';
                if (item.action === 'DELETE_USER' || ent === 'user') {
                    return fallbackName ? `(đã xóa) – ${fallbackName} (#${eid})` : `(đã xóa) – ${eid}`;
                }
                return fallbackName ? `(đã xóa) – ${fallbackName} (#${eid})` : `(đã xóa) – ${eid}`;
            }

            if (ent === 'doctor') {
                const d = doctors.find(x => Number(x.id) === Number(eid));
                if (d) {
                    const stopped = d.status === 'inactive' ? ' (đã ngừng)' : '';
                    return `${d.name}${stopped}`;
                }
                return `(đã xóa) – ${eid}`;
            }

            if (ent === 'specialty') {
                const s = specialties.find(x => Number(x.id) === Number(eid));
                if (s) {
                    const stopped = s.status === 'inactive' ? ' (đã ngừng)' : '';
                    return `${s.name}${stopped}`;
                }
                return `(đã xóa) – ${eid}`;
            }

            if (ent === 'service') {
                const sv = services.find(x => Number(x.id) === Number(eid));
                if (sv) {
                    const stopped = sv.status === 'inactive' ? ' (đã ngừng)' : '';
                    return `${sv.name}${stopped}`;
                }
                return `(đã xóa) – ${eid}`;
            }

            if (ent === 'setting') {
                return 'Cấu hình phòng khám';
            }

            if (ent === 'record') {
                return item.after?.recordCode || `HS-${eid}`;
            }

            return item.after?.name || item.before?.name || `#${eid}`;
        };

        let logs = getStoredAuditLogs().map(item => {
            const actorId = item.actor?.id;
            const matchedActor = actorId !== null && actorId !== undefined
                ? users.find(u => Number(u.id) === Number(actorId))
                : null;
            let actorName;
            if (matchedActor) {
                actorName = matchedActor.status === 'locked' && !String(matchedActor.fullName).includes('(đã khóa)')
                    ? `${matchedActor.fullName} (đã khóa)`
                    : matchedActor.fullName;
            } else if (actorId !== null && actorId !== undefined && Number(actorId) > 0) {
                const base = item.actor?.name || '';
                actorName = base ? `(đã xóa) – ${base} (#${actorId})` : `(đã xóa) – ${actorId}`;
            } else {
                actorName = item.actor?.name || 'Hệ thống';
            }

            const logType = item.logType || (ACCESS_ACTION_SET.has(item.action) ? 'access' : 'changes');
            const actionGroup = getActionGroup(item.action);

            return {
                ...item,
                logType,
                actionGroup,
                actor: {
                    id: actorId ?? null,
                    name: actorName,
                    role: matchedActor?.role || item.actor?.role || 'system'
                },
                entityLabel: resolveEntityLabel(item),
                before: maskSensitiveSnapshotForDisplay(item.before),
                after: maskSensitiveSnapshotForDisplay(item.after)
            };
        });

        // Sắp xếp mới nhất trước
        logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        if (query.type === 'changes' || query.type === 'access') {
            logs = logs.filter(item => item.logType === query.type);
        }
        if (query.actor && query.actor !== 'all') {
            logs = logs.filter(item => String(item.actor?.id ?? '') === String(query.actor));
        }
        if (query.entity && query.entity !== 'all') {
            logs = logs.filter(item => item.entity === query.entity);
        }
        if (query.entityId) {
            logs = logs.filter(item => String(item.entityId ?? '') === String(query.entityId));
        }
        if (query.action && query.action !== 'all') {
            logs = logs.filter(item => item.action === query.action);
        }
        if (query.actionGroup && query.actionGroup !== 'all') {
            logs = logs.filter(item => item.actionGroup === query.actionGroup);
        }
        if (query.from) {
            const fromMs = new Date(`${query.from}T00:00:00+07:00`).getTime();
            if (!isNaN(fromMs)) {
                logs = logs.filter(item => new Date(item.timestamp).getTime() >= fromMs);
            }
        }
        if (query.to) {
            const toMs = new Date(`${query.to}T23:59:59.999+07:00`).getTime();
            if (!isNaN(toMs)) {
                logs = logs.filter(item => new Date(item.timestamp).getTime() <= toMs);
            }
        }
        if (query.q) {
            const q = query.q.trim().toLowerCase();
            logs = logs.filter(item =>
                String(item.id || '').toLowerCase().includes(q) ||
                String(item.action || '').toLowerCase().includes(q) ||
                String(item.entity || '').toLowerCase().includes(q) ||
                String(item.reason || '').toLowerCase().includes(q) ||
                String(item.actor?.name || '').toLowerCase().includes(q) ||
                String(item.entityLabel || '').toLowerCase().includes(q) ||
                String(item.entityId || '').toLowerCase().includes(q) ||
                JSON.stringify(item.before || {}).toLowerCase().includes(q) ||
                JSON.stringify(item.after || {}).toLowerCase().includes(q)
            );
        }

        const total = logs.length;
        const pageSize = Math.max(1, Math.min(100, Number(query.pageSize || 15)));
        const page = Math.max(1, Number(query.page || 1));
        const start = (page - 1) * pageSize;
        const items = logs.slice(start, start + pageSize);

        return {
            success: true,
            data: { items, total, page, pageSize },
            items,
            total,
            page,
            pageSize
        };
    }

    // POST /audit-logs
    if (path === '/audit-logs' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const created = writeAudit(body);
        return { success: true, data: created };
    }

    // GET /reports/* (Chỉ Admin, số liệu TỔNG HỢP - MOCK ONLY)
    if (path.startsWith('/reports/') && method === 'GET') {
        const sessionUid = getCurrentSessionUserId();
        let sessionRole = null;
        if (typeof localStorage !== 'undefined') {
            try {
                const rawUser = localStorage.getItem('medismart_user');
                sessionRole = rawUser ? JSON.parse(rawUser)?.role : null;
            } catch (e) {}
        }
        if (sessionRole !== 'admin') {
            throw Object.assign(new Error('Bạn không có quyền xem báo cáo quản trị.'), { statusCode: 403 });
        }

        const todayStr = toVnDateStr();
        const from = query.from || addDaysVn(todayStr, -29);
        const to = query.to || todayStr;
        if (path !== '/reports/inventory') {
            if (from > to) {
                throw Object.assign(new Error('Ngày bắt đầu không được lớn hơn ngày kết thúc.'), { statusCode: 400, field: 'from' });
            }
            if (diffDaysVn(from, to) > 366) {
                throw Object.assign(new Error('Khoảng thời gian báo cáo tối đa 366 ngày.'), { statusCode: 400, field: 'to' });
            }
        }

        const groupBy = ['day', 'week', 'month'].includes(query.groupBy) ? query.groupBy : suggestGroupBy(from, to);
        const specialtyId = query.specialtyId || 'all';
        const doctorId = query.doctorId || 'all';
        const specialties = getStoredMockSpecialties(data);
        const doctors = getStoredMockDoctors(data);

        if (path === '/reports/visits') {
            return {
                success: true,
                data: aggregateVisitsReport({
                    appointments: getStoredAppointments(data),
                    specialties,
                    doctors,
                    from,
                    to,
                    groupBy,
                    specialtyId,
                    doctorId
                })
            };
        }

        if (path === '/reports/appointments') {
            return {
                success: true,
                data: aggregateAppointmentsReport({
                    appointments: getStoredAppointments(data),
                    from,
                    to,
                    specialtyId,
                    doctorId
                })
            };
        }

        if (path === '/reports/revenue') {
            return {
                success: true,
                data: aggregateRevenueReport({
                    invoices: getStoredReportInvoices(data),
                    specialties,
                    from,
                    to,
                    groupBy,
                    specialtyId,
                    doctorId
                })
            };
        }

        if (path === '/reports/inventory') {
            return {
                success: true,
                data: aggregateInventoryReport(getStoredReportMedicines(data), todayStr)
            };
        }
    }

    // GET /medicines, POST /medicines, PATCH /medicines/:id, PATCH /medicines/:id/status, DELETE /medicines/:id
    if (path === '/medicines' && method === 'GET') {
        let list = getStoredPharmaMedicines(data);
        if (query.includeInactive !== '1') {
            list = list.filter(m => m.status !== 'inactive');
        }
        if (query.status && query.status !== 'all') {
            list = list.filter(m => m.status === query.status);
        }
        if (query.category && query.category !== 'all') {
            list = list.filter(m => m.category === query.category);
        }
        if (query.q) {
            const q = String(query.q).trim().toLowerCase();
            list = list.filter(m =>
                String(m.name || '').toLowerCase().includes(q)
                || String(m.code || '').toLowerCase().includes(q)
                || String(m.activeIngredient || '').toLowerCase().includes(q)
                || String(m.category || '').toLowerCase().includes(q)
            );
        }
        return { success: true, data: list };
    }

    if (path === '/medicines' && method === 'POST') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được thêm thuốc mới.'), { statusCode: 403 });
        }
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const name = String(body.name || '').trim();
        const activeIngredient = String(body.activeIngredient || '').trim();
        const strength = String(body.strength || '').trim();
        if (!name || !activeIngredient || !strength) {
            throw Object.assign(new Error('Vui lòng nhập tên thuốc, hoạt chất và hàm lượng.'), { statusCode: 400 });
        }
        const price = Number(body.price || 0);
        if (!Number.isFinite(price) || price < 0) {
            throw Object.assign(new Error('Đơn giá không được âm.'), { statusCode: 400 });
        }

        const list = getStoredPharmaMedicines(data);
        const nextId = list.reduce((mx, m) => Math.max(mx, Number(m.id) || 0), 0) + 1;
        const created = inferMedicineCatalogFields({
            id: nextId,
            code: `TH-${String(nextId).padStart(3, '0')}`,
            name,
            activeIngredient,
            strength,
            dosageForm: String(body.dosageForm || 'Viên nén').trim(),
            unit: String(body.unit || 'Viên').trim(),
            route: String(body.route || 'Đường uống').trim(),
            category: String(body.category || 'Thuốc khác').trim(),
            price,
            stock: Math.max(0, Number(body.stock || 0)),
            minStock: Math.max(0, Number(body.minStock || 50)),
            status: 'active',
            contraindications: String(body.contraindications || '').trim(),
            allergyWarning: String(body.allergyWarning || '').trim(),
            description: String(body.description || '').trim()
        });

        list.unshift(created);
        saveStoredPharmaMedicines(list);

        writeAudit({
            action: 'CREATE_MEDICINE',
            entity: 'medicine',
            entityId: created.id,
            before: null,
            after: { code: created.code, name: created.name, activeIngredient: created.activeIngredient, status: created.status },
            reason: body.reason || 'Thêm thuốc mới vào danh mục'
        });
        return { success: true, data: created, message: `Đã thêm thuốc ${created.code} – ${created.name}.` };
    }

    const medStatusMatch = path.match(/^\/medicines\/(\d+)\/status$/);
    if (medStatusMatch && method === 'PATCH') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được đổi trạng thái thuốc.'), { statusCode: 403 });
        }
        const medId = Number(medStatusMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const nextStatus = body.status === 'inactive' ? 'inactive' : (body.status === 'active' ? 'active' : null);
        if (!nextStatus) {
            throw Object.assign(new Error('Trạng thái thuốc không hợp lệ.'), { statusCode: 400 });
        }
        const list = getStoredPharmaMedicines(data);
        const idx = list.findIndex(m => Number(m.id) === medId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy thuốc.'), { statusCode: 404 });

        const prev = list[idx];
        const updated = { ...prev, status: nextStatus };
        list[idx] = updated;
        saveStoredPharmaMedicines(list);

        writeAudit({
            action: nextStatus === 'inactive' ? 'DEACTIVATE_MEDICINE' : 'ACTIVATE_MEDICINE',
            entity: 'medicine',
            entityId: medId,
            before: { status: prev.status },
            after: { status: updated.status },
            reason: String(body.reason || '').trim() || `Chuyển trạng thái thuốc ${prev.code}`
        });
        return { success: true, data: updated, message: nextStatus === 'inactive' ? 'Đã ngừng sử dụng thuốc.' : 'Đã kích hoạt lại thuốc.' };
    }

    const medPatchMatch = path.match(/^\/medicines\/(\d+)$/);
    if (medPatchMatch && method === 'PATCH') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được chỉnh sửa thông tin thuốc.'), { statusCode: 403 });
        }
        const medId = Number(medPatchMatch[1]);
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        const list = getStoredPharmaMedicines(data);
        const idx = list.findIndex(m => Number(m.id) === medId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy thuốc.'), { statusCode: 404 });

        const prev = list[idx];
        if (body.code && String(body.code).trim() !== String(prev.code)) {
            throw Object.assign(new Error('Không được sửa mã định danh của thuốc.'), { statusCode: 400 });
        }
        const updated = {
            ...prev,
            name: body.name !== undefined ? String(body.name).trim() : prev.name,
            activeIngredient: body.activeIngredient !== undefined ? String(body.activeIngredient).trim() : prev.activeIngredient,
            strength: body.strength !== undefined ? String(body.strength).trim() : prev.strength,
            dosageForm: body.dosageForm !== undefined ? String(body.dosageForm).trim() : prev.dosageForm,
            unit: body.unit !== undefined ? String(body.unit).trim() : prev.unit,
            route: body.route !== undefined ? String(body.route).trim() : prev.route,
            category: body.category !== undefined ? String(body.category).trim() : prev.category,
            price: body.price !== undefined ? Math.max(0, Number(body.price || 0)) : prev.price,
            minStock: body.minStock !== undefined ? Math.max(0, Number(body.minStock || 0)) : prev.minStock,
            contraindications: body.contraindications !== undefined ? String(body.contraindications).trim() : prev.contraindications,
            allergyWarning: body.allergyWarning !== undefined ? String(body.allergyWarning).trim() : prev.allergyWarning,
            description: body.description !== undefined ? String(body.description).trim() : prev.description
        };
        list[idx] = updated;
        saveStoredPharmaMedicines(list);

        writeAudit({
            action: 'UPDATE_MEDICINE',
            entity: 'medicine',
            entityId: medId,
            before: { name: prev.name, strength: prev.strength, dosageForm: prev.dosageForm },
            after: { name: updated.name, strength: updated.strength, dosageForm: updated.dosageForm },
            reason: body.reason || 'Cập nhật thông tin danh mục thuốc'
        });
        return { success: true, data: updated, message: `Đã cập nhật thuốc ${updated.code}.` };
    }

    if (medPatchMatch && method === 'DELETE') {
        if (getSessionRole() !== 'pharmacist') {
            throw Object.assign(new Error('Chỉ Dược sĩ mới được thao tác danh mục thuốc.'), { statusCode: 403 });
        }
        const medId = Number(medPatchMatch[1]);
        const list = getStoredPharmaMedicines(data);
        const idx = list.findIndex(m => Number(m.id) === medId);
        if (idx === -1) throw Object.assign(new Error('Không tìm thấy thuốc.'), { statusCode: 404 });

        const hasRx = getStoredMockPrescriptions(data).some(p =>
            Array.isArray(p.medicines) && p.medicines.some(item => Number(item.id || item.medicineId) === medId)
        );
        const hasTx = getStoredPharmacyStockTx(data).some(tx => Number(tx.medicineId) === medId);
        const hasBatch = getStoredPharmacyBatches(data).some(b => Number(b.medicineId) === medId);
        if (hasRx || hasTx || hasBatch) {
            throw Object.assign(new Error('Thuốc đã phát sinh giao dịch/lô/đơn thuốc, không được xóa cứng. Chỉ có thể chuyển sang ngừng sử dụng.'), { statusCode: 409 });
        }

        const removed = list[idx];
        list.splice(idx, 1);
        saveStoredPharmaMedicines(list);
        return { success: true, message: `Đã xóa thuốc ${removed.code}.` };
    }

    if (path.startsWith('/medicines') && method === 'GET') {
        return { success: true, data: getStoredPharmaMedicines(data).filter(m => m.status !== 'inactive') };
    }
    if (path.startsWith('/invoices') && method === 'GET') {
        return { success: true, data: getStoredReportInvoices(data) };
    }

    if (method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body || '{}') : (options.body || {});
        return { success: true, data: { id: Date.now(), ...body }, message: 'Tạo mới thành công' };
    }
    if (method === 'PUT' || method === 'PATCH') {
        return { success: true, message: 'Cập nhật thành công' };
    }
    if (method === 'DELETE') {
        return { success: true, message: 'Xóa thành công' };
    }

    return { success: true, data: [] };
}

export const api = {
    get: (endpoint) => request(endpoint, { method: 'GET' }),
    post: (endpoint, body) => request(endpoint, { method: 'POST', body }),
    put: (endpoint, body) => request(endpoint, { method: 'PUT', body }),
    patch: (endpoint, body) => request(endpoint, { method: 'PATCH', body }),
    delete: (endpoint) => request(endpoint, { method: 'DELETE' }),
    request
};

// Global fallback
if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.API = api;
    window.MediSmart.API_BASE_URL = API_BASE_URL;
}

export default api;
