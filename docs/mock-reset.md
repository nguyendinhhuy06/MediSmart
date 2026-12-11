# Hướng dẫn đặt lại (Reset) dữ liệu Mock của MediSmart

> **MOCK ONLY**: Toàn bộ dữ liệu giả lập khi chạy Frontend với `USE_MOCK = true` (trong `frontend/js/api.js`) được lưu tạm trong `localStorage` và `sessionStorage` dưới các key có tiền tố `medismart_mock_*`. Khi nối Backend thật, các store này sẽ bị xóa bỏ.

## Danh sách các key lưu trữ tạm (`medismart_mock_*`)

| Key | Vị trí | Nội dung |
|---|---|---|
| `medismart_mock_users` | `localStorage` | Danh sách tài khoản mẫu & băm mật khẩu SHA-256 + salt (`MOCK ONLY – backend thật dùng bcrypt/argon2`) |
| `medismart_mock_clinic_settings` | `localStorage` | Cấu hình phòng khám, hotline, giờ trực SOS, chính sách & lý do hủy lịch |
| `medismart_mock_doctors` | `localStorage` | Danh sách bác sĩ, ca làm theo tuần, khoảng ngày nghỉ phép |
| `medismart_mock_specialties` | `localStorage` | Danh sách chuyên khoa và trạng thái hoạt động |
| `medismart_mock_services` | `localStorage` | Bảng giá dịch vụ khám & lịch sử điều chỉnh giá |
| `medismart_mock_appointments` | `localStorage` | Lịch hẹn được đặt / đổi lịch / hủy trên cổng bệnh nhân |
| `medismart_mock_appointments_ver` | `localStorage` | Phiên bản seed lịch hẹn mock |
| `medismart_mock_taken_slots` | `localStorage` | Khung giờ giả lập xung đột đặt lịch |
| `medismart_mock_notifications` | `localStorage` | Thông báo chuông trên cổng bệnh nhân |
| `medismart_mock_queue` | `localStorage` | Hàng đợi khám bệnh trong ngày |
| `medismart_mock_audit_logs` | `localStorage` | Nhật ký thao tác quản trị (không chứa mật khẩu hoặc dữ liệu y tế) |
| `medismart_mock_audit_seed_ver` | `localStorage` | Phiên bản seed nhật ký thao tác & truy cập |
| `medismart_mock_invoices` | `localStorage` | Hóa đơn mẫu phục vụ thu phí & báo cáo doanh thu |
| `medismart_mock_invoices_ver` | `localStorage` | Phiên bản seed hóa đơn báo cáo |
| `medismart_mock_invoices_recep_ver` | `localStorage` | Phiên bản seed hóa đơn lễ tân / thu ngân |
| `medismart_mock_medicines` | `localStorage` | Danh mục thuốc & tồn kho Dược sĩ |
| `medismart_mock_medicines_ver` | `localStorage` | Phiên bản seed kho thuốc báo cáo |
| `medismart_mock_medicines_pharma_ver` | `localStorage` | Phiên bản seed danh mục thuốc chi tiết Dược sĩ |
| `medismart_mock_patients` | `localStorage` | Danh sách hồ sơ hành chính bệnh nhân, dị ứng, bệnh nền, liên kết tài khoản cổng bệnh nhân |
| `medismart_mock_medical_records` | `localStorage` | Hồ sơ khám bệnh nháp & đã xác nhận của bác sĩ (`MOCK ONLY`) |
| `medismart_mock_prescriptions` | `localStorage` | Đơn thuốc kê từ màn hình khám (`MOCK ONLY`) |
| `medismart_mock_batches` | `localStorage` | Lô thuốc và hạn dùng kho Dược (`MOCK ONLY`) |
| `medismart_mock_batches_ver` | `localStorage` | Phiên bản seed lô thuốc kho Dược |
| `medismart_mock_stock_tx` | `localStorage` | Giao dịch nhập/xuất thuốc theo tháng (`MOCK ONLY`) |
| `medismart_mock_stock_tx_ver` | `localStorage` | Phiên bản seed giao dịch nhập/xuất kho Dược |
| `medismart_mock_pharmacy_alerts` | `localStorage` | Trạng thái tiếp nhận, ghi chú và hoàn thành cảnh báo kho Dược (`MOCK ONLY`) |
| `medismart_mock_sos` | `localStorage` | Danh sách yêu cầu SOS khẩn cấp giả lập (`MOCK ONLY`) |
| `medismart_mock_sos_ver` | `localStorage` | Phiên bản seed yêu cầu SOS |
| `medismart_mock_patient_profile` | `sessionStorage` | Chỉnh sửa tạm thông tin cá nhân/dị ứng/bệnh nền trong phiên bệnh nhân (tự xóa khi đăng xuất) |

## Cách Reset dữ liệu về trạng thái ban đầu

### Cách 1: Chạy đoạn lệnh trong DevTools Console (`F12` -> Console)
```js
Object.keys(localStorage)
  .filter((k) => k.startsWith('medismart_mock_'))
  .forEach((k) => localStorage.removeItem(k));

Object.keys(sessionStorage)
  .filter((k) => k.startsWith('medismart_mock_'))
  .forEach((k) => sessionStorage.removeItem(k));

location.reload();
```

### Cách 2: Xóa thủ công trong trình duyệt
1. Mở DevTools (`F12`) → tab **Application** (Chrome/Edge) hoặc **Storage** (Firefox).
2. Chọn **Local Storage** và **Session Storage** tại `http://localhost:3000`.
3. Xóa các dòng bắt đầu bằng `medismart_mock_*` và tải lại trang (`F5` / `Ctrl+Shift+R`).

## Các tính năng cấu hình đang ở trạng thái "Sắp có" (settings.html)
- **Tab Thông tin cho AI (`clinic_knowledge`)**: Chưa triển khai CRUD trong phiên bản hiện tại, hiển thị trạng thái **Sắp có** (nguyên tắc: *AI chỉ trả lời từ dữ liệu được cấu hình tại đây*).
- **Tab Thông báo**: Chưa triển khai cấu hình mẫu tin nhắn mô phỏng, hiển thị trạng thái **Sắp có**.
