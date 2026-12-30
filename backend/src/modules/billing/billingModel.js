import pool from '../../config/database.js';

/**
 * Tìm dịch vụ đang hoạt động theo danh sách ID để lấy giá chuẩn từ DB (không tin giá từ client)
 */
export const findActiveServicesByIds = async (serviceIds, executor = pool) => {
    if (!Array.isArray(serviceIds) || serviceIds.length === 0) return [];
    const placeholders = serviceIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT id, code, name, category, price, bhyt_covered, bhyt_price, bhyt_pay_rate
         FROM services
         WHERE id IN (${placeholders})
           AND is_active = 1
           AND deleted_at IS NULL`,
        serviceIds
    );
    return rows;
};

/**
 * Tìm thuốc đang hoạt động theo danh sách ID để lấy giá bán chuẩn theo đơn vị cơ sở từ DB
 */
export const findActiveMedicinesByIds = async (medicineIds, executor = pool) => {
    if (!Array.isArray(medicineIds) || medicineIds.length === 0) return [];
    const placeholders = medicineIds.map(() => '?').join(', ');
    const [rows] = await executor.execute(
        `SELECT id, code, name, strength, dosage_form, sale_price, bhyt_covered, bhyt_price, bhyt_pay_rate
         FROM medicines
         WHERE id IN (${placeholders})
           AND is_active = 1
           AND deleted_at IS NULL`,
        medicineIds
    );
    return rows;
};

/**
 * Tìm và khóa hồ sơ khám (medical_records) theo ID trong transaction để chống lập 2 hóa đơn trùng đồng thời
 */
export const findMedicalRecordByIdForUpdate = async (recordId, executor) => {
    const [rows] = await executor.execute(
        `SELECT id, patient_id, doctor_id, appointment_id, status,
                DATE_FORMAT(visit_date, '%Y-%m-%d') AS visit_date_str
         FROM medical_records
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Tìm và khóa đơn thuốc thuộc hồ sơ khám (nếu có) trong transaction
 */
export const findPrescriptionByRecordIdForUpdate = async (recordId, executor) => {
    const [rows] = await executor.execute(
        `SELECT id, status
         FROM prescriptions
         WHERE record_id = ?
         LIMIT 1
         FOR UPDATE`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Tìm hóa đơn còn hiệu lực (chưa hủy và chưa hoàn tiền toàn phần) của một hồ sơ khám
 * Dùng để chặn cấp phát thuốc tiếp sau khi hồ sơ đã lập hóa đơn
 */
export const findActiveInvoiceByRecordIdForUpdate = async (recordId, executor) => {
    const [rows] = await executor.execute(
        `SELECT id, invoice_code, status
         FROM invoices
         WHERE record_id = ?
           AND status NOT IN ('cancelled', 'refunded')
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Tìm hóa đơn còn hiệu lực (không phải 'cancelled') của một hồ sơ khám để chống lập trùng
 */
export const findBlockingInvoiceByRecordId = async (recordId, executor) => {
    const [rows] = await executor.execute(
        `SELECT id, invoice_code, status
         FROM invoices
         WHERE record_id = ?
           AND status <> 'cancelled'
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Tìm hồ sơ khám (medical_records) theo ID để đối chiếu patient_id khi lập hóa đơn gắn lượt khám
 */
export const findMedicalRecordById = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, patient_id, doctor_id, appointment_id, status
         FROM medical_records
         WHERE id = ?
           AND deleted_at IS NULL
         LIMIT 1`,
        [recordId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách chỉ định cận lâm sàng (lab_orders) chưa hủy của một hồ sơ khám để gom vào hóa đơn
 */
export const listBillableLabOrdersByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            lo.id,
            lo.service_id,
            s.name AS service_name,
            s.price AS service_price,
            s.bhyt_covered,
            s.bhyt_price,
            s.bhyt_pay_rate
         FROM lab_orders lo
         JOIN services s ON s.id = lo.service_id
         WHERE lo.record_id = ?
           AND lo.status <> 'cancelled'
           AND s.deleted_at IS NULL`,
        [recordId]
    );
    return rows;
};

/**
 * Lấy danh sách thuốc THỰC CẤP (dispensing_items của các phiếu medicine_dispensing completed)
 * thuộc một hồ sơ khám, cộng gộp các lô theo thuốc và đơn giá chụp.
 * Đơn chưa cấp phát sẽ không trả về dòng thuốc nào.
 */
export const listBillablePrescriptionItemsByRecordId = async (recordId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pi.medicine_id,
            m.name AS medicine_name,
            m.strength,
            m.bhyt_covered,
            m.bhyt_price,
            m.bhyt_pay_rate,
            SUM(di.quantity_base) AS quantity_base,
            di.unit_price
         FROM prescriptions pr
         JOIN prescription_items pi ON pi.prescription_id = pr.id
         JOIN medicine_dispensing md ON md.prescription_id = pr.id AND md.status = 'completed'
         JOIN dispensing_items di ON di.dispensing_id = md.id AND di.prescription_item_id = pi.id
         JOIN medicines m ON m.id = pi.medicine_id
         WHERE pr.record_id = ?
           AND pr.status <> 'cancelled'
         GROUP BY pi.medicine_id, m.name, m.strength, m.bhyt_covered, m.bhyt_price, m.bhyt_pay_rate, di.unit_price
         HAVING SUM(di.quantity_base) > 0
         ORDER BY pi.medicine_id ASC`,
        [recordId]
    );
    return rows;
};

/**
 * Tạo hóa đơn mới trong bảng invoices (kèm ảnh chụp BHYT và patient_payable)
 */
export const createInvoice = async (
    executor,
    {
        invoiceCode,
        patientId,
        recordId = null,
        subtotal,
        discount = 0,
        total,
        bhytApplied = false,
        insuranceCardId = null,
        bhytCardNumber = null,
        bhytBenefitCode = null,
        bhytBenefitRate = 0,
        bhytRuleApplied = null,
        bhytFiveYearExempt = false,
        bhytBaseSalarySnapshot = null,
        bhytEligibleAmount = 0,
        bhytCoveredAmount = 0,
        patientPayable = total,
        bhytClaimStatus = 'none',
        status = 'unpaid',
        createdBy
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO invoices
         (invoice_code, patient_id, record_id, subtotal, discount, total,
          bhyt_applied, insurance_card_id, bhyt_card_number, bhyt_benefit_code,
          bhyt_benefit_rate, bhyt_rule_applied, bhyt_five_year_exempt,
          bhyt_base_salary_snapshot, bhyt_eligible_amount, bhyt_covered_amount,
          patient_payable, bhyt_claim_status, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            invoiceCode,
            patientId,
            recordId,
            subtotal,
            discount,
            total,
            bhytApplied ? 1 : 0,
            insuranceCardId,
            bhytCardNumber,
            bhytBenefitCode,
            bhytBenefitRate,
            bhytRuleApplied,
            bhytFiveYearExempt ? 1 : 0,
            bhytBaseSalarySnapshot,
            bhytEligibleAmount,
            bhytCoveredAmount,
            patientPayable,
            bhytClaimStatus,
            status,
            createdBy
        ]
    );
    return result.insertId;
};

/**
 * Thêm một dòng chi tiết dịch vụ hoặc thuốc vào bảng invoice_items (kèm ảnh chụp BHYT từng dòng)
 */
export const createInvoiceItem = async (
    executor,
    {
        invoiceId,
        itemType,
        serviceId = null,
        medicineId = null,
        description,
        quantity,
        unitPrice,
        lineTotal,
        bhytCovered = false,
        bhytUnitPrice = 0,
        bhytPayRate = 0,
        bhytEligibleTotal = 0,
        bhytCoveredTotal = 0,
        patientLineTotal = lineTotal
    }
) => {
    const [result] = await executor.execute(
        `INSERT INTO invoice_items
         (invoice_id, item_type, service_id, medicine_id, description, quantity, unit_price, line_total,
          bhyt_covered, bhyt_unit_price, bhyt_pay_rate, bhyt_eligible_total, bhyt_covered_total, patient_line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            invoiceId,
            itemType,
            serviceId,
            medicineId,
            description,
            quantity,
            unitPrice,
            lineTotal,
            bhytCovered ? 1 : 0,
            bhytUnitPrice,
            bhytPayRate,
            bhytEligibleTotal,
            bhytCoveredTotal,
            patientLineTotal
        ]
    );
    return result.insertId;
};

/**
 * Lấy và khóa dòng hóa đơn (FOR UPDATE) trong transaction để tránh race condition khi thu tiền / điều chỉnh
 */
export const findInvoiceByIdForUpdate = async (invoiceId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            invoice_code,
            patient_id,
            record_id,
            subtotal,
            discount,
            total,
            bhyt_applied,
            insurance_card_id,
            bhyt_card_number,
            bhyt_benefit_code,
            bhyt_benefit_rate,
            bhyt_rule_applied,
            bhyt_five_year_exempt,
            bhyt_base_salary_snapshot,
            bhyt_eligible_amount,
            bhyt_covered_amount,
            patient_payable,
            bhyt_claim_status,
            status,
            created_by,
            created_at,
            updated_at
         FROM invoices
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [invoiceId]
    );
    return rows[0] || null;
};

/**
 * Tính tổng số tiền đã thu của một hóa đơn từ bảng payments
 */
export const sumPaymentsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT COALESCE(SUM(amount), 0) AS total_paid
         FROM payments
         WHERE invoice_id = ?`,
        [invoiceId]
    );
    return Number(rows[0]?.total_paid || 0);
};

/**
 * Tính tổng số tiền đã hoàn (adj_type = 'refund') của một hóa đơn từ bảng invoice_adjustments
 */
export const sumRefundsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT COALESCE(SUM(amount), 0) AS total_refunded
         FROM invoice_adjustments
         WHERE invoice_id = ?
           AND adj_type = 'refund'`,
        [invoiceId]
    );
    return Number(rows[0]?.total_refunded || 0);
};

