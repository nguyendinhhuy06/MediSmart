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
            throw new Error(errBody.message || `HTTP error ${response.status}`);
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
    // Giả lập độ trễ mạng thực tế 200 - 450ms
    const latency = 200 + Math.floor(Math.random() * 250);
    await new Promise(r => setTimeout(r, latency));

    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(endpoint, 'http://localhost');
    const path = url.pathname;
    const query = Object.fromEntries(url.searchParams.entries());

    console.log(`[Mock API ${method}] ${path}`, query);

    const data = mockData || {};

    // 1. Auth Endpoints (Đồng bộ hợp đồng với Backend /api/auth)
    if (path === '/auth/login' && method === 'POST') {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const account = (body.username || body.email || '').trim().toLowerCase();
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
            role = 'cashier';
            full_name = 'Nguyễn Thị Thu';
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

        return {
            success: true,
            message: 'Đăng ký tài khoản bệnh nhân thành công',
            data: {
                userId: Date.now(),
                username: body.username.trim(),
                email: body.email || null,
                phone: body.phone || null,
                full_name: body.full_name.trim(),
                patientCode: 'BN' + Date.now().toString(36).toUpperCase()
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
        // Lấy danh sách lịch hẹn hôm nay để tính các chỉ số thực tế
        const allAppts = data.appointments || [];
        const todayStr = '2024-11-15';
        const todayAppts = allAppts.filter(a => a.date === todayStr);
        const completedCount = allAppts.filter(a => a.status === 'completed').length;
        const pendingCount = allAppts.filter(a => a.status === 'pending').length;

        return {
            success: true,
            data: {
                totalPatients: {
                    value: adminDb.totalPatients || 1247,
                    growthRate: 12, // +12% so với tháng trước
                    compareLabel: 'so với tháng trước'
                },
                todayAppointments: {
                    value: todayAppts.length || 6,
                    pendingCount: pendingCount || 3,
                    compareLabel: 'lịch hẹn đã ghi nhận'
                },
                completedVisits: {
                    value: adminDb.todayVisits || 28,
                    growthRate: 8, // +8% so với hôm qua
                    compareLabel: 'so với hôm qua'
                },
                todayRevenue: {
                    value: 4850000, // Doanh thu ngày hôm nay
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

    // 4. Generic Entity Endpoints
    if (path.startsWith('/patients') && method === 'GET') {
        return { success: true, data: data.patients || [] };
    }
    if (path.startsWith('/doctors') && method === 'GET') {
        return { success: true, data: data.doctors || [] };
    }
    if (path.startsWith('/appointments') && method === 'GET') {
        return { success: true, data: data.appointments || [] };
    }
    if (path.startsWith('/medicines') && method === 'GET') {
        return { success: true, data: data.medicines || [] };
    }
    if (path.startsWith('/invoices') && method === 'GET') {
        return { success: true, data: data.invoices || [] };
    }
    if (path.startsWith('/specialties') && method === 'GET') {
        return { success: true, data: data.specialties || [] };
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
