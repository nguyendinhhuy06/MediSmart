/**
 * MediSmart - Doctor Clinical Helpers (ES Module)
 * Danh mục ICD-10 rút gọn, ánh xạ hoạt chất/nhóm thuốc để kiểm tra dị ứng & trùng hoạt chất,
 * và kiểm tra khoảng giá trị sinh tồn hợp lý.
 */

/** Danh mục mã bệnh ICD-10 rút gọn thường gặp tại phòng khám đa khoa. */
export const ICD10_SHORT_LIST = [
    { code: 'J06.9', name: 'Nhiễm khuẩn đường hô hấp trên cấp, không đặc hiệu' },
    { code: 'J00', name: 'Viêm mũi họng cấp (cảm thường)' },
    { code: 'J02.9', name: 'Viêm họng cấp, không đặc hiệu' },
    { code: 'J03.9', name: 'Viêm amidan cấp, không đặc hiệu' },
    { code: 'J20.9', name: 'Viêm phế quản cấp, không đặc hiệu' },
    { code: 'J45.9', name: 'Hen phế quản, không đặc hiệu' },
    { code: 'I10', name: 'Tăng huyết áp vô căn (nguyên phát)' },
    { code: 'I25.9', name: 'Bệnh tim thiếu máu cục bộ mạn tính' },
    { code: 'E11.9', name: 'Đái tháo đường type 2, không biến chứng' },
    { code: 'E78.5', name: 'Rối loạn chuyển hóa lipid máu' },
    { code: 'K29.7', name: 'Viêm dạ dày, không đặc hiệu' },
    { code: 'K21.9', name: 'Bệnh trào ngược dạ dày - thực quản' },
    { code: 'K59.1', name: 'Tiêu chảy chức năng' },
    { code: 'K30', name: 'Chứng khó tiêu chức năng' },
    { code: 'R50.9', name: 'Sốt, không đặc hiệu' },
    { code: 'R51', name: 'Đau đầu' },
    { code: 'R42', name: 'Chóng mặt và choáng váng' },
    { code: 'R05', name: 'Ho' },
    { code: 'R10.4', name: 'Đau bụng khác và không đặc hiệu' },
    { code: 'M54.5', name: 'Đau thắt lưng' },
    { code: 'M25.5', name: 'Đau khớp' },
    { code: 'M79.1', name: 'Đau cơ' },
    { code: 'N39.0', name: 'Nhiễm khuẩn đường tiết niệu, vị trí không xác định' },
    { code: 'L20.9', name: 'Viêm da cơ địa, không đặc hiệu' },
    { code: 'L50.9', name: 'Mày đay, không đặc hiệu' },
    { code: 'H10.9', name: 'Viêm kết mạc, không đặc hiệu' },
    { code: 'H66.9', name: 'Viêm tai giữa, không đặc hiệu' },
    { code: 'G43.9', name: 'Đau nửa đầu (Migraine), không đặc hiệu' },
    { code: 'G47.0', name: 'Rối loạn khởi phát và duy trì giấc ngủ (mất ngủ)' },
    { code: 'F41.9', name: 'Rối loạn lo âu, không đặc hiệu' },
    { code: 'D50.9', name: 'Thiếu máu thiếu sắt, không đặc hiệu' },
    { code: 'B34.9', name: 'Nhiễm virus, không đặc hiệu' },
    { code: 'Z00.0', name: 'Khám sức khỏe tổng quát người lớn' },
    { code: 'Z00.1', name: 'Khám sức khỏe định kỳ trẻ em' },
    { code: 'Z34.9', name: 'Theo dõi thai kỳ bình thường' },
    { code: 'O21.0', name: 'Nôn nghén nhẹ trong thai kỳ' },
    { code: 'A09', name: 'Tiêu chảy và viêm dạ dày ruột nghi do nhiễm khuẩn' },
    { code: 'T78.4', name: 'Dị ứng, không đặc hiệu' },
    { code: 'K02.9', name: 'Sâu răng, không đặc hiệu' },
    { code: 'K05.1', name: 'Viêm lợi mạn tính' }
];

/**
 * Tìm kiếm mã bệnh ICD-10 trong danh mục rút gọn theo mã hoặc tên bệnh.
 * Trả về 15 mục đầu nếu từ khóa rỗng, tối đa 20 mục khi có từ khóa.
 * @param {string} [query=''] - Từ khóa tìm kiếm mã hoặc tên bệnh.
 * @returns {Array<{code: string, name: string}>} Danh sách mã ICD-10 phù hợp.
 */
