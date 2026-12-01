/**
 * MediSmart - Constants
 * Định nghĩa các hằng số, bảng phân quyền và cấu hình hệ thống
 */

export const ROLES = {
    admin:        'Quản trị viên',
    doctor:       'Bác sĩ',
    receptionist: 'Lễ tân',
    pharmacist:   'Dược sĩ',
    cashier:      'Thu ngân',
    patient:      'Bệnh nhân'
};

export const APPOINTMENT_STATUSES = {
    pending:       { label: 'Chờ xác nhận',  color: 'warning',   badgeClass: 'badge-warning' },
    confirmed:     { label: 'Đã xác nhận',   color: 'primary',   badgeClass: 'badge-primary' },
    'checked-in':  { label: 'Đã check-in',   color: 'info',      badgeClass: 'badge-info' },
    'in-progress': { label: 'Đang khám',     color: 'secondary', badgeClass: 'badge-secondary' },
    completed:     { label: 'Hoàn thành',     color: 'success',   badgeClass: 'badge-success' },
    cancelled:     { label: 'Đã hủy',        color: 'danger',    badgeClass: 'badge-danger' },
    'no-show':     { label: 'Vắng mặt',      color: 'secondary', badgeClass: 'badge-secondary' }
};

export const GENDER_OPTIONS = ['Nam', 'Nữ', 'Khác'];

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const PAYMENT_METHODS = ['Tiền mặt', 'Chuyển khoản', 'Thẻ tín dụng', 'Ví điện tử'];

export const MEDICINE_CATEGORIES = [
    'Giảm đau', 'Kháng sinh', 'Tiêu hóa', 'Tim mạch',
    'Hô hấp', 'Da liễu', 'Vitamin', 'Khác'
];

export const INVOICE_STATUSES = {
    paid:    { label: 'Đã thanh toán',       color: 'success', badgeClass: 'badge-success' },
    pending: { label: 'Chờ thanh toán',      color: 'warning', badgeClass: 'badge-warning' },
    partial: { label: 'Thanh toán một phần', color: 'info',    badgeClass: 'badge-info' }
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
        roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'cashier'],
        items: [
            {
                id: 'dashboard',
                title: 'Dashboard',
                icon: 'layout-dashboard',
                href: 'dashboard.html',
                roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'cashier']
            },
            {
                id: 'reports',
                title: 'Báo cáo thống kê',
                icon: 'bar-chart-3',
                href: 'reports.html',
                roles: ['admin']
            }
        ]
    },
    {
        groupTitle: 'QUẢN LÝ',
        roles: ['admin', 'doctor', 'receptionist'],
        items: [
            {
                id: 'patients',
                title: 'Bệnh nhân',
                icon: 'users',
                href: 'patients.html',
                roles: ['admin', 'doctor', 'receptionist']
            },
            {
                id: 'appointments',
                title: 'Lịch hẹn',
                icon: 'calendar',
                href: 'appointments.html',
                roles: ['admin', 'doctor', 'receptionist']
            },
            {
                id: 'doctors',
                title: 'Bác sĩ',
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
                id: 'staff',
                title: 'Nhân viên',
                icon: 'user-cog',
                href: 'staff.html',
                roles: ['admin']
            }
        ]
    },
    {
        groupTitle: 'VẬN HÀNH',
        roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'cashier'],
        items: [
            {
                id: 'queue',
                title: 'Tiếp nhận & Hàng đợi',
                icon: 'list-ordered',
                href: 'queue.html',
                roles: ['admin', 'receptionist', 'doctor']
            },
            {
                id: 'medical-records',
                title: 'Hồ sơ bệnh án',
                icon: 'file-text',
                href: 'medical-records.html',
                roles: ['admin', 'doctor']
            },
            {
                id: 'prescriptions',
                title: 'Đơn thuốc',
                icon: 'clipboard-list',
                href: 'prescriptions.html',
                roles: ['admin', 'doctor', 'pharmacist']
            },
            {
                id: 'pharmacy',
                title: 'Quản lý thuốc & Kho',
                icon: 'pill',
                href: 'pharmacy.html',
                roles: ['admin', 'pharmacist']
            },
            {
                id: 'invoices',
                title: 'Hóa đơn',
                icon: 'receipt',
                href: 'invoices.html',
                roles: ['admin', 'cashier']
            },
            {
                id: 'services',
                title: 'Dịch vụ khám',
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
                id: 'accounts',
                title: 'Tài khoản',
                icon: 'circle-user-round',
                href: 'accounts.html',
                roles: ['admin']
            },
            {
                id: 'roles',
                title: 'Phân quyền',
                icon: 'shield',
                href: 'roles.html',
                roles: ['admin']
            },
            {
                id: 'settings',
                title: 'Cài đặt hệ thống',
                icon: 'settings',
                href: 'settings.html',
                roles: ['admin']
            }
        ]
    }
];

export const Constants = {
    ROLES,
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
