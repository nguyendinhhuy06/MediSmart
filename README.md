# MediSmart – Hệ thống Quản lý Phòng khám Tư nhân Tích hợp AI & SOS

MediSmart là hệ thống web quản lý phòng khám đa khoa tư nhân ngoại trú, kết nối Cổng Bệnh nhân công khai với các phân hệ vận hành nội bộ (Lễ tân / Thu ngân, Bác sĩ, Dược sĩ, Quản trị viên), tích hợp trợ lý AI (Google Gemini), chuyển tiếp chat lễ tân và kênh tiếp nhận cấp cứu SOS 115.

---

## 1. Công nghệ sử dụng

- **Frontend:** HTML, CSS, JavaScript thuần (ES Modules), phục vụ trực tiếp từ Express tại `frontend/`.
- **Backend:** Node.js (ES Modules), Express 5, `mysql2`, `bcryptjs`, `jsonwebtoken`, `@zxcvbn-ts/core`, `nodemailer`, `cors`, `morgan`.
- **Cơ sở dữ liệu:** MySQL 8.0.16+ (`InnoDB`, `utf8mb4_unicode_ci`, triggers bảo vệ sổ kho và nhật ký bất biến, múi giờ `Asia/Ho_Chi_Minh` `+07:00`).
- **Dịch vụ ngoài (tùy chọn):** Google Gemini API (`gemini-3.5-flash-lite`) cho Chatbot AI; SMTP Gmail (`nodemailer`) cho tính năng gửi OTP quên mật khẩu.

---

## 2. Cấu trúc thư mục

```text
MediSmart/
├── backend/              # API RESTful (Node.js + Express)
│   ├── src/
│   │   ├── config/       # Kết nối MySQL pool (+07:00), cấu hình mailer
│   │   ├── middlewares/  # Xác thực JWT, phân quyền RBAC, rate limit
│   │   ├── modules/      # Các phân hệ: auth, patients, appointments, medical-records,
│   │   │                 # pharmacy, billing, ai, sos, reports, clinic-settings, logs...
│   │   ├── shared/       # Helpers, transaction, validate dùng chung
│   │   ├── app.js        # Khai báo middleware, router API & serve static frontend/
│   │   └── server.js     # Điểm khởi chạy HTTP server (cổng 3000)
│   └── package.json
├── database/
│   ├── schema.sql        # Định nghĩa 51 bảng và dữ liệu khởi tạo tối thiểu (roles, settings)
│   ├── triggers.sql      # Trigger cập nhật tồn kho qua stock_transactions & khóa sửa/xóa log
│   ├── seed.sql          # Dữ liệu mẫu để demo và kiểm thử
│   └── migrations/       # Các bản migration bổ sung (BHYT, chat, must_change_password...)
├── frontend/             # Giao diện HTML/CSS/JS thuần (Trang chủ, Bệnh nhân, Nhân viên)
└── docs/                 # Tài liệu phân tích thiết kế, biểu đồ PlantUML
```

---

## 3. Yêu cầu môi trường

- **Node.js** >= 18 (khuyến nghị Node 20/22/24 LTS) và **npm**
- **MySQL Server** >= 8.0.16
- **Git**

---

## 4. Hướng dẫn Clone và Cài đặt

### Bước 1: Clone repository

```bash
git clone https://github.com/nguyendinhhuy06/MediSmart.git
cd MediSmart
```

### Bước 2: Khởi tạo cơ sở dữ liệu MySQL

Nạp các tệp SQL theo đúng thứ tự sau trên một database mới:

```bash
mysql -u root -p < database/schema.sql
mysql -u root -p medismart < database/triggers.sql
mysql -u root -p medismart < database/seed.sql
```

> **Lưu ý:** Nếu bạn đã chạy `schema.sql` bản cũ trước đây, hãy chạy bổ sung các file trong `database/migrations/` theo thứ tự ngày tạo (ví dụ `20261228_add_bhyt_simulation.sql`). Nếu nạp mới hoàn toàn từ `database/schema.sql` hiện tại thì schema đã bao gồm đầy đủ 51 bảng.

### Bước 3: Cài đặt thư viện Backend

```bash
cd backend
npm install
```

*(Nếu cần chạy kiểm thử E2E Playwright ở thư mục gốc, có thể chạy thêm `npm install` tại thư mục `MediSmart/`.)*

### Bước 4: Cấu hình biến môi trường (`backend/.env`)

Tạo file `backend/.env` với các biến sau:

```env
# Cổng chạy ứng dụng (mặc định 3000)
PORT=3000

# Kết nối MySQL (bắt buộc)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=medismart

# Khóa bí mật ký JWT (bắt buộc - nên dùng chuỗi ngẫu nhiên dài >= 32 ký tự)
JWT_SECRET=replace_with_a_long_random_secret_key

# Google Gemini API (tùy chọn - nếu bỏ trống, chatbot dùng chế độ trả lời fallback)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite

# SMTP Gmail cho chức năng Quên mật khẩu OTP (tùy chọn)
MAIL_USER=
MAIL_APP_PASSWORD=
```

> Các biến **bắt buộc** để server khởi động được là: `JWT_SECRET`, `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.

---

## 5. Chạy dự án

Tại thư mục `backend/`:

```bash
# Chạy chế độ phát triển (tự restart khi sửa file)
npm run dev

# Hoặc chạy chế độ thông thường
npm start
```

Khi khởi động thành công, terminal sẽ hiển thị:
```text
MySQL connected successfully!
Server running at http://localhost:3000
```

Mở trình duyệt truy cập:
- **Trang chủ & Đặt lịch / Chat AI / SOS 115:** `http://localhost:3000`
- **Trang đăng nhập hệ thống:** `http://localhost:3000/pages/auth/login.html`
- **Màn hình hàng chờ công khai:** `http://localhost:3000/pages/public/queue-display.html`
- **Kiểm tra API health:** `http://localhost:3000/api/health`

---

## 6. Tài khoản mẫu (chỉ dùng cho dữ liệu chạy thử)

Mật khẩu mặc định của 5 tài khoản demo trong `database/seed.sql` là: **`123456`** *(chỉ dùng cho dữ liệu chạy thử trên môi trường phát triển, không dùng cho môi trường thật)*.

| Vai trò | Username | Mật khẩu | Ghi chú |
|---|---|---|---|
| Quản trị viên (Admin) | `admin` | `123456` | Quản trị danh mục, cấu hình, BHYT, báo cáo, nhật ký |
| Bác sĩ (Doctor) | `bs.minh` | `123456` | Khám bệnh, ICD-10, kê đơn thuốc (ngoài ra có `bs.hoa`, `bs.nam`) |
| Lễ tân / Thu ngân (Receptionist) | `letan01` | `123456` | Tiếp nhận, hàng chờ, xác nhận BHYT, hóa đơn, trực chat & SOS |
| Bệnh nhân (Patient) | `benhnhan01` | `123456` | Cổng bệnh nhân, đặt lịch, hồ sơ, thẻ BHYT (ngoài ra có `benhnhan02`) |
| Dược sĩ (Pharmacist) | `duocsi01` | `123456` | Danh mục thuốc, nhập lô, sổ kho, cấp phát FEFO |
| Bác sĩ | `bs.mai` | `123456` | Võ Thanh Mai | Da liễu |
| Bác sĩ | `bs.phuoc` | `123456` | Đặng Hữu Phước | Tim mạch |
| Bác sĩ | `bs.linh` | `123456` | Bùi Khánh Linh | Sản phụ khoa |