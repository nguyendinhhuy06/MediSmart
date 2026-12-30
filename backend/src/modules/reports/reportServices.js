import * as reportModel from './reportModel.js';
import * as logServices from '../logs/logServices.js';
import { createHttpError } from '../../shared/dbHelpers.js';

/**
 * Dashboard tổng quan Admin (KPI + cảnh báo vận hành + 8 hoạt động gần nhất).
 * @returns {Promise<object>} Dữ liệu KPI, cảnh báo và nhật ký hoạt động gần đây.
 */
export const getAdminDashboardOverview = async () => {
    const [summary, recentActivities] = await Promise.all([
        reportModel.getDashboardSummary(),
        logServices.listAuditLogs({ limit: 8 })
    ]);

    const todayApptMap = {};
    let todayAppointmentsTotal = 0;
    for (const row of summary.todayAppointmentsByStatus) {
        const cnt = Number(row.cnt);
        todayApptMap[row.status] = cnt;
        todayAppointmentsTotal += cnt;
    }

    return {
        kpis: {
            totalPatients: summary.totalPatients,
            activeDoctors: summary.activeDoctors,
            todayAppointmentsTotal,
            todayAppointmentsByStatus: todayApptMap,
            todayCompletedVisits: summary.todayCompletedVisits,
            todayRevenue: summary.todayRevenue,
            monthRevenue: summary.monthRevenue
        },
        alerts: {
            openSosCount: summary.openSosCount,
            overdueSosCount: summary.overdueSosCount,
            lowStockMedicinesCount: summary.lowStockMedicinesCount,
            expiringSoonBatchesCount: summary.expiringSoonBatchesCount,
            expiredBatchesCount: summary.expiredBatchesCount
        },
        recentActivities
    };
};

/**
 * Báo cáo thống kê lượt khám theo ngày, chuyên khoa và bác sĩ.
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @returns {Promise<object>} Tổng lượt khám và phân rã theo ngày/chuyên khoa/bác sĩ.
 */
export const getVisitsReport = async ({ from, to }) => {
    const { byDate, bySpecialty, byDoctor } = await reportModel.getVisitsReport({ from, to });
    const totalVisits = byDate.reduce((sum, r) => sum + Number(r.count), 0);

    return {
        range: { from, to },
        totalVisits,
        byDate: byDate.map((r) => ({ date: r.date, count: Number(r.count) })),
        bySpecialty: bySpecialty.map((r) => ({
            specialtyId: r.specialty_id,
            specialtyName: r.specialty_name,
            count: Number(r.count)
        })),
        byDoctor: byDoctor.map((r) => ({
            doctorId: r.doctor_id,
            doctorName: r.doctor_name,
            specialtyName: r.specialty_name,
            count: Number(r.count)
        }))
    };
};

/**
 * Báo cáo thống kê lịch hẹn, kênh đặt & tỷ lệ hủy/vắng mặt.
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @returns {Promise<object>} Thống kê lịch hẹn và `cancellationRatePercent`.
 */
export const getAppointmentsReport = async ({ from, to }) => {
    const { byStatus, bySource, byDate } = await reportModel.getAppointmentsReport({ from, to });

    const statusCounts = {};
    let total = 0;
    for (const r of byStatus) {
        const cnt = Number(r.count);
        statusCounts[r.status] = cnt;
        total += cnt;
    }

    const cancelled = (statusCounts.cancelled || 0) + (statusCounts.no_show || 0);
    const cancellationRate = total > 0 ? Math.round((cancelled / total) * 10000) / 100 : 0;

    return {
        range: { from, to },
        totalAppointments: total,
        cancellationRatePercent: cancellationRate,
        byStatus: statusCounts,
        bySource: bySource.map((r) => ({ source: r.source, count: Number(r.count) })),
        byDate: byDate.map((r) => ({ date: r.date, count: Number(r.count) }))
    };
};

/**
 * Báo cáo thống kê doanh thu (tiền thực thu trừ hoàn tiền, không tính hóa đơn hủy, gom theo ngày VN UTC+7).
 * @param {object} range - Khoảng ngày `{ from, to }`.
 * @returns {Promise<object>} Tổng thu, tổng hoàn, doanh thu thuần, phân rã theo phương thức, loại dịch vụ và ngày.
 */