/**
 * Cập nhật trạng thái và/hoặc số tiền giảm giá, tổng tiền của hóa đơn
 */
export const updateInvoiceSummary = async (
    invoiceId,
    {
        status,
        discount = undefined,
        total = undefined,
        patientPayable = undefined,
        bhytClaimStatus = undefined
    },
    executor
) => {
    const setClauses = ['status = ?'];
    const params = [status];

    if (discount !== undefined) {
        setClauses.push('discount = ?');
        params.push(discount);
    }
    if (total !== undefined) {
        setClauses.push('total = ?');
        params.push(total);
    }
    if (patientPayable !== undefined) {
        setClauses.push('patient_payable = ?');
        params.push(patientPayable);
    }
    if (bhytClaimStatus !== undefined) {
        setClauses.push('bhyt_claim_status = ?');
        params.push(bhytClaimStatus);
    }

    params.push(invoiceId);
    await executor.execute(
        `UPDATE invoices
         SET ${setClauses.join(', ')}
         WHERE id = ?`,
        params
    );
};

/**
 * Ghi nhận một lần thanh toán (tiền mặt hoặc chuyển khoản) vào bảng payments
 */
export const createPayment = async (
    executor,
    { invoiceId, method, amount, referenceNo = null, receivedBy }
) => {
    const [result] = await executor.execute(
        `INSERT INTO payments
         (invoice_id, method, amount, reference_no, received_by)
         VALUES (?, ?, ?, ?, ?)`,
        [invoiceId, method, amount, referenceNo, receivedBy]
    );
    return result.insertId;
};

