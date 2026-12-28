-- =====================================================================
-- Migration: Hỗ trợ chuyển cuộc trò chuyện AI <-> Lễ tân & lưu yêu cầu gọi lại ngoài giờ
-- Ngày: 2026-12-25
-- =====================================================================
USE medismart;

-- 1. Mở rộng ai_conversations: trạng thái phiên chat, lễ tân phụ trách, thông tin gọi lại
ALTER TABLE ai_conversations
  ADD COLUMN mode ENUM('bot','waiting_staff','staff','callback_pending','closed')
    NOT NULL DEFAULT 'bot' AFTER consent_id,
  ADD COLUMN assigned_staff_id BIGINT UNSIGNED NULL AFTER mode,
  ADD COLUMN contact_name VARCHAR(120) NULL AFTER assigned_staff_id,
  ADD COLUMN contact_phone VARCHAR(20) NULL AFTER contact_name,
  ADD COLUMN handoff_reason VARCHAR(255) NULL AFTER contact_phone,
  ADD COLUMN handoff_at DATETIME NULL AFTER handoff_reason,
  ADD CONSTRAINT fk_aiconv_staff FOREIGN KEY (assigned_staff_id) REFERENCES users(id),
  ADD INDEX idx_aiconv_mode (mode, handoff_at);

-- 2. Mở rộng ai_messages: bổ sung role 'staff', 'system' và sender_user_id (nhân viên gửi)
ALTER TABLE ai_messages
  MODIFY COLUMN role ENUM('user','assistant','staff','system') NOT NULL,
  ADD COLUMN sender_user_id BIGINT UNSIGNED NULL AFTER role,
  ADD CONSTRAINT fk_aimsg_sender FOREIGN KEY (sender_user_id) REFERENCES users(id);