export function searchIcd10(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return ICD10_SHORT_LIST.slice(0, 15);
    return ICD10_SHORT_LIST.filter(
        (item) => item.code.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    ).slice(0, 20);
}

/** Bảng từ khóa ánh xạ tên thuốc/biệt dược sang nhóm dược lý để hỗ trợ kiểm tra dị ứng. */
const DRUG_CLASS_ALIASES = {
    penicillin: ['penicillin', 'amoxicillin', 'ampicillin', 'augmentin', 'beta-lactam', 'betalactam', 'kháng sinh nhóm penicillin'],
    cephalosporin: ['cephalosporin', 'cefuroxime', 'cefixime', 'cephalexin'],
    nsaid: ['nsaid', 'ibuprofen', 'aspirin', 'diclofenac', 'naproxen', 'meloxicam'],
    acetaminophen: ['paracetamol', 'acetaminophen', 'hapacol', 'panadol', 'efferalgan'],
    macrolide: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin'],
    ppi: ['omeprazole', 'esomeprazole', 'pantoprazole', 'ppi'],
    antihistamine: ['cetirizine', 'loratadine', 'antihistamine', 'kháng histamin'],
    ccb: ['amlodipine', 'nifedipine'],
    biguanide: ['metformin'],
    corticoid: ['prednisolone', 'methylprednisolone', 'corticoid', 'steroid']
};

/**
 * Suy luận hoạt chất chính và nhóm dược lý từ thông tin thuốc (tên thuốc, tên gốc, hoạt chất).
 * @param {Object} [med={}] - Thông tin thuốc.
 * @returns {{ingredient: string, drugClass: string}} Hoạt chất và nhóm thuốc viết thường.
 */
export function inferMedicineClinicalMeta(med = {}) {
    const rawName = `${med.name || ''} ${med.genericName || ''} ${med.activeIngredient || ''}`.toLowerCase();
    let ingredient = med.activeIngredient || med.genericName || '';
    let drugClass = med.drugClass || '';

    for (const [cls, keywords] of Object.entries(DRUG_CLASS_ALIASES)) {
        if (keywords.some((kw) => rawName.includes(kw))) {
            if (!drugClass) drugClass = cls;
            if (!ingredient) {
                const matchedKw = keywords.find((kw) => rawName.includes(kw));
                ingredient = matchedKw || cls;
            }
            break;
        }
    }
    if (!ingredient) ingredient = String(med.name || '').split(/\s+/)[0] || '';
    return {
        ingredient: String(ingredient).trim().toLowerCase(),
        drugClass: String(drugClass).trim().toLowerCase()
    };
}

/**
 * Kiểm tra an toàn đơn thuốc trước khi bác sĩ kê hoặc dược sĩ cấp phát:
 * - Trùng dị ứng đã khai báo (theo hoạt chất / nhóm thuốc)
 * - Trùng hoạt chất giữa các thuốc trong cùng đơn
 * - Thuốc ngừng kinh doanh hoặc không có trong danh mục kho
 * @param {Object} [options={}] - Dữ liệu kiểm tra an toàn đơn thuốc.
 * @param {Array<Object>} [options.medicines=[]] - Danh sách thuốc trong đơn.
 * @param {Array<string|{name?: string}>} [options.allergies=[]] - Tiền sử dị ứng của bệnh nhân.
 * @param {Array<Object>} [options.drugCatalog=[]] - Danh mục thuốc hiện hành của phòng khám.
 * @returns {{hasWarnings: boolean, allergyMatches: Array, duplicateIngredients: Array, discontinuedMedicines: Array, missingFromCatalog: Array}}
 */
