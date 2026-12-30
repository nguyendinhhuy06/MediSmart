/**
 * MediSmart - Reports Aggregation & Timezone Utilities (ES Module)
 * Dùng chung cho Mock API (api.js) và kiểm chứng Node:
 * - Mọi mốc thời gian tính theo Asia/Ho_Chi_Minh (không phụ thuộc TZ của máy)
 * - Chỉ trả số liệu TỔNG HỢP, không chứa định danh bệnh nhân hay dữ liệu y tế
 */

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const REPORT_SEED_VER = '1';
export const MOCK_INVOICES_KEY = 'medismart_mock_invoices';
export const MOCK_INVOICES_VER_KEY = 'medismart_mock_invoices_ver';
export const MOCK_MEDICINES_KEY = 'medismart_mock_medicines';
export const MOCK_MEDICINES_VER_KEY = 'medismart_mock_medicines_ver';

/**
 * Trả về chuỗi YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh
 */
export function toVnDateStr(dateInput = new Date()) {
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
        return dateInput.trim();
    }
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    // Nếu chuỗi ISO không có offset (ví dụ '2024-11-14T09:00:00'), coi như giờ VN (+07:00)
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(dateInput.trim())) {
        const vnD = new Date(`${dateInput.trim()}+07:00`);
        if (!isNaN(vnD.getTime())) {
            return formatPartsVnDate(vnD);
        }
    }
    return formatPartsVnDate(d);
}

/**
 * Định dạng đối tượng `Date` thành chuỗi `YYYY-MM-DD` theo múi giờ `Asia/Ho_Chi_Minh`.
 * @param {Date} d - Đối tượng Date hợp lệ.
 * @returns {string} Chuỗi ngày `YYYY-MM-DD`.
 */
function formatPartsVnDate(d) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(d);
    const map = {};
    parts.forEach((p) => {
        if (p.type !== 'literal') map[p.type] = p.value;
    });
    return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Cộng/trừ số ngày vào chuỗi ngày `YYYY-MM-DD` theo múi giờ Việt Nam (mốc 12:00 trưa để tránh lệch DST/TZ).
 * @param {string} dateStr - Ngày gốc `YYYY-MM-DD`.
 * @param {number} offsetDays - Số ngày cần dịch chuyển (âm hoặc dương).
 * @returns {string} Chuỗi ngày mới `YYYY-MM-DD`.
 */
export function addDaysVn(dateStr, offsetDays) {
    const base = new Date(`${dateStr}T12:00:00+07:00`);
    if (isNaN(base.getTime())) return dateStr;
    const moved = new Date(base.getTime() + offsetDays * 24 * 60 * 60 * 1000);
    return formatPartsVnDate(moved);
}

/**
 * Tính số ngày chênh lệch giữa hai mốc ngày `YYYY-MM-DD` theo múi giờ Việt Nam.
 * @param {string} fromStr - Ngày bắt đầu `YYYY-MM-DD`.
 * @param {string} toStr - Ngày kết thúc `YYYY-MM-DD`.
 * @returns {number} Số ngày chênh lệch (`toStr - fromStr`).
 */
