-- =====================================================================
-- Migration: Heartbeat lễ tân online & giờ làm việc trực chat lễ tân
-- Ngày: 2026-12-25
-- =====================================================================
USE medismart;

-- 1. Cột lưu thời điểm heartbeat cuối cùng của lễ tân trực chat
ALTER TABLE users
  ADD COLUMN chat_last_seen_at DATETIME NULL AFTER last_login_at,
  ADD INDEX idx_users_chat_seen (chat_last_seen_at);

-- 2. Cấu hình giờ làm việc riêng của lễ tân (tách biệt với sos_duty_hours)
INSERT INTO clinic_settings (setting_key, setting_value, description)
VALUES ('receptionist_working_hours', '07:30-19:30', 'Khung giờ làm việc trực chat của lễ tân (HH:MM-HH:MM)')
ON DUPLICATE KEY UPDATE setting_key = setting_key;
