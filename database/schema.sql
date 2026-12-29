-- =====================================================================
-- MediSmart - Hệ thống quản lý phòng khám tư nhân tích hợp AI và SOS
-- Schema MySQL 8.0.16+ (cần CHECK constraint và generated column)
-- Charset utf8mb4, engine InnoDB. Thời gian lưu dạng DATETIME thống nhất theo
-- múi giờ Việt Nam Asia/Ho_Chi_Minh (+07:00); pool kết nối tự SET time_zone = '+07:00'.
-- Ghi chú ưu tiên: [M] bắt buộc, [S] nên có, [C] để sau.
-- Phiên bản 1.1: đã chỉnh theo rà soát (bỏ tham chiếu đa hình, thêm đơn vị
-- thuốc, hoạt chất, phiếu cấp phát, nhật ký trạng thái, đồng ý dùng AI).
-- Chạy thêm triggers.sql sau file này để khóa sổ kho và lịch sử không bị sửa.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS medismart
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE medismart;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- =====================================================================
-- 1. TÀI KHOẢN VÀ PHÂN QUYỀN
-- =====================================================================

CREATE TABLE roles (
  id          TINYINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code        VARCHAR(30)  NOT NULL UNIQUE,   -- admin, receptionist, doctor, pharmacist, patient
  name        VARCHAR(80)  NOT NULL,
  description VARCHAR(255) NULL
) ENGINE=InnoDB;

CREATE TABLE users (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  role_id        TINYINT UNSIGNED NOT NULL,
  username       VARCHAR(50)  NOT NULL,           -- có thể dùng số điện thoại hoặc email
  email          VARCHAR(120) NULL,
  phone          VARCHAR(20)  NULL,
  password_hash  VARCHAR(255) NOT NULL,          -- bcrypt, không lưu mật khẩu thô
  full_name      VARCHAR(120) NOT NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0, -- bắt buộc đổi mật khẩu ở lần đăng nhập đầu
  failed_logins  SMALLINT UNSIGNED NOT NULL DEFAULT 0,   -- [S] khóa tạm khi sai nhiều lần
  locked_until   DATETIME NULL,                           -- [S]
  last_login_at  DATETIME NULL,
  chat_last_seen_at DATETIME NULL,                -- heartbeat xác định lễ tân đang online trực chat
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at     DATETIME NULL,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
  INDEX idx_users_phone (phone),
  INDEX idx_users_role (role_id),
  INDEX idx_users_chat_seen (chat_last_seen_at)
) ENGINE=InnoDB;

CREATE TABLE login_logs (
  id                 BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id            BIGINT UNSIGNED NULL,          -- NULL nếu tên đăng nhập không tồn tại
  username_attempted VARCHAR(120) NOT NULL,
  status             ENUM('success','failed','locked') NOT NULL,
  ip_address         VARCHAR(45)  NULL,
  user_agent         VARCHAR(255) NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_login_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_login_user (user_id, created_at),
  INDEX idx_login_status (status, created_at)
) ENGINE=InnoDB;

-- =====================================================================
-- 2. BỆNH NHÂN
-- =====================================================================

CREATE TABLE patients (
  id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_code VARCHAR(20)  NOT NULL,             -- ví dụ BN000123, do Backend sinh
  user_id      BIGINT UNSIGNED NULL,              -- NULL nếu lễ tân tạo hộ, chưa có tài khoản
  full_name    VARCHAR(120) NOT NULL,
  date_of_birth DATE        NULL,                 -- NULL khi khách vãng lai đặt nhanh, lễ tân bổ sung khi check-in
  gender       ENUM('male','female','other') NULL,
  phone        VARCHAR(20)  NULL,
  address      VARCHAR(255) NULL,
  emergency_contact_name  VARCHAR(120) NULL,
  emergency_contact_phone VARCHAR(20)  NULL,
  note         VARCHAR(500) NULL,
  created_by   BIGINT UNSIGNED NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME NULL,
  UNIQUE KEY uq_patients_code (patient_code),
  UNIQUE KEY uq_patients_user (user_id),
  CONSTRAINT fk_patients_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_patients_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_patients_phone (phone),
  INDEX idx_patients_name_dob (full_name, date_of_birth)   -- phục vụ kiểm tra trùng hồ sơ
) ENGINE=InnoDB;

CREATE TABLE patient_allergies (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id  BIGINT UNSIGNED NOT NULL,
  allergen    VARCHAR(120) NOT NULL,              -- mô tả tự do (thực phẩm, thuốc, chất khác)
  active_ingredient_id BIGINT UNSIGNED NULL,      -- nếu là hoạt chất thuốc: dùng để cảnh báo chính xác khi kê đơn
  reaction    VARCHAR(255) NULL,
  severity    ENUM('mild','moderate','severe') NULL,
  created_by  BIGINT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL,
  CONSTRAINT fk_allergy_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_allergy_ingredient FOREIGN KEY (active_ingredient_id) REFERENCES active_ingredients(id),
  CONSTRAINT fk_allergy_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_allergy_patient (patient_id)
) ENGINE=InnoDB;

CREATE TABLE patient_conditions (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id  BIGINT UNSIGNED NOT NULL,
  condition_name VARCHAR(160) NOT NULL,           -- bệnh nền / tiền sử
  note        VARCHAR(255) NULL,
  created_by  BIGINT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL,
  CONSTRAINT fk_cond_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_cond_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_cond_patient (patient_id)
) ENGINE=InnoDB;

