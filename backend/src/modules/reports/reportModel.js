import pool from '../../config/database.js';

/**
 * Lấy các chỉ số KPI tổng quan và cảnh báo vận hành cho Dashboard Admin từ các bảng `patients`, `doctors`, `appointments`, `medical_records`, `payments`, `invoices`, `invoice_adjustments`, `emergency_requests`, `medicine_batches`, `medicines`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Số liệu tổng hợp cho màn hình tổng quan Admin.
 */
export const getDashboardSummary = async (executor = pool) => {
    const [
        [patientRows],
        [doctorRows],
        [todayApptRows],
        [todayVisitRows],
        [revenueRows],
        [sosRows],
        [batchAlertRows],
        [lowStockRows]
    ] = await Promise.all([
        executor.execute(
            `SELECT COUNT(*) AS total_patients FROM patients WHERE deleted_at IS NULL`
        ),
        executor.execute(
            `SELECT COUNT(*) AS active_doctors
             FROM doctors d
             JOIN users u ON u.id = d.user_id
             WHERE d.is_active = 1 AND d.deleted_at IS NULL AND u.is_active = 1 AND u.deleted_at IS NULL`
        ),
        executor.execute(
            `SELECT status, COUNT(*) AS cnt
             FROM appointments
             WHERE DATE(start_time) = CURDATE()
             GROUP BY status`
        ),
        executor.execute(
            `SELECT COUNT(*) AS completed_visits
             FROM medical_records
             WHERE DATE(visit_date) = CURDATE()
               AND status = 'confirmed'
               AND deleted_at IS NULL`
        ),
        executor.execute(
            `SELECT
                COALESCE(SUM(IF(DATE(p.paid_at) = CURDATE(), p.amount, 0)), 0)
                - COALESCE((
                    SELECT SUM(ia.amount)
                    FROM invoice_adjustments ia
                    JOIN invoices inv2 ON inv2.id = ia.invoice_id
                    WHERE ia.adj_type = 'refund' AND inv2.status <> 'cancelled' AND DATE(ia.created_at) = CURDATE()
                ), 0) AS today_revenue,
                COALESCE(SUM(IF(YEAR(p.paid_at) = YEAR(CURDATE()) AND MONTH(p.paid_at) = MONTH(CURDATE()), p.amount, 0)), 0)
                - COALESCE((
                    SELECT SUM(ia.amount)
                    FROM invoice_adjustments ia
                    JOIN invoices inv2 ON inv2.id = ia.invoice_id
                    WHERE ia.adj_type = 'refund' AND inv2.status <> 'cancelled'
                      AND YEAR(ia.created_at) = YEAR(CURDATE()) AND MONTH(ia.created_at) = MONTH(CURDATE())
                ), 0) AS month_revenue
             FROM payments p
             JOIN invoices inv ON inv.id = p.invoice_id
             WHERE inv.status <> 'cancelled'`
        ),
        executor.execute(
            `SELECT
                COUNT(*) AS open_sos,
                COALESCE(SUM(IF(due_at IS NOT NULL AND due_at < NOW(), 1, 0)), 0) AS overdue_sos
             FROM emergency_requests
             WHERE status IN ('new', 'processing')`
        ),
        executor.execute(
            `SELECT
                COALESCE(SUM(IF(expiry_date < CURDATE(), 1, 0)), 0) AS expired_batches,
                COALESCE(SUM(IF(expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY), 1, 0)), 0) AS expiring_30_batches
             FROM medicine_batches
             WHERE qty_remaining > 0`
        ),
        executor.execute(
            `SELECT COUNT(*) AS low_stock_count
             FROM (
                 SELECT m.id, m.min_stock,
                        COALESCE(SUM(IF(mb.expiry_date >= CURDATE(), mb.qty_remaining, 0)), 0) AS usable_stock
                 FROM medicines m
                 LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
                 WHERE m.deleted_at IS NULL AND m.is_active = 1
                 GROUP BY m.id, m.min_stock
                 HAVING usable_stock <= m.min_stock
             ) AS t`
        )
    ]);

    return {
        totalPatients: Number(patientRows[0]?.total_patients || 0),
        activeDoctors: Number(doctorRows[0]?.active_doctors || 0),
        todayAppointmentsByStatus: todayApptRows,
        todayCompletedVisits: Number(todayVisitRows[0]?.completed_visits || 0),
        todayRevenue: Number(revenueRows[0]?.today_revenue || 0),
        monthRevenue: Number(revenueRows[0]?.month_revenue || 0),
        openSosCount: Number(sosRows[0]?.open_sos || 0),
        overdueSosCount: Number(sosRows[0]?.overdue_sos || 0),
        expiredBatchesCount: Number(batchAlertRows[0]?.expired_batches || 0),
        expiringSoonBatchesCount: Number(batchAlertRows[0]?.expiring_30_batches || 0),
        lowStockMedicinesCount: Number(lowStockRows[0]?.low_stock_count || 0)
    };
};

