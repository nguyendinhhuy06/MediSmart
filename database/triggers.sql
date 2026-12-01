-- =====================================================================
-- MediSmart - triggers.sql (chạy SAU schema.sql, bằng mysql client)
-- 1) Tồn kho chỉ thay đổi qua stock_transactions: mỗi dòng sổ kho tự cập nhật
--    medicine_batches.qty_remaining trong CÙNG transaction. CHECK (qty_remaining >= 0)
--    sẽ làm cả lệnh thất bại nếu xuất quá tồn.
-- 2) Các bảng lịch sử/nhật ký chỉ được thêm, không được sửa hoặc xóa.
-- Lưu ý: nên cấp cho tài khoản DB của Backend quyền INSERT/SELECT trên các bảng
-- lịch sử, và không dùng tài khoản root/quyền cao trong ứng dụng.
-- =====================================================================
USE medismart;
DELIMITER $$

CREATE TRIGGER trg_stock_txn_apply
AFTER INSERT ON stock_transactions
FOR EACH ROW
BEGIN
  UPDATE medicine_batches
     SET qty_remaining = qty_remaining + NEW.qty_delta
   WHERE id = NEW.batch_id;
END$$

CREATE TRIGGER trg_stock_transactions_no_update BEFORE UPDATE ON stock_transactions
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử stock_transactions không được sửa'$$

CREATE TRIGGER trg_stock_transactions_no_delete BEFORE DELETE ON stock_transactions
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử stock_transactions không được xóa'$$

CREATE TRIGGER trg_medicine_price_history_no_update BEFORE UPDATE ON medicine_price_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử medicine_price_history không được sửa'$$

CREATE TRIGGER trg_medicine_price_history_no_delete BEFORE DELETE ON medicine_price_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử medicine_price_history không được xóa'$$

CREATE TRIGGER trg_service_price_history_no_update BEFORE UPDATE ON service_price_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử service_price_history không được sửa'$$

CREATE TRIGGER trg_service_price_history_no_delete BEFORE DELETE ON service_price_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử service_price_history không được xóa'$$

CREATE TRIGGER trg_appointment_status_logs_no_update BEFORE UPDATE ON appointment_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử appointment_status_logs không được sửa'$$

CREATE TRIGGER trg_appointment_status_logs_no_delete BEFORE DELETE ON appointment_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử appointment_status_logs không được xóa'$$

CREATE TRIGGER trg_queue_status_logs_no_update BEFORE UPDATE ON queue_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử queue_status_logs không được sửa'$$

CREATE TRIGGER trg_queue_status_logs_no_delete BEFORE DELETE ON queue_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử queue_status_logs không được xóa'$$

CREATE TRIGGER trg_emergency_status_logs_no_update BEFORE UPDATE ON emergency_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử emergency_status_logs không được sửa'$$

CREATE TRIGGER trg_emergency_status_logs_no_delete BEFORE DELETE ON emergency_status_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử emergency_status_logs không được xóa'$$

CREATE TRIGGER trg_record_revisions_no_update BEFORE UPDATE ON record_revisions
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử record_revisions không được sửa'$$

CREATE TRIGGER trg_record_revisions_no_delete BEFORE DELETE ON record_revisions
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử record_revisions không được xóa'$$

CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử audit_logs không được sửa'$$

CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON audit_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử audit_logs không được xóa'$$

CREATE TRIGGER trg_access_logs_no_update BEFORE UPDATE ON access_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử access_logs không được sửa'$$

CREATE TRIGGER trg_access_logs_no_delete BEFORE DELETE ON access_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử access_logs không được xóa'$$

CREATE TRIGGER trg_login_logs_no_update BEFORE UPDATE ON login_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử login_logs không được sửa'$$

CREATE TRIGGER trg_login_logs_no_delete BEFORE DELETE ON login_logs
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Bảng lịch sử login_logs không được xóa'$$

DELIMITER ;