CREATE TABLE patient_insurance_cards (
  id                     BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id             BIGINT UNSIGNED NOT NULL,
  card_number            VARCHAR(20) NOT NULL,
  benefit_code           TINYINT UNSIGNED NOT NULL,          -- ký hiệu mức hưởng 1..5
  valid_from             DATE NOT NULL,
  valid_to               DATE NOT NULL,
  initial_facility_code  VARCHAR(20) NULL,
  initial_facility_name  VARCHAR(200) NOT NULL,
  verification_status    ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  verified_by            BIGINT UNSIGNED NULL,
  verified_at            DATETIME NULL,
  verification_note      VARCHAR(255) NULL,
  created_by             BIGINT UNSIGNED NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at             DATETIME NULL,
  CONSTRAINT fk_ins_card_patient  FOREIGN KEY (patient_id)  REFERENCES patients(id),
  CONSTRAINT fk_ins_card_verifier FOREIGN KEY (verified_by) REFERENCES users(id),
  CONSTRAINT fk_ins_card_creator  FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT chk_ins_card_benefit CHECK (benefit_code BETWEEN 1 AND 5),
  CONSTRAINT chk_ins_card_dates   CHECK (valid_to >= valid_from),
  INDEX idx_ins_card_patient (patient_id, verification_status, valid_to),
  INDEX idx_ins_card_number  (card_number)
) ENGINE=InnoDB;

-- [S] Một tài khoản đặt lịch cho người thân (cần quan hệ ủy quyền rõ ràng)
CREATE TABLE patient_relations (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  account_user_id BIGINT UNSIGNED NOT NULL,       -- tài khoản chủ
  patient_id    BIGINT UNSIGNED NOT NULL,         -- hồ sơ người thân
  relationship  VARCHAR(40) NOT NULL,             -- con, cha, mẹ, vợ/chồng...
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rel_user    FOREIGN KEY (account_user_id) REFERENCES users(id),
  CONSTRAINT fk_rel_patient FOREIGN KEY (patient_id)      REFERENCES patients(id),
  UNIQUE KEY uq_relation (account_user_id, patient_id)
) ENGINE=InnoDB;

-- =====================================================================
-- 3. BÁC SĨ, CHUYÊN KHOA, LỊCH LÀM VIỆC
-- =====================================================================

CREATE TABLE specialties (
  id          SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  is_active   TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE doctors (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id        BIGINT UNSIGNED NOT NULL UNIQUE,
  specialty_id   SMALLINT UNSIGNED NOT NULL,
  license_no     VARCHAR(40) NULL,
  title          VARCHAR(60) NULL,                -- BS., ThS.BS., TS.BS....
  bio            VARCHAR(500) NULL,
  default_slot_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 20,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at     DATETIME NULL,
  CONSTRAINT fk_doctor_user      FOREIGN KEY (user_id)      REFERENCES users(id),
  CONSTRAINT fk_doctor_specialty FOREIGN KEY (specialty_id) REFERENCES specialties(id),
  INDEX idx_doctor_specialty (specialty_id)
) ENGINE=InnoDB;

-- Ca làm việc lặp theo thứ trong tuần
CREATE TABLE doctor_schedules (
  id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id    BIGINT UNSIGNED NOT NULL,
  weekday      TINYINT UNSIGNED NOT NULL,         -- 1 = Thứ hai ... 7 = Chủ nhật
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  slot_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 20,
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_sched_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id),
  CONSTRAINT chk_sched_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_sched_time    CHECK (end_time > start_time),
  INDEX idx_sched_doctor_day (doctor_id, weekday)
) ENGINE=InnoDB;

-- Ngày nghỉ và ngoại lệ lịch làm việc (nghỉ cả ngày hoặc một khoảng giờ)
CREATE TABLE doctor_schedule_exceptions (
  id         BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id  BIGINT UNSIGNED NOT NULL,
  exception_date DATE NOT NULL,
  start_time TIME NULL,                           -- NULL cả hai = nghỉ cả ngày
  end_time   TIME NULL,
  reason     VARCHAR(255) NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_exc_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(id),
  CONSTRAINT fk_exc_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT chk_exc_time CHECK ((start_time IS NULL AND end_time IS NULL)
                              OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)),
  INDEX idx_exc_doctor_date (doctor_id, exception_date)
) ENGINE=InnoDB;

-- =====================================================================
-- 4. LỊCH HẸN VÀ HÀNG CHỜ
-- =====================================================================

CREATE TABLE appointments (
  id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  appointment_code VARCHAR(20) NOT NULL UNIQUE,
  patient_id   BIGINT UNSIGNED NOT NULL,
  doctor_id    BIGINT UNSIGNED NOT NULL,
  start_time   DATETIME NOT NULL,
  end_time     DATETIME NOT NULL,
  status       ENUM('pending','confirmed','checked_in','in_progress',
                    'completed','cancelled','no_show') NOT NULL DEFAULT 'pending',
  source       ENUM('online','receptionist','walk_in') NOT NULL DEFAULT 'online',
  reason       VARCHAR(255) NULL,
  cancel_reason VARCHAR(255) NULL,
  created_by   BIGINT UNSIGNED NULL,              -- NULL nếu khách vãng lai đặt trực tuyến không đăng nhập
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  -- Chống trùng lịch ở tầng DB: chỉ lịch còn hiệu lực mới giữ khóa.
  -- Lịch hủy/vắng mặt cho slot_lock = NULL nên không vướng ràng buộc duy nhất
  -- (MySQL cho phép nhiều giá trị NULL trong UNIQUE index).
  slot_lock DATETIME GENERATED ALWAYS AS
    (IF(status IN ('cancelled','no_show'), NULL, start_time)) STORED,

  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_appt_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(id),
  CONSTRAINT fk_appt_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT chk_appt_time CHECK (end_time > start_time),
  UNIQUE KEY uq_doctor_active_slot (doctor_id, slot_lock),
  INDEX idx_appt_patient (patient_id, start_time),
  INDEX idx_appt_doctor_day (doctor_id, start_time),
  INDEX idx_appt_status (status, start_time)
) ENGINE=InnoDB;

-- Lịch sử trạng thái và đổi lịch: ai xác nhận, đổi giờ, hủy, đánh dấu vắng mặt
CREATE TABLE appointment_status_logs (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  appointment_id BIGINT UNSIGNED NOT NULL,
  changed_by     BIGINT UNSIGNED NULL,            -- NULL nếu hệ thống ghi nhận từ khách vãng lai đặt trực tuyến
  old_status     ENUM('pending','confirmed','checked_in','in_progress','completed','cancelled','no_show') NULL,
  new_status     ENUM('pending','confirmed','checked_in','in_progress','completed','cancelled','no_show') NOT NULL,
  old_start_time DATETIME NULL,                   -- chỉ điền khi đổi lịch
  new_start_time DATETIME NULL,
  old_doctor_id  BIGINT UNSIGNED NULL,
  new_doctor_id  BIGINT UNSIGNED NULL,
  reason         VARCHAR(255) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_aslog_appt FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  CONSTRAINT fk_aslog_user FOREIGN KEY (changed_by)     REFERENCES users(id),
  INDEX idx_aslog_appt (appointment_id, created_at)
) ENGINE=InnoDB;