export function diffDaysVn(fromStr, toStr) {
    const a = new Date(`${fromStr}T00:00:00+07:00`).getTime();
    const b = new Date(`${toStr}T00:00:00+07:00`).getTime();
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

/**
 * Lấy ngày đầu tháng và cuối tháng theo múi giờ Việt Nam cho tháng lệch `offsetMonths` so với ngày tham chiếu.
 * @param {number} [offsetMonths=0] - Độ lệch tháng (0 là tháng hiện tại, -1 là tháng trước).
 * @param {string} [refDateStr=toVnDateStr()] - Ngày tham chiếu `YYYY-MM-DD`.
 * @returns {{from: string, to: string}} Khoảng ngày đầu tháng - cuối tháng.
 */
export function getMonthBoundsVn(offsetMonths = 0, refDateStr = toVnDateStr()) {
    const [y, m] = refDateStr.split('-').map(Number);
    const target = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
    const ty = target.getUTCFullYear();
    const tm = target.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    const mm = String(tm).padStart(2, '0');
    return {
        from: `${ty}-${mm}-01`,
        to: `${ty}-${mm}-${String(lastDay).padStart(2, '0')}`
    };
}

/**
 * Tính phần trăm làm tròn 1 chữ số thập phân, trả về `null` nếu mẫu số không dương.
 * @param {number} part - Giá trị thành phần.
 * @param {number} total - Tổng số làm mẫu số.
 * @returns {number|null} Tỷ lệ phần trăm (0–100) hoặc `null`.
 */
export function roundPct(part, total) {
    if (!total || total <= 0) return null;
    return Math.round((part / total) * 1000) / 10;
}

/**
 * Quy đổi một ngày `YYYY-MM-DD` về khóa nhóm thời gian (ngày, thứ Hai đầu tuần, hoặc tháng `YYYY-MM`).
 * @param {string} dateStr - Ngày `YYYY-MM-DD`.
 * @param {'day'|'week'|'month'} [groupBy='day'] - Đơn vị gộp chuỗi thời gian.
 * @returns {string} Khóa bucket tương ứng.
 */
export function getTimeBucketKey(dateStr, groupBy = 'day') {
    if (!dateStr) return '';
    if (groupBy === 'month') {
        return dateStr.slice(0, 7); // YYYY-MM
    }
    if (groupBy === 'week') {
        const d = new Date(`${dateStr}T12:00:00+07:00`);
        const dow = (d.getUTCDay() + 6) % 7; // 0 = Mon .. 6 = Sun (at 12:00+07:00 = 05:00Z, same day)
        // Compute VN weekday using Intl to avoid any TZ edge
        const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: VN_TIMEZONE, weekday: 'short' }).format(d);
        const offsetMap = { Mon: 0, Tue: -1, Wed: -2, Thu: -3, Fri: -4, Sat: -5, Sun: -6 };
        const monOffset = offsetMap[weekdayShort] ?? -dow;
        return addDaysVn(dateStr, monOffset);
    }
    return dateStr;
}

/**
 * Định dạng nhãn hiển thị thân thiện tiếng Việt cho một khóa bucket thời gian.
 * @param {string} bucketKey - Khóa bucket từ `getTimeBucketKey`.
 * @param {'day'|'week'|'month'} [groupBy='day'] - Đơn vị gộp chuỗi thời gian.
 * @returns {string} Nhãn hiển thị (VD: `14/11`, `Tuần 11/11`, `T11/2026`).
 */
export function formatBucketLabel(bucketKey, groupBy = 'day') {
    if (!bucketKey) return '';
    if (groupBy === 'month') {
        const [y, m] = bucketKey.split('-');
        return `T${m}/${y}`;
    }
    if (groupBy === 'week') {
        const [, m, d] = bucketKey.split('-');
        return `Tuần ${d}/${m}`;
    }
    const [, m, d] = bucketKey.split('-');
    return `${d}/${m}`;
}

/**
 * Liệt kê đầy đủ danh sách các khóa bucket liên tục trong khoảng `[fromStr, toStr]` (tối đa 366 ngày).
 * @param {string} fromStr - Ngày bắt đầu `YYYY-MM-DD`.
 * @param {string} toStr - Ngày kết thúc `YYYY-MM-DD`.
 * @param {'day'|'week'|'month'} [groupBy='day'] - Đơn vị gộp.
 * @returns {Array<string>} Danh sách khóa bucket theo thứ tự thời gian.
 */
export function listBucketsInRange(fromStr, toStr, groupBy = 'day') {
    if (!fromStr || !toStr || fromStr > toStr) return [];
    const keys = [];
    const seen = new Set();
    const totalDays = Math.min(366, Math.max(0, diffDaysVn(fromStr, toStr)));
    for (let i = 0; i <= totalDays; i++) {
        const cur = addDaysVn(fromStr, i);
        const bk = getTimeBucketKey(cur, groupBy);
        if (!seen.has(bk)) {
            seen.add(bk);
            keys.push(bk);
        }
    }
    return keys;
}