/**
 * Ghi nhận một bản ghi điều chỉnh hóa đơn (cancel/refund/discount/correction) vào bảng invoice_adjustments
 */
export const createAdjustment = async (
    executor,
    { invoiceId, adjType, amount = 0, reason, createdBy }
) => {
    const [result] = await executor.execute(
        `INSERT INTO invoice_adjustments
         (invoice_id, adj_type, amount, reason, created_by)
         VALUES (?, ?, ?, ?, ?)`,
        [invoiceId, adjType, amount, reason, createdBy]
    );
    return result.insertId;
};

/**
 * Tra cứu danh sách hóa đơn đa điều kiện (kèm tổng đã thanh toán và số dòng hàng)
 */
export const listInvoices = async (
    {
        patientIds = null,
        recordId = null,
        status = null,
        from = null,
        to = null,
        q = null,
        limit = 50
    } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (Array.isArray(patientIds)) {
        if (patientIds.length === 0) return [];
        conditions.push(`i.patient_id IN (${patientIds.map(() => '?').join(', ')})`);
        params.push(...patientIds);
    }

    if (recordId) {
        conditions.push('i.record_id = ?');
        params.push(recordId);
    }

    if (status) {
        conditions.push('i.status = ?');
        params.push(status);
    }

    if (from) {
        conditions.push('i.created_at >= ?');
        params.push(`${from} 00:00:00`);
    }

    if (to) {
        conditions.push('i.created_at <= ?');
        params.push(`${to} 23:59:59`);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(i.invoice_code LIKE ? OR p.full_name LIKE ? OR p.phone LIKE ? OR p.patient_code LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword);
    }

    // Giới hạn số lượng bản ghi trả về trong khoảng an toàn [1, 200]
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            i.id,
            i.invoice_code,
            i.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            i.record_id,
            i.subtotal,
            i.discount,
            i.total,
            i.bhyt_applied,
            i.insurance_card_id,
            i.bhyt_card_number,
            i.bhyt_benefit_code,
            i.bhyt_benefit_rate,
            i.bhyt_rule_applied,
            i.bhyt_five_year_exempt,
            i.bhyt_base_salary_snapshot,
            i.bhyt_eligible_amount,
            i.bhyt_covered_amount,
            i.patient_payable,
            i.bhyt_claim_status,
            i.status,
            i.created_by,
            u.full_name AS created_by_name,
            i.created_at,
            i.updated_at,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.invoice_id = i.id), 0) AS paid_amount,
            COALESCE((SELECT SUM(adj.amount) FROM invoice_adjustments adj WHERE adj.invoice_id = i.id AND adj.adj_type = 'refund'), 0) AS refunded_amount,
            (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
         JOIN users u ON u.id = i.created_by
         WHERE ${conditions.join(' AND ')}
         ORDER BY i.created_at DESC, i.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Lấy thông tin chi tiết 1 hóa đơn theo ID
 */
export const findInvoiceDetailById = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            i.id,
            i.invoice_code,
            i.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            p.user_id AS patient_user_id,
            i.record_id,
            i.subtotal,
            i.discount,
            i.total,
            i.bhyt_applied,
            i.insurance_card_id,
            i.bhyt_card_number,
            i.bhyt_benefit_code,
            i.bhyt_benefit_rate,
            i.bhyt_rule_applied,
            i.bhyt_five_year_exempt,
            i.bhyt_base_salary_snapshot,
            i.bhyt_eligible_amount,
            i.bhyt_covered_amount,
            i.patient_payable,
            i.bhyt_claim_status,
            i.status,
            i.created_by,
            u.full_name AS created_by_name,
            i.created_at,
            i.updated_at,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.invoice_id = i.id), 0) AS paid_amount,
            COALESCE((SELECT SUM(adj.amount) FROM invoice_adjustments adj WHERE adj.invoice_id = i.id AND adj.adj_type = 'refund'), 0) AS refunded_amount
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
         JOIN users u ON u.id = i.created_by
         WHERE i.id = ?
         LIMIT 1`,
        [invoiceId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách các dòng dịch vụ / thuốc của một hóa đơn
 */
export const listItemsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            id,
            invoice_id,
            item_type,
            service_id,
            medicine_id,
            description,
            quantity,
            unit_price,
            line_total,
            bhyt_covered,
            bhyt_unit_price,
            bhyt_pay_rate,
            bhyt_eligible_total,
            bhyt_covered_total,
            patient_line_total
         FROM invoice_items
         WHERE invoice_id = ?
         ORDER BY id ASC`,
        [invoiceId]
    );
    return rows;
};

