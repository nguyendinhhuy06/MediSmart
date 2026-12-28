-- =====================================================================
-- Migration: 20261225_guest_booking_nullable_columns.sql
-- Mục đích:
--   1. Cho phép patients.date_of_birth và patients.gender nhận NULL khi khách
--      vãng lai đặt lịch nhanh trên web (tránh điền dữ liệu y tế giả; lễ tân bổ sung khi check-in).
--   2. Cho phép appointments.created_by và appointment_status_logs.changed_by nhận NULL
--      khi khách vãng lai tự đặt lịch không đăng nhập.
--   3. Bổ sung cấu hình working_weekdays vào clinic_settings để quy tắc nghỉ Chủ nhật
--      đọc từ cấu hình phòng khám thay vì viết cứng.
-- =====================================================================

ALTER TABLE patients
  MODIFY COLUMN date_of_birth DATE NULL,
  MODIFY COLUMN gender ENUM('male','female','other') NULL;

ALTER TABLE appointments
  MODIFY COLUMN created_by BIGINT UNSIGNED NULL;

ALTER TABLE appointment_status_logs
  MODIFY COLUMN changed_by BIGINT UNSIGNED NULL;

INSERT IGNORE INTO clinic_settings (setting_key, setting_value, description)
VALUES (
  'working_weekdays',
  '1,2,3,4,5,6',
  'Các thứ làm việc mặc định của phòng khám (1=Thứ 2 ... 7=Chủ nhật)'
);