/**
 * Báo cáo lượt khám đã xác nhận từ `medical_records`, `doctors`, `users`, `specialties` theo khoảng ngày (DB lưu DATETIME theo +07:00).
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Số liệu lượt khám theo ngày, chuyên khoa và bác sĩ.
 */
export const getVisitsReport = async ({ from, to }, executor = pool) => {
    const startDt = `${from} 00:00:00`;
    const endDt = `${to} 23:59:59`;

    const [[byDate], [bySpecialty], [byDoctor]] = await Promise.all([
        executor.execute(
            `SELECT DATE_FORMAT(visit_date, '%Y-%m-%d') AS date, COUNT(*) AS count
             FROM medical_records
             WHERE status = 'confirmed' AND deleted_at IS NULL
               AND visit_date BETWEEN ? AND ?
             GROUP BY DATE_FORMAT(visit_date, '%Y-%m-%d')
             ORDER BY date ASC`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT s.id AS specialty_id, s.name AS specialty_name, COUNT(*) AS count
             FROM medical_records mr
             JOIN doctors d ON d.id = mr.doctor_id
             JOIN specialties s ON s.id = d.specialty_id
             WHERE mr.status = 'confirmed' AND mr.deleted_at IS NULL
               AND mr.visit_date BETWEEN ? AND ?
             GROUP BY s.id, s.name
             ORDER BY count DESC`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT
                d.id AS doctor_id,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, u.full_name)), ''), u.full_name) AS doctor_name,
                s.name AS specialty_name,
                COUNT(*) AS count
             FROM medical_records mr
             JOIN doctors d ON d.id = mr.doctor_id
             JOIN users u ON u.id = d.user_id
             JOIN specialties s ON s.id = d.specialty_id
             WHERE mr.status = 'confirmed' AND mr.deleted_at IS NULL
               AND mr.visit_date BETWEEN ? AND ?
             GROUP BY d.id, doctor_name, s.name
             ORDER BY count DESC`,
            [startDt, endDt]
        )
    ]);

    return { byDate, bySpecialty, byDoctor };
};

/**
 * Báo cáo lịch hẹn từ bảng `appointments` theo trạng thái, kênh đặt và ngày (DB lưu DATETIME theo +07:00).
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Thống kê lịch hẹn theo `byStatus`, `bySource`, `byDate`.
 */
export const getAppointmentsReport = async ({ from, to }, executor = pool) => {
    const startDt = `${from} 00:00:00`;
    const endDt = `${to} 23:59:59`;

    const [[byStatus], [bySource], [byDate]] = await Promise.all([
        executor.execute(
            `SELECT status, COUNT(*) AS count
             FROM appointments
             WHERE start_time BETWEEN ? AND ?
             GROUP BY status`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT source, COUNT(*) AS count
             FROM appointments
             WHERE start_time BETWEEN ? AND ?
             GROUP BY source`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT DATE_FORMAT(start_time, '%Y-%m-%d') AS date, COUNT(*) AS count
             FROM appointments
             WHERE start_time BETWEEN ? AND ?
             GROUP BY DATE_FORMAT(start_time, '%Y-%m-%d')
             ORDER BY date ASC`,
            [startDt, endDt]
        )
    ]);

    return { byStatus, bySource, byDate };
};