-- [S] Danh sách chờ khi khung giờ đã kín
CREATE TABLE waitlist_entries (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id  BIGINT UNSIGNED NOT NULL,
  doctor_id   BIGINT UNSIGNED NOT NULL,
  desired_date DATE NOT NULL,
  status      ENUM('waiting','offered','booked','expired') NOT NULL DEFAULT 'waiting',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wait_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_wait_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(id),
  INDEX idx_wait_doctor_date (doctor_id, desired_date, status)
) ENGINE=InnoDB;

CREATE TABLE queue_tickets (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id      BIGINT UNSIGNED NOT NULL,
  patient_id     BIGINT UNSIGNED NOT NULL,
  appointment_id BIGINT UNSIGNED NULL UNIQUE,     -- NULL nếu khách walk-in
  queue_date     DATE NOT NULL,
  ticket_number  SMALLINT UNSIGNED NOT NULL,
  status         ENUM('waiting','called','in_progress','done','skipped','cancelled')
                 NOT NULL DEFAULT 'waiting',
  priority       TINYINT UNSIGNED NOT NULL DEFAULT 0,   -- [S] quy tắc ưu tiên do phòng khám duyệt
  checked_in_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  called_at      DATETIME NULL,
  finished_at    DATETIME NULL,
  created_by     BIGINT UNSIGNED NULL,
  CONSTRAINT fk_queue_doctor  FOREIGN KEY (doctor_id)      REFERENCES doctors(id),
  CONSTRAINT fk_queue_patient FOREIGN KEY (patient_id)     REFERENCES patients(id),
  CONSTRAINT fk_queue_appt    FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  CONSTRAINT fk_queue_creator FOREIGN KEY (created_by)     REFERENCES users(id),
  UNIQUE KEY uq_queue_number (doctor_id, queue_date, ticket_number),
  INDEX idx_queue_board (doctor_id, queue_date, status)   -- màn hình hàng chờ
) ENGINE=InnoDB;

CREATE TABLE queue_status_logs (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  ticket_id   BIGINT UNSIGNED NOT NULL,
  changed_by  BIGINT UNSIGNED NULL,
  old_status  ENUM('waiting','called','in_progress','done','skipped','cancelled') NULL,
  new_status  ENUM('waiting','called','in_progress','done','skipped','cancelled') NOT NULL,
  old_number  SMALLINT UNSIGNED NULL,             -- khi lễ tân điều chỉnh thứ tự
  new_number  SMALLINT UNSIGNED NULL,
  reason      VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_qlog_ticket FOREIGN KEY (ticket_id)  REFERENCES queue_tickets(id),
  CONSTRAINT fk_qlog_user   FOREIGN KEY (changed_by) REFERENCES users(id),
  INDEX idx_qlog_ticket (ticket_id, created_at)
) ENGINE=InnoDB;

-- =====================================================================
-- 5. KHÁM BỆNH
-- =====================================================================

CREATE TABLE icd10_codes (
  code        VARCHAR(10)  PRIMARY KEY,
  name        VARCHAR(255) NOT NULL,             -- danh mục ICD-10 rút gọn cho đồ án
  INDEX idx_icd_name (name)
) ENGINE=InnoDB;

CREATE TABLE medical_records (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id     BIGINT UNSIGNED NOT NULL,
  doctor_id      BIGINT UNSIGNED NOT NULL,
  appointment_id BIGINT UNSIGNED NULL UNIQUE,
  visit_date     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  chief_complaint VARCHAR(500) NULL,             -- lý do khám
  symptoms       TEXT NULL,
  vitals_json    JSON NULL,                      -- mạch, huyết áp, nhiệt độ, cân nặng...
  conclusion     TEXT NULL,
  plan           TEXT NULL,                      -- hướng xử trí, dặn dò
  follow_up_date DATE NULL,                      -- [S] hẹn tái khám
  status         ENUM('draft','confirmed') NOT NULL DEFAULT 'draft',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at     DATETIME NULL,
  CONSTRAINT fk_rec_patient FOREIGN KEY (patient_id)     REFERENCES patients(id),
  CONSTRAINT fk_rec_doctor  FOREIGN KEY (doctor_id)      REFERENCES doctors(id),
  CONSTRAINT fk_rec_appt    FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  INDEX idx_rec_patient (patient_id, visit_date),
  INDEX idx_rec_doctor  (doctor_id, visit_date)
) ENGINE=InnoDB;

CREATE TABLE record_diagnoses (
  id         BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  record_id  BIGINT UNSIGNED NOT NULL,
  icd10_code VARCHAR(10) NOT NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  note       VARCHAR(255) NULL,
  CONSTRAINT fk_diag_record FOREIGN KEY (record_id)  REFERENCES medical_records(id),
  CONSTRAINT fk_diag_icd    FOREIGN KEY (icd10_code) REFERENCES icd10_codes(code),
  UNIQUE KEY uq_record_icd (record_id, icd10_code)
) ENGINE=InnoDB;

-- Lịch sử chỉnh sửa hồ sơ đã xác nhận: bổ sung có dấu vết, không xóa
CREATE TABLE record_revisions (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  record_id   BIGINT UNSIGNED NOT NULL,
  changed_by  BIGINT UNSIGNED NOT NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  before_json JSON NULL,
  after_json  JSON NULL,
  reason      VARCHAR(255) NULL,
  CONSTRAINT fk_rev_record FOREIGN KEY (record_id)  REFERENCES medical_records(id),
  CONSTRAINT fk_rev_user   FOREIGN KEY (changed_by) REFERENCES users(id),
  INDEX idx_rev_record (record_id, changed_at)
) ENGINE=InnoDB;