/**
 * Đề xuất đơn vị gộp (`day`, `week`, `month`) phù hợp với độ dài khoảng thời gian báo cáo.
 * @param {string} fromStr - Ngày bắt đầu `YYYY-MM-DD`.
 * @param {string} toStr - Ngày kết thúc `YYYY-MM-DD`.
 * @returns {'day'|'week'|'month'} Đơn vị gộp đề xuất.
 */
export function suggestGroupBy(fromStr, toStr) {
    const days = diffDaysVn(fromStr, toStr) + 1;
    if (days > 90) return 'month';
    if (days > 21) return 'week';
    return 'day';
}

/**
 * Sinh seed lịch hẹn 60+ ngày (đủ 7 trạng thái, khoa/BS đã ngừng, lịch đổi giờ)
 */
export function buildReportSeedAppointments(baseAppointments = []) {
    const today = toVnDateStr();
    const docs = [
        { id: 1, name: 'PGS.TS Nguyễn Văn Minh', specialtyId: 1, specialty: 'Nội tổng quát', room: 'Phòng 101' },
        { id: 2, name: 'TS.BS Trần Thị Lan', specialtyId: 2, specialty: 'Tim mạch', room: 'Phòng 102' },
        { id: 3, name: 'BS.CKI Phạm Đức Anh', specialtyId: 3, specialty: 'Nhi khoa', room: 'Phòng 103' },
        { id: 4, name: 'ThS.BS Lê Thị Hương', specialtyId: 4, specialty: 'Sản phụ khoa', room: 'Phòng 104' },
        { id: 7, name: 'BS. Lê Minh Tuấn', specialtyId: 5, specialty: 'Răng Hàm Mặt', room: 'Phòng 105' }
    ];
    const statuses = ['completed', 'completed', 'completed', 'confirmed', 'pending', 'cancelled', 'no_show', 'checked_in', 'in_progress'];

    const generated = [];
    // Tạo 45 lịch hẹn trải dài 65 ngày qua + hôm nay (đảm bảo mỗi bác sĩ/khoa >= 3 lượt)
    const dayOffsets = [
        0, 0, 0, 0, 0,
        -1, -1, -2, -3, -4, -5, -6, -7, -9, -11,
        -13, -15, -17, -19, -21, -24, -27, -30, -33, -36,
        -39, -42, -45, -48, -50, -52, -55, -58, -60, -62,
        -1, -2, -4, -6, -8, -12, -18, -25, -35, -45
    ];

    dayOffsets.forEach((offset, idx) => {
        const doc = docs[idx % docs.length];
        const status = offset === 0
            ? (idx % 3 === 0 ? 'completed' : (idx % 3 === 1 ? 'checked_in' : 'confirmed'))
            : statuses[idx % statuses.length];
        const date = addDaysVn(today, offset);
        const hour = 8 + (idx % 8);
        generated.push({
            id: 9000 + idx,
            code: `RPT-${String(idx + 1).padStart(3, '0')}`,
            patientId: (idx % 8) + 1,
            doctorId: doc.id,
            doctorName: doc.name,
            specialtyId: doc.specialtyId,
            specialty: doc.specialty,
            serviceId: doc.specialtyId,
            room: doc.room,
            date,
            time: `${String(hour).padStart(2, '0')}:00`,
            status,
            clinicChanged: idx % 9 === 0,
            needsReschedule: idx % 15 === 0,
            createdAt: `${date}T07:30:00+07:00`
        });
    });

    const existingIds = new Set((baseAppointments || []).map((a) => Number(a.id)));
    return [
        ...(baseAppointments || []),
        ...generated.filter((g) => !existingIds.has(Number(g.id)))
    ];
}

/**
 * Sinh seed hóa đơn 60+ ngày (đã thanh toán, chưa thanh toán, hoàn tiền, dùng giá tại thời điểm lập)
 */
