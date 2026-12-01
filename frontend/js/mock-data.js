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
            specialty: 'Nội tổng quát', phone: '0901234567',
            email: 'minh.nguyen@medismart.vn', experience: 15,
            education: 'ĐH Y Dược TP.HCM', status: 'active'
        },
        {
            id: 2, code: 'BS-002', name: 'TS.BS Trần Thị Lan',
            specialty: 'Tim mạch', phone: '0912345670',
            email: 'lan.tran@medismart.vn', experience: 12,
            education: 'ĐH Y Hà Nội', status: 'active'
        },
        {
            id: 3, code: 'BS-003', name: 'BS.CKI Phạm Đức Anh',
            specialty: 'Da liễu', phone: '0923456701',
            email: 'anh.pham@medismart.vn', experience: 10,
            education: 'ĐH Y Dược TP.HCM', status: 'active'
        },
        {
            id: 4, code: 'BS-004', name: 'ThS.BS Lê Thị Hương',
            specialty: 'Nhi khoa', phone: '0934567012',
            email: 'huong.le@medismart.vn', experience: 8,
            education: 'ĐH Y Dược Cần Thơ', status: 'active'
        },
        {
            id: 5, code: 'BS-005', name: 'BS.CKII Trần Minh Khoa',
            specialty: 'Tai Mũi Họng', phone: '0945670123',
            email: 'khoa.tran@medismart.vn', experience: 20,
            education: 'ĐH Y Dược TP.HCM', status: 'active'
        },
        {
            id: 6, code: 'BS-006', name: 'ThS.BS Nguyễn Thị Thanh',
            specialty: 'Sản phụ khoa', phone: '0956701234',
            email: 'thanh.nguyen@medismart.vn', experience: 11,
            education: 'ĐH Y Hà Nội', status: 'active'
        }
    ],

    // ═══════════════════════════════════════════════════════════
    // Chuyên khoa (6 entries)
    // ═══════════════════════════════════════════════════════════
    specialties: [
        { id: 1, name: 'Nội tổng quát',  description: 'Khám và điều trị các bệnh nội khoa tổng quát',       icon: 'stethoscope',   doctorCount: 3 },
        { id: 2, name: 'Tim mạch',       description: 'Chẩn đoán và điều trị bệnh lý tim mạch',             icon: 'heart-pulse',   doctorCount: 2 },
        { id: 3, name: 'Da liễu',        description: 'Khám và điều trị các bệnh lý về da',                 icon: 'hand',          doctorCount: 2 },
        { id: 4, name: 'Tai Mũi Họng',   description: 'Khám và điều trị các bệnh lý tai, mũi, họng',       icon: 'ear',           doctorCount: 1 },
        { id: 5, name: 'Nhi khoa',       description: 'Khám và chăm sóc sức khỏe trẻ em',                   icon: 'baby',          doctorCount: 2 },
        { id: 6, name: 'Sản phụ khoa',   description: 'Khám và chăm sóc sức khỏe phụ nữ, thai sản',        icon: 'heart-handshake', doctorCount: 1 }
    ],

    // ═══════════════════════════════════════════════════════════
    // Lịch hẹn (15 entries - nhiều trạng thái, nhiều ngày)
    // ═══════════════════════════════════════════════════════════
    appointments: [
        {
            id: 1, code: 'LK-001', patientId: 1, patientName: 'Trần Thị Mai',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-15', time: '08:00', status: 'checked-in',
            reason: 'Khám tổng quát định kỳ', notes: 'Bệnh nhân có tiền sử huyết áp cao',
            createdAt: '2024-11-10T08:30:00'
        },
        {
            id: 2, code: 'LK-002', patientId: 2, patientName: 'Nguyễn Văn Hùng',
            doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialty: 'Tim mạch',
            date: '2024-11-15', time: '08:30', status: 'in-progress',
            reason: 'Đau ngực, khó thở khi gắng sức', notes: 'Cần chụp X-quang tim phổi',
            createdAt: '2024-11-10T09:15:00'
        },
        {
            id: 3, code: 'LK-003', patientId: 3, patientName: 'Lê Thị Lan',
            doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialty: 'Da liễu',
            date: '2024-11-15', time: '09:00', status: 'confirmed',
            reason: 'Nổi mẩn đỏ vùng cánh tay', notes: '',
            createdAt: '2024-11-11T14:20:00'
        },
        {
            id: 4, code: 'LK-004', patientId: 4, patientName: 'Phạm Đức Trung',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-15', time: '09:30', status: 'pending',
            reason: 'Đau bụng kéo dài 3 ngày', notes: 'Bệnh nhân mới',
            createdAt: '2024-11-12T10:45:00'
        },
        {
            id: 5, code: 'LK-005', patientId: 5, patientName: 'Hoàng Thị Nga',
            doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialty: 'Tim mạch',
            date: '2024-11-15', time: '10:00', status: 'confirmed',
            reason: 'Tái khám huyết áp', notes: 'Đang dùng thuốc Amlodipine 5mg',
            createdAt: '2024-11-12T16:00:00'
        },
        {
            id: 6, code: 'LK-006', patientId: 6, patientName: 'Võ Văn Tâm',
            doctorId: 5, doctorName: 'BS.CKII Trần Minh Khoa', specialty: 'Tai Mũi Họng',
            date: '2024-11-15', time: '10:30', status: 'pending',
            reason: 'Viêm họng tái phát', notes: '',
            createdAt: '2024-11-13T08:30:00'
        },
        {
            id: 7, code: 'LK-007', patientId: 7, patientName: 'Đặng Thị Hoa',
            doctorId: 4, doctorName: 'ThS.BS Lê Thị Hương', specialty: 'Nhi khoa',
            date: '2024-11-14', time: '14:00', status: 'completed',
            reason: 'Khám sức khỏe cho con (3 tuổi)', notes: 'Trẻ phát triển bình thường',
            createdAt: '2024-11-10T11:00:00'
        },
        {
            id: 8, code: 'LK-008', patientId: 8, patientName: 'Bùi Minh Tuấn',
            doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialty: 'Da liễu',
            date: '2024-11-14', time: '15:00', status: 'completed',
            reason: 'Mụn trứng cá nặng', notes: 'Kê đơn Isotretinoin',
            createdAt: '2024-11-09T13:45:00'
        },
        {
            id: 9, code: 'LK-009', patientId: 9, patientName: 'Ngô Thị Yến',
            doctorId: 6, doctorName: 'ThS.BS Nguyễn Thị Thanh', specialty: 'Sản phụ khoa',
            date: '2024-11-14', time: '09:00', status: 'completed',
            reason: 'Khám phụ khoa định kỳ', notes: 'Kết quả xét nghiệm bình thường',
            createdAt: '2024-11-08T10:30:00'
        },
        {
            id: 10, code: 'LK-010', patientId: 10, patientName: 'Trịnh Văn Long',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-13', time: '11:00', status: 'no-show',
            reason: 'Khám sức khỏe tổng quát', notes: 'Bệnh nhân không đến khám',
            createdAt: '2024-11-07T14:00:00'
        },
        {
            id: 11, code: 'LK-011', patientId: 1, patientName: 'Trần Thị Mai',
            doctorId: 2, doctorName: 'TS.BS Trần Thị Lan', specialty: 'Tim mạch',
            date: '2024-11-13', time: '08:30', status: 'cancelled',
            reason: 'Kiểm tra tim mạch', notes: 'Bệnh nhân xin hủy lịch',
            createdAt: '2024-11-06T09:00:00'
        },
        {
            id: 12, code: 'LK-012', patientId: 2, patientName: 'Nguyễn Văn Hùng',
            doctorId: 5, doctorName: 'BS.CKII Trần Minh Khoa', specialty: 'Tai Mũi Họng',
            date: '2024-11-16', time: '08:00', status: 'confirmed',
            reason: 'Viêm xoang mạn tính', notes: 'Đã có kết quả CT scan',
            createdAt: '2024-11-13T15:30:00'
        },
        {
            id: 13, code: 'LK-013', patientId: 3, patientName: 'Lê Thị Lan',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            date: '2024-11-16', time: '09:30', status: 'pending',
            reason: 'Đau đầu thường xuyên', notes: '',
            createdAt: '2024-11-14T08:00:00'
        },
        {
            id: 14, code: 'LK-014', patientId: 5, patientName: 'Hoàng Thị Nga',
            doctorId: 4, doctorName: 'ThS.BS Lê Thị Hương', specialty: 'Nhi khoa',
            date: '2024-11-17', time: '10:00', status: 'pending',
            reason: 'Khám cho cháu (sốt cao)', notes: 'Trẻ 5 tuổi, sốt 3 ngày',
            createdAt: '2024-11-14T17:00:00'
        },
        {
            id: 15, code: 'LK-015', patientId: 8, patientName: 'Bùi Minh Tuấn',
            doctorId: 3, doctorName: 'BS.CKI Phạm Đức Anh', specialty: 'Da liễu',
            date: '2024-11-18', time: '14:30', status: 'confirmed',
            reason: 'Tái khám mụn trứng cá', notes: 'Kiểm tra phản ứng thuốc',
            createdAt: '2024-11-14T19:00:00'
        },
        {
            id: 16, code: 'LK-016', patientId: 1, patientName: 'Trần Thị Mai',
            doctorId: 1, doctorName: 'PGS.TS Nguyễn Văn Minh', specialty: 'Nội tổng quát',
            room: 'Phòng 204 - Tầng 2', date: '2024-11-25', time: '09:00', status: 'confirmed',
            reason: 'Tái khám định kỳ & đánh giá đáp ứng thuốc huyết áp',
            notes: 'Bệnh nhân cần nhịn ăn sáng để làm xét nghiệm sinh hóa đường huyết lúc đói.',
            createdAt: '2024-11-15T11:20:00'
        }
    ],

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
    // Hồ sơ bệnh án & Kết quả khám (Medical Records)
    // ═══════════════════════════════════════════════════════════
    medicalRecords: [
        {
            id: 1,
            code: 'BA-2024-001',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            appointmentCode: 'LK-001',
            date: '2024-11-15',
            doctorId: 1,
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            specialty: 'Nội tổng quát',
            room: 'Phòng 204 - Tầng 2',
            symptoms: 'Thường xuyên mệt mỏi vào buổi chiều, thỉnh thoảng đau đầu vùng thái dương, huyết áp đo tại nhà dao động 130/85 mmHg.',
            vitalSigns: {
                bloodPressure: '128/84 mmHg',
                heartRate: '78 bpm',
                temperature: '36.8°C',
                respiratoryRate: '18 l/p',
                spO2: '98%',
                bmi: '20.6'
            },
            diagnosis: 'Tiền tăng huyết áp (I10) - Rối loạn chức năng tiền đình nhẹ do căng thẳng (H81.0)',
            clinicalNotes: 'Tim đều rõ, T1 T2 nghe bình thường, không có âm thổi bệnh lý. Phổi trong, không rale. Bụng mềm, gan lách không sờ chạm. Đã thực hiện đo điện tâm đồ ECG (nhịp xoang bình thường).',
            treatmentPlan: 'Điều chỉnh lối sống: giảm muối (<5g/ngày), tăng cường tập thể dục 30 phút mỗi ngày. Kê đơn thuốc ổn định huyết áp và tuần hoàn não trong 14 ngày. Tái khám sau 10 ngày hoặc khi có dấu hiệu huyết áp tăng >140/90 mmHg.',
            status: 'completed',
            hasPrescription: true,
            prescriptionId: 1
        },
        {
            id: 2,
            code: 'BA-2024-002',
            patientId: 1,
            patientName: 'Trần Thị Mai',
            appointmentCode: 'LK-000',
            date: '2024-08-20',
            doctorId: 2,
            doctorName: 'TS.BS Trần Thị Lan',
            specialty: 'Tim mạch',
            room: 'Phòng 102 - Tầng 1',
            symptoms: 'Khám kiểm tra sức khỏe tim mạch định kỳ 6 tháng.',
            vitalSigns: {
                bloodPressure: '120/80 mmHg',
                heartRate: '74 bpm',
                temperature: '37.0°C',
                respiratoryRate: '16 l/p',
                spO2: '99%',
                bmi: '20.5'
            },
            diagnosis: 'Theo dõi chỉ số tim mạch bình thường (Z01.8)',
            clinicalNotes: 'Siêu âm tim Doppler không phát hiện bất thường về cấu trúc buồng tim và van tim. Chức năng tâm thu thất trái EF 65%.',
            treatmentPlan: 'Duy trì chế độ dinh dưỡng lành mạnh, hạn chế mỡ động vật và đồ ngọt.',
            status: 'completed',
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
            code: 'DT-2024-001',
            recordId: 1,
            patientId: 1,
            patientName: 'Trần Thị Mai',
            date: '2024-11-15',
            doctorName: 'PGS.TS Nguyễn Văn Minh',
            diagnosis: 'Tiền tăng huyết áp - Rối loạn tiền đình nhẹ',
            status: 'active',
            daysOfSupply: 14,
            instructions: 'Uống thuốc đúng giờ mỗi ngày sau bữa ăn. Không tự ý ngưng hoặc tăng giảm liều khi chưa có chỉ định của bác sĩ.',
            medicines: [
                {
                    id: 5,
                    name: 'Amlodipine 5mg',
                    dosage: '5mg',
                    quantity: 14,
                    unit: 'Viên',
                    frequency: '1 viên / ngày (Buổi sáng sau ăn)',
                    timing: 'morning',
                    note: 'Theo dõi huyết áp định kỳ'
                },
                {
                    id: 1,
                    name: 'Paracetamol 500mg',
                    dosage: '500mg',
                    quantity: 10,
                    unit: 'Viên',
                    frequency: '1 viên khi đau đầu nhiều, cách nhau ít nhất 6 tiếng',
                    timing: 'as_needed',
                    note: 'Không dùng quá 4 viên/ngày'
                },
                {
                    id: 7,
                    name: 'Vitamin C 1000mg',
                    dosage: '1000mg',
                    quantity: 14,
                    unit: 'Viên',
                    frequency: '1 viên / ngày (Buổi sáng sau ăn)',
                    timing: 'morning',
                    note: 'Uống cùng nhiều nước'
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
    ]
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.MockData = MockData;
}

export const mockData = MockData;
export default mockData;