/**
 * Lấy lịch sử thanh toán của một hóa đơn
 */
export const listPaymentsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            pay.id,
            pay.invoice_id,
            pay.method,
            pay.amount,
            pay.reference_no,
            pay.paid_at,
            pay.received_by,
            u.full_name AS received_by_name
         FROM payments pay
         JOIN users u ON u.id = pay.received_by
         WHERE pay.invoice_id = ?
         ORDER BY pay.paid_at ASC, pay.id ASC`,
        [invoiceId]
    );
    return rows;
};

/**
 * Lấy lịch sử điều chỉnh / hủy / hoàn tiền của một hóa đơn
 */
export const listAdjustmentsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            adj.id,
            adj.invoice_id,
            adj.adj_type,
            adj.amount,
            adj.reason,
            adj.created_by,
            u.full_name AS created_by_name,
            adj.created_at
         FROM invoice_adjustments adj
         JOIN users u ON u.id = adj.created_by
         WHERE adj.invoice_id = ?
         ORDER BY adj.created_at ASC, adj.id ASC`,
        [invoiceId]
    );
    return rows;
};

/**
 * Lấy danh sách lượt khám đã xác nhận (confirmed) chưa có hóa đơn hiệu lực để lễ tân chọn khi lập hóa đơn
 * (chỉ trả thông tin hành chính + trạng thái đơn thuốc, không lộ nội dung bệnh án)
 */