export function buildReportSeedInvoices(baseInvoices = []) {
    const today = toVnDateStr();
    const templates = [
        { specialtyId: 1, serviceName: 'Khám Nội tổng quát', servicePrice: 300000, medName: 'Paracetamol 500mg', medTotal: 30000 },
        { specialtyId: 2, serviceName: 'Khám Tim mạch', servicePrice: 500000, medName: 'Amlodipine 5mg', medTotal: 105000 },
        { specialtyId: 3, serviceName: 'Khám Nhi khoa', servicePrice: 500000, medName: 'Amoxicillin 500mg', medTotal: 63000 },
        { specialtyId: 4, serviceName: 'Khám Sản phụ khoa', servicePrice: 500000, medName: 'Vitamin C 1000mg', medTotal: 56000 },
        { specialtyId: 5, serviceName: 'Khám Răng Hàm Mặt', servicePrice: 400000, medName: 'Ibuprofen 400mg', medTotal: 28000 }
    ];

    const dayOffsets = [
        0, 0, 0, -1, -2, -3, -5, -7, -10, -13,
        -16, -20, -24, -28, -32, -36, -40, -45, -50, -56, -62
    ];

    const generated = dayOffsets.map((offset, idx) => {
        const tpl = templates[idx % templates.length];
        const date = addDaysVn(today, offset);
        const total = tpl.servicePrice + tpl.medTotal;
        const isPending = idx === 2 || idx === 9;
        const isRefunded = idx === 6 || idx === 14;
        return {
            id: 8000 + idx,
            code: `HD-RPT-${String(idx + 1).padStart(3, '0')}`,
            patientId: (idx % 8) + 1,
            specialtyId: tpl.specialtyId,
            doctorId: (idx % 4) + 1,
            items: [
                { name: tpl.serviceName, category: 'service', quantity: 1, price: tpl.servicePrice },
                { name: tpl.medName, category: 'medicine', quantity: 1, price: tpl.medTotal }
            ],
            total,
            refundAmount: isRefunded ? tpl.servicePrice : 0,
            status: isPending ? 'pending' : (isRefunded ? 'refunded' : 'paid'),
            createdAt: `${date}T10:15:00+07:00`,
            paidAt: isPending ? null : `${date}T10:30:00+07:00`
        };
    });

    const existingIds = new Set((baseInvoices || []).map((inv) => Number(inv.id)));
    return [
        ...(baseInvoices || []),
        ...generated.filter((g) => !existingIds.has(Number(g.id)))
    ];
}

/**
 * Sinh seed thuốc có mặt hàng dưới tồn tối thiểu, sắp hết hạn (30/60/90 ngày) & đã hết hạn
 */
export function buildReportSeedMedicines(baseMedicines = []) {
    const today = toVnDateStr();
    const extra = [
        {
            id: 101, code: 'TH-101', name: 'Azithromycin 500mg', category: 'Kháng sinh',
            unit: 'Viên', price: 8000, stock: 80, minStock: 200,
            expiryDate: addDaysVn(today, 15), status: 'active'
        },
        {
            id: 102, code: 'TH-102', name: 'Omeprazole 40mg', category: 'Tiêu hóa',
            unit: 'Viên', price: 6500, stock: 120, minStock: 300,
            expiryDate: addDaysVn(today, 45), status: 'active'
        },
        {
            id: 103, code: 'TH-103', name: 'Loratadine 10mg', category: 'Dị ứng',
            unit: 'Viên', price: 2200, stock: 500, minStock: 150,
            expiryDate: addDaysVn(today, 75), status: 'active'
        },
        {
            id: 104, code: 'TH-104', name: 'Cefuroxime 500mg', category: 'Kháng sinh',
            unit: 'Viên', price: 9500, stock: 40, minStock: 100,
            expiryDate: addDaysVn(today, -10), status: 'active'
        }
    ];

    const existingIds = new Set((baseMedicines || []).map((m) => Number(m.id)));
    return [
        ...(baseMedicines || []),
        ...extra.filter((e) => !existingIds.has(Number(e.id)))
    ];
}

/**
 * Tra cứu tên chuyên khoa hiển thị cho báo cáo (kèm ghi chú nếu chuyên khoa đã ngừng).
 * @param {number|string} specialtyId - ID chuyên khoa.
 * @param {Array<Object>} [specialties=[]] - Danh sách chuyên khoa.
 * @returns {string} Tên chuyên khoa hiển thị.
 */
function resolveSpecialtyLabel(specialtyId, specialties = []) {
    if (!specialtyId) return 'Chưa phân khoa';
    const spec = specialties.find((s) => Number(s.id) === Number(specialtyId));
    if (!spec) return `Chuyên khoa #${specialtyId}`;
    return spec.status === 'inactive' ? `${spec.name} (đã ngừng)` : spec.name;
}