-- [S] Cận lâm sàng
CREATE TABLE lab_orders (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  record_id   BIGINT UNSIGNED NOT NULL,
  service_id  BIGINT UNSIGNED NOT NULL,           -- xét nghiệm/siêu âm lấy từ bảng dịch vụ
  status      ENUM('ordered','done','cancelled') NOT NULL DEFAULT 'ordered',
  result_text TEXT NULL,
  result_file VARCHAR(255) NULL,                  -- đường dẫn tệp đính kèm
  ordered_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resulted_at DATETIME NULL,
  CONSTRAINT fk_lab_record  FOREIGN KEY (record_id)  REFERENCES medical_records(id),
  CONSTRAINT fk_lab_service FOREIGN KEY (service_id) REFERENCES services(id),
  INDEX idx_lab_record (record_id)
) ENGINE=InnoDB;

-- =====================================================================
-- 6. DỊCH VỤ, THUỐC, GIÁ, KHO
--    Giá chỉ lưu MỘT nơi (services.price, medicines.sale_price).
--    Bác sĩ, dược sĩ, thu ngân, bệnh nhân đều đọc từ đây nên luôn đồng bộ.
--    Mọi thay đổi giá ghi vào medicine_price_history / service_price_history.
-- =====================================================================

CREATE TABLE services (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code        VARCHAR(30)  NOT NULL UNIQUE,
  name        VARCHAR(160) NOT NULL,
  category    ENUM('consultation','lab','procedure','other') NOT NULL DEFAULT 'consultation',
  price       DECIMAL(12,2) NOT NULL DEFAULT 0,
  bhyt_covered  TINYINT(1)    NOT NULL DEFAULT 0,
  bhyt_price    DECIMAL(12,2) NULL,
  bhyt_pay_rate DECIMAL(5,2)  NOT NULL DEFAULT 100.00,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at  DATETIME NULL,
  CONSTRAINT chk_service_price CHECK (price >= 0),
  CONSTRAINT chk_service_bhyt_price CHECK (bhyt_price IS NULL OR (bhyt_price >= 0 AND bhyt_price <= price)),
  CONSTRAINT chk_service_bhyt_rate  CHECK (bhyt_pay_rate > 0 AND bhyt_pay_rate <= 100)
) ENGINE=InnoDB;

