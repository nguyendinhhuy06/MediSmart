-- =====================================================================
-- Migration: Bổ sung chức năng BHYT mô phỏng (ngoại trú, đúng tuyến)
-- Ngày: 2026-12-28
-- =====================================================================

-- 1. Bảng thẻ BHYT của bệnh nhân
CREATE TABLE IF NOT EXISTS patient_insurance_cards (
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

-- 2. Mở rộng bảng services với thông tin BHYT
ALTER TABLE services
  ADD COLUMN bhyt_covered  TINYINT(1)    NOT NULL DEFAULT 0 AFTER price,
  ADD COLUMN bhyt_price    DECIMAL(12,2) NULL AFTER bhyt_covered,
  ADD COLUMN bhyt_pay_rate DECIMAL(5,2)  NOT NULL DEFAULT 100.00 AFTER bhyt_price,
  ADD CONSTRAINT chk_service_bhyt_price CHECK (bhyt_price IS NULL OR (bhyt_price >= 0 AND bhyt_price <= price)),
  ADD CONSTRAINT chk_service_bhyt_rate  CHECK (bhyt_pay_rate > 0 AND bhyt_pay_rate <= 100);

-- 3. Mở rộng bảng medicines với thông tin BHYT
ALTER TABLE medicines
  ADD COLUMN bhyt_covered  TINYINT(1)    NOT NULL DEFAULT 0 AFTER sale_price,
  ADD COLUMN bhyt_price    DECIMAL(12,2) NULL AFTER bhyt_covered,
  ADD COLUMN bhyt_pay_rate DECIMAL(5,2)  NOT NULL DEFAULT 100.00 AFTER bhyt_price,
  ADD CONSTRAINT chk_med_bhyt_price CHECK (bhyt_price IS NULL OR (bhyt_price >= 0 AND bhyt_price <= sale_price)),
  ADD CONSTRAINT chk_med_bhyt_rate  CHECK (bhyt_pay_rate > 0 AND bhyt_pay_rate <= 100);

-- 4. Mở rộng bảng invoices chụp thông tin BHYT tại thời điểm lập hóa đơn
ALTER TABLE invoices
  ADD COLUMN bhyt_applied               TINYINT(1)    NOT NULL DEFAULT 0 AFTER total,
  ADD COLUMN insurance_card_id          BIGINT UNSIGNED NULL AFTER bhyt_applied,
  ADD COLUMN bhyt_card_number           VARCHAR(20)   NULL AFTER insurance_card_id,
  ADD COLUMN bhyt_benefit_code          TINYINT UNSIGNED NULL AFTER bhyt_card_number,
  ADD COLUMN bhyt_benefit_rate          DECIMAL(5,2)  NOT NULL DEFAULT 0.00 AFTER bhyt_benefit_code,
  ADD COLUMN bhyt_rule_applied          VARCHAR(40)   NULL AFTER bhyt_benefit_rate,
  ADD COLUMN bhyt_five_year_exempt      TINYINT(1)    NOT NULL DEFAULT 0 AFTER bhyt_rule_applied,
  ADD COLUMN bhyt_base_salary_snapshot  DECIMAL(12,2) NULL AFTER bhyt_five_year_exempt,
  ADD COLUMN bhyt_eligible_amount       DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_base_salary_snapshot,
  ADD COLUMN bhyt_covered_amount        DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_eligible_amount,
  ADD COLUMN patient_payable            DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_covered_amount,
  ADD COLUMN bhyt_claim_status          ENUM('none','pending','settled') NOT NULL DEFAULT 'none' AFTER patient_payable,
  ADD CONSTRAINT fk_inv_insurance_card FOREIGN KEY (insurance_card_id) REFERENCES patient_insurance_cards(id),
  ADD CONSTRAINT chk_inv_bhyt_amounts CHECK (
    bhyt_eligible_amount >= 0
    AND bhyt_covered_amount >= 0
    AND patient_payable >= 0
  ),
  ADD INDEX idx_inv_bhyt_claim (bhyt_claim_status, created_at);

-- Backfill dữ liệu hóa đơn cũ: hóa đơn không BHYT có patient_payable = total
UPDATE invoices
SET patient_payable = total
WHERE bhyt_applied = 0;

-- 5. Mở rộng bảng invoice_items chụp giá BHYT từng dòng tại thời điểm lập
ALTER TABLE invoice_items
  ADD COLUMN bhyt_covered        TINYINT(1)    NOT NULL DEFAULT 0 AFTER line_total,
  ADD COLUMN bhyt_unit_price     DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_covered,
  ADD COLUMN bhyt_pay_rate       DECIMAL(5,2)  NOT NULL DEFAULT 0.00 AFTER bhyt_unit_price,
  ADD COLUMN bhyt_eligible_total DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_pay_rate,
  ADD COLUMN bhyt_covered_total  DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_eligible_total,
  ADD COLUMN patient_line_total  DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER bhyt_covered_total;

UPDATE invoice_items
SET patient_line_total = line_total
WHERE bhyt_covered = 0 AND patient_line_total = 0;

-- 6. Thêm cấu hình BHYT mặc định vào clinic_settings
INSERT IGNORE INTO clinic_settings (setting_key, setting_value, description) VALUES
  ('bhyt_enabled',                    '0',          'Bật/tắt hợp đồng khám chữa bệnh BHYT (1=bật, 0=tắt)'),
  ('bhyt_base_salary',                '2530000',    'Mức lương cơ sở áp dụng tính ngưỡng 15% BHYT (VNĐ)'),
  ('bhyt_base_salary_effective_from', '2026-07-01', 'Ngày hiệu lực của mức lương cơ sở BHYT (YYYY-MM-DD)');