export const getRevenueReport = async ({ from, to }) => {
    const {
        byMethod,
        collectedByDate,
        refundedByDate,
        byItemType,
        bhytPendingClaim = 0,
        bhytInvoiceCount = 0
    } = await reportModel.getRevenueReport({ from, to });

    const grossCollected = byMethod.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const totalRefunded = refundedByDate.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const netRevenue = Math.round((grossCollected - totalRefunded) * 100) / 100;

    const dateMap = new Map();
    for (const r of collectedByDate) {
        dateMap.set(r.date, {
            date: r.date,
            collected: Number(r.amount || 0),
            refunded: 0
        });
    }
    for (const r of refundedByDate) {
        const entry = dateMap.get(r.date) || { date: r.date, collected: 0, refunded: 0 };
        entry.refunded = Number(r.amount || 0);
        dateMap.set(r.date, entry);
    }

    const byDate = Array.from(dateMap.values())
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((d) => {
            const net = Math.round((d.collected - d.refunded) * 100) / 100;
            return {
                date: d.date,
                collected: d.collected,
                refunded: d.refunded,
                netRevenue: net,
                amount: net
            };
        });

    return {
        range: { from, to },
        grossCollected,
        totalRefunded,
        netRevenue,
        totalCollected: netRevenue,
        bhytPendingClaim,
        bhytInvoiceCount,
        byPaymentMethod: byMethod.map((r) => ({
            method: r.method,
            amount: Number(r.amount),
            transactionCount: Number(r.transaction_count)
        })),
        byItemType: byItemType.map((r) => ({
            itemType: r.item_type,
            amount: Number(r.amount)
        })),
        byDate
    };
};

/**
 * Báo cáo tồn kho dược & hạn dùng lô thuốc.
 * @returns {Promise<object>} Tổng hợp tồn kho, danh sách thuốc dưới định mức và lô sắp/đã hết hạn.
 */
export const getInventoryReport = async () => {
    const { medicineStocks, alertBatches, usableStockValue } =
        await reportModel.getInventoryReport();

    const lowStockMedicines = [];
    let outOfStockCount = 0;

    for (const m of medicineStocks) {
        const usable = Number(m.usable_stock);
        const minStock = Number(m.min_stock);
        if (usable <= 0) outOfStockCount += 1;
        if (usable <= minStock) {
            lowStockMedicines.push({
                id: m.id,
                code: m.code,
                name: m.name,
                minStock,
                usableStock: usable,
                expiredStock: Number(m.expired_stock),
                salePrice: Number(m.sale_price)
            });
        }
    }

    let expiredWithStockCount = 0;
    let expiring30DaysCount = 0;
    const batches = alertBatches.map((b) => {
        const daysLeft = Number(b.days_left);
        if (daysLeft < 0) expiredWithStockCount += 1;
        else if (daysLeft <= 30) expiring30DaysCount += 1;

        return {
            id: b.id,
            batchNo: b.batch_no,
            medicineId: b.medicine_id,
            medicineCode: b.medicine_code,
            medicineName: b.medicine_name,
            expiryDate: b.expiry_date,
            daysLeft,
            qtyRemaining: Number(b.qty_remaining),
            importPrice: Number(b.import_price),
            status: daysLeft < 0 ? 'expired' : daysLeft <= 30 ? 'expiring_30' : 'expiring_60'
        };
    });

    return {
        summary: {
            totalActiveMedicines: medicineStocks.length,
            lowStockCount: lowStockMedicines.length,
            outOfStockCount,
            expiring30DaysCount,
            expiredWithStockCount,
            usableStockValue
        },
        lowStockMedicines,
        expiringOrExpiredBatches: batches
    };
};

/**
 * Lấy ngày hiện tại (`YYYY-MM-DD`) theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`) cho Dashboard vận hành trong ngày.
 * @returns {string} Ngày hiện tại dạng `YYYY-MM-DD`.
 */
const getTodayVnDate = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