CREATE TABLE suppliers (
  id        BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name      VARCHAR(160) NOT NULL,
  phone     VARCHAR(20) NULL,
  address   VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE medicines (
  id                BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code              VARCHAR(30)  NOT NULL UNIQUE,
  name              VARCHAR(160) NOT NULL,
  strength          VARCHAR(60)  NULL,            -- hàm lượng, ví dụ 500mg
  dosage_form       VARCHAR(60)  NULL,            -- viên, chai, ống...
  sale_price        DECIMAL(12,2) NOT NULL DEFAULT 0,   -- giá bán trên MỘT ĐƠN VỊ CƠ SỞ (xem medicine_units)
  bhyt_covered      TINYINT(1)    NOT NULL DEFAULT 0,
  bhyt_price        DECIMAL(12,2) NULL,
  bhyt_pay_rate     DECIMAL(5,2)  NOT NULL DEFAULT 100.00,
  min_stock         INT UNSIGNED NOT NULL DEFAULT 0,    -- [S] ngưỡng cảnh báo tồn thấp
  requires_prescription TINYINT(1) NOT NULL DEFAULT 1,
  is_active         TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at        DATETIME NULL,
  CONSTRAINT chk_med_price CHECK (sale_price >= 0),
  CONSTRAINT chk_med_bhyt_price CHECK (bhyt_price IS NULL OR (bhyt_price >= 0 AND bhyt_price <= sale_price)),
  CONSTRAINT chk_med_bhyt_rate  CHECK (bhyt_pay_rate > 0 AND bhyt_pay_rate <= 100),
  INDEX idx_med_name (name)
) ENGINE=InnoDB;

-- Đơn vị tính và quy đổi. Tồn kho và giá luôn tính theo đơn vị cơ sở.
-- Ví dụ: viên (cơ sở, hệ số 1), vỉ (10), hộp (100).
CREATE TABLE medicine_units (
  id                BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  medicine_id       BIGINT UNSIGNED NOT NULL,
  unit_name         VARCHAR(30) NOT NULL,
  conversion_factor INT UNSIGNED NOT NULL DEFAULT 1,   -- 1 đơn vị này = bao nhiêu đơn vị cơ sở
  is_base_unit      TINYINT(1) NOT NULL DEFAULT 0,
  -- đảm bảo mỗi thuốc có tối đa một đơn vị cơ sở
  base_lock BIGINT UNSIGNED GENERATED ALWAYS AS (IF(is_base_unit = 1, medicine_id, NULL)) STORED,
  CONSTRAINT fk_unit_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT chk_unit_factor CHECK (conversion_factor >= 1 AND (is_base_unit = 0 OR conversion_factor = 1)),
  UNIQUE KEY uq_medicine_unit (medicine_id, unit_name),
  UNIQUE KEY uq_one_base_unit (base_lock)
) ENGINE=InnoDB;

-- Hoạt chất: một thuốc có nhiều hoạt chất, một hoạt chất nằm trong nhiều thuốc
CREATE TABLE active_ingredients (
  id    BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name  VARCHAR(160) NOT NULL UNIQUE              -- tên chuẩn hóa, dùng để đối chiếu dị ứng và trùng hoạt chất
) ENGINE=InnoDB;

CREATE TABLE medicine_ingredients (
  medicine_id   BIGINT UNSIGNED NOT NULL,
  ingredient_id BIGINT UNSIGNED NOT NULL,
  strength      DECIMAL(10,3) NULL,               -- hàm lượng
  strength_unit VARCHAR(20)   NULL,               -- mg, ml, %...
  PRIMARY KEY (medicine_id, ingredient_id),
  CONSTRAINT fk_mi_medicine   FOREIGN KEY (medicine_id)   REFERENCES medicines(id),
  CONSTRAINT fk_mi_ingredient FOREIGN KEY (ingredient_id) REFERENCES active_ingredients(id),
  INDEX idx_mi_ingredient (ingredient_id)
) ENGINE=InnoDB;

-- Lịch sử giá: mỗi loại một bảng để có khóa ngoại thật. Chỉ thêm, không sửa/xóa (xem triggers.sql).
CREATE TABLE medicine_price_history (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  medicine_id BIGINT UNSIGNED NOT NULL,
  old_price   DECIMAL(12,2) NULL,
  new_price   DECIMAL(12,2) NOT NULL,
  changed_by  BIGINT UNSIGNED NOT NULL,
  reason      VARCHAR(255) NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mph_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT fk_mph_user     FOREIGN KEY (changed_by)  REFERENCES users(id),
  INDEX idx_mph_medicine (medicine_id, changed_at)
) ENGINE=InnoDB;

CREATE TABLE service_price_history (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  service_id  BIGINT UNSIGNED NOT NULL,
  old_price   DECIMAL(12,2) NULL,
  new_price   DECIMAL(12,2) NOT NULL,
  changed_by  BIGINT UNSIGNED NOT NULL,
  reason      VARCHAR(255) NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sph_service FOREIGN KEY (service_id) REFERENCES services(id),
  CONSTRAINT fk_sph_user    FOREIGN KEY (changed_by) REFERENCES users(id),
  INDEX idx_sph_service (service_id, changed_at)
) ENGINE=InnoDB;

CREATE TABLE medicine_batches (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  medicine_id   BIGINT UNSIGNED NOT NULL,
  supplier_id   BIGINT UNSIGNED NULL,
  batch_no      VARCHAR(60) NOT NULL,
  expiry_date   DATE NOT NULL,
  qty_received  INT UNSIGNED NOT NULL,            -- theo đơn vị cơ sở
  qty_remaining INT NOT NULL DEFAULT 0,           -- số tồn hiện tại; CHỈ thay đổi qua stock_transactions (trigger)
  import_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  received_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by    BIGINT UNSIGNED NULL,
  CONSTRAINT fk_batch_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT fk_batch_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_batch_creator  FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT chk_batch_remaining CHECK (qty_remaining >= 0),
  UNIQUE KEY uq_batch (medicine_id, batch_no),
  INDEX idx_batch_fefo (medicine_id, expiry_date)  -- chọn lô hết hạn sớm nhất còn hàng
) ENGINE=InnoDB;

-- Sổ kho: nguồn sự thật duy nhất của biến động tồn. Thêm một dòng vào đây thì trigger
-- tự cập nhật medicine_batches.qty_remaining trong cùng transaction (xem triggers.sql).
-- Nhập lô: tạo lô với qty_remaining = 0, rồi ghi một dòng 'import' với qty_delta = qty_received.
CREATE TABLE stock_transactions (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  batch_id    BIGINT UNSIGNED NOT NULL,
  txn_type    ENUM('import','dispense','adjust','dispose') NOT NULL,
  qty_delta   INT NOT NULL,                       -- theo đơn vị cơ sở; dương khi nhập, âm khi xuất
  dispensing_item_id BIGINT UNSIGNED NULL,        -- có khi txn_type = 'dispense' (khóa ngoại thật)
  reason      VARCHAR(255) NULL,                  -- bắt buộc khi adjust/dispose (kiểm tra ở Backend)
  created_by  BIGINT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_stock_batch FOREIGN KEY (batch_id)   REFERENCES medicine_batches(id),
  CONSTRAINT fk_stock_user  FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_stock_dispitem FOREIGN KEY (dispensing_item_id) REFERENCES dispensing_items(id),
  CONSTRAINT chk_stock_delta CHECK (qty_delta <> 0),
  INDEX idx_stock_batch (batch_id, created_at),
  INDEX idx_stock_dispitem (dispensing_item_id)
) ENGINE=InnoDB;

-- =====================================================================
-- 7. ĐƠN THUỐC VÀ CẤP PHÁT
-- =====================================================================

CREATE TABLE prescriptions (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  record_id   BIGINT UNSIGNED NOT NULL UNIQUE,    -- một lần khám một đơn trong MVP
  doctor_id   BIGINT UNSIGNED NOT NULL,
  patient_id  BIGINT UNSIGNED NOT NULL,
  status      ENUM('draft','issued','partially_dispensed','dispensed','cancelled') NOT NULL DEFAULT 'draft',
  note        VARCHAR(500) NULL,
  allergy_override_reason VARCHAR(255) NULL,      -- lý do bác sĩ vẫn kê khi có cảnh báo dị ứng
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_presc_record  FOREIGN KEY (record_id)    REFERENCES medical_records(id),
  CONSTRAINT fk_presc_doctor  FOREIGN KEY (doctor_id)    REFERENCES doctors(id),
  CONSTRAINT fk_presc_patient FOREIGN KEY (patient_id)   REFERENCES patients(id),
  INDEX idx_presc_patient (patient_id, created_at),
  INDEX idx_presc_status (status)
) ENGINE=InnoDB;

CREATE TABLE prescription_items (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  prescription_id BIGINT UNSIGNED NOT NULL,
  medicine_id     BIGINT UNSIGNED NOT NULL,
  unit_id         BIGINT UNSIGNED NOT NULL,       -- đơn vị bác sĩ kê (viên, vỉ, hộp...)
  quantity        INT UNSIGNED NOT NULL,          -- số lượng theo unit_id
  quantity_base   INT UNSIGNED NOT NULL,          -- đã quy đổi ra đơn vị cơ sở (Backend tính)
  dosage          VARCHAR(255) NOT NULL,          -- cách dùng: sáng 1, tối 1 sau ăn...
  days            SMALLINT UNSIGNED NULL,
  unit_price      DECIMAL(12,2) NOT NULL,         -- giá chụp trên MỘT ĐƠN VỊ CƠ SỞ tại thời điểm kê
  CONSTRAINT fk_pitem_presc FOREIGN KEY (prescription_id) REFERENCES prescriptions(id),
  CONSTRAINT fk_pitem_med   FOREIGN KEY (medicine_id)     REFERENCES medicines(id),
  CONSTRAINT fk_pitem_unit  FOREIGN KEY (unit_id)         REFERENCES medicine_units(id),
  CONSTRAINT chk_pitem_qty CHECK (quantity > 0 AND quantity_base > 0),
  UNIQUE KEY uq_presc_medicine (prescription_id, medicine_id)
) ENGINE=InnoDB;

-- Phiếu cấp phát: một đơn có thể được cấp phát nhiều lần (ví dụ thiếu hàng, cấp bổ sung)
CREATE TABLE medicine_dispensing (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  prescription_id BIGINT UNSIGNED NOT NULL,
  status          ENUM('completed','cancelled') NOT NULL DEFAULT 'completed',
  note            VARCHAR(255) NULL,
  dispensed_by    BIGINT UNSIGNED NOT NULL,
  dispensed_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dispensing_presc FOREIGN KEY (prescription_id) REFERENCES prescriptions(id),
  CONSTRAINT fk_dispensing_user  FOREIGN KEY (dispensed_by)    REFERENCES users(id),
  INDEX idx_dispensing_presc (prescription_id, dispensed_at)
) ENGINE=InnoDB;

-- Mỗi dòng thuốc có thể lấy từ nhiều lô khi một lô không đủ số lượng
CREATE TABLE dispensing_items (
  id                   BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  dispensing_id        BIGINT UNSIGNED NOT NULL,
  prescription_item_id BIGINT UNSIGNED NOT NULL,
  batch_id             BIGINT UNSIGNED NOT NULL,
  quantity_base        INT UNSIGNED NOT NULL,     -- đơn vị cơ sở
  unit_price           DECIMAL(12,2) NOT NULL,    -- giá chụp trên một đơn vị cơ sở
  CONSTRAINT fk_ditem_dispensing FOREIGN KEY (dispensing_id)        REFERENCES medicine_dispensing(id),
  CONSTRAINT fk_ditem_pitem      FOREIGN KEY (prescription_item_id) REFERENCES prescription_items(id),
  CONSTRAINT fk_ditem_batch      FOREIGN KEY (batch_id)             REFERENCES medicine_batches(id),
  CONSTRAINT chk_ditem_qty CHECK (quantity_base > 0),
  INDEX idx_ditem_dispensing (dispensing_id),
  INDEX idx_ditem_pitem (prescription_item_id)
) ENGINE=InnoDB;

-- =====================================================================
-- 8. HÓA ĐƠN VÀ THANH TOÁN
-- =====================================================================

CREATE TABLE invoices (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  invoice_code  VARCHAR(20) NOT NULL UNIQUE,
  patient_id    BIGINT UNSIGNED NOT NULL,
  record_id     BIGINT UNSIGNED NULL,
  subtotal      DECIMAL(12,2) NOT NULL DEFAULT 0, -- Backend tính, không nhận từ trình duyệt
  discount      DECIMAL(12,2) NOT NULL DEFAULT 0, -- [S]
  total         DECIMAL(12,2) NOT NULL DEFAULT 0,
  bhyt_applied              TINYINT(1)       NOT NULL DEFAULT 0,
  insurance_card_id         BIGINT UNSIGNED  NULL,
  bhyt_card_number          VARCHAR(20)      NULL,
  bhyt_benefit_code         TINYINT UNSIGNED NULL,
  bhyt_benefit_rate         DECIMAL(5,2)     NOT NULL DEFAULT 0.00,
  bhyt_rule_applied         VARCHAR(40)      NULL,
  bhyt_five_year_exempt     TINYINT(1)       NOT NULL DEFAULT 0,
  bhyt_base_salary_snapshot DECIMAL(12,2)    NULL,
  bhyt_eligible_amount      DECIMAL(12,2)    NOT NULL DEFAULT 0.00,
  bhyt_covered_amount       DECIMAL(12,2)    NOT NULL DEFAULT 0.00,
  patient_payable           DECIMAL(12,2)    NOT NULL DEFAULT 0.00,
  bhyt_claim_status         ENUM('none','pending','settled') NOT NULL DEFAULT 'none',
  status        ENUM('unpaid','partial','paid','cancelled','refunded') NOT NULL DEFAULT 'unpaid',
  created_by    BIGINT UNSIGNED NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_inv_record  FOREIGN KEY (record_id)  REFERENCES medical_records(id),
  CONSTRAINT fk_inv_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_inv_insurance_card FOREIGN KEY (insurance_card_id) REFERENCES patient_insurance_cards(id),
  CONSTRAINT chk_inv_amounts CHECK (subtotal >= 0 AND discount >= 0 AND total >= 0),
  CONSTRAINT chk_inv_bhyt_amounts CHECK (bhyt_eligible_amount >= 0 AND bhyt_covered_amount >= 0 AND patient_payable >= 0),
  INDEX idx_inv_patient (patient_id, created_at),
  INDEX idx_inv_status (status, created_at),
  INDEX idx_inv_bhyt_claim (bhyt_claim_status, created_at)
) ENGINE=InnoDB;

-- Mỗi dòng trỏ tới đúng MỘT trong hai bảng bằng khóa ngoại thật (không dùng tham chiếu đa hình).
CREATE TABLE invoice_items (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  invoice_id  BIGINT UNSIGNED NOT NULL,
  item_type   ENUM('service','medicine') NOT NULL,
  service_id  BIGINT UNSIGNED NULL,
  medicine_id BIGINT UNSIGNED NULL,
  description VARCHAR(200) NOT NULL,              -- tên chụp tại thời điểm lập hóa đơn
  quantity    INT UNSIGNED NOT NULL DEFAULT 1,    -- thuốc: theo đơn vị cơ sở
  unit_price  DECIMAL(12,2) NOT NULL,             -- giá chụp, đổi giá sau không ảnh hưởng hóa đơn cũ
  line_total  DECIMAL(12,2) NOT NULL,
  bhyt_covered        TINYINT(1)    NOT NULL DEFAULT 0,
  bhyt_unit_price     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  bhyt_pay_rate       DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
  bhyt_eligible_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  bhyt_covered_total  DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  patient_line_total  DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  CONSTRAINT fk_invitem_inv      FOREIGN KEY (invoice_id)  REFERENCES invoices(id),
  CONSTRAINT fk_invitem_service  FOREIGN KEY (service_id)  REFERENCES services(id),
  CONSTRAINT fk_invitem_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT chk_invitem_qty CHECK (quantity > 0),
  CONSTRAINT chk_invitem_ref CHECK (
       (item_type = 'service'  AND service_id  IS NOT NULL AND medicine_id IS NULL)
    OR (item_type = 'medicine' AND medicine_id IS NOT NULL AND service_id  IS NULL)),
  INDEX idx_invitem_inv (invoice_id)
) ENGINE=InnoDB;

CREATE TABLE payments (
  id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  invoice_id   BIGINT UNSIGNED NOT NULL,
  method       ENUM('cash','bank_transfer') NOT NULL,
  amount       DECIMAL(12,2) NOT NULL,
  reference_no VARCHAR(80) NULL,                  -- mã giao dịch chuyển khoản (đối soát thủ công)
  paid_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  received_by  BIGINT UNSIGNED NOT NULL,
  CONSTRAINT fk_pay_inv  FOREIGN KEY (invoice_id)  REFERENCES invoices(id),
  CONSTRAINT fk_pay_user FOREIGN KEY (received_by) REFERENCES users(id),
  CONSTRAINT chk_pay_amount CHECK (amount > 0),
  INDEX idx_pay_inv (invoice_id),
  INDEX idx_pay_date (paid_at)
) ENGINE=InnoDB;

-- Hủy, hoàn tiền, điều chỉnh: tạo bản ghi, không xóa hóa đơn
CREATE TABLE invoice_adjustments (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  invoice_id  BIGINT UNSIGNED NOT NULL,
  adj_type    ENUM('cancel','refund','discount','correction') NOT NULL,
  amount      DECIMAL(12,2) NOT NULL DEFAULT 0,
  reason      VARCHAR(255) NOT NULL,              -- bắt buộc có lý do
  created_by  BIGINT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_adj_inv  FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  CONSTRAINT fk_adj_user FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_adj_inv (invoice_id)
) ENGINE=InnoDB;

-- =====================================================================
-- 9. AI
-- =====================================================================

CREATE TABLE clinic_knowledge (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  topic       VARCHAR(80)  NOT NULL,              -- gio_lam_viec, bang_gia, quy_trinh, chuyen_khoa...
  title       VARCHAR(160) NOT NULL,
  content     TEXT NOT NULL,                      -- Admin cấu hình; AI chỉ trả lời từ nội dung này
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  updated_by  BIGINT UNSIGNED NULL,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_know_user FOREIGN KEY (updated_by) REFERENCES users(id),
  INDEX idx_know_topic (topic)
) ENGINE=InnoDB;

CREATE TABLE ai_consents (
  id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id        BIGINT UNSIGNED NULL,            -- NULL nếu người dùng chưa đăng nhập
  session_key    VARCHAR(64) NULL,
  consent_type   VARCHAR(40) NOT NULL DEFAULT 'ai_chat',
  policy_version VARCHAR(20) NOT NULL,            -- phiên bản thông báo giới hạn/dữ liệu đã hiển thị
  accepted_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at     DATETIME NULL,
  CONSTRAINT fk_consent_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_consent_user (user_id, consent_type)
) ENGINE=InnoDB;

CREATE TABLE ai_conversations (
  id                BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id           BIGINT UNSIGNED NULL,               -- NULL nếu người dùng chưa đăng nhập
  session_key       VARCHAR(64) NULL,
  consent_id        BIGINT UNSIGNED NULL,               -- đồng ý đã xác nhận trước khi bắt đầu
  mode              ENUM('bot','waiting_staff','staff','callback_pending','closed') NOT NULL DEFAULT 'bot',
  assigned_staff_id BIGINT UNSIGNED NULL,               -- lễ tân tiếp quản cuộc trò chuyện
  contact_name      VARCHAR(120) NULL,                  -- tên khách để lễ tân gọi lại ngoài giờ
  contact_phone     VARCHAR(20)  NULL,                  -- SĐT khách để lễ tân gọi lại ngoài giờ
  handoff_reason    VARCHAR(255) NULL,                  -- tóm tắt câu hỏi/lý do chuyển lễ tân
  handoff_at        DATETIME NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at        DATETIME NULL,                      -- chính sách lưu tối thiểu, xóa khi hết hạn
  CONSTRAINT fk_aiconv_user    FOREIGN KEY (user_id)           REFERENCES users(id),
  CONSTRAINT fk_aiconv_consent FOREIGN KEY (consent_id)        REFERENCES ai_consents(id),
  CONSTRAINT fk_aiconv_staff   FOREIGN KEY (assigned_staff_id) REFERENCES users(id),
  INDEX idx_aiconv_user (user_id, created_at),
  INDEX idx_aiconv_mode (mode, handoff_at)
) ENGINE=InnoDB;

CREATE TABLE ai_messages (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  role            ENUM('user','assistant','staff','system') NOT NULL,
  sender_user_id  BIGINT UNSIGNED NULL,                 -- user_id của lễ tân khi role = 'staff'
  content         TEXT NOT NULL,
  safety_flag     ENUM('none','warning','emergency') NOT NULL DEFAULT 'none',  -- kết quả lớp quy tắc
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_aimsg_conv   FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id),
  CONSTRAINT fk_aimsg_sender FOREIGN KEY (sender_user_id)  REFERENCES users(id),
  INDEX idx_aimsg_conv (conversation_id, created_at),
  INDEX idx_aimsg_flag (safety_flag, created_at)   -- thống kê tỷ lệ cảnh báo/bỏ sót khi kiểm thử
) ENGINE=InnoDB;