/**
 * Tra cứu tên bác sĩ hiển thị cho báo cáo (kèm ghi chú nếu đã ngừng hoặc đang tạm nghỉ).
 * @param {number|string} doctorId - ID bác sĩ.
 * @param {Array<Object>} [doctors=[]] - Danh sách bác sĩ.
 * @returns {string} Tên bác sĩ hiển thị.
 */
function resolveDoctorLabel(doctorId, doctors = []) {
    if (!doctorId) return 'Chưa phân bác sĩ';
    const doc = doctors.find((d) => Number(d.id) === Number(doctorId));
    if (!doc) return `Bác sĩ #${doctorId}`;
    if (doc.status === 'inactive') return `${doc.name} (đã ngừng)`;
    if (doc.status === 'on_leave') return `${doc.name} (tạm nghỉ)`;
    return doc.name;
}

/**
 * Áp dụng quy tắc bảo mật nhóm nhỏ: gộp các nhóm có số lượt < `minCount` thành một mục chung
 * nhằm tránh suy luận danh tính bệnh nhân khi thống kê.
 * @param {Array<Object>} rows - Danh sách dòng thống kê theo chuyên khoa/bác sĩ.
 * @param {number} total - Tổng số lượt để tính lại tỷ trọng.
 * @param {number} [minCount=3] - Ngưỡng tối thiểu để hiển thị tách riêng.
 * @returns {Array<Object>} Danh sách đã gộp nhóm nhỏ (nếu có).
 */
function applySmallGroupPrivacy(rows, total, minCount = 3) {
    const kept = [];
    let smallCount = 0;
    rows.forEach((r) => {
        if (r.count > 0 && r.count < minCount && rows.length > 1) {
            smallCount += r.count;
        } else {
            kept.push(r);
        }
    });
    if (smallCount > 0) {
        kept.push({
            id: 'small_groups',
            name: 'Nhóm nhỏ (< 3 lượt, gộp bảo mật)',
            count: smallCount,
            share: roundPct(smallCount, total),
            suppressed: true
        });
    }
    return kept;
}

/**
 * Tổng hợp báo cáo Lượt khám (CHỈ ĐỌC, KHÔNG định danh bệnh nhân)
 */
export function aggregateVisitsReport({
    appointments = [],
    specialties = [],
    doctors = [],
    from,
    to,
    groupBy = 'day',
    specialtyId = 'all',
    doctorId = 'all'
}) {
    const validStatuses = new Set(['completed', 'in_progress', 'checked_in']);
    const filtered = appointments.filter((a) => {
        const d = toVnDateStr(a.date);
        if (!d || d < from || d > to) return false;
        if (!validStatuses.has(a.status)) return false;
        if (specialtyId !== 'all' && String(a.specialtyId || '') !== String(specialtyId)) return false;
        if (doctorId !== 'all' && String(a.doctorId || '') !== String(doctorId)) return false;
        return true;
    });

    const buckets = listBucketsInRange(from, to, groupBy);
    const bucketMap = new Map(buckets.map((b) => [b, 0]));
    const specMap = new Map();
    const docMap = new Map();

    filtered.forEach((a) => {
        const bk = getTimeBucketKey(toVnDateStr(a.date), groupBy);
        bucketMap.set(bk, (bucketMap.get(bk) || 0) + 1);

        const sid = a.specialtyId || 0;
        specMap.set(sid, (specMap.get(sid) || 0) + 1);

        const did = a.doctorId || 0;
        docMap.set(did, (docMap.get(did) || 0) + 1);
    });

    const totalVisits = filtered.length;
    const rawBySpecialty = Array.from(specMap.entries())
        .map(([sid, count]) => ({
            id: sid,
            name: resolveSpecialtyLabel(sid, specialties),
            count,
            share: roundPct(count, totalVisits)
        }))
        .sort((a, b) => b.count - a.count);

    const rawByDoctor = Array.from(docMap.entries())
        .map(([did, count]) => ({
            id: did,
            name: resolveDoctorLabel(did, doctors),
            count,
            share: roundPct(count, totalVisits)
        }))
        .sort((a, b) => b.count - a.count);

    return {
        from,
        to,
        groupBy,
        totalVisits,
        avgPerBucket: buckets.length > 0 ? Math.round((totalVisits / buckets.length) * 10) / 10 : null,
        series: buckets.map((bk) => ({
            key: bk,
            label: formatBucketLabel(bk, groupBy),
            count: bucketMap.get(bk) || 0
        })),
        bySpecialty: applySmallGroupPrivacy(rawBySpecialty, totalVisits),
        byDoctor: applySmallGroupPrivacy(rawByDoctor, totalVisits),
        waitingTime: {
            available: false,
            statusLabel: 'Sắp có',
            note: 'Chưa có dữ liệu mốc giờ check-in và giờ vào khám trong mock store.'
        }
    };
}

