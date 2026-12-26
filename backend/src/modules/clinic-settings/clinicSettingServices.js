import * as clinicSettingModel from './clinicSettingModel.js';

// Ánh xạ tên trường trong API (camelCase) -> setting_key trong bảng clinic_settings
const FIELD_TO_KEY = {
    clinicName: 'clinic_name',
    hotlineDisplay: 'clinic_phone',
    address: 'clinic_address',
    sosHours: 'sos_duty_hours',
    receptionistWorkingHours: 'receptionist_working_hours',
    sosResponseMinutes: 'sos_response_minutes',
    minCancelHours: 'cancel_before_hours',
    defaultSlotMinutes: 'default_slot_minutes',
    workingWeekdays: 'working_weekdays'
};

// Parse chuỗi '1,2,3,4,5,6' thành mảng số thứ tự ngày làm việc hợp lệ [1..7]
const parseWorkingWeekdays = (raw) => {
    const str = typeof raw === 'string' && raw.trim() ? raw : '1,2,3,4,5,6';
    const days = str
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
    return days.length > 0 ? Array.from(new Set(days)).sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6];
};

// Chuẩn hóa số điện thoại dùng cho href="tel:..." (chỉ giữ chữ số và dấu +)
const deriveTelFromDisplay = (display) => {
    const cleaned = String(display || '').replace(/[^\d+]/g, '');
    return cleaned || '19001234';
};

// Đổi chuỗi sang số; chỉ dùng giá trị mặc định khi không phải số (giữ được giá trị 0)
const toNumberOr = (value, fallback) => {
    const num = Number(value);
    return value !== undefined && value !== null && value !== '' && Number.isFinite(num)
        ? num
        : fallback;
};

/**
 * Lấy cấu hình phòng khám từ DB, chuyển về object camelCase và gán giá trị mặc định
 */
export const getClinicSettings = async () => {
    const rows = await clinicSettingModel.findAll();

    // Chuyển danh sách { setting_key, setting_value } thành map để tra cứu nhanh
    const settingsMap = {};
    for (const row of rows) {
        settingsMap[row.setting_key] = row.setting_value;
    }

    const hotlineDisplay = settingsMap.clinic_phone || '1900 1234';

    return {
        clinicName: settingsMap.clinic_name || 'Phòng khám MediSmart',
        hotlineDisplay,
        hotlineTel: deriveTelFromDisplay(hotlineDisplay),
        address: settingsMap.clinic_address || '',
        sosHours: settingsMap.sos_duty_hours || '07:00-21:00',
        receptionistWorkingHours: settingsMap.receptionist_working_hours || '07:30-19:30',
        sosResponseMinutes: toNumberOr(settingsMap.sos_response_minutes, 5),
        minCancelHours: toNumberOr(settingsMap.cancel_before_hours, 2),
        defaultSlotMinutes: toNumberOr(settingsMap.default_slot_minutes, 20),
        workingWeekdays: parseWorkingWeekdays(settingsMap.working_weekdays),
        emergencyTel: '115'
    };
};

/**
 * Cập nhật cấu hình phòng khám (chỉ các trường được gửi lên), trả về cấu hình mới nhất
 * @param {Object} data - Body đã qua validate
 * @param {number} userId - ID admin thực hiện cập nhật
 */
export const updateClinicSettings = async (data, userId) => {
    // Chỉ lấy các trường có trong FIELD_TO_KEY và được gửi lên; bỏ qua mọi trường lạ
    const entries = Object.entries(FIELD_TO_KEY)
        .filter(([field]) => data[field] !== undefined)
        .map(([field, key]) => {
            if (field === 'workingWeekdays' && Array.isArray(data[field])) {
                const normalized = Array.from(new Set(data[field].map(Number)))
                    .sort((a, b) => a - b)
                    .join(',');
                return [key, normalized];
            }
            return [key, String(data[field]).trim()];
        });

    await clinicSettingModel.upsertMany(entries, userId);

    return getClinicSettings();
};
