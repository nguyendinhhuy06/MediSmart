/**
 * MediSmart - Constants
 * Định nghĩa các hằng số, bảng phân quyền và cấu hình hệ thống
 */

/** Bản đồ mã vai trò hệ thống sang tên hiển thị tiếng Việt. */
export const ROLES = {
    admin:        'Quản trị viên',
    doctor:       'Bác sĩ',
    receptionist: 'Lễ tân / Thu ngân',
    pharmacist:   'Dược sĩ',
    patient:      'Bệnh nhân'
};

/**
 * Chuẩn hóa vai trò cũ (`cashier` -> `receptionist`) để giữ tương thích dữ liệu cũ.
 * @param {string|null|undefined} role - Mã vai trò cần chuẩn hóa.
 * @returns {string|null} Mã vai trò chữ thường đã chuẩn hóa hoặc `null`.
 */
export function normalizeRole(role) {
    if (!role) return null;
    const r = String(role).trim().toLowerCase();
    return r === 'cashier' ? 'receptionist' : r;
}

/** Cấu hình nhãn và màu sắc badge cho các trạng thái lịch hẹn khám. */
export const APPOINTMENT_STATUSES = {
    pending:       { label: 'Chờ xác nhận',  color: 'warning',   badgeClass: 'badge-warning' },
    confirmed:     { label: 'Đã xác nhận',   color: 'primary',   badgeClass: 'badge-primary' },
    'checked-in':  { label: 'Đã check-in',   color: 'info',      badgeClass: 'badge-info' },
    checked_in:    { label: 'Đã check-in',   color: 'info',      badgeClass: 'badge-info' },
    'in-progress': { label: 'Đang khám',     color: 'secondary', badgeClass: 'badge-secondary' },
    in_progress:   { label: 'Đang khám',     color: 'secondary', badgeClass: 'badge-secondary' },
    completed:     { label: 'Hoàn thành',     color: 'success',   badgeClass: 'badge-success' },
    cancelled:     { label: 'Đã hủy',        color: 'danger',    badgeClass: 'badge-danger' },
    'no-show':     { label: 'Vắng mặt',      color: 'secondary', badgeClass: 'badge-secondary' },
    no_show:       { label: 'Vắng mặt',      color: 'secondary', badgeClass: 'badge-secondary' }
};

/** Danh sách lựa chọn giới tính chuẩn hóa trên biểu mẫu. */
export const GENDER_OPTIONS = ['Nam', 'Nữ', 'Khác'];

/** Danh sách nhóm máu ABO/Rh phục vụ hồ sơ bệnh nhân. */
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Các phương thức thanh toán hóa đơn được phòng khám hỗ trợ. */
export const PAYMENT_METHODS = ['Tiền mặt', 'Chuyển khoản', 'Thẻ tín dụng', 'Ví điện tử'];

/** Danh mục nhóm thuốc dùng trong bộ lọc và phân loại kho dược. */
export const MEDICINE_CATEGORIES = [
    'Giảm đau', 'Kháng sinh', 'Tiêu hóa', 'Tim mạch',
    'Hô hấp', 'Da liễu', 'Vitamin', 'Khác'
];

/** Cấu hình nhãn và màu sắc badge cho các trạng thái hàng chờ khám. */
export const QUEUE_STATUSES = {
    waiting:     { label: 'Đang chờ',   color: 'warning',   badgeClass: 'badge-warning' },
    called:      { label: 'Đang gọi',   color: 'primary',   badgeClass: 'badge-primary' },
    in_progress: { label: 'Đang khám',  color: 'info',      badgeClass: 'badge-info' },
    'in-progress': { label: 'Đang khám', color: 'info',     badgeClass: 'badge-info' },
    done:        { label: 'Hoàn thành', color: 'success',   badgeClass: 'badge-success' },
    completed:   { label: 'Hoàn thành', color: 'success',   badgeClass: 'badge-success' },
    skipped:     { label: 'Bỏ lượt',    color: 'secondary', badgeClass: 'badge-secondary' },
    cancelled:   { label: 'Đã hủy',     color: 'danger',    badgeClass: 'badge-danger' }
};