export function checkPrescriptionSafety({ medicines = [], allergies = [], drugCatalog = [] } = {}) {
    const allergyTexts = (Array.isArray(allergies) ? allergies : [])
        .map((a) => (typeof a === 'string' ? a : a?.name || ''))
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

    const allergyMatches = [];
    const ingredientMap = new Map();
    const duplicateIngredients = [];
    const discontinuedMedicines = [];
    const missingFromCatalog = [];

    medicines.forEach((item, idx) => {
        const hasCatalog = Array.isArray(drugCatalog) && drugCatalog.length > 0;
        const catalogMed = hasCatalog
            ? (drugCatalog.find((m) => Number(m.id) === Number(item.id || item.medicineId))
                || drugCatalog.find((m) => String(m.name || '').trim().toLowerCase() === String(item.name || '').trim().toLowerCase()))
            : null;
        const merged = { ...(catalogMed || {}), ...item };
        const meta = inferMedicineClinicalMeta(merged);
        const displayName = item.name || catalogMed?.name || `Thuốc #${idx + 1}`;

        if (hasCatalog && !catalogMed) {
            missingFromCatalog.push({ medicineName: displayName });
        } else if (catalogMed && (catalogMed.status === 'inactive' || catalogMed.status === 'discontinued' || catalogMed.isActive === false)) {
            discontinuedMedicines.push({ medicineName: displayName });
        }

        // 1. Check allergy match
        for (const alg of allergyTexts) {
            const classKeywords = meta.drugClass && DRUG_CLASS_ALIASES[meta.drugClass]
                ? DRUG_CLASS_ALIASES[meta.drugClass]
                : [];
            const isDirectMatch = (meta.ingredient && alg.includes(meta.ingredient)) || alg.includes(displayName.toLowerCase());
            const isClassMatch = classKeywords.some((kw) => alg.includes(kw));
            if (isDirectMatch || isClassMatch) {
                allergyMatches.push({
                    medicineName: displayName,
                    ingredient: meta.ingredient,
                    drugClass: meta.drugClass,
                    matchedAllergy: alg
                });
                break;
            }
        }

        // 2. Check duplicate active ingredient in same prescription
        if (meta.ingredient) {
            if (ingredientMap.has(meta.ingredient)) {
                const firstMed = ingredientMap.get(meta.ingredient);
                duplicateIngredients.push({
                    ingredient: meta.ingredient,
                    medicines: [firstMed, displayName]
                });
            } else {
                ingredientMap.set(meta.ingredient, displayName);
            }
        }
    });

    return {
        hasWarnings: allergyMatches.length > 0 || duplicateIngredients.length > 0 || discontinuedMedicines.length > 0 || missingFromCatalog.length > 0,
        allergyMatches,
        duplicateIngredients,
        discontinuedMedicines,
        missingFromCatalog
    };
}

/**
 * Kiểm tra khoảng giá trị sinh tồn hợp lý (chỉ cảnh báo lâm sàng, không chặn cứng lưu hồ sơ).
 * @param {Object} [v={}] - Các chỉ số sinh tồn (`pulse`, `systolic`, `diastolic`, `temperature`, `spO2`, `weight`, `height`).
 * @returns {Array<string>} Danh sách thông báo cảnh báo các chỉ số nằm ngoài ngưỡng thông thường.
 */
export function checkVitalSignsWarnings(v = {}) {
    const warnings = [];
    const pulse = v.pulse !== '' && v.pulse != null ? Number(v.pulse) : null;
    const sys = v.systolic !== '' && v.systolic != null ? Number(v.systolic) : null;
    const dia = v.diastolic !== '' && v.diastolic != null ? Number(v.diastolic) : null;
    const temp = v.temperature !== '' && v.temperature != null ? Number(v.temperature) : null;
    const spo2 = v.spO2 !== '' && v.spO2 != null ? Number(v.spO2) : null;
    const weight = v.weight !== '' && v.weight != null ? Number(v.weight) : null;
    const height = v.height !== '' && v.height != null ? Number(v.height) : null;

    if (pulse !== null && (pulse < 45 || pulse > 120)) warnings.push(`Mạch bất thường (${pulse} bpm, bình thường 45–120).`);
    if (sys !== null && (sys < 85 || sys > 160)) warnings.push(`Huyết áp tâm thu bất thường (${sys} mmHg, bình thường 85–160).`);
    if (dia !== null && (dia < 50 || dia > 100)) warnings.push(`Huyết áp tâm trương bất thường (${dia} mmHg, bình thường 50–100).`);
    if (sys !== null && dia !== null && sys <= dia) warnings.push('Huyết áp tâm thu phải lớn hơn tâm trương.');
    if (temp !== null && (temp < 35.5 || temp > 38.5)) warnings.push(`Nhiệt độ bất thường (${temp}°C, bình thường 35.5–38.5).`);
    if (spo2 !== null && (spo2 < 94 || spo2 > 100)) warnings.push(`SpO2 bất thường (${spo2}%, bình thường 94–100%).`);
    if (weight !== null && (weight < 2 || weight > 250)) warnings.push(`Cân nặng cần kiểm tra lại (${weight} kg).`);
    if (height !== null && (height < 40 || height > 230)) warnings.push(`Chiều cao cần kiểm tra lại (${height} cm).`);

    return warnings;
}
