/**
 * MediSmart - Cấu hình thông tin Phòng khám (Centralized Clinic Configuration)
 * Giúp quản lý tập trung toàn bộ thông tin liên hệ, hotline, Zalo và giờ hoạt động.
 */

/**
 * Đối tượng cấu hình dùng chung cho toàn bộ Frontend (thương hiệu, liên hệ, cấp cứu, giờ làm việc)
 */
export const CLINIC_CONFIG = {
    brandName: 'MediSmart',
    clinicFullName: 'Phòng khám Đa khoa Quốc tế MediSmart',
    licenseNumber: '04512/HCM-GPHĐ',
    tagline: 'Chăm sóc sức khỏe toàn diện, tận tâm đồng hành cùng bạn',
    
    // Thông tin liên hệ và đường dây nóng
    hotlineDisplay: '1900 1234',
    hotlineTel: '19001234',
    emergencyTel: '115',
    zaloUrl: 'https://zalo.me/0388232206', // Cấu hình Zalo Official Account / Zalo tư vấn
    email: 'contact@medismart.vn',
    address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    googleMapsUrl: 'https://maps.google.com/?q=123+Nguyen+Hue,+District+1,+Ho+Chi+Minh+City',
    
    // Thời gian hoạt động của phòng khám
    workingHours: {
        weekdays: 'Thứ 2 – Thứ 7: 07:00 – 20:00',
        sunday: 'Chủ nhật: 07:30 – 11:30',
        emergency: 'Hỗ trợ cấp cứu khẩn cấp 115: 24/7'
    }
};

export default CLINIC_CONFIG;