/** Cấu hình nhãn và màu sắc badge cho quy trình xử lý yêu cầu khẩn cấp SOS. */
export const SOS_STATUSES = {
    new:         { label: 'Mới tiếp nhận',       color: 'danger',    badgeClass: 'badge-danger' },
    contacting:  { label: 'Đang liên hệ',        color: 'warning',   badgeClass: 'badge-warning' },
    confirmed:   { label: 'Đã xác nhận',         color: 'info',      badgeClass: 'badge-info' },
    dispatched:  { label: 'Đã điều phối hỗ trợ', color: 'primary',   badgeClass: 'badge-primary' },
    completed:   { label: 'Hoàn thành',          color: 'success',   badgeClass: 'badge-success' },
    resolved:    { label: 'Hoàn thành',          color: 'success',   badgeClass: 'badge-success' },
    unreachable: { label: 'Không liên lạc được', color: 'secondary', badgeClass: 'badge-secondary' }
};

/** Cấu hình nhãn và màu sắc badge cho trạng thái thanh toán hóa đơn. */
export const INVOICE_STATUSES = {
    unpaid:         { label: 'Chưa thanh toán',     color: 'danger',    badgeClass: 'badge-danger' },
    pending:        { label: 'Chờ thanh toán',      color: 'warning',   badgeClass: 'badge-warning' },
    partially_paid: { label: 'Thanh toán một phần', color: 'warning',   badgeClass: 'badge-warning' },
    partial:        { label: 'Thanh toán một phần', color: 'warning',   badgeClass: 'badge-warning' },
    paid:           { label: 'Đã thanh toán',       color: 'success',   badgeClass: 'badge-success' },
    refunded:       { label: 'Đã hoàn tiền',        color: 'secondary', badgeClass: 'badge-secondary' }
};

/**
 * Cấu hình Menu Sidebar theo vai trò người dùng (Role-Based Access Control - UI Level)
 * Lưu ý: Việc phân quyền thực tế BẮT BUỘC phải do Backend Node.js/Express.js kiểm tra.
 */