-- =====================================================================
-- 10. SOS
-- =====================================================================

CREATE TABLE emergency_requests (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  request_code  VARCHAR(20) NOT NULL UNIQUE,
  user_id       BIGINT UNSIGNED NULL,
  contact_name  VARCHAR(120) NULL,
  contact_phone VARCHAR(20)  NOT NULL,            -- chỉ lưu thông tin người dùng đồng ý cung cấp
  message       VARCHAR(500) NULL,
  location_text VARCHAR(255) NULL,                -- địa chỉ nhập tay hoặc vị trí khi được đồng ý
  status        ENUM('new','processing','contacted','closed') NOT NULL DEFAULT 'new',
  assigned_to   BIGINT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_at        DATETIME NULL,                    -- [S] quá hạn thì cảnh báo
  closed_at     DATETIME NULL,
  CONSTRAINT fk_sos_user   FOREIGN KEY (user_id)     REFERENCES users(id),
  CONSTRAINT fk_sos_assign FOREIGN KEY (assigned_to) REFERENCES users(id),
  INDEX idx_sos_status (status, created_at),
  INDEX idx_sos_due (status, due_at)
) ENGINE=InnoDB;

CREATE TABLE emergency_status_logs (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  request_id  BIGINT UNSIGNED NOT NULL,
  old_status  ENUM('new','processing','contacted','closed') NULL,
  new_status  ENUM('new','processing','contacted','closed') NOT NULL,
  changed_by  BIGINT UNSIGNED NULL,
  note        VARCHAR(255) NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_soslog_req  FOREIGN KEY (request_id) REFERENCES emergency_requests(id),
  CONSTRAINT fk_soslog_user FOREIGN KEY (changed_by) REFERENCES users(id),
  INDEX idx_soslog_req (request_id, changed_at)
) ENGINE=InnoDB;