/**
 * Dashboard tổng quan Lễ tân / Thu ngân (lịch hẹn, hàng chờ, công nợ/thu tiền trong ngày, danh sách chờ và SOS).
 * @returns {Promise<object>} Dữ liệu KPI, cảnh báo SOS, lịch hẹn sắp tới và yêu cầu SOS đang mở.
 */
export const getReceptionistDashboardOverview = async () => {
    const todayStr = getTodayVnDate();
    const raw = await reportModel.getReceptionistDashboardSummary(todayStr);

    const todayAppointmentsByStatus = {};
    let todayAppointmentsTotal = 0;
    for (const r of raw.todayApptRows) {
        const cnt = Number(r.cnt);
        todayAppointmentsByStatus[r.status] = cnt;
        todayAppointmentsTotal += cnt;
    }

    const todayQueueByStatus = {};
    for (const r of raw.todayQueueRows) {
        todayQueueByStatus[r.status] = Number(r.cnt);
    }

    const todayCollectedByMethod = { cash: 0, bank_transfer: 0, vnpay_qr: 0 };
    let todayCollectedAmount = 0;
    for (const r of raw.todayPaymentRows) {
        const amt = Number(r.amount || 0);
        todayCollectedByMethod[r.method] = amt;
        todayCollectedAmount += amt;
    }

    return {
        date: todayStr,
        kpis: {
            todayAppointmentsTotal,
            pendingAppointmentsCount: todayAppointmentsByStatus.pending || 0,
            todayAppointmentsByStatus,
            todayQueueWaiting:
                (todayQueueByStatus.waiting || 0) + (todayQueueByStatus.called || 0),
            todayQueueInProgress: todayQueueByStatus.in_progress || 0,
            todayQueueDone: todayQueueByStatus.done || 0,
            todayQueueByStatus,
            unpaidInvoicesCount: raw.unpaidInvoicesCount,
            unpaidInvoicesAmount: raw.unpaidInvoicesAmount,
            todayCollectedAmount,
            todayCollectedByMethod,
            activeWaitlistCount: raw.activeWaitlistCount
        },
        alerts: {
            openSosCount: raw.openSosCount,
            overdueSosCount: raw.overdueSosCount
        },
        upcomingAppointments: raw.upcomingAppts.map((a) => ({
            id: a.id,
            appointmentCode: a.appointment_code,
            patientId: a.patient_id,
            patientName: a.patient_name,
            patientPhone: a.patient_phone,
            doctorId: a.doctor_id,
            doctorName: a.doctor_name,
            specialtyName: a.specialty_name,
            startTime: a.start_time,
            status: a.status,
            source: a.source
        })),
        activeSosRequests: raw.activeSosList.map((s) => ({
            id: s.id,
            requestCode: s.request_code,
            contactName: s.contact_name,
            contactPhone: s.contact_phone,
            locationText: s.location_text,
            status: s.status,
            isOverdue: Boolean(s.is_overdue),
            createdAt: s.created_at,
            dueAt: s.due_at
        }))
    };
};

/**
 * Dashboard tổng quan ca khám trong ngày của Bác sĩ (GET /api/doctor/dashboard).
 * Nếu là `doctor` tự động lấy theo tài khoản đang đăng nhập; nếu là `admin` bắt buộc truyền `requestedDoctorId`.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {number|null} [requestedDoctorId=null] - ID bác sĩ cần xem (dành cho Admin).
 * @returns {Promise<object>} Thống kê ca khám, hàng chờ sắp tới và hồ sơ nháp gần đây.
 */