/**
 * Tổng hợp báo cáo Lịch hẹn (7 trạng thái, tỷ lệ hủy/no-show trên tổng lịch đã qua, lịch phòng khám đổi giờ)
 */
export function aggregateAppointmentsReport({
    appointments = [],
    from,
    to,
    specialtyId = 'all',
    doctorId = 'all'
}) {
    const allStatuses = ['pending', 'confirmed', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'];
    const filtered = appointments.filter((a) => {
        const d = toVnDateStr(a.date);
        if (!d || d < from || d > to) return false;
        if (specialtyId !== 'all' && String(a.specialtyId || '') !== String(specialtyId)) return false;
        if (doctorId !== 'all' && String(a.doctorId || '') !== String(doctorId)) return false;
        return true;
    });

    const counts = {};
    allStatuses.forEach((s) => { counts[s] = 0; });
    let clinicRescheduledCount = 0;

    const todayVn = toVnDateStr();
    let pastTotal = 0;
    let pastCancelled = 0;
    let pastNoShow = 0;

    filtered.forEach((a) => {
        const st = allStatuses.includes(a.status) ? a.status : 'pending';
        counts[st] += 1;
        if (a.clinicChanged || a.needsReschedule) {
            clinicRescheduledCount += 1;
        }
        const d = toVnDateStr(a.date);
        if (d <= todayVn) {
            pastTotal += 1;
            if (st === 'cancelled') pastCancelled += 1;
            if (st === 'no_show') pastNoShow += 1;
        }
    });

    const total = filtered.length;
    return {
        from,
        to,
        total,
        pastTotal,
        clinicRescheduledCount,
        cancelRate: roundPct(pastCancelled, pastTotal),
        noShowRate: roundPct(pastNoShow, pastTotal),
        byStatus: allStatuses.map((st) => ({
            status: st,
            count: counts[st],
            share: roundPct(counts[st], total)
        }))
    };
}

/**
 * Tổng hợp báo cáo Doanh thu:
 * - Chỉ tính hóa đơn đã thanh toán (paid) và trừ hoàn tiền (refundAmount / refunded)
 * - Dùng giá đã lưu tại thời điểm lập hóa đơn (item.price * quantity / inv.total)
 * - Hóa đơn chưa thanh toán chỉ trả count + totalAmount (không tên bệnh nhân)
 */
export function aggregateRevenueReport({
    invoices = [],
    specialties = [],
    from,
    to,
    groupBy = 'day',
    specialtyId = 'all',
    doctorId = 'all'
}) {
    const filtered = invoices.filter((inv) => {
        const d = toVnDateStr(inv.paidAt || inv.createdAt);
        if (!d || d < from || d > to) return false;
        if (specialtyId !== 'all' && String(inv.specialtyId || '') !== String(specialtyId)) return false;
        if (doctorId !== 'all' && String(inv.doctorId || '') !== String(doctorId)) return false;
        return true;
    });

    const buckets = listBucketsInRange(from, to, groupBy);
    const bucketMap = new Map(buckets.map((b) => [b, 0]));
    const specRevMap = new Map();
    let serviceRevenue = 0;
    let medicineRevenue = 0;
    let totalGrossPaid = 0;
    let totalRefunded = 0;
    let unpaidCount = 0;
    let unpaidAmount = 0;

    filtered.forEach((inv) => {
        const netTotal = Number(inv.total || 0);
        if (inv.status === 'pending' || inv.status === 'unpaid') {
            unpaidCount += 1;
            unpaidAmount += netTotal;
            return;
        }
        if (inv.status === 'partially_paid') {
            unpaidCount += 1;
            unpaidAmount += Math.max(0, netTotal - Number(inv.paidAmount || 0));
        }

        const effectivePaid = inv.status === 'partially_paid'
            ? Number(inv.paidAmount || 0)
            : netTotal;
        const refund = inv.status === 'refunded'
            ? Number(inv.refundAmount || inv.total || 0)
            : Number(inv.refundAmount || 0);
        const realized = Math.max(0, effectivePaid - refund);
        totalGrossPaid += netTotal;
        totalRefunded += refund;

        const bk = getTimeBucketKey(toVnDateStr(inv.paidAt || inv.createdAt), groupBy);
        bucketMap.set(bk, (bucketMap.get(bk) || 0) + realized);

        const sid = inv.specialtyId || 0;
        specRevMap.set(sid, (specRevMap.get(sid) || 0) + realized);

        let invService = 0;
        let invMed = 0;
        if (Array.isArray(inv.items) && inv.items.length > 0) {
            inv.items.forEach((it) => {
                const lineVal = Number(it.price || 0) * Number(it.quantity || 1);
                const isMed = it.category === 'medicine' || /mg|ml|viên|paracetamol|amoxicillin|amlodipine|ibuprofen|omeprazole|cetirizine/i.test(String(it.name || ''));
                if (isMed) invMed += lineVal;
                else invService += lineVal;
            });
            const ratio = netTotal > 0 ? realized / netTotal : 0;
            serviceRevenue += Math.round(invService * ratio);
            medicineRevenue += Math.round(invMed * ratio);
        } else {
            serviceRevenue += realized;
        }
    });

    const totalRevenue = Math.max(0, totalGrossPaid - totalRefunded);
    const bySpecialty = Array.from(specRevMap.entries())
        .map(([sid, amount]) => ({
            id: sid,
            name: resolveSpecialtyLabel(sid, specialties),
            amount,
            share: roundPct(amount, totalRevenue)
        }))
        .sort((a, b) => b.amount - a.amount);

    return {
        from,
        to,
        groupBy,
        totalRevenue,
        totalGrossPaid,
        totalRefunded,
        unpaid: {
            count: unpaidCount,
            totalAmount: unpaidAmount
        },
        byCategory: [
            { key: 'service', name: 'Dịch vụ khám & CLS', amount: serviceRevenue, share: roundPct(serviceRevenue, totalRevenue) },
            { key: 'medicine', name: 'Thuốc', amount: medicineRevenue, share: roundPct(medicineRevenue, totalRevenue) }
        ],
        bySpecialty,
        series: buckets.map((bk) => ({
            key: bk,
            label: formatBucketLabel(bk, groupBy),
            amount: bucketMap.get(bk) || 0
        }))
    };
}

/**
 * Tổng hợp báo cáo Kho thuốc (CHỈ SỐ TỔNG HỢP, không giá nhập, không chi tiết nhập/xuất)
 */
export function aggregateInventoryReport(medicines = [], refDateStr = toVnDateStr()) {
    let belowMinStock = 0;
    let expiring30 = 0;
    let expiring60 = 0;
    let expiring90 = 0;
    let expired = 0;

    medicines.forEach((m) => {
        if (Number(m.stock || 0) < Number(m.minStock || 0)) {
            belowMinStock += 1;
        }
        if (m.expiryDate) {
            const expStr = toVnDateStr(m.expiryDate);
            const daysLeft = diffDaysVn(refDateStr, expStr);
            if (daysLeft < 0) expired += 1;
            else if (daysLeft <= 30) expiring30 += 1;
            else if (daysLeft <= 60) expiring60 += 1;
            else if (daysLeft <= 90) expiring90 += 1;
        }
    });

    return {
        asOfDate: refDateStr,
        totalItems: medicines.length,
        belowMinStock,
        expiring30,
        expiring60,
        expiring90,
        expired
    };
}