-- =====================================================================
-- 11. THÔNG BÁO, NHẬT KÝ, CẤU HÌNH
-- =====================================================================

CREATE TABLE notifications (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  channel     ENUM('web','sms','zalo','email') NOT NULL DEFAULT 'web',
  type        VARCHAR(40) NOT NULL,               -- appointment_confirmed, reminder, queue_called...
  title       VARCHAR(160) NOT NULL,
  body        VARCHAR(500) NULL,
  is_read     TINYINT(1) NOT NULL DEFAULT 0,
  delivery_status ENUM('pending','sent','failed','simulated') NOT NULL DEFAULT 'pending',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_notif_user (user_id, is_read, created_at)
) ENGINE=InnoDB;

-- Hành động nhạy cảm: đăng nhập, đổi giá, điều chỉnh kho, hủy/hoàn hóa đơn, đổi quyền...
CREATE TABLE audit_logs (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NULL,
  action      VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NULL,
  entity_id   BIGINT UNSIGNED NULL,
  detail_json JSON NULL,                          -- không ghi nội dung bệnh án/mật khẩu/token
  ip_address  VARCHAR(45) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_audit_user (user_id, created_at),
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_action (action, created_at)
) ENGINE=InnoDB;

-- Mỗi lần xem hồ sơ bệnh nhân
CREATE TABLE access_logs (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  patient_id  BIGINT UNSIGNED NOT NULL,
  record_id   BIGINT UNSIGNED NULL,
  action      ENUM('view','create','update','print') NOT NULL DEFAULT 'view',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_access_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_access_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  INDEX idx_access_patient (patient_id, created_at),
  INDEX idx_access_user (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE clinic_settings (
  setting_key   VARCHAR(60) PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  description   VARCHAR(255) NULL,
  updated_by    BIGINT UNSIGNED NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_setting_user FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- DỮ LIỆU KHỞI TẠO TỐI THIỂU (roles + cấu hình)
-- Tài khoản mẫu, bệnh nhân, thuốc... đưa vào seed.sql (dữ liệu giả lập).
-- =====================================================================

INSERT INTO roles (code, name, description) VALUES
  ('admin',        'Quản trị viên',     'Chủ phòng khám: cấu hình, người dùng, báo cáo'),
  ('receptionist', 'Lễ tân/Thu ngân',   'Đặt lịch, check-in, hàng chờ, hóa đơn, trực SOS'),
  ('doctor',       'Bác sĩ',            'Khám bệnh, hồ sơ, đơn thuốc'),
  ('pharmacist',   'Dược sĩ',           'Danh mục thuốc, giá, kho, cấp phát'),
  ('patient',      'Bệnh nhân',         'Đặt lịch, xem thông tin của mình');

INSERT INTO clinic_settings (setting_key, setting_value, description) VALUES
  ('clinic_name',          'Phòng khám Đa khoa MediSmart',  'Tên hiển thị'),
  ('clinic_phone',         '1900 1234',                     'Số điện thoại / Hotline phòng khám'),
  ('clinic_address',       '196 đường Tân Triều, phường Thanh Liệt, Thành phố Hà Nội', 'Địa chỉ phòng khám'),
  ('sos_duty_hours',       '07:00-21:00',           'Giờ có người trực SOS'),
  ('sos_response_minutes', '5',                     'Quá số phút này mà chưa ai nhận thì cảnh báo'),
  ('cancel_before_hours',  '2',                     'Cho phép hủy/đổi lịch trước giờ hẹn tối thiểu'),
  ('default_slot_minutes', '20',                    'Thời lượng mặc định mỗi lượt khám'),
  ('working_weekdays',     '1,2,3,4,5,6',           'Các thứ làm việc mặc định của phòng khám (1=Thứ 2 ... 7=Chủ nhật)'),
  ('bhyt_enabled',                    '0',          'Bật/tắt hợp đồng khám chữa bệnh BHYT (1=bật, 0=tắt)'),
  ('bhyt_base_salary',                '2530000',    'Mức lương cơ sở áp dụng tính ngưỡng 15% BHYT (VNĐ)'),
  ('bhyt_base_salary_effective_from', '2026-07-01', 'Ngày hiệu lực của mức lương cơ sở BHYT (YYYY-MM-DD)');
CREATE TABLE password_reset_tokens (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    attempts INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_password_reset_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,
    INDEX idx_reset_user_created (user_id, created_at)
) ENGINE=InnoDB;