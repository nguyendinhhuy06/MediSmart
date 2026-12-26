# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Người trẻ dùng điện thoại:** Đặt lịch khám nhanh, theo dõi số thứ tự hàng chờ trực tuyến, xem hồ sơ khám và hóa đơn trên màn hình nhỏ (360px+).
- **Người trưởng thành:** Đặt lịch theo chuyên khoa/bác sĩ, quản lý lịch hẹn và hồ sơ sức khỏe cho bản thân/gia đình.
- **Người lớn tuổi ít rành công nghệ:** Cần chữ to dễ đọc (ưu tiên 18px ở trang bệnh nhân, tối thiểu 16px), vùng bấm rõ ràng (>= 44x44px), nhãn chữ rõ ràng bên cạnh icon, thông báo lỗi tiếng Việt dễ hiểu chỉ rõ cách sửa, và thao tác đơn giản không gây rối.
- **Nhân viên phòng khám (phân hệ vận hành):** Quản trị viên (`admin`), Lễ tân / Thu ngân (`receptionist`), Bác sĩ (`doctor`), Dược sĩ (`pharmacist`) sử dụng các cổng chuyên biệt theo vai trò.

## Product Purpose
MediSmart là hệ thống quản lý phòng khám đa khoa trực tuyến kết nối Cổng Bệnh nhân (Patient Portal + Trang chủ công khai) với các phân hệ nội bộ (Lễ tân/Thu ngân, Bác sĩ, Dược sĩ, Quản trị). Thành công của sản phẩm là giúp mọi nhóm tuổi — đặc biệt người lớn tuổi và người dùng di động — đặt lịch, theo dõi hàng chờ, tra cứu hồ sơ khám và tiếp cận hỗ trợ khẩn cấp (115 / hotline phòng khám) dễ dàng, chính xác và an toàn.

## Positioning
Nền tảng y tế số đồng bộ toàn trình từ đặt lịch trực tuyến → check-in cấp số thứ tự → màn hình hàng chờ công khai → khám bệnh & kê đơn kiểm tra dị ứng → cấp phát thuốc FEFO → thanh toán hóa đơn → tra cứu hồ sơ khám bệnh nhân, vận hành nhất quán trên cùng nguồn dữ liệu và hệ thống phân quyền theo vai trò.

## Operating Context
- Sử dụng trên điện thoại (từ 360px), máy tính bảng (768px) và máy tính để bàn (1280px+), kể cả khi phóng to trình duyệt 200%.
- Bối cảnh phòng khám có tình huống khẩn cấp: thanh SOS (`tel:115` và hotline phòng khám theo giờ trực `Asia/Ho_Chi_Minh`) luôn hiển thị rõ ràng, không phụ thuộc JS/API cho nút 115.
- Người dùng bệnh nhân tra cứu thông tin nhạy cảm (dị ứng, bệnh nền, đơn thuốc, kết quả khám), yêu cầu hiển thị trạng thái bằng cả chữ/biểu tượng thay vì chỉ dựa vào màu sắc.

## Capabilities and Constraints
- **Frontend hiện tại:** HTML/CSS/JS thuần (ES Modules), hệ thống token CSS tập trung tại `frontend/css/variables.css`, tích hợp Mock API (`frontend/js/api.js`) và Backend Node.js/Express + MySQL (`backend/src/`).
- **Ràng buộc bắt buộc:** Không xây lại từ đầu; không thay đổi API, backend, nghiệp vụ, dữ liệu hoặc cơ chế authentication/authorization; không xóa chức năng; giữ nguyên các phần đang hoạt động tốt.
- **Tiêu chuẩn tiếp cận & chất lượng giao diện:**
  - Chữ nội dung tối thiểu `16px`, ưu tiên `18px` ở trang bệnh nhân.
  - Nút và vùng bấm tối thiểu `44x44px`.
  - Tương phản đạt chuẩn WCAG 2.2 AA (`>= 4.5:1` cho chữ thường/placeholder, `>= 3:1` cho chữ lớn/icon chức năng).
  - Hoạt động tốt ở chiều rộng `360px` và khi zoom `200%` (không tràn ngang, không che khuất form/modal/drawer).
  - Không chỉ dùng màu để báo trạng thái; icon quan trọng phải có nhãn chữ đi kèm.
  - Thông báo lỗi bằng tiếng Việt dễ hiểu, nói rõ nguyên nhân và cách khắc phục.

## Brand Commitments
- **Tên thương hiệu:** MediSmart.
- **Phong cách:** Modern Healthcare — thân thiện, đáng tin cậy, rõ ràng, dễ tiếp cận cho mọi lứa tuổi.
- **Ngôn ngữ:** Tiếng Việt chuẩn mực, nhất quán (`vi-VN`, múi giờ `Asia/Ho_Chi_Minh`).

## Evidence on Hand
- Bộ trang Patient Portal: `frontend/pages/patient/{dashboard,booking,appointments,records,profile}.html`.
- Trang chủ & đặt lịch nhanh: `frontend/index.html`, `frontend/js/pages/home.js`.
- Bộ trang nhân viên & công khai: `frontend/pages/{admin,reception,doctor,pharmacy,public,auth}/*.html`.
- Bộ kiểm thử E2E Playwright (`tests/e2e/*.spec.js`) và Node tests (`tests/*.test.mjs`).

## Product Principles
1. **Rõ ràng cho mọi lứa tuổi:** Ưu tiên khả năng đọc (`16px–18px`), vùng chạm lớn (`>= 44x44px`), nhãn chữ minh bạch và phân cấp thông tin mạch lạc.
2. **An toàn y khoa & tin cậy:** Cảnh báo dị ứng, trạng thái lịch/đơn thuốc và nút khẩn cấp 115 luôn nổi bật, đa kênh (chữ + icon + màu), không mập mờ.
3. **Bền vững & không phá vỡ:** Cải tiến giao diện/UX theo từng đợt trên nền mã hiện có, bảo toàn toàn bộ API, dữ liệu và luồng nghiệp vụ đã kiểm chứng.

## Accessibility & Inclusion
- Tuân thủ WCAG 2.2 Level AA.
- Hỗ trợ bàn phím đầy đủ (`focus-visible`, thứ tự Tab hợp lý, `Escape` đóng lớp phủ), hỗ trợ `prefers-reduced-motion`, tương thích màn hình 360px và zoom 200%.