/**
 * Báo cáo doanh thu theo giờ Việt Nam (+07:00) từ `payments`, `invoices`, `invoice_adjustments`, `invoice_items`:
 * - Thực thu từ `payments` (bỏ qua hóa đơn đã hủy `cancelled`)
 * - Trừ hoàn tiền từ `invoice_adjustments` (`adj_type = 'refund'`, bỏ qua hóa đơn hủy)
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Thống kê thu, hoàn tiền, doanh thu theo loại dịch vụ và công nợ BHYT chờ duyệt.
 */
export const getRevenueReport = async ({ from, to }, executor = pool) => {
    const startDt = `${from} 00:00:00`;
    const endDt = `${to} 23:59:59`;

    const [[byMethod], [collectedByDate], [refundedByDate], [byItemType], [bhytClaimRows]] = await Promise.all([
        executor.execute(
            `SELECT p.method, COALESCE(SUM(p.amount), 0) AS amount, COUNT(*) AS transaction_count
             FROM payments p
             JOIN invoices inv ON inv.id = p.invoice_id
             WHERE inv.status <> 'cancelled'
               AND p.paid_at BETWEEN ? AND ?
             GROUP BY p.method`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT DATE_FORMAT(p.paid_at, '%Y-%m-%d') AS date,
                    COALESCE(SUM(p.amount), 0) AS amount
             FROM payments p
             JOIN invoices inv ON inv.id = p.invoice_id
             WHERE inv.status <> 'cancelled'
               AND p.paid_at BETWEEN ? AND ?
             GROUP BY DATE_FORMAT(p.paid_at, '%Y-%m-%d')
             ORDER BY date ASC`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT DATE_FORMAT(ia.created_at, '%Y-%m-%d') AS date,
                    COALESCE(SUM(ia.amount), 0) AS amount
             FROM invoice_adjustments ia
             JOIN invoices inv ON inv.id = ia.invoice_id
             WHERE ia.adj_type = 'refund'
               AND inv.status <> 'cancelled'
               AND ia.created_at BETWEEN ? AND ?
             GROUP BY DATE_FORMAT(ia.created_at, '%Y-%m-%d')
             ORDER BY date ASC`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT ii.item_type, COALESCE(SUM(ii.patient_line_total), 0) AS amount
             FROM invoice_items ii
             JOIN invoices inv ON inv.id = ii.invoice_id
             WHERE inv.status IN ('paid', 'partial')
               AND inv.created_at BETWEEN ? AND ?
             GROUP BY ii.item_type`,
            [startDt, endDt]
        ),
        executor.execute(
            `SELECT
                COALESCE(SUM(bhyt_covered_amount), 0) AS pending_claim_amount,
                COUNT(*) AS bhyt_invoice_count
             FROM invoices
             WHERE bhyt_applied = 1
               AND bhyt_claim_status = 'pending'
               AND status <> 'cancelled'
               AND created_at BETWEEN ? AND ?`,
            [startDt, endDt]
        )
    ]);

    return {
        byMethod,
        collectedByDate,
        refundedByDate,
        byItemType,
        bhytPendingClaim: Number(bhytClaimRows[0]?.pending_claim_amount || 0),
        bhytInvoiceCount: Number(bhytClaimRows[0]?.bhyt_invoice_count || 0)
    };
};

/**
 * Báo cáo tồn kho dược, thuốc dưới định mức và các lô sắp/đã hết hạn từ `medicines` và `medicine_batches`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Danh sách tồn kho từng thuốc, lô cảnh báo 60 ngày và tổng giá trị tồn khả dụng.
 */
export const getInventoryReport = async (executor = pool) => {
    const [[medicineStocks], [alertBatches], [valueRows]] = await Promise.all([
        executor.execute(
            `SELECT
                m.id,
                m.code,
                m.name,
                m.min_stock,
                m.sale_price,
                COALESCE(SUM(IF(mb.expiry_date >= CURDATE(), mb.qty_remaining, 0)), 0) AS usable_stock,
                COALESCE(SUM(IF(mb.expiry_date < CURDATE(), mb.qty_remaining, 0)), 0) AS expired_stock
             FROM medicines m
             LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
             WHERE m.deleted_at IS NULL AND m.is_active = 1
             GROUP BY m.id, m.code, m.name, m.min_stock, m.sale_price
             ORDER BY usable_stock ASC, m.id ASC`
        ),
        executor.execute(
            `SELECT
                mb.id,
                mb.batch_no,
                mb.medicine_id,
                m.code AS medicine_code,
                m.name AS medicine_name,
                DATE_FORMAT(mb.expiry_date, '%Y-%m-%d') AS expiry_date,
                DATEDIFF(mb.expiry_date, CURDATE()) AS days_left,
                mb.qty_remaining,
                mb.import_price
             FROM medicine_batches mb
             JOIN medicines m ON m.id = mb.medicine_id
             WHERE mb.qty_remaining > 0
               AND mb.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 60 DAY)
             ORDER BY mb.expiry_date ASC`
        ),
        executor.execute(
            `SELECT COALESCE(SUM(qty_remaining * import_price), 0) AS usable_stock_value
             FROM medicine_batches
             WHERE qty_remaining > 0 AND expiry_date >= CURDATE()`
        )
    ]);

    return {
        medicineStocks,
        alertBatches,
        usableStockValue: Number(valueRows[0]?.usable_stock_value || 0)
    };
};

/**
 * Lấy dữ liệu tổng hợp trong ngày cho Dashboard Lễ tân / Thu ngân từ `appointments`, `queue_tickets`, `invoices`, `payments`, `waitlist_entries`, `emergency_requests`.
 * @param {string} todayStr - Ngày hiện tại định dạng `YYYY-MM-DD`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Thống kê và danh sách lịch hẹn/SOS nổi bật trong ngày.
 */
export const getReceptionistDashboardSummary = async (todayStr, executor = pool) => {
    const dayStart = `${todayStr} 00:00:00`;
    const dayEnd = `${todayStr} 23:59:59`;

    const [
        [todayApptRows],
        [todayQueueRows],
        [unpaidInvRows],
        [todayPaymentRows],
        [waitlistRows],
        [sosAlertRows],
        [upcomingAppts],
        [activeSosList]
    ] = await Promise.all([
        executor.execute(
            `SELECT status, COUNT(*) AS cnt
             FROM appointments
             WHERE start_time BETWEEN ? AND ?
             GROUP BY status`,
            [dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT status, COUNT(*) AS cnt
             FROM queue_tickets
             WHERE queue_date = ?
             GROUP BY status`,
            [todayStr]
        ),
        executor.execute(
            `SELECT
                COUNT(*) AS unpaid_count,
                COALESCE(SUM(GREATEST(i.patient_payable - COALESCE(p.paid, 0), 0)), 0) AS unpaid_remaining
             FROM invoices i
             LEFT JOIN (
                 SELECT invoice_id, SUM(amount) AS paid
                 FROM payments
                 GROUP BY invoice_id
             ) p ON p.invoice_id = i.id
             WHERE i.status IN ('unpaid', 'partial')`
        ),
        executor.execute(
            `SELECT method, COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS tx_count
             FROM payments
             WHERE paid_at BETWEEN ? AND ?
             GROUP BY method`,
            [dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT COUNT(*) AS waiting_count
             FROM waitlist_entries
             WHERE status = 'waiting'
               AND desired_date >= ?`,
            [todayStr]
        ),
        executor.execute(
            `SELECT
                COUNT(*) AS open_sos,
                COALESCE(SUM(IF(due_at IS NOT NULL AND due_at < NOW(), 1, 0)), 0) AS overdue_sos
             FROM emergency_requests
             WHERE status IN ('new', 'processing', 'contacted')`
        ),
        executor.execute(
            `SELECT
                a.id,
                a.appointment_code,
                a.patient_id,
                p.full_name AS patient_name,
                p.phone AS patient_phone,
                a.doctor_id,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
                s.name AS specialty_name,
                DATE_FORMAT(a.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
                a.status,
                a.source
             FROM appointments a
             JOIN patients p ON p.id = a.patient_id
             JOIN doctors d ON d.id = a.doctor_id
             JOIN users du ON du.id = d.user_id
             JOIN specialties s ON s.id = d.specialty_id
             WHERE a.start_time BETWEEN ? AND ?
               AND a.status IN ('pending', 'confirmed')
             ORDER BY a.start_time ASC, a.id ASC
             LIMIT 8`,
            [dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT
                id,
                request_code,
                contact_name,
                contact_phone,
                location_text,
                status,
                created_at,
                due_at,
                CASE
                    WHEN due_at IS NOT NULL AND due_at < NOW() THEN 1
                    ELSE 0
                END AS is_overdue
             FROM emergency_requests
             WHERE status IN ('new', 'processing', 'contacted')
             ORDER BY
                FIELD(status, 'new', 'processing', 'contacted'),
                is_overdue DESC,
                created_at DESC
             LIMIT 5`
        )
    ]);

    return {
        todayApptRows,
        todayQueueRows,
        unpaidInvoicesCount: Number(unpaidInvRows[0]?.unpaid_count || 0),
        unpaidInvoicesAmount: Number(unpaidInvRows[0]?.unpaid_remaining || 0),
        todayPaymentRows,
        activeWaitlistCount: Number(waitlistRows[0]?.waiting_count || 0),
        openSosCount: Number(sosAlertRows[0]?.open_sos || 0),
        overdueSosCount: Number(sosAlertRows[0]?.overdue_sos || 0),
        upcomingAppts,
        activeSosList
    };
};

/**
 * Tìm `doctor_id` trong bảng `doctors` gắn với `user_id` của bác sĩ đang đăng nhập.
 * @param {number|string} userId - ID tài khoản người dùng.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<number|null>} ID bác sĩ hoặc null nếu không tìm thấy.
 */
export const findDoctorIdByUserId = async (userId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id FROM doctors WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
        [userId]
    );
    return rows[0]?.id || null;
};

