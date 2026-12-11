/**
 * MediSmart - Mock Data
 * Dữ liệu giả lập cho phát triển và demo
 * Tất cả dữ liệu bằng tiếng Việt, phù hợp ngữ cảnh phòng khám tại TP.HCM
 */

const MockData = {

    // ═══════════════════════════════════════════════════════════
    // Người dùng hiện tại (admin đang đăng nhập)
    // ═══════════════════════════════════════════════════════════
    currentUser: {
        id: 1,
        name: 'Nguyễn Văn Admin',
        email: 'admin@medismart.vn',
        role: 'admin',
        avatar: null
    },

    // ═══════════════════════════════════════════════════════════
    // Danh sách bệnh nhân (10 entries)
    // ═══════════════════════════════════════════════════════════
    patients: [
        {
            id: 1, code: 'BN-001', name: 'Trần Thị Mai', phone: '0912345678',
            email: 'mai.tran@gmail.com', dob: '1990-05-15', gender: 'Nữ',
            address: '123 Nguyễn Huệ, Quận 1, TP.HCM', bloodType: 'A+',
            insuranceId: 'HS4010012345678', createdAt: '2024-01-10', status: 'active'
        },
        {
            id: 2, code: 'BN-002', name: 'Nguyễn Văn Hùng', phone: '0987654321',
            email: 'hung.nguyen@gmail.com', dob: '1985-11-22', gender: 'Nam',
            address: '456 Lê Lợi, Quận 3, TP.HCM', bloodType: 'O+',
            insuranceId: 'HS4010023456789', createdAt: '2024-02-05', status: 'active'
        },
        {
            id: 3, code: 'BN-003', name: 'Lê Thị Lan', phone: '0903112233',
            email: 'lan.le@yahoo.com', dob: '1978-08-03', gender: 'Nữ',
            address: '789 Trần Hưng Đạo, Quận 5, TP.HCM', bloodType: 'B+',
            insuranceId: 'HS4010034567890', createdAt: '2024-02-18', status: 'active'
        },
        {
            id: 4, code: 'BN-004', name: 'Phạm Đức Trung', phone: '0938445566',
            email: 'trung.pham@outlook.com', dob: '1995-03-27', gender: 'Nam',
            address: '12 Võ Văn Tần, Quận 3, TP.HCM', bloodType: 'AB+',
            insuranceId: 'HS4010045678901', createdAt: '2024-03-01', status: 'active'
        },
        {
            id: 5, code: 'BN-005', name: 'Hoàng Thị Nga', phone: '0356778899',
            email: 'nga.hoang@gmail.com', dob: '1968-12-10', gender: 'Nữ',
            address: '34 Nguyễn Thị Minh Khai, Quận 1, TP.HCM', bloodType: 'O-',
            insuranceId: 'HS4010056789012', createdAt: '2024-03-15', status: 'active'
        },
        {
            id: 6, code: 'BN-006', name: 'Võ Văn Tâm', phone: '0911223344',
            email: 'tam.vo@gmail.com', dob: '1982-07-19', gender: 'Nam',
            address: '56 Pasteur, Quận 1, TP.HCM', bloodType: 'A-',
            insuranceId: 'HS4010067890123', createdAt: '2024-04-02', status: 'active'
        },
        {
            id: 7, code: 'BN-007', name: 'Đặng Thị Hoa', phone: '0399887766',
            email: 'hoa.dang@gmail.com', dob: '1992-01-30', gender: 'Nữ',
            address: '78 Hai Bà Trưng, Quận 1, TP.HCM', bloodType: 'B-',
            insuranceId: 'HS4010078901234', createdAt: '2024-04-20', status: 'active'
        },
        {
            id: 8, code: 'BN-008', name: 'Bùi Minh Tuấn', phone: '0977665544',
            email: 'tuan.bui@gmail.com', dob: '2000-09-05', gender: 'Nam',
            address: '90 Cách Mạng Tháng 8, Quận 10, TP.HCM', bloodType: 'AB-',
            insuranceId: 'HS4010089012345', createdAt: '2024-05-11', status: 'active'
        },
        {
            id: 9, code: 'BN-009', name: 'Ngô Thị Yến', phone: '0345112233',
            email: 'yen.ngo@gmail.com', dob: '1975-04-14', gender: 'Nữ',
            address: '102 Điện Biên Phủ, Quận Bình Thạnh, TP.HCM', bloodType: 'O+',
            insuranceId: 'HS4010090123456', createdAt: '2024-06-03', status: 'active'
        },
        {
            id: 10, code: 'BN-010', name: 'Trịnh Văn Long', phone: '0918334455',
            email: 'long.trinh@gmail.com', dob: '1988-06-28', gender: 'Nam',
            address: '215 Lý Thường Kiệt, Quận Tân Bình, TP.HCM', bloodType: 'A+',
            insuranceId: 'HS4010001234567', createdAt: '2024-06-25', status: 'active'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Danh sách bác sĩ (6 entries)
    // ═══════════════════════════════════════════════════════════
    doctors: [
        {
            id: 1, code: 'BS-001', name: 'PGS.TS Nguyễn Văn Minh',
            specialtyId: 1, specialty: 'Nội tổng quát', phone: '0901234567',
            email: 'minh.nguyen@medismart.vn', experience: 15,
            education: 'ĐH Y Dược TP.HCM', room: 'Phòng 204 - Tầng 2',
            serviceId: 1, offWeekdays: [0], status: 'active'
        },
        {
            id: 2, code: 'BS-002', name: 'TS.BS Trần Thị Lan',
            specialtyId: 2, specialty: 'Tim mạch', phone: '0912345670',
            email: 'lan.tran@medismart.vn', experience: 12,
            education: 'ĐH Y Hà Nội', room: 'Phòng 102 - Tầng 1',
            serviceId: 2, offWeekdays: [0, 3], status: 'active'
        },
        {
            id: 3, code: 'BS-003', name: 'BS.CKI Phạm Đức Anh',
            specialtyId: 3, specialty: 'Da liễu', phone: '0923456701',
            email: 'anh.pham@medismart.vn', experience: 10,
            education: 'ĐH Y Dược TP.HCM', room: 'Phòng 201 - Tầng 2',
            serviceId: 2, offWeekdays: [0], status: 'active'
        },
        {
            id: 4, code: 'BS-004', name: 'ThS.BS Lê Thị Hương',
            specialtyId: 5, specialty: 'Nhi khoa', phone: '0934567012',
            email: 'huong.le@medismart.vn', experience: 8,
            education: 'ĐH Y Dược Cần Thơ', room: 'Phòng 105 - Tầng 1',
            serviceId: 2, offWeekdays: [0], status: 'active'
        },
        {
            id: 5, code: 'BS-005', name: 'BS.CKII Trần Minh Khoa',
            specialtyId: 4, specialty: 'Tai Mũi Họng', phone: '0945670123',
            email: 'khoa.tran@medismart.vn', experience: 20,
            education: 'ĐH Y Dược TP.HCM', room: 'Phòng 203 - Tầng 2',
            serviceId: 2, offWeekdays: [0], status: 'active'
        },
        {
            id: 6, code: 'BS-006', name: 'ThS.BS Nguyễn Thị Thanh',
            specialtyId: 6, specialty: 'Sản phụ khoa', phone: '0956701234',
            email: 'thanh.nguyen@medismart.vn', experience: 11,
            education: 'ĐH Y Hà Nội', room: 'Phòng 301 - Tầng 3',
            serviceId: 2, offWeekdays: [0], status: 'active'
        },
        {
            id: 7, code: 'BS-007', name: 'BS.CKI Hoàng Quốc Bảo',
            specialtyId: 1, specialty: 'Nội tổng quát', phone: '0967801234',
            email: 'bao.hoang@medismart.vn', experience: 9,
            education: 'ĐH Y Dược TP.HCM', room: 'Phòng 205 - Tầng 2',
            serviceId: 1, offWeekdays: [0], status: 'on_leave', leaveNote: 'Đang nghỉ phép'
        },
        {
            id: 8, code: 'BS-008', name: 'ThS.BS Đỗ Ngọc Ánh',
            specialtyId: 2, specialty: 'Tim mạch', phone: '0978901234',
            email: 'anh.do@medismart.vn', experience: 7,
            education: 'ĐH Y khoa Phạm Ngọc Thạch', room: 'Phòng 103 - Tầng 1',
            serviceId: 2, offWeekdays: [0], status: 'on_leave', leaveNote: 'Đang công tác'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Chuyên khoa (6 entries)
    // ═══════════════════════════════════════════════════════════
    specialties: [
        { id: 1, name: 'Nội tổng quát',  description: 'Khám và điều trị các bệnh nội khoa tổng quát',       icon: 'stethoscope',     doctorCount: 2, serviceId: 1 },
        { id: 2, name: 'Tim mạch',       description: 'Chẩn đoán và điều trị bệnh lý tim mạch',             icon: 'heart-pulse',     doctorCount: 2, serviceId: 2 },
        { id: 3, name: 'Da liễu',        description: 'Khám và điều trị các bệnh lý về da',                 icon: 'hand',            doctorCount: 1, serviceId: 2 },
        { id: 4, name: 'Tai Mũi Họng',   description: 'Khám và điều trị các bệnh lý tai, mũi, họng',       icon: 'ear',             doctorCount: 1, serviceId: 2 },
        { id: 5, name: 'Nhi khoa',       description: 'Khám và chăm sóc sức khỏe trẻ em',                   icon: 'baby',            doctorCount: 1, serviceId: 2 },
        { id: 6, name: 'Sản phụ khoa',   description: 'Khám và chăm sóc sức khỏe phụ nữ, thai sản',        icon: 'heart-handshake', doctorCount: 1, serviceId: 2 }
    ],

    // ═══════════════════════════════════════════════════════════
    // Lịch hẹn (15 entries - nhiều trạng thái, nhiều ngày)
    // ═══════════════════════════════════════════════════════════
    appointments: (() => {
        const fmt = (offsetDays) => {
            const d = new Date(Date.now() + offsetDays * 86400000);
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Ho_Chi_Minh',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            }).format(d);
        };
        const today = fmt(0);
        const tomorrow = fmt(1);
        const in3Days = fmt(3);
        const in5Days = fmt(5);
        const yesterday = fmt(-1);
        const daysAgo4 = fmt(-4);
        const daysAgo10 = fmt(-10);

        return [
            {
                id: 101, code: 'APT-2041', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialtyId: 1, specialty: 'Nội tổng quát',
                room: 'Phòng 204 - Tầng 2', date: today, time: '09:30', status: 'confirmed',
                reason: 'Tái khám huyết áp định kỳ', notes: 'Mang theo sổ theo dõi huyết áp',
                createdAt: '2026-12-01T08:30:00Z'
            },
            {
                id: 102, code: 'APT-2042', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialtyId: 2, specialty: 'Tim mạch',
                room: 'Phòng 102 - Tầng 1', date: tomorrow, time: '10:00', status: 'pending',
                reason: 'Kiểm tra điện tâm đồ (ECG)', notes: '',
                createdAt: '2026-12-02T14:00:00Z'
            },
            {
                id: 103, code: 'APT-2043', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialtyId: 3, specialty: 'Da liễu',
                room: 'Phòng 201 - Tầng 2', date: today, time: '08:30', status: 'checked_in',
                reason: 'Khám dị ứng da theo mùa', notes: '',
                createdAt: '2026-12-01T10:15:00Z'
            },
            {
                id: 104, code: 'APT-2044', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 5, doctorName: 'BS.CKII Trần Minh Khoa', specialtyId: 4, specialty: 'Tai Mũi Họng',
                room: 'Phòng 203 - Tầng 2', date: in3Days, time: '14:30', status: 'in_progress',
                reason: 'Đau rát họng kéo dài 5 ngày', notes: '',
                createdAt: '2026-12-02T09:00:00Z'
            },
            {
                id: 105, code: 'APT-2045', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialtyId: 1, specialty: 'Nội tổng quát',
                room: 'Phòng 204 - Tầng 2', date: in5Days, time: '15:00', status: 'confirmed',
                clinicChanged: true,
                clinicChangeType: 'rescheduled',
                clinicNotice: 'Phòng khám đã điều chỉnh giờ khám từ 14:00 sang 15:00 do bác sĩ có lịch hội chẩn.',
                reason: 'Tư vấn kết quả xét nghiệm máu', notes: '',
                createdAt: '2026-12-01T11:00:00Z'
            },
            {
                id: 106, code: 'APT-1988', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialtyId: 2, specialty: 'Tim mạch',
                room: 'Phòng 102 - Tầng 1', date: daysAgo4, time: '09:00', status: 'completed',
                reason: 'Khám sức khỏe tim mạch tổng quát', notes: 'Đã nhận đơn thuốc',
                createdAt: '2026-11-25T08:00:00Z'
            },
            {
                id: 109, code: 'APT-1975', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialtyId: 1, specialty: 'Nội tổng quát',
                room: 'Phòng 204 - Tầng 2', date: fmt(-12), time: '08:30', status: 'completed',
                reason: 'Mệt mỏi buổi chiều, đau đầu vùng thái dương', notes: '',
                createdAt: '2026-11-18T08:00:00Z'
            },
            {
                id: 110, code: 'APT-1962', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialtyId: 3, specialty: 'Da liễu',
                room: 'Phòng 201 - Tầng 2', date: fmt(-25), time: '14:00', status: 'completed',
                reason: 'Kiểm tra dị ứng da vùng cổ tay', notes: '',
                createdAt: '2026-11-05T10:00:00Z'
            },
            {
                id: 111, code: 'APT-1940', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 5, doctorName: 'BS.CKII Trần Minh Khoa', specialtyId: 4, specialty: 'Tai Mũi Họng',
                room: 'Phòng 203 - Tầng 2', date: fmt(-45), time: '10:00', status: 'completed',
                reason: 'Viêm họng cấp, ho khan', notes: '',
                createdAt: '2026-10-15T09:00:00Z'
            },
            {
                id: 112, code: 'APT-1905', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 6, doctorName: 'ThS.BS Nguyễn Thị Thanh', specialtyId: 6, specialty: 'Sản phụ khoa',
                room: 'Phòng 301 - Tầng 3', date: fmt(-90), time: '09:30', status: 'completed',
                reason: 'Khám sức khỏe định kỳ', notes: '',
                createdAt: '2026-09-01T08:30:00Z'
            },
            {
                id: 201, code: 'APT-1890', patientId: 2, patientName: 'Nguyễn Văn Hùng',
                doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialtyId: 2, specialty: 'Tim mạch',
                room: 'Phòng 102 - Tầng 1', date: fmt(-3), time: '10:00', status: 'completed',
                reason: 'Khám tim mạch', notes: '',
                createdAt: '2026-11-28T09:00:00Z'
            },
            {
                id: 107, code: 'APT-1950', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 6, doctorName: 'ThS.BS Nguyễn Thị Thanh', specialtyId: 6, specialty: 'Sản phụ khoa',
                room: 'Phòng 301 - Tầng 3', date: yesterday, time: '10:30', status: 'cancelled',
                clinicChanged: true,
                clinicChangeType: 'cancelled',
                clinicNotice: 'Phòng khám đã hủy lịch do bác sĩ nghỉ công tác đột xuất. Vui lòng đặt lại khung giờ khác.',
                cancelReason: 'Bác sĩ nghỉ công tác đột xuất',
                cancelledAt: '2026-12-03T16:00:00Z',
                reason: 'Khám định kỳ 6 tháng', notes: '',
                createdAt: '2026-11-28T13:20:00Z'
            },
            {
                id: 108, code: 'APT-1920', patientId: 1, patientName: 'Trần Thị Mai',
                doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialtyId: 3, specialty: 'Da liễu',
                room: 'Phòng 201 - Tầng 2', date: daysAgo10, time: '16:00', status: 'no_show',
                reason: 'Kiểm tra da định kỳ', notes: 'Bệnh nhân không đến khám',
                createdAt: '2026-11-20T09:00:00Z'
            },
            {
                id: 2, code: 'LK-002', patientId: 2, patientName: 'Nguyễn Văn Hùng',
                doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialtyId: 2, specialty: 'Tim mạch',
                date: today, time: '08:30', status: 'in_progress',
                reason: 'Đau ngực, khó thở khi gắng sức', notes: 'Cần chụp X-quang tim phổi',
                createdAt: '2026-12-04T09:15:00Z'
            },
            {
                id: 3, code: 'LK-003', patientId: 3, patientName: 'Lê Thị Lan',
                doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialtyId: 3, specialty: 'Da liễu',
                date: today, time: '09:00', status: 'confirmed',
                reason: 'Nổi mẩn đỏ vùng cánh tay', notes: '',
                createdAt: '2026-12-04T14:20:00Z'
            }
        ];
    })(),

    // ═══════════════════════════════════════════════════════════
    // Lịch hẹn hôm nay (6 entries)
    // ═══════════════════════════════════════════════════════════
    todayAppointments: [
        {
            id: 1, code: 'LK-001', patientId: 1, patientName: 'Trần Thị Mai',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-15', time: '08:00', status: 'checked-in',
            reason: 'Khám tổng quát định kỳ'
        },
        {
            id: 2, code: 'LK-002', patientId: 2, patientName: 'Nguyễn Văn Hùng',
            doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialty: 'Tim mạch',
            date: '2024-11-15', time: '08:30', status: 'in-progress',
            reason: 'Đau ngực, khó thở khi gắng sức'
        },
        {
            id: 3, code: 'LK-003', patientId: 3, patientName: 'Lê Thị Lan',
            doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialty: 'Da liễu',
            date: '2024-11-15', time: '09:00', status: 'confirmed',
            reason: 'Nổi mẩn đỏ vùng cánh tay'
        },
        {
            id: 4, code: 'LK-004', patientId: 4, patientName: 'Phạm Đức Trung',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-15', time: '09:30', status: 'pending',
            reason: 'Đau bụng kéo dài 3 ngày'
        },
        {
            id: 5, code: 'LK-005', patientId: 5, patientName: 'Hoàng Thị Nga',
            doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialty: 'Tim mạch',
            date: '2024-11-15', time: '10:00', status: 'completed',
            reason: 'Tái khám huyết áp'
        },
        {
            id: 6, code: 'LK-006', patientId: 6, patientName: 'Võ Văn Tâm',
            doctorId: 5, doctorName: 'BS.CKII Trần Minh Khoa', specialty: 'Tai Mũi Họng',
            date: '2024-11-15', time: '10:30', status: 'pending',
            reason: 'Viêm họng tái phát'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Danh sách thuốc (10 entries)
    // ═══════════════════════════════════════════════════════════
    medicines: [
        {
            id: 1, code: 'TH-001', name: 'Paracetamol 500mg', genericName: 'Paracetamol',
            category: 'Giảm đau', unit: 'Viên', price: 1500, stock: 5000, minStock: 500,
            expiryDate: '2025-12-31', manufacturer: 'DHG Pharma', status: 'active'
        },
        {
            id: 2, code: 'TH-002', name: 'Amoxicillin 500mg', genericName: 'Amoxicillin',
            category: 'Kháng sinh', unit: 'Viên', price: 3000, stock: 3000, minStock: 300,
            expiryDate: '2025-08-15', manufacturer: 'Imexpharm', status: 'active'
        },
        {
            id: 3, code: 'TH-003', name: 'Omeprazole 20mg', genericName: 'Omeprazole',
            category: 'Tiêu hóa', unit: 'Viên', price: 5000, stock: 2500, minStock: 200,
            expiryDate: '2025-10-20', manufacturer: 'Pymepharco', status: 'active'
        },
        {
            id: 4, code: 'TH-004', name: 'Metformin 500mg', genericName: 'Metformin',
            category: 'Tim mạch', unit: 'Viên', price: 2000, stock: 4000, minStock: 400,
            expiryDate: '2026-03-01', manufacturer: 'Stada Vietnam', status: 'active'
        },
        {
            id: 5, code: 'TH-005', name: 'Amlodipine 5mg', genericName: 'Amlodipine',
            category: 'Tim mạch', unit: 'Viên', price: 3500, stock: 1800, minStock: 200,
            expiryDate: '2025-07-10', manufacturer: 'Hậu Giang Pharma', status: 'active'
        },
        {
            id: 6, code: 'TH-006', name: 'Cetirizine 10mg', genericName: 'Cetirizine',
            category: 'Da liễu', unit: 'Viên', price: 2500, stock: 3200, minStock: 300,
            expiryDate: '2026-01-15', manufacturer: 'Domesco', status: 'active'
        },
        {
            id: 7, code: 'TH-007', name: 'Vitamin C 1000mg', genericName: 'Ascorbic Acid',
            category: 'Vitamin', unit: 'Viên', price: 4000, stock: 6000, minStock: 500,
            expiryDate: '2026-06-30', manufacturer: 'DHG Pharma', status: 'active'
        },
        {
            id: 8, code: 'TH-008', name: 'Ibuprofen 400mg', genericName: 'Ibuprofen',
            category: 'Giảm đau', unit: 'Viên', price: 2000, stock: 2800, minStock: 300,
            expiryDate: '2025-09-30', manufacturer: 'Pymepharco', status: 'active'
        },
        {
            id: 9, code: 'TH-009', name: 'Loperamide 2mg', genericName: 'Loperamide',
            category: 'Tiêu hóa', unit: 'Viên', price: 3000, stock: 1500, minStock: 150,
            expiryDate: '2025-11-20', manufacturer: 'Imexpharm', status: 'active'
        },
        {
            id: 10, code: 'TH-010', name: 'Prednisolone 5mg', genericName: 'Prednisolone',
            category: 'Khác', unit: 'Viên', price: 1800, stock: 2200, minStock: 200,
            expiryDate: '2025-05-15', manufacturer: 'Stada Vietnam', status: 'active'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Hóa đơn (8 entries)
    // ═══════════════════════════════════════════════════════════
    invoices: [
        {
            id: 1, code: 'HD-001', patientId: 1, patientName: 'Trần Thị Mai',
            items: [
                { name: 'Khám tổng quát', quantity: 1, price: 300000 },
                { name: 'Xét nghiệm máu', quantity: 1, price: 350000 },
                { name: 'Paracetamol 500mg', quantity: 20, price: 1500 }
            ],
            total: 680000, status: 'paid', paymentMethod: 'Tiền mặt',
            createdAt: '2024-11-14T09:00:00', paidAt: '2024-11-14T09:30:00'
        },
        {
            id: 2, code: 'HD-002', patientId: 2, patientName: 'Nguyễn Văn Hùng',
            items: [
                { name: 'Khám chuyên khoa Tim mạch', quantity: 1, price: 500000 },
                { name: 'Điện tim', quantity: 1, price: 250000 },
                { name: 'Siêu âm tim', quantity: 1, price: 400000 },
                { name: 'Amlodipine 5mg', quantity: 30, price: 3500 }
            ],
            total: 1255000, status: 'paid', paymentMethod: 'Chuyển khoản',
            createdAt: '2024-11-14T10:30:00', paidAt: '2024-11-14T11:00:00'
        },
        {
            id: 3, code: 'HD-003', patientId: 3, patientName: 'Lê Thị Lan',
            items: [
                { name: 'Khám chuyên khoa Da liễu', quantity: 1, price: 500000 },
                { name: 'Cetirizine 10mg', quantity: 14, price: 2500 }
            ],
            total: 535000, status: 'paid', paymentMethod: 'Thẻ tín dụng',
            createdAt: '2024-11-13T14:00:00', paidAt: '2024-11-13T14:15:00'
        },
        {
            id: 4, code: 'HD-004', patientId: 5, patientName: 'Hoàng Thị Nga',
            items: [
                { name: 'Khám chuyên khoa Tim mạch', quantity: 1, price: 500000 },
                { name: 'Xét nghiệm máu', quantity: 1, price: 350000 },
                { name: 'Metformin 500mg', quantity: 60, price: 2000 },
                { name: 'Amlodipine 5mg', quantity: 30, price: 3500 }
            ],
            total: 1075000, status: 'pending', paymentMethod: null,
            createdAt: '2024-11-15T10:30:00', paidAt: null
        },
        {
            id: 5, code: 'HD-005', patientId: 7, patientName: 'Đặng Thị Hoa',
            items: [
                { name: 'Khám Nhi khoa', quantity: 1, price: 500000 },
                { name: 'Amoxicillin 500mg', quantity: 21, price: 3000 },
                { name: 'Paracetamol 500mg', quantity: 10, price: 1500 }
            ],
            total: 578000, status: 'paid', paymentMethod: 'Ví điện tử',
            createdAt: '2024-11-14T14:30:00', paidAt: '2024-11-14T14:45:00'
        },
        {
            id: 6, code: 'HD-006', patientId: 8, patientName: 'Bùi Minh Tuấn',
            items: [
                { name: 'Khám chuyên khoa Da liễu', quantity: 1, price: 500000 },
                { name: 'Xét nghiệm máu', quantity: 1, price: 350000 },
                { name: 'Prednisolone 5mg', quantity: 30, price: 1800 }
            ],
            total: 904000, status: 'partial', paymentMethod: 'Tiền mặt',
            createdAt: '2024-11-14T15:30:00', paidAt: null
        },
        {
            id: 7, code: 'HD-007', patientId: 9, patientName: 'Ngô Thị Yến',
            items: [
                { name: 'Khám Sản phụ khoa', quantity: 1, price: 500000 },
                { name: 'Siêu âm', quantity: 1, price: 400000 },
                { name: 'Xét nghiệm máu', quantity: 1, price: 350000 },
                { name: 'Vitamin C 1000mg', quantity: 30, price: 4000 }
            ],
            total: 1370000, status: 'paid', paymentMethod: 'Chuyển khoản',
            createdAt: '2024-11-14T09:30:00', paidAt: '2024-11-14T10:00:00'
        },
        {
            id: 8, code: 'HD-008', patientId: 4, patientName: 'Phạm Đức Trung',
            items: [
                { name: 'Khám tổng quát', quantity: 1, price: 300000 },
                { name: 'Omeprazole 20mg', quantity: 14, price: 5000 },
                { name: 'Loperamide 2mg', quantity: 10, price: 3000 }
            ],
            total: 400000, status: 'pending', paymentMethod: null,
            createdAt: '2024-11-15T10:00:00', paidAt: null
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Nhân viên (5 entries)
    // ═══════════════════════════════════════════════════════════
    staff: [
        {
            id: 1, name: 'Lý Thị Hồng', role: 'receptionist',
            phone: '0901122334', email: 'hong.ly@medismart.vn', status: 'active'
        },
        {
            id: 2, name: 'Trương Văn Bình', role: 'pharmacist',
            phone: '0912233445', email: 'binh.truong@medismart.vn', status: 'active'
        },
        {
            id: 3, name: 'Mai Thị Ngọc', role: 'cashier',
            phone: '0923344556', email: 'ngoc.mai@medismart.vn', status: 'active'
        },
        {
            id: 4, name: 'Phùng Văn Đạt', role: 'receptionist',
            phone: '0934455667', email: 'dat.phung@medismart.vn', status: 'active'
        },
        {
            id: 5, name: 'Cao Thị Bích', role: 'pharmacist',
            phone: '0945566778', email: 'bich.cao@medismart.vn', status: 'active'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Dịch vụ (6 entries)
    // ═══════════════════════════════════════════════════════════
    services: [
        { id: 1, name: 'Khám tổng quát',      description: 'Khám sức khỏe tổng quát, kiểm tra các chỉ số cơ bản',      price: 300000,  duration: 30, category: 'Khám bệnh' },
        { id: 2, name: 'Khám chuyên khoa',     description: 'Khám chuyên sâu theo từng chuyên khoa',                    price: 500000,  duration: 45, category: 'Khám bệnh' },
        { id: 3, name: 'Xét nghiệm máu',      description: 'Xét nghiệm công thức máu, sinh hóa máu',                  price: 350000,  duration: 15, category: 'Xét nghiệm' },
        { id: 4, name: 'Siêu âm',             description: 'Siêu âm ổ bụng, siêu âm tổng quát',                        price: 400000,  duration: 20, category: 'Chẩn đoán hình ảnh' },
        { id: 5, name: 'Điện tim',             description: 'Đo điện tâm đồ ECG, đánh giá chức năng tim',               price: 250000,  duration: 15, category: 'Chẩn đoán hình ảnh' },
        { id: 6, name: 'Tư vấn sức khỏe',     description: 'Tư vấn dinh dưỡng, lối sống, phòng bệnh',                  price: 200000,  duration: 30, category: 'Tư vấn' }
    ],

    // ═══════════════════════════════════════════════════════════
    // Dashboard thống kê cho Admin
    // ═══════════════════════════════════════════════════════════
    adminDashboard: {
        totalPatients: 1247,
        todayVisits: 28,
        newAppointments: 12,
        waitingPatients: 5,
        revenue: 45600000,
        expiringMedicines: 3,
        weeklyVisits: [22, 25, 28, 18, 30, 24, 28],
        monthlyRevenue: [38000000, 42000000, 39500000, 45600000, 41000000, 43200000],
        appointmentsByStatus: {
            completed: 45,
            confirmed: 12,
            pending: 8,
            cancelled: 5
        }
    },

    // ═══════════════════════════════════════════════════════════
    // Hoạt động gần đây (8 entries)
    // ═══════════════════════════════════════════════════════════
    recentActivities: [
        { id: 1, type: 'appointment',  message: 'Trần Thị Mai đã check-in lịch hẹn LK-001',          time: '5 phút trước',  icon: 'log-in'       },
        { id: 2, type: 'payment',      message: 'Thanh toán hóa đơn HD-005 - 578.000₫',              time: '15 phút trước', icon: 'credit-card'  },
        { id: 3, type: 'patient',      message: 'Bệnh nhân mới Phạm Đức Trung đã đăng ký',           time: '30 phút trước', icon: 'user-plus'    },
        { id: 4, type: 'appointment',  message: 'BS Trần Thị Lan đang khám cho Nguyễn Văn Hùng',     time: '45 phút trước', icon: 'stethoscope'  },
        { id: 5, type: 'medicine',     message: 'Nhập kho 5.000 viên Paracetamol 500mg',              time: '1 giờ trước',   icon: 'package'      },
        { id: 6, type: 'appointment',  message: 'Lịch hẹn LK-009 đã hoàn thành',                     time: '2 giờ trước',   icon: 'check-circle' },
        { id: 7, type: 'payment',      message: 'Thanh toán hóa đơn HD-007 - 1.370.000₫',            time: '3 giờ trước',   icon: 'credit-card'  },
        { id: 8, type: 'system',       message: 'Hệ thống đã sao lưu dữ liệu tự động',              time: '5 giờ trước',   icon: 'database'     }
    ],

    // ═══════════════════════════════════════════════════════════
    // Bệnh nhân mới nhất (5 entries)
    // ═══════════════════════════════════════════════════════════
    recentPatients: [
        { id: 10, code: 'BN-010', name: 'Trịnh Văn Long',   phone: '0918334455', createdAt: '2024-06-25', status: 'active' },
        { id: 9,  code: 'BN-009', name: 'Ngô Thị Yến',      phone: '0345112233', createdAt: '2024-06-03', status: 'active' },
        { id: 8,  code: 'BN-008', name: 'Bùi Minh Tuấn',    phone: '0977665544', createdAt: '2024-05-11', status: 'active' },
        { id: 7,  code: 'BN-007', name: 'Đặng Thị Hoa',     phone: '0399887766', createdAt: '2024-04-20', status: 'active' },
        { id: 6,  code: 'BN-006', name: 'Võ Văn Tâm',       phone: '0911223344', createdAt: '2024-04-02', status: 'active' }
    ],

    // ═══════════════════════════════════════════════════════════
    // Hồ sơ sức khỏe & Cấp cứu cho Bệnh nhân (Patient Portal)
    // ═══════════════════════════════════════════════════════════
    patientProfiles: {
        1: {
            patientId: 1,
            code: 'BN-001',
            fullName: 'Trần Thị Mai',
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
        }
    },

    // ═══════════════════════════════════════════════════════════
    // Hồ sơ bệnh án & Kết quả khám (Medical Records - gắn đúng appointmentId)
    // ═══════════════════════════════════════════════════════════
    medicalRecords: [
        {
            id: 1,
            code: 'BA-2026-001',
            appointmentId: 106,
            appointmentCode: 'APT-1988',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-12-01',
            doctorId: 2,
            doctorName: 'TS.BS Trần Thị Lan',
            specialtyId: 2,
            specialty: 'Tim mạch',
            room: 'Phòng 102 - Tầng 1',
            reason: 'Khám sức khỏe tim mạch tổng quát',
            symptoms: 'Hồi hộp nhẹ khi leo cầu thang, huyết áp tại nhà dao động 130/85 mmHg.',
            vitalSigns: {
                heartRate: '76 bpm',
                bloodPressure: '128/82 mmHg',
                temperature: '36.7°C',
                spO2: '99%',
                weight: '54 kg'
            },
            diagnosisName: 'Tăng huyết áp vô căn độ 1',
            icd10Code: 'I10',
            diagnosis: 'Tăng huyết áp vô căn độ 1 (I10)',
            clinicalNotes: 'Nhịp tim đều, không âm thổi bệnh lý. Phổi trong, không rale.',
            treatmentPlan: 'Duy trì thuốc hạ áp buổi sáng, ăn nhạt (<5g muối/ngày), tập đi bộ 30 phút mỗi ngày. Tái khám sau 14 ngày.',
            status: 'completed',
            serviceId: 2,
            invoice: {
                code: 'HD-2026-106',
                status: 'paid',
                paymentMethod: 'Chuyển khoản'
            },
            addendums: [
                {
                    addedAt: '2026-12-02T10:15:00Z',
                    doctorName: 'TS.BS Trần Thị Lan',
                    note: 'Đã đối chiếu kết quả đo huyết áp tại nhà 7 ngày: giữ nguyên liều Amlodipine 5mg, theo dõi thêm nhịp tim.'
                }
            ],
            hasPrescription: true,
            prescriptionId: 1
        },
        {
            id: 2,
            code: 'BA-2026-002',
            appointmentId: 109,
            appointmentCode: 'APT-1975',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-11-23',
            doctorId: 1,
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            specialtyId: 1,
            specialty: 'Nội tổng quát',
            room: 'Phòng 204 - Tầng 2',
            reason: 'Mệt mỏi buổi chiều, đau đầu vùng thái dương',
            symptoms: 'Đau đầu âm ỉ 3 ngày, ngủ không sâu giấc, ăn uống bình thường.',
            vitalSigns: {
                heartRate: '78 bpm',
                bloodPressure: '125/80 mmHg',
                temperature: '36.8°C',
                spO2: '98%',
                weight: '54 kg'
            },
            diagnosisName: 'Đau đầu do căng thẳng',
            icd10Code: 'G44.2',
            diagnosis: 'Đau đầu do căng thẳng (G44.2)',
            clinicalNotes: 'Khám thần kinh sọ não bình thường, không dấu hiệu màng não.',
            treatmentPlan: 'Nghỉ ngơi hợp lý, hạn chế thức khuya, uống đủ nước. Dùng thuốc giảm đau khi cần.',
            status: 'completed',
            serviceId: 1,
            invoice: {
                code: 'HD-2026-109',
                status: 'pending',
                paymentMethod: null
            },
            addendums: [],
            hasPrescription: true,
            prescriptionId: 2
        },
        {
            id: 3,
            code: 'BA-2026-003',
            appointmentId: 110,
            appointmentCode: 'APT-1962',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-11-10',
            doctorId: 3,
            doctorName: 'BS.CKI Phạm Đức Anh',
            specialtyId: 3,
            specialty: 'Da liễu',
            room: 'Phòng 201 - Tầng 2',
            reason: 'Kiểm tra dị ứng da vùng cổ tay',
            symptoms: 'Ngứa nhẹ và nổi mẩn đỏ rải rác sau khi tiếp xúc phấn hoa.',
            vitalSigns: {
                heartRate: '74 bpm',
                bloodPressure: '120/78 mmHg',
                temperature: '36.6°C',
                spO2: '99%',
                weight: '54 kg'
            },
            diagnosisName: 'Viêm da tiếp xúc dị ứng',
            icd10Code: 'L23',
            diagnosis: 'Viêm da tiếp xúc dị ứng (L23)',
            clinicalNotes: 'Tổn thương da khu trú, không bội nhiễm, không sưng phù niêm mạc.',
            treatmentPlan: 'Tránh tiếp xúc tác nhân gây dị ứng, dưỡng ẩm da dịu nhẹ, theo dõi tại nhà.',
            status: 'completed',
            serviceId: 2,
            invoice: {
                code: 'HD-2026-110',
                status: 'paid',
                paymentMethod: 'Ví điện tử'
            },
            addendums: [],
            hasPrescription: false,
            prescriptionId: null
        },
        {
            id: 4,
            code: 'BA-2026-004',
            appointmentId: 111,
            appointmentCode: 'APT-1940',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-10-21',
            doctorId: 5,
            doctorName: 'BS.CKII Trần Minh Khoa',
            specialtyId: 4,
            specialty: 'Tai Mũi Họng',
            room: 'Phòng 203 - Tầng 2',
            reason: 'Viêm họng cấp, ho khan',
            symptoms: 'Đau rát họng khi nuốt, ho khan về đêm, không sốt cao.',
            vitalSigns: {
                heartRate: '80 bpm',
                bloodPressure: '122/80 mmHg',
                temperature: '37.2°C',
                spO2: '98%',
                weight: '54 kg'
            },
            diagnosisName: 'Viêm họng cấp',
            icd10Code: 'J02.9',
            diagnosis: 'Viêm họng cấp (J02.9)',
            clinicalNotes: 'Niêm mạc họng sung huyết nhẹ, amidan không có mủ.',
            treatmentPlan: 'Súc họng nước muối sinh lý, uống nhiều nước ấm, hoàn tất đơn thuốc 7 ngày.',
            status: 'completed',
            serviceId: 2,
            invoice: {
                code: 'HD-2026-111',
                status: 'refunded',
                paymentMethod: 'Tiền mặt'
            },
            addendums: [],
            hasPrescription: true,
            prescriptionId: 3
        },
        {
            id: 5,
            code: 'BA-2026-005',
            appointmentId: 112,
            appointmentCode: 'APT-1905',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-09-06',
            doctorId: 6,
            doctorName: 'ThS.BS Nguyễn Thị Thanh',
            specialtyId: 6,
            specialty: 'Sản phụ khoa',
            room: 'Phòng 301 - Tầng 3',
            reason: 'Khám sức khỏe định kỳ',
            symptoms: 'Không có triệu chứng bất thường, khám kiểm tra định kỳ.',
            vitalSigns: {
                heartRate: '72 bpm',
                bloodPressure: '118/76 mmHg',
                temperature: '36.7°C',
                spO2: '99%',
                weight: '53.5 kg'
            },
            diagnosisName: 'Khám phụ khoa định kỳ bình thường',
            icd10Code: 'Z01.4',
            diagnosis: 'Khám phụ khoa định kỳ bình thường (Z01.4)',
            clinicalNotes: 'Các chỉ số thăm khám trong giới hạn bình thường.',
            treatmentPlan: 'Tiếp tục duy trì sinh hoạt điều độ, tái khám định kỳ sau 6 tháng.',
            status: 'completed',
            serviceId: 2,
            invoice: {
                code: 'HD-2026-112',
                status: 'paid',
                paymentMethod: 'Thẻ tín dụng'
            },
            addendums: [],
            hasPrescription: false,
            prescriptionId: null
        },
        {
            id: 6,
            code: 'BA-2026-006',
            appointmentId: 201,
            appointmentCode: 'APT-1890',
            patientId: 2,
            patientName: 'Nguyễn Văn Hùng',
            date: '2026-12-02',
            doctorId: 2,
            doctorName: 'TS.BS Trần Thị Lan',
            specialtyId: 2,
            specialty: 'Tim mạch',
            room: 'Phòng 102 - Tầng 1',
            reason: 'Khám tim mạch',
            symptoms: 'Tức ngực nhẹ.',
            vitalSigns: {
                heartRate: '82 bpm',
                bloodPressure: '135/85 mmHg',
                temperature: '36.8°C',
                spO2: '98%',
                weight: '70 kg'
            },
            diagnosisName: 'Theo dõi đau ngực',
            icd10Code: 'R07.4',
            diagnosis: 'Theo dõi đau ngực (R07.4)',
            clinicalNotes: 'Hồ sơ thuộc bệnh nhân khác (dùng để kiểm tra phân quyền).',
            treatmentPlan: 'Theo dõi thêm.',
            status: 'completed',
            serviceId: 2,
            invoice: {
                code: 'HD-2026-201',
                status: 'paid',
                paymentMethod: 'Tiền mặt'
            },
            addendums: [],
            hasPrescription: false,
            prescriptionId: null
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Đơn thuốc điện tử cho bệnh nhân (Prescriptions)
    // ═══════════════════════════════════════════════════════════
    prescriptions: [
        {
            id: 1,
            code: 'DT-2026-001',
            recordId: 1,
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-12-01',
            doctorName: 'TS.BS Trần Thị Lan',
            diagnosis: 'Tăng huyết áp vô căn độ 1 (I10)',
            dispenseStatus: 'dispensed',
            status: 'active',
            daysOfSupply: 14,
            instructions: 'Uống thuốc đúng giờ mỗi ngày sau bữa ăn. Không tự ý ngưng hoặc tăng giảm liều.',
            medicines: [
                {
                    id: 5,
                    name: 'Amlodipine',
                    strength: '5mg',
                    dosage: '1 viên/lần',
                    quantity: 14,
                    unit: 'Viên',
                    frequency: 'Ngày 1 lần buổi sáng sau ăn',
                    days: 14
                },
                {
                    id: 7,
                    name: 'Vitamin C',
                    strength: '1000mg',
                    dosage: '1 viên/lần',
                    quantity: 14,
                    unit: 'Viên',
                    frequency: 'Ngày 1 lần buổi sáng sau ăn',
                    days: 14
                }
            ]
        },
        {
            id: 2,
            code: 'DT-2026-002',
            recordId: 2,
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-11-23',
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            diagnosis: 'Đau đầu do căng thẳng (G44.2)',
            dispenseStatus: 'pending',
            status: 'active',
            daysOfSupply: 5,
            instructions: 'Chỉ uống Paracetamol khi đau đầu nhiều, cách nhau tối thiểu 6 giờ.',
            medicines: [
                {
                    id: 1,
                    name: 'Paracetamol',
                    strength: '500mg',
                    dosage: '1 viên/lần',
                    quantity: 10,
                    unit: 'Viên',
                    frequency: 'Uống khi đau, tối đa 3 lần/ngày sau ăn',
                    days: 5
                }
            ]
        },
        {
            id: 3,
            code: 'DT-2026-003',
            recordId: 4,
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2026-10-21',
            doctorName: 'BS.CKII Trần Minh Khoa',
            diagnosis: 'Viêm họng cấp (J02.9)',
            dispenseStatus: 'dispensed',
            status: 'completed',
            daysOfSupply: 7,
            instructions: 'Súc họng nước muối ấm sáng tối. Lưu ý tránh nhóm Penicillin do tiền sử dị ứng.',
            medicines: [
                {
                    id: 8,
                    name: 'Ibuprofen',
                    strength: '400mg',
                    dosage: '1 viên/lần',
                    quantity: 14,
                    unit: 'Viên',
                    frequency: 'Ngày 2 lần sáng - tối sau ăn no',
                    days: 7
                }
            ]
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Thông báo dành cho Bệnh nhân (Patient Notifications)
    // ═══════════════════════════════════════════════════════════
    patientNotifications: [
        {
            id: 1,
            patientId: 1,
            type: 'appointment_reminder',
            title: 'Nhắc lịch tái khám sắp tới',
            message: 'Bạn có lịch khám lúc 09:00 ngày 25/11/2024 với PGS.TS Nguyễn Văn Minh tại Phòng 204.',
            time: '2 giờ trước',
            isRead: false,
            link: 'appointments.html'
        },
        {
            id: 2,
            patientId: 1,
            type: 'medication_reminder',
            title: 'Nhắc uống thuốc buổi sáng',
            message: 'Đã đến giờ uống 1 viên Amlodipine 5mg sau bữa ăn sáng.',
            time: 'Hôm nay lúc 08:00',
            isRead: false,
            link: 'records.html'
        },
        {
            id: 3,
            patientId: 1,
            type: 'record_ready',
            title: 'Kết quả khám bệnh đã sẵn sàng',
            message: 'Hồ sơ bệnh án đợt khám ngày 15/11/2024 đã được cập nhật đầy đủ kết luận chẩn đoán.',
            time: '2 ngày trước',
            isRead: true,
            link: 'records.html'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Lời khuyên & Mẹo sức khỏe hàng ngày (Health Tips)
    // ═══════════════════════════════════════════════════════════
    healthTips: [
        {
            id: 1,
            category: 'Huyết áp & Tim mạch',
            icon: 'heart-pulse',
            title: 'Theo dõi huyết áp tại nhà đúng cách',
            summary: 'Nghỉ ngơi 5 phút trước khi đo, ngồi thẳng lưng, chân chạm sàn, đặt băng quấn ngang tim.',
            content: 'Nên đo huyết áp vào cùng một thời điểm trong ngày (tốt nhất là buổi sáng sau khi ngủ dậy 30 phút và buổi tối trước khi đi ngủ).'
        },
        {
            id: 2,
            category: 'Lối sống lành mạnh',
            icon: 'droplets',
            title: 'Cung cấp đủ nước cho cơ thể',
            summary: 'Uống đủ 1.5 - 2 lít nước mỗi ngày giúp tuần hoàn máu lưu thông tốt và thanh lọc cơ thể.',
            content: 'Uống từng ngụm nhỏ, tránh uống nước quá lạnh, đặc biệt khi vừa đi ngoài trời nắng về.'
        },
        {
            id: 3,
            category: 'Dinh dưỡng',
            icon: 'apple',
            title: 'Chế độ ăn giảm muối',
            summary: 'Giảm lượng muối nêm nếm giúp kiểm soát huyết áp ổn định và bảo vệ thận lâu dài.',
            content: 'Ưu tiên các món hấp, luộc thay vì chiên xào, hạn chế chấm thêm nước mắm mặn hoặc nước tương.'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Cấu hình phòng khám (clinic_settings)
    // ═══════════════════════════════════════════════════════════
    clinic_settings: {
        clinicName: 'Phòng khám Đa khoa Quốc tế MediSmart',
        shortName: 'MediSmart',
        hotlineDisplay: '1900 1234',
        hotlineTel: '19001234',
        emergencyTel: '115',
        email: 'contact@medismart.vn',
        address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        workingHours: 'Thứ 2 – Thứ 7: 07:00 – 20:00 | Chủ nhật: 07:30 – 11:30',
        licenseNumber: '04512/HCM-GPHĐ',
        timezone: 'Asia/Ho_Chi_Minh',
        cancellationPolicy: 'Bệnh nhân được hủy hoặc đổi lịch miễn phí trước giờ khám ít nhất 2 giờ. Lịch đã check-in hoặc đang khám không thể hủy trực tuyến.',
        cancelReasons: [
            'Bận công việc đột xuất',
            'Đã khám ở nơi khác / triệu chứng đã thuyên giảm',
            'Đặt nhầm ngày giờ hoặc chuyên khoa',
            'Thay đổi kế hoạch cá nhân',
            'Khác'
        ]
    }
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.MockData = MockData;
}

export const mockData = MockData;
export default mockData;
