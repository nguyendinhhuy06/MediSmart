-- Migration: Hỗ trợ thanh toán hóa đơn qua cổng VNPAY-QR (Sandbox)
-- 1. Mở rộng payments.method thêm 'vnpay_qr' (giữ nguyên payments.received_by NOT NULL)
-- 2. Tạo bảng vnpay_transactions lưu giao dịch, link chờ, IPN payload và trạng thái đối soát tay

ALTER TABLE payments
    MODIFY COLUMN method ENUM('cash', 'bank_transfer', 'vnpay_qr') NOT NULL;

CREATE TABLE IF NOT EXISTS vnpay_transactions (
    id                      BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    invoice_id              BIGINT UNSIGNED NOT NULL,
    txn_ref                 VARCHAR(40) NOT NULL UNIQUE,
    amount                  DECIMAL(12,2) NOT NULL,
    vnp_amount              BIGINT UNSIGNED NOT NULL,
    bank_code               VARCHAR(20) NOT NULL DEFAULT '',
    payment_url             TEXT NOT NULL,
    status                  ENUM('pending', 'paid', 'failed', 'expired', 'cancelled', 'manual_reconcile') NOT NULL DEFAULT 'pending',
    vnp_transaction_no      VARCHAR(50) NULL,
    vnp_bank_code_paid      VARCHAR(20) NULL,
    vnp_response_code       VARCHAR(10) NULL,
    vnp_transaction_status  VARCHAR(10) NULL,
    vnp_pay_date            VARCHAR(20) NULL,
    ipn_payload             JSON NULL,
    reconcile_note          VARCHAR(255) NULL,
    created_by              BIGINT UNSIGNED NOT NULL,
    expires_at              DATETIME NOT NULL,
    paid_at                 DATETIME NULL,
    created_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_vnpay_inv  FOREIGN KEY (invoice_id) REFERENCES invoices(id),
    CONSTRAINT fk_vnpay_user FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT chk_vnpay_amt CHECK (amount > 0 AND vnp_amount > 0),
    INDEX idx_vnpay_inv_status (invoice_id, status, expires_at)
) ENGINE=InnoDB;
