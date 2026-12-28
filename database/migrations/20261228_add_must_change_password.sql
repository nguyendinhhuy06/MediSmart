-- Migration: Thêm cột must_change_password cho bảng users
-- Phục vụ bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên sau khi lễ tân/admin cấp mật khẩu tạm.

ALTER TABLE users
  ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;