export const SIDEBAR_MENU_CONFIG = [
    // Menu riêng biệt cho Bệnh nhân (Patient Portal)
    {
        groupTitle: 'CỔNG BỆNH NHÂN',
        roles: ['patient'],
        items: [
            {
                id: 'patient-dashboard',
                title: 'Tổng quan',
                icon: 'layout-dashboard',
                href: 'dashboard.html',
                roles: ['patient']
            },
            {
                id: 'patient-booking',
                title: 'Đặt lịch khám',
                icon: 'calendar-plus',
                href: 'booking.html',
                roles: ['patient']
            },
            {
                id: 'patient-appointments',
                title: 'Lịch hẹn của tôi',
                icon: 'calendar-clock',
                href: 'appointments.html',
                roles: ['patient']
            },
            {
                id: 'patient-records',
                title: 'Hồ sơ y tế & Đơn thuốc',
                icon: 'file-text',
                href: 'records.html',
                roles: ['patient']
            },
            {
                id: 'patient-profile',
                title: 'Thông tin cá nhân',
                icon: 'user-round',
                href: 'profile.html',
                roles: ['patient']
            }
        ]
    },
    {
        groupTitle: 'TỔNG QUAN',
        roles: ['admin'],
        items: [
            {
                id: 'dashboard',
                title: 'Tổng quan',
                icon: 'layout-dashboard',
                href: 'dashboard.html',
                roles: ['admin']
            },
            {
                id: 'reports',
                title: 'Báo cáo',
                icon: 'bar-chart-3',
                href: 'reports.html',
                roles: ['admin']
            }
        ]
    },
    {
        groupTitle: 'QUẢN TRỊ PHÒNG KHÁM',
        roles: ['admin'],
        items: [
            {
                id: 'doctors',
                title: 'Bác sĩ & Lịch làm việc',
                icon: 'stethoscope',
                href: 'doctors.html',
                roles: ['admin']
            },
            {
                id: 'specialties',
                title: 'Chuyên khoa',
                icon: 'grid-3x3',
                href: 'specialties.html',
                roles: ['admin']
            },
            {
                id: 'services',
                title: 'Dịch vụ & Bảng giá',
                icon: 'activity',
                href: 'services.html',
                roles: ['admin']
            }
        ]
    },
    {
        groupTitle: 'HỆ THỐNG',
        roles: ['admin'],
        items: [
            {
                id: 'users',
                title: 'Tài khoản & Vai trò',
                icon: 'circle-user-round',
                href: 'users.html',
                roles: ['admin']
            },
            {
                id: 'settings',
                title: 'Cấu hình hệ thống',
                icon: 'settings',
                href: 'settings.html',
                roles: ['admin']
            },
            {
                id: 'audit-logs',
                title: 'Nhật ký',
                icon: 'history',
                href: 'audit-logs.html',
                roles: ['admin']
            }
        ]
    },
    {
        groupTitle: 'TỔNG QUAN',
        roles: ['doctor', 'receptionist', 'pharmacist'],
        items: [
            {
                id: 'dashboard',
                title: 'Tổng quan',
                icon: 'layout-dashboard',
                href: 'dashboard.html',
                roles: ['doctor', 'receptionist', 'pharmacist']
            }
        ]
    },
    {
        groupTitle: 'TIẾP ĐÓN & THU PHÍ',
        roles: ['receptionist'],
        items: [
            {
                id: 'patients',
                title: 'Bệnh nhân',
                icon: 'users',
                href: 'patients.html',
                roles: ['receptionist']
            },
            {
                id: 'appointments',
                title: 'Lịch hẹn',
                icon: 'calendar',
                href: 'appointments.html',
                roles: ['receptionist']
            },
            {
                id: 'queue',
                title: 'Hàng đợi',
                icon: 'list-ordered',
                href: 'queue.html',
                roles: ['receptionist']
            },
            {
                id: 'invoices',
                title: 'Hóa đơn & Thu phí',
                icon: 'receipt',
                href: 'invoices.html',
                roles: ['receptionist']
            },
            {
                id: 'sos',
                title: 'Cảnh báo SOS',
                icon: 'siren',
                href: 'sos.html',
                roles: ['receptionist']
            },
            {
                id: 'reception-chat',
                title: 'Hỗ trợ Chat',
                icon: 'message-square',
                href: 'chat.html',
                roles: ['receptionist']
            }
        ]
    },
    {
        groupTitle: 'KHÁM CHỮA BỆNH',
        roles: ['doctor'],
        items: [
            {
                id: 'doctor-queue',
                title: 'Hàng đợi khám',
                icon: 'list-ordered',
                href: 'queue.html',
                roles: ['doctor']
            },
            {
                id: 'doctor-exam',
                title: 'Khám bệnh',
                icon: 'stethoscope',
                href: 'exam.html',
                roles: ['doctor']
            },
            {
                id: 'doctor-history',
                title: 'Lịch sử khám',
                icon: 'history',
                href: 'history.html',
                roles: ['doctor']
            }
        ]
    },
    {
        groupTitle: 'QUẢN LÝ DƯỢC',
        roles: ['pharmacist'],
        items: [
            {
                id: 'pharmacy-medicines',
                title: 'Danh mục thuốc',
                icon: 'pill',
                href: 'medicines.html',
                roles: ['pharmacist']
            },
            {
                id: 'pharmacy-batches',
                title: 'Lô thuốc & HSD',
                icon: 'package',
                href: 'batches.html',
                roles: ['pharmacist']
            },
            {
                id: 'pharmacy-dispense',
                title: 'Cấp phát thuốc',
                icon: 'clipboard-check',
                href: 'dispense.html',
                roles: ['pharmacist']
            },
            {
                id: 'pharmacy-alerts',
                title: 'Cảnh báo kho',
                icon: 'triangle-alert',
                href: 'alerts.html',
                roles: ['pharmacist']
            }
        ]
    }
];

/** Tập hợp toàn bộ hằng số và hàm chuẩn hóa dùng chung để export. */
export const Constants = {
    ROLES,
    normalizeRole,
    APPOINTMENT_STATUSES,
    GENDER_OPTIONS,
    BLOOD_TYPES,
    PAYMENT_METHODS,
    MEDICINE_CATEGORIES,
    INVOICE_STATUSES,
    SIDEBAR_MENU_CONFIG
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Constants = Constants;
}

export default Constants;