export const getDoctorDashboardOverview = async (currentUser, requestedDoctorId = null) => {
    let targetDoctorId = requestedDoctorId;
    if (currentUser.role === 'doctor') {
        targetDoctorId = await reportModel.findDoctorIdByUserId(currentUser.id);
        if (!targetDoctorId) {
            throw createHttpError('Tài khoản bác sĩ chưa gắn hồ sơ bác sĩ hợp lệ', 404);
        }
    } else if (!targetDoctorId) {
        throw createHttpError('Admin cần truyền tham số doctorId để xem dashboard của một bác sĩ', 400);
    }

    const todayStr = getTodayVnDate();
    const raw = await reportModel.getDoctorDashboardSummary(targetDoctorId, todayStr);

    const todayAppointmentsByStatus = {};
    let todayAppointmentsTotal = 0;
    for (const r of raw.todayApptRows) {
        const cnt = Number(r.cnt);
        todayAppointmentsByStatus[r.status] = cnt;
        todayAppointmentsTotal += cnt;
    }

    const todayQueueByStatus = {};
    for (const r of raw.todayQueueRows) {
        todayQueueByStatus[r.status] = Number(r.cnt);
    }

    return {
        date: todayStr,
        doctorId: Number(targetDoctorId),
        kpis: {
            todayAppointmentsTotal,
            todayAppointmentsByStatus,
            todayQueueWaiting:
                (todayQueueByStatus.waiting || 0) + (todayQueueByStatus.called || 0),
            todayQueueInProgress: todayQueueByStatus.in_progress || 0,
            todayQueueDone: todayQueueByStatus.done || 0,
            todayQueueByStatus,
            todayExamsCompleted: raw.todayExamsCompleted,
            draftRecordsCount: raw.draftRecordsCount,
            pendingLabOrdersCount: raw.pendingLabOrdersCount,
            returnedTodayLabOrdersCount: raw.returnedTodayLabOrdersCount
        },
        upcomingQueue: raw.upcomingQueue.map((q) => ({
            id: q.id,
            ticketNumber: Number(q.ticket_number),
            ticketCode: `Q-${String(Number(q.ticket_number)).padStart(3, '0')}`,
            status: q.status,
            priority: Number(q.priority || 0),
            patientId: q.patient_id,
            patientCode: q.patient_code,
            patientName: q.patient_name,
            appointmentId: q.appointment_id ?? null,
            checkedInAt: q.checked_in_at
        })),
        recentDraftRecords: raw.recentDraftRecords.map((r) => ({
            id: r.id,
            patientId: r.patient_id,
            patientCode: r.patient_code,
            patientName: r.patient_name,
            chiefComplaint: r.chief_complaint,
            visitDate: r.visit_date
        }))
    };
};

/**
 * Dashboard tổng quan Dược sĩ (GET /api/pharmacist/dashboard).
 * Tận dụng `getInventoryReport` để đồng bộ cảnh báo tồn thấp và lô sắp/đã hết hạn.
 * @returns {Promise<object>} KPI cấp phát/tồn kho, đơn chờ cấp phát, thuốc tồn thấp và lô cảnh báo hạn dùng.
 */
export const getPharmacistDashboardOverview = async () => {
    const todayStr = getTodayVnDate();
    const [raw, inventory] = await Promise.all([
        reportModel.getPharmacistDashboardSummary(todayStr),
        getInventoryReport()
    ]);

    return {
        date: todayStr,
        kpis: {
            pendingPrescriptionsCount:
                raw.issuedPrescriptionsCount + raw.partiallyDispensedCount,
            issuedPrescriptionsCount: raw.issuedPrescriptionsCount,
            partiallyDispensedCount: raw.partiallyDispensedCount,
            todayDispensingsCount: raw.todayDispensingsCount,
            totalActiveMedicines: inventory.summary.totalActiveMedicines,
            lowStockMedicinesCount: inventory.summary.lowStockCount,
            outOfStockMedicinesCount: inventory.summary.outOfStockCount,
            expiring30DaysBatchesCount: inventory.summary.expiring30DaysCount,
            expiredBatchesCount: inventory.summary.expiredWithStockCount
        },
        pendingPrescriptions: raw.pendingPrescriptions.map((p) => ({
            id: p.id,
            recordId: p.record_id,
            patientId: p.patient_id,
            patientCode: p.patient_code,
            patientName: p.patient_name,
            doctorName: p.doctor_name,
            status: p.status,
            itemCount: Number(p.item_count),
            createdAt: p.created_at
        })),
        lowStockMedicines: inventory.lowStockMedicines.slice(0, 8),
        expiringOrExpiredBatches: inventory.expiringOrExpiredBatches.slice(0, 8)
    };
};
