-- =====================================================================
-- Migration: 20261211_booking_slots_and_unique_key.sql
-- Mục đích:
--   1. Đảm bảo bảng doctor_schedules tồn tại để xác định ca làm việc của bác sĩ.
--   2. Bổ sung/chuẩn hóa cột doctor_id, appt_date, slot_start, status và
--      cột generated active_key + UNIQUE KEY trên bảng appointments để chống
--      đặt trùng lịch ở tầng Database (lịch cancelled không giữ khóa).
-- =====================================================================

-- 1. Bảng lịch làm việc theo thứ của bác sĩ (1 = Thứ hai ... 7 = Chủ nhật)
CREATE TABLE IF NOT EXISTS doctor_schedules (
  id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id    BIGINT UNSIGNED NOT NULL,
  weekday      TINYINT UNSIGNED NOT NULL,
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  slot_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_sched_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id),
  CONSTRAINT chk_sched_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_sched_time    CHECK (end_time > start_time),
  INDEX idx_sched_doctor_day (doctor_id, weekday)
) ENGINE=InnoDB;

-- 2. Bảng appointments (tạo mới nếu chưa có, hoặc nâng cấp bảng hiện có)
CREATE TABLE IF NOT EXISTS appointments (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  appointment_code VARCHAR(20) NOT NULL UNIQUE,
  patient_id    BIGINT UNSIGNED NULL,
  patient_name  VARCHAR(120) NOT NULL,
  patient_phone VARCHAR(20) NOT NULL,
  specialty_id  SMALLINT UNSIGNED NOT NULL,
  doctor_id     BIGINT UNSIGNED NOT NULL,
  appt_date     DATE NOT NULL,
  slot_start    VARCHAR(5) NOT NULL,              -- Ví dụ: '08:00', '09:00', ...
  status        ENUM('pending','confirmed','cancelled','done') NOT NULL DEFAULT 'pending',
  reason        VARCHAR(255) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  -- Cột generated: lịch đã hủy (cancelled) trả về NULL nên slot được đặt lại
  active_key    VARCHAR(64) GENERATED ALWAYS AS (
    IF(status = 'cancelled', NULL, CONCAT(doctor_id, '|', appt_date, '|', slot_start))
  ) STORED,

  CONSTRAINT fk_appt_doctor    FOREIGN KEY (doctor_id)    REFERENCES doctors(id),
  CONSTRAINT fk_appt_specialty FOREIGN KEY (specialty_id) REFERENCES specialties(id),
  UNIQUE KEY uq_appointments_active_key (active_key),
  INDEX idx_appt_phone_slot (patient_phone, appt_date, slot_start),
  INDEX idx_appt_doctor_date (doctor_id, appt_date)
) ENGINE=InnoDB;

-- Nếu bảng appointments đã tồn tại từ schema cũ và chưa có active_key / appt_date / slot_start:
-- ALTER TABLE appointments
--   ADD COLUMN IF NOT EXISTS patient_name  VARCHAR(120) NULL,
--   ADD COLUMN IF NOT EXISTS patient_phone VARCHAR(20) NULL,
--   ADD COLUMN IF NOT EXISTS specialty_id  SMALLINT UNSIGNED NULL,
--   ADD COLUMN IF NOT EXISTS appt_date     DATE GENERATED ALWAYS AS (DATE(start_time)) VIRTUAL,
--   ADD COLUMN IF NOT EXISTS slot_start    VARCHAR(5) GENERATED ALWAYS AS (DATE_FORMAT(start_time, '%H:%i')) VIRTUAL,
--   ADD COLUMN IF NOT EXISTS active_key    VARCHAR(64) GENERATED ALWAYS AS (
--     IF(status = 'cancelled', NULL, CONCAT(doctor_id, '|', DATE(start_time), '|', DATE_FORMAT(start_time, '%H:%i')))
--   ) STORED,
--   ADD UNIQUE INDEX uq_appointments_active_key (active_key);