export const listBillableRecords = async ({ patientId = null, limit = 50 } = {}, executor = pool) => {
    const conditions = [
        "mr.status = 'confirmed'",
        'mr.deleted_at IS NULL',
        "NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.record_id = mr.id AND inv.status <> 'cancelled')"
    ];
    const params = [];
    if (patientId) {
        conditions.push('mr.patient_id = ?');
        params.push(patientId);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const [rows] = await executor.execute(
        `SELECT
            mr.id AS record_id,
            mr.patient_id,
            p.patient_code,
            p.full_name AS patient_name,
            p.phone AS patient_phone,
            DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i') AS visit_date,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
            s.name AS specialty_name,
            pr.id AS prescription_id,
            pr.status AS prescription_status
         FROM medical_records mr
         JOIN patients p ON p.id = mr.patient_id
         LEFT JOIN doctors d ON d.id = mr.doctor_id
         LEFT JOIN users du ON du.id = d.user_id
         LEFT JOIN specialties s ON s.id = d.specialty_id
         LEFT JOIN prescriptions pr ON pr.record_id = mr.id AND pr.status <> 'cancelled'
         WHERE ${conditions.join(' AND ')}
         ORDER BY mr.visit_date DESC, mr.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

// =====================================================================
// VNPAY-QR TRANSACTIONS (vnpay_transactions)
// =====================================================================

/**
 * Đánh dấu hết hạn ('expired') cho các giao dịch VNPAY-QR đang 'pending' đã quá expires_at của hóa đơn
 */
export const expireStalePendingVnpayByInvoiceId = async (invoiceId, executor) => {
    await executor.execute(
        `UPDATE vnpay_transactions
         SET status = 'expired'
         WHERE invoice_id = ?
           AND status = 'pending'
           AND expires_at <= NOW()`,
        [invoiceId]
    );
};

/**
 * Tìm và khóa (FOR UPDATE) giao dịch VNPAY-QR đang 'pending' còn hiệu lực mới nhất của hóa đơn
 */
export const findActivePendingVnpayByInvoiceIdForUpdate = async (invoiceId, executor) => {
    const [rows] = await executor.execute(
        `SELECT *
         FROM vnpay_transactions
         WHERE invoice_id = ?
           AND status = 'pending'
           AND expires_at > NOW()
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [invoiceId]
    );
    return rows[0] || null;
};

/**
 * Tạo bản ghi giao dịch thanh toán VNPAY-QR mới với trạng thái ban đầu 'pending' trong bảng vnpay_transactions
 */
export const createVnpayTransaction = async (
    executor,
    { invoiceId, txnRef, amount, vnpAmount, bankCode, paymentUrl, createdBy, expiresAt }
) => {
    const [result] = await executor.execute(
        `INSERT INTO vnpay_transactions
         (invoice_id, txn_ref, amount, vnp_amount, bank_code, payment_url, status, created_by, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [invoiceId, txnRef, amount, vnpAmount, bankCode, paymentUrl, createdBy, expiresAt]
    );
    return result.insertId;
};

/**
 * Tìm và khóa (FOR UPDATE) giao dịch VNPAY-QR theo mã tham chiếu txn_ref để xử lý IPN an toàn đồng thời
 */
export const findVnpayTransactionByTxnRefForUpdate = async (txnRef, executor) => {
    const [rows] = await executor.execute(
        `SELECT *
         FROM vnpay_transactions
         WHERE txn_ref = ?
         LIMIT 1
         FOR UPDATE`,
        [txnRef]
    );
    return rows[0] || null;
};

/**
 * Tra cứu giao dịch VNPAY-QR theo mã tham chiếu txn_ref trong bảng vnpay_transactions
 */
export const findVnpayTransactionByTxnRef = async (txnRef, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT *
         FROM vnpay_transactions
         WHERE txn_ref = ?
         LIMIT 1`,
        [txnRef]
    );
    return rows[0] || null;
};

/**
 * Cập nhật các trường trạng thái / phản hồi VNPay của giao dịch trong bảng vnpay_transactions theo ID
 */
export const updateVnpayTransactionById = async (id, fields, executor) => {
    const sets = [];
    const params = [];
    for (const [col, val] of Object.entries(fields)) {
        sets.push(`${col} = ?`);
        params.push(val);
    }
    if (sets.length === 0) return;
    params.push(id);
    await executor.execute(
        `UPDATE vnpay_transactions SET ${sets.join(', ')} WHERE id = ?`,
        params
    );
};

/**
 * Lấy danh sách tối đa 10 giao dịch VNPAY-QR gần nhất của một hóa đơn từ bảng vnpay_transactions
 */
export const listVnpayTransactionsByInvoiceId = async (invoiceId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT *
         FROM vnpay_transactions
         WHERE invoice_id = ?
         ORDER BY id DESC
         LIMIT 10`,
        [invoiceId]
    );
    return rows;
};