/**
 * Lấy dữ liệu thống kê ca khám trong ngày cho Dashboard Bác sĩ từ `appointments`, `queue_tickets`, `medical_records`, `lab_orders`.
 * @param {number|string} doctorId - ID bác sĩ.
 * @param {string} todayStr - Ngày hiện tại định dạng `YYYY-MM-DD`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Thống kê lịch hẹn, hàng chờ, xét nghiệm và hồ sơ nháp gần đây.
 */
export const getDoctorDashboardSummary = async (doctorId, todayStr, executor = pool) => {
    const dayStart = `${todayStr} 00:00:00`;
    const dayEnd = `${todayStr} 23:59:59`;

    const [
        [todayApptRows],
        [todayQueueRows],
        [todayConfirmedRows],
        [draftCountRows],
        [labRows],
        [upcomingQueue],
        [recentDraftRecords]
    ] = await Promise.all([
        executor.execute(
            `SELECT status, COUNT(*) AS cnt
             FROM appointments
             WHERE doctor_id = ?
               AND start_time BETWEEN ? AND ?
             GROUP BY status`,
            [doctorId, dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT status, COUNT(*) AS cnt
             FROM queue_tickets
             WHERE doctor_id = ?
               AND queue_date = ?
             GROUP BY status`,
            [doctorId, todayStr]
        ),
        executor.execute(
            `SELECT COUNT(*) AS completed_today
             FROM medical_records
             WHERE doctor_id = ?
               AND status = 'confirmed'
               AND deleted_at IS NULL
               AND visit_date BETWEEN ? AND ?`,
            [doctorId, dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT COUNT(*) AS draft_count
             FROM medical_records
             WHERE doctor_id = ?
               AND status = 'draft'
               AND deleted_at IS NULL`,
            [doctorId]
        ),
        executor.execute(
            `SELECT
                COALESCE(SUM(IF(lo.status = 'ordered', 1, 0)), 0) AS pending_labs,
                COALESCE(SUM(IF(lo.status = 'done' AND lo.resulted_at BETWEEN ? AND ?, 1, 0)), 0) AS returned_today_labs
             FROM lab_orders lo
             JOIN medical_records mr ON mr.id = lo.record_id
             WHERE mr.doctor_id = ?
               AND mr.deleted_at IS NULL`,
            [dayStart, dayEnd, doctorId]
        ),
        executor.execute(
            `SELECT
                qt.id,
                qt.ticket_number,
                qt.status,
                qt.priority,
                qt.patient_id,
                p.patient_code,
                p.full_name AS patient_name,
                qt.appointment_id,
                qt.checked_in_at
             FROM queue_tickets qt
             JOIN patients p ON p.id = qt.patient_id
             WHERE qt.doctor_id = ?
               AND qt.queue_date = ?
               AND qt.status IN ('in_progress', 'called', 'waiting')
             ORDER BY
                FIELD(qt.status, 'in_progress', 'called', 'waiting'),
                qt.priority DESC,
                qt.ticket_number ASC
             LIMIT 8`,
            [doctorId, todayStr]
        ),
        executor.execute(
            `SELECT
                mr.id,
                mr.patient_id,
                p.patient_code,
                p.full_name AS patient_name,
                mr.chief_complaint,
                DATE_FORMAT(mr.visit_date, '%Y-%m-%d %H:%i:%s') AS visit_date
             FROM medical_records mr
             JOIN patients p ON p.id = mr.patient_id
             WHERE mr.doctor_id = ?
               AND mr.status = 'draft'
               AND mr.deleted_at IS NULL
             ORDER BY mr.visit_date DESC, mr.id DESC
             LIMIT 5`,
            [doctorId]
        )
    ]);

    return {
        todayApptRows,
        todayQueueRows,
        todayExamsCompleted: Number(todayConfirmedRows[0]?.completed_today || 0),
        draftRecordsCount: Number(draftCountRows[0]?.draft_count || 0),
        pendingLabOrdersCount: Number(labRows[0]?.pending_labs || 0),
        returnedTodayLabOrdersCount: Number(labRows[0]?.returned_today_labs || 0),
        upcomingQueue,
        recentDraftRecords
    };
};

/**
 * Lấy dữ liệu tổng hợp trong ngày cho Dashboard Dược sĩ từ `prescriptions`, `medicine_dispensing`, `prescription_items`.
 * @param {string} todayStr - Ngày hiện tại định dạng `YYYY-MM-DD`.
 * @param {object} [executor=pool] - Kết nối/pool thực thi truy vấn.
 * @returns {Promise<object>} Số đơn chờ cấp phát, số phiếu đã xuất hôm nay và danh sách đơn chờ.
 */
export const getPharmacistDashboardSummary = async (todayStr, executor = pool) => {
    const dayStart = `${todayStr} 00:00:00`;
    const dayEnd = `${todayStr} 23:59:59`;

    const [[pendingCountRows], [todayDispRows], [pendingPrescriptions]] = await Promise.all([
        executor.execute(
            `SELECT
                COALESCE(SUM(IF(status = 'issued', 1, 0)), 0) AS issued_count,
                COALESCE(SUM(IF(status = 'partially_dispensed', 1, 0)), 0) AS partial_count
             FROM prescriptions
             WHERE status IN ('issued', 'partially_dispensed')`
        ),
        executor.execute(
            `SELECT COUNT(*) AS completed_today
             FROM medicine_dispensing
             WHERE status = 'completed'
               AND dispensed_at BETWEEN ? AND ?`,
            [dayStart, dayEnd]
        ),
        executor.execute(
            `SELECT
                pr.id,
                pr.record_id,
                pr.patient_id,
                p.patient_code,
                p.full_name AS patient_name,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', d.title, du.full_name)), ''), du.full_name) AS doctor_name,
                pr.status,
                pr.created_at,
                (SELECT COUNT(*) FROM prescription_items pi WHERE pi.prescription_id = pr.id) AS item_count
             FROM prescriptions pr
             JOIN patients p ON p.id = pr.patient_id
             JOIN doctors d ON d.id = pr.doctor_id
             JOIN users du ON du.id = d.user_id
             WHERE pr.status IN ('issued', 'partially_dispensed')
             ORDER BY pr.created_at ASC, pr.id ASC
             LIMIT 8`
        )
    ]);

    return {
        issuedPrescriptionsCount: Number(pendingCountRows[0]?.issued_count || 0),
        partiallyDispensedCount: Number(pendingCountRows[0]?.partial_count || 0),
        todayDispensingsCount: Number(todayDispRows[0]?.completed_today || 0),
        pendingPrescriptions
    };
};
