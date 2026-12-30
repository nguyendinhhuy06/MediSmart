import { randomInt } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as billingModel from './billingModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as insuranceCardModel from '../patients/insuranceCardModel.js';
import * as clinicSettingServices from '../clinic-settings/clinicSettingServices.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';
import {
    formatVnPayDateTime,
    buildVnpayPaymentUrl,
    verifyVnpaySignature
} from './vnpayHelper.js';

/** Bảng ánh xạ mã mức hưởng BHYT (1..5) sang tỷ lệ quỹ BHYT chi trả (%) */
const BHYT_RATE_BY_BENEFIT_CODE = { 1: 100, 2: 100, 3: 95, 4: 80, 5: 100 };

/**
 * Phân bổ bhytCoveredAmount cho các dòng có bhytEligibleTotal > 0 bằng phương pháp Largest Remainder
 * sao cho SUM(item.bhytCoveredTotal) === bhytCoveredAmount chính xác đến từng đồng
 */
const allocateBhytCoveredAcrossItems = (items, bhytCoveredAmount, bhytEligibleAmount) => {
    if (bhytCoveredAmount <= 0 || bhytEligibleAmount <= 0) {
        for (const it of items) {
            it.bhytCoveredTotal = 0;
            it.patientLineTotal = roundMoney(it.lineTotal);
        }
        return;
    }

    const shares = [];
    let allocated = 0;

    // Bước 1: Chia phần nguyên theo tỷ lệ bhytEligibleTotal cho từng dòng
    items.forEach((it, idx) => {
        if (it.bhytEligibleTotal > 0) {
            const exact = (bhytCoveredAmount * it.bhytEligibleTotal) / bhytEligibleAmount;
            const floored = Math.min(Math.floor(exact), Math.floor(it.bhytEligibleTotal));
            it.bhytCoveredTotal = floored;
            allocated += floored;
            shares.push({ idx, remainder: exact - floored });
        } else {
            it.bhytCoveredTotal = 0;
        }
    });

    // Bước 2: Phân bổ phần dư làm tròn lần lượt cho các dòng có phần thập phân lớn nhất
    let residual = Math.round(bhytCoveredAmount - allocated);
    shares.sort((a, b) => b.remainder - a.remainder);

    let guard = 0;
    while (residual > 0 && shares.length > 0 && guard < 10000) {
        guard += 1;
        let moved = false;
        for (const entry of shares) {
            if (residual <= 0) break;
            const it = items[entry.idx];
            if (it.bhytCoveredTotal + 1 <= it.bhytEligibleTotal) {
                it.bhytCoveredTotal += 1;
                residual -= 1;
                moved = true;
            }
        }
        if (!moved) break;
    }

    for (const it of items) {
        it.bhytCoveredTotal = roundMoney(it.bhytCoveredTotal);
        it.patientLineTotal = roundMoney(Math.max(0, it.lineTotal - it.bhytCoveredTotal));
    }
};

/**
 * Làm tròn tiền tệ chính xác 2 chữ số thập phân khớp DECIMAL(12,2)
 */
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/**
 * Sinh mã hóa đơn duy nhất tối đa 20 ký tự (VD: INV-261225-48291)
 */
const genInvoiceCode = () => {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: '2-digit',
        month: '2-digit',
        day: '2-digit'
    })
        .format(now)
        .split('/');
    const yymmdd = `${parts[2]}${parts[1]}${parts[0]}`;
    return `INV-${yymmdd}-${randomInt(10000, 100000)}`;
};

/**
 * Xác định tập patient_id thuộc quyền sở hữu của tài khoản bệnh nhân (bản thân + người thân)
 */
const resolveAllowedPatientIdsForUser = async (userId) => {
    const [myPatient, relations] = await Promise.all([
        patientModel.findByUserId(userId),
        patientModel.listRelationsByAccountUserId(userId)
    ]);

    if (!myPatient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }

    const allowed = new Set([Number(myPatient.id)]);
    for (const rel of relations) {
        allowed.add(Number(rel.patient_id));
    }
    return Array.from(allowed);
};

/**
 * Chuẩn hóa đối tượng tóm tắt hóa đơn trả về cho API
 */
const formatInvoiceSummary = (row) => {
    const subtotal = roundMoney(row.subtotal);
    const discount = roundMoney(row.discount);
    const total = roundMoney(row.total);
    const bhytApplied = Boolean(row.bhyt_applied);
    const bhytEligibleAmount = roundMoney(row.bhyt_eligible_amount || 0);
    const bhytCoveredAmount = roundMoney(row.bhyt_covered_amount || 0);
    const patientPayable =
        row.patient_payable !== undefined && row.patient_payable !== null
            ? roundMoney(row.patient_payable)
            : roundMoney(Math.max(0, total - bhytCoveredAmount));
    const paidAmount = roundMoney(row.paid_amount || 0);
    const refundedAmount = roundMoney(row.refunded_amount || 0);
    const remainingAmount =
        row.status === 'cancelled' || row.status === 'refunded'
            ? 0
            : Math.max(0, roundMoney(patientPayable - paidAmount));

    return {
        id: row.id,
        invoiceCode: row.invoice_code,
        patientId: row.patient_id,
        patientCode: row.patient_code,
        patientName: row.patient_name,
        patientPhone: row.patient_phone,
        recordId: row.record_id ?? null,
        subtotal,
        discount,
        total,
        patientPayable,
        paidAmount,
        refundedAmount,
        remainingAmount,
        bhyt: {
            applied: bhytApplied,
            insuranceCardId: row.insurance_card_id ?? null,
            cardNumber: row.bhyt_card_number || null,
            benefitCode: row.bhyt_benefit_code !== null && row.bhyt_benefit_code !== undefined
                ? Number(row.bhyt_benefit_code)
                : null,
            benefitRate: Number(row.bhyt_benefit_rate || 0),
            ruleApplied: row.bhyt_rule_applied || null,
            fiveYearExempt: Boolean(row.bhyt_five_year_exempt),
            baseSalarySnapshot:
                row.bhyt_base_salary_snapshot !== null && row.bhyt_base_salary_snapshot !== undefined
                    ? roundMoney(row.bhyt_base_salary_snapshot)
                    : null,
            eligibleAmount: bhytEligibleAmount,
            coveredAmount: bhytCoveredAmount,
            claimStatus: row.bhyt_claim_status || 'none'
        },
        status: row.status,
        itemCount: row.item_count !== undefined ? Number(row.item_count) : undefined,
        createdBy: row.created_by,
        createdByName: row.created_by_name,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

/**
 * Chuẩn hóa 1 dòng hàng hóa/dịch vụ của hóa đơn
 */
const formatInvoiceItem = (row) => ({
    id: row.id,
    itemType: row.item_type,
    serviceId: row.service_id ?? null,
    medicineId: row.medicine_id ?? null,
    description: row.description,
    quantity: Number(row.quantity),
    unitPrice: roundMoney(row.unit_price),
    lineTotal: roundMoney(row.line_total),
    bhytCovered: Boolean(row.bhyt_covered),
    bhytUnitPrice: roundMoney(row.bhyt_unit_price || 0),
    bhytPayRate: Number(row.bhyt_pay_rate || 0),
    bhytEligibleTotal: roundMoney(row.bhyt_eligible_total || 0),
    bhytCoveredTotal: roundMoney(row.bhyt_covered_total || 0),
    patientLineTotal:
        row.patient_line_total !== undefined && row.patient_line_total !== null
            ? roundMoney(row.patient_line_total)
            : roundMoney(row.line_total)
});

/**
 * Chuẩn hóa 1 dòng lịch sử thanh toán
 */
const formatPaymentRow = (row) => ({
    id: row.id,
    invoiceId: row.invoice_id,
    method: row.method,
    amount: roundMoney(row.amount),
    referenceNo: row.reference_no,
    paidAt: row.paid_at,
    receivedBy: row.received_by,
    receivedByName: row.received_by_name
});

/**
 * Chuẩn hóa 1 dòng lịch sử điều chỉnh hóa đơn
 */
const formatAdjustmentRow = (row) => ({
    id: row.id,
    invoiceId: row.invoice_id,
    adjType: row.adj_type,
    amount: roundMoney(row.amount),
    reason: row.reason,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at
});

/**
 * Kiểm tra quyền xem hóa đơn theo vai trò và trả về chi tiết dòng hóa đơn gốc
 */
const loadAuthorizedInvoice = async (invoiceId, currentUser) => {
    const invoice = await billingModel.findInvoiceDetailById(invoiceId);
    if (!invoice) {
        throw createHttpError('Không tìm thấy hóa đơn', 404);
    }

    if (currentUser.role === 'patient') {
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(invoice.patient_id))) {
            throw createHttpError('Không tìm thấy hóa đơn', 404);
        }
    } else if (!['receptionist', 'admin', 'pharmacist'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem hóa đơn này', 403);
    }

    return invoice;
};

/**
 * Tra cứu danh sách hóa đơn theo vai trò & bộ lọc (GET /api/invoices)
 */
export const listInvoices = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    if (currentUser.role === 'patient') {
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (queryFilters.patientId) {
            if (!allowedPatientIds.includes(Number(queryFilters.patientId))) {
                throw createHttpError('Bạn không có quyền xem hóa đơn của hồ sơ này', 403);
            }
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        } else {
            queryFilters.patientIds = allowedPatientIds;
        }
    } else if (['receptionist', 'admin', 'pharmacist'].includes(currentUser.role)) {
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        }
    } else {
        throw createHttpError('Bạn không có quyền xem danh sách hóa đơn', 403);
    }

    const rows = await billingModel.listInvoices(queryFilters);
    return rows.map(formatInvoiceSummary);
};

/**
 * Xem chi tiết hóa đơn kèm danh sách dòng hàng, lịch sử thanh toán và lịch sử điều chỉnh (GET /api/invoices/:id)
 */
export const getInvoiceById = async (invoiceId, currentUser) => {
    const invoice = await loadAuthorizedInvoice(invoiceId, currentUser);
    const [items, payments, adjustments, vnpayRows] = await Promise.all([
        billingModel.listItemsByInvoiceId(invoiceId),
        billingModel.listPaymentsByInvoiceId(invoiceId),
        billingModel.listAdjustmentsByInvoiceId(invoiceId),
        billingModel.listVnpayTransactionsByInvoiceId(invoiceId)
    ]);

    const vnpayTransactions = vnpayRows.map((t) => ({
        id: t.id,
        txnRef: t.txn_ref,
        amount: Number(t.amount),
        bankCode: t.bank_code,
        status: t.status,
        paymentUrl: t.status === 'pending' ? t.payment_url : null,
        vnpTransactionNo: t.vnp_transaction_no || null,
        reconcileNote: t.reconcile_note || null,
        expiresAt: t.expires_at,
        paidAt: t.paid_at,
        createdAt: t.created_at
    }));

    return {
        ...formatInvoiceSummary(invoice),
        items: items.map(formatInvoiceItem),
        payments: payments.map(formatPaymentRow),
        adjustments: adjustments.map(formatAdjustmentRow),
        vnpayTransactions,
        hasManualReconcile: vnpayTransactions.some((t) => t.status === 'manual_reconcile')
    };
};

/**
 * Lập hóa đơn mới (POST /api/invoices):
 * - Backend tự lấy đơn giá chuẩn từ bảng services / medicines (hoặc giá chụp prescription_items nếu gom từ recordId).
 * - Backend tự tính subtotal, kiểm tra discount <= subtotal và tính total; không tin số tiền từ trình duyệt.
 */
export const createInvoice = async (body, currentUser, ipAddress = null) => {
    const patientId = Number(body.patientId);
    const recordId =
        body.recordId !== undefined && body.recordId !== null && body.recordId !== ''
            ? Number(body.recordId)
            : null;
    const requestedDiscount =
        body.discount !== undefined && body.discount !== null && body.discount !== ''
            ? roundMoney(body.discount)
            : 0;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const shouldAutoImport =
        Boolean(recordId) && (body.autoImportFromRecord === true || rawItems.length === 0);
    const skipMedicinePurchase = body.skipMedicinePurchase === true;
    const skipMedicineReason =
        toNullableTrimmed(body.skipMedicineReason) || 'Bệnh nhân không mua thuốc tại phòng khám';
    const wantApplyBhyt = body.applyBhyt !== false;
    const bhytFiveYearExempt = body.bhytFiveYearExempt === true;
    const bhytFiveYearReason = toNullableTrimmed(body.bhytFiveYearReason);

    const clinicSettings = await clinicSettingServices.getClinicSettings();

    const createdInvoiceId = await runInTransaction(async (connection) => {
        const patient = await patientModel.findById(patientId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        let skippedPrescription = null;
        let visitDateStr = null;

        if (recordId) {
            // Khóa bản ghi hồ sơ khám để ngăn hai request lập hóa đơn trùng đồng thời
            const record = await billingModel.findMedicalRecordByIdForUpdate(recordId, connection);
            if (!record) {
                throw createHttpError('Không tìm thấy hồ sơ khám bệnh (recordId)', 404);
            }
            if (Number(record.patient_id) !== patientId) {
                throw createHttpError('Hồ sơ khám không khớp với bệnh nhân đã chọn', 400);
            }
            visitDateStr = record.visit_date_str;

            // Chặn lập trùng nếu hồ sơ khám đã có hóa đơn chưa hủy
            const existingInvoice = await billingModel.findBlockingInvoiceByRecordId(recordId, connection);
            if (existingInvoice) {
                const statusMsg = existingInvoice.status === 'refunded'
                    ? `Hồ sơ khám #${recordId} đã có hóa đơn ${existingInvoice.invoice_code} ở trạng thái hoàn tiền (refunded)`
                    : `Hồ sơ khám #${recordId} đã có hóa đơn còn hiệu lực (${existingInvoice.invoice_code}, trạng thái: ${existingInvoice.status})`;
                throw createHttpError(statusMsg, 409);
            }

            // Kiểm tra đơn thuốc chưa cấp phát xong (trừ khi lễ tân xác nhận khách không mua thuốc tại phòng khám)
            const presc = await billingModel.findPrescriptionByRecordIdForUpdate(recordId, connection);
            if (presc && ['draft', 'issued', 'partially_dispensed'].includes(presc.status)) {
                if (!skipMedicinePurchase) {
                    const err = createHttpError(
                        `Hồ sơ khám #${recordId} còn đơn thuốc #${presc.id} chưa cấp phát xong (trạng thái: ${presc.status}). Vui lòng chờ dược sĩ cấp phát hoặc xác nhận bệnh nhân không mua thuốc tại phòng khám.`,
                        409
                    );
                    err.code = 'UNDISPENSED_PRESCRIPTION';
                    throw err;
                }
                skippedPrescription = presc;
            }
        }

        // 1. Chuẩn bị danh sách dòng hóa đơn chuẩn hóa từ DB (kèm thông tin giá BHYT từ danh mục)
        const resolvedItems = [];

        const pushItem = ({
            itemType,
            serviceId,
            medicineId,
            description,
            quantity,
            unitPrice,
            rawBhytCovered,
            rawBhytPrice,
            rawBhytPayRate
        }) => {
            const lineTotal = roundMoney(unitPrice * quantity);
            const isCov = Boolean(rawBhytCovered) && rawBhytPrice !== null && rawBhytPrice !== undefined;
            const safeBhytUnitPrice = isCov ? Math.min(roundMoney(rawBhytPrice), unitPrice) : 0;
            const safePayRate = isCov ? Number(rawBhytPayRate || 100) : 0;
            resolvedItems.push({
                itemType,
                serviceId,
                medicineId,
                description: String(description).slice(0, 200),
                quantity,
                unitPrice,
                lineTotal,
                bhytCovered: isCov,
                bhytUnitPrice: safeBhytUnitPrice,
                bhytPayRate: safePayRate,
                bhytEligibleTotal: 0,
                bhytCoveredTotal: 0,
                patientLineTotal: lineTotal
            });
        };

        if (shouldAutoImport) {
            const [labOrders, prescItems] = await Promise.all([
                billingModel.listBillableLabOrdersByRecordId(recordId, connection),
                billingModel.listBillablePrescriptionItemsByRecordId(recordId, connection)
            ]);

            for (const lo of labOrders) {
                pushItem({
                    itemType: 'service',
                    serviceId: Number(lo.service_id),
                    medicineId: null,
                    description: lo.service_name,
                    quantity: 1,
                    unitPrice: roundMoney(lo.service_price),
                    rawBhytCovered: lo.bhyt_covered,
                    rawBhytPrice: lo.bhyt_price,
                    rawBhytPayRate: lo.bhyt_pay_rate
                });
            }

            for (const pi of prescItems) {
                const label = pi.strength
                    ? `${pi.medicine_name} (${pi.strength})`
                    : pi.medicine_name;
                pushItem({
                    itemType: 'medicine',
                    serviceId: null,
                    medicineId: Number(pi.medicine_id),
                    description: label,
                    quantity: Number(pi.quantity_base),
                    unitPrice: roundMoney(pi.unit_price),
                    rawBhytCovered: pi.bhyt_covered,
                    rawBhytPrice: pi.bhyt_price,
                    rawBhytPayRate: pi.bhyt_pay_rate
                });
            }
        }

        if (rawItems.length > 0) {
            const serviceIds = Array.from(
                new Set(
                    rawItems
                        .filter((i) => i.itemType === 'service')
                        .map((i) => Number(i.serviceId))
                )
            );
            const medicineIds = Array.from(
                new Set(
                    rawItems
                        .filter((i) => i.itemType === 'medicine')
                        .map((i) => Number(i.medicineId))
                )
            );

            const [services, medicines] = await Promise.all([
                billingModel.findActiveServicesByIds(serviceIds, connection),
                billingModel.findActiveMedicinesByIds(medicineIds, connection)
            ]);

            const serviceMap = new Map(services.map((s) => [Number(s.id), s]));
            const medicineMap = new Map(medicines.map((m) => [Number(m.id), m]));

            for (const item of rawItems) {
                const quantity = item.quantity === undefined ? 1 : Number(item.quantity);

                if (item.itemType === 'service') {
                    const svc = serviceMap.get(Number(item.serviceId));
                    if (!svc) {
                        throw createHttpError(
                            `Dịch vụ #${item.serviceId} không tồn tại hoặc đã ngừng hoạt động`,
                            400
                        );
                    }
                    pushItem({
                        itemType: 'service',
                        serviceId: Number(svc.id),
                        medicineId: null,
                        description: svc.name,
                        quantity,
                        unitPrice: roundMoney(svc.price),
                        rawBhytCovered: svc.bhyt_covered,
                        rawBhytPrice: svc.bhyt_price,
                        rawBhytPayRate: svc.bhyt_pay_rate
                    });
                } else {
                    const med = medicineMap.get(Number(item.medicineId));
                    if (!med) {
                        throw createHttpError(
                            `Thuốc #${item.medicineId} không tồn tại hoặc đã ngừng kinh doanh`,
                            400
                        );
                    }
                    const label = med.strength ? `${med.name} (${med.strength})` : med.name;
                    pushItem({
                        itemType: 'medicine',
                        serviceId: null,
                        medicineId: Number(med.id),
                        description: label,
                        quantity,
                        unitPrice: roundMoney(med.sale_price),
                        rawBhytCovered: med.bhyt_covered,
                        rawBhytPrice: med.bhyt_price,
                        rawBhytPayRate: med.bhyt_pay_rate
                    });
                }
            }
        }

        if (resolvedItems.length === 0) {
            throw createHttpError(
                'Không có dòng dịch vụ hoặc thuốc nào để lập hóa đơn',
                400
            );
        }

        // 2. Tính BHYT hoàn toàn ở Backend (bỏ qua mọi số tiền giả từ client)
        const subtotal = roundMoney(
            resolvedItems.reduce((sum, item) => sum + item.lineTotal, 0)
        );

        let bhytApplied = false;
        let insuranceCardId = null;
        let bhytCardNumber = null;
        let bhytBenefitCode = null;
        let bhytBenefitRate = 0;
        let bhytRuleApplied = null;
        let bhytFiveYearApplied = false;
        let bhytBaseSalarySnapshot = null;
        let bhytEligibleAmount = 0;
        let bhytCoveredAmount = 0;
        let bhytClaimStatus = 'none';

        const canEvaluateBhyt =
            wantApplyBhyt &&
            Boolean(recordId) &&
            Boolean(visitDateStr) &&
            clinicSettings.bhytEnabled === true;

        if (canEvaluateBhyt) {
            const validCard = await insuranceCardModel.findValidVerifiedCardForDate(
                patientId,
                visitDateStr,
                connection
            );

            if (validCard) {
                // Tính tổng chi phí đủ điều kiện BHYT cho từng dòng (theo giá BHYT và tỷ lệ thanh toán của danh mục)
                for (const item of resolvedItems) {
                    if (item.bhytCovered && item.bhytUnitPrice > 0 && item.bhytPayRate > 0) {
                        item.bhytEligibleTotal = Math.round(
                            item.quantity * item.bhytUnitPrice * (item.bhytPayRate / 100)
                        );
                    } else {
                        item.bhytEligibleTotal = 0;
                    }
                }

                bhytEligibleAmount = resolvedItems.reduce(
                    (sum, item) => sum + item.bhytEligibleTotal,
                    0
                );

                if (bhytEligibleAmount > 0) {
                    // Áp dụng quy tắc BHYT: dưới 15% lương cơ sở hoặc miễn 5 năm liên tục => hưởng 100%, ngược lại theo mã quyền lợi thẻ
                    const baseSalary = Number(clinicSettings.bhytBaseSalary || 2530000);
                    const threshold15Pct = baseSalary * 0.15;
                    const benefitCode = Number(validCard.benefit_code);

                    if (bhytEligibleAmount < threshold15Pct) {
                        bhytBenefitRate = 100;
                        bhytRuleApplied = 'under_15pct_base_salary';
                    } else if (bhytFiveYearExempt) {
                        bhytBenefitRate = 100;
                        bhytRuleApplied = 'five_year_exempt';
                        bhytFiveYearApplied = true;
                    } else {
                        bhytBenefitRate = BHYT_RATE_BY_BENEFIT_CODE[benefitCode] ?? 80;
                        bhytRuleApplied = 'standard';
                    }

                    bhytCoveredAmount = Math.round(
                        (bhytEligibleAmount * bhytBenefitRate) / 100
                    );
                    bhytApplied = true;
                    insuranceCardId = validCard.id;
                    bhytCardNumber = validCard.card_number;
                    bhytBenefitCode = benefitCode;
                    bhytBaseSalarySnapshot = baseSalary;
                    bhytClaimStatus = bhytCoveredAmount > 0 ? 'pending' : 'none';

                    allocateBhytCoveredAcrossItems(
                        resolvedItems,
                        bhytCoveredAmount,
                        bhytEligibleAmount
                    );
                }
            }
        }

        if (!bhytApplied) {
            for (const item of resolvedItems) {
                item.bhytCovered = false;
                item.bhytUnitPrice = 0;
                item.bhytPayRate = 0;
                item.bhytEligibleTotal = 0;
                item.bhytCoveredTotal = 0;
                item.patientLineTotal = item.lineTotal;
            }
        }

        // 3. Áp giảm giá lên phần bệnh nhân phải trả (không được âm, không ăn vào quỹ BHYT)
        const maxDiscountAllowed = roundMoney(subtotal - bhytCoveredAmount);
        if (requestedDiscount > maxDiscountAllowed) {
            throw createHttpError(
                bhytApplied
                    ? `Số tiền giảm giá (${requestedDiscount.toLocaleString('vi-VN')}) không được lớn hơn phần bệnh nhân phải trả sau BHYT (${maxDiscountAllowed.toLocaleString('vi-VN')})`
                    : 'Số tiền giảm giá (discount) không được lớn hơn tổng tiền hàng (subtotal)',
                400
            );
        }

        const total = roundMoney(subtotal - requestedDiscount);
        const patientPayable = roundMoney(subtotal - bhytCoveredAmount - requestedDiscount);
        const initialStatus = patientPayable === 0 ? 'paid' : 'unpaid';
        const invoiceCode = genInvoiceCode();

        const invoiceId = await billingModel.createInvoice(connection, {
            invoiceCode,
            patientId,
            recordId,
            subtotal,
            discount: requestedDiscount,
            total,
            bhytApplied,
            insuranceCardId,
            bhytCardNumber,
            bhytBenefitCode,
            bhytBenefitRate,
            bhytRuleApplied,
            bhytFiveYearExempt: bhytFiveYearApplied,
            bhytBaseSalarySnapshot,
            bhytEligibleAmount,
            bhytCoveredAmount,
            patientPayable,
            bhytClaimStatus,
            status: initialStatus,
            createdBy: currentUser.id
        });

        for (const item of resolvedItems) {
            await billingModel.createInvoiceItem(connection, {
                invoiceId,
                ...item
            });
        }

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'invoice_create',
            entityType: 'invoice',
            entityId: invoiceId,
            detail: {
                invoiceCode,
                patientId,
                recordId,
                itemCount: resolvedItems.length,
                subtotal,
                discount: requestedDiscount,
                total,
                bhytApplied,
                bhytCardNumber,
                bhytBenefitRate,
                bhytRuleApplied,
                bhytEligibleAmount,
                bhytCoveredAmount,
                patientPayable,
                skipMedicinePurchase: Boolean(skippedPrescription)
            },
            ipAddress
        });

        if (bhytFiveYearApplied) {
            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: 'invoice_bhyt_five_year_exempt',
                entityType: 'invoice',
                entityId: invoiceId,
                detail: {
                    invoiceCode,
                    patientId,
                    recordId,
                    cardNumber: bhytCardNumber,
                    bhytEligibleAmount,
                    bhytCoveredAmount,
                    reason: bhytFiveYearReason
                },
                ipAddress
            });
        }

        if (skippedPrescription) {
            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: 'invoice_skip_medicine_purchase',
                entityType: 'prescription',
                entityId: skippedPrescription.id,
                detail: {
                    invoiceId,
                    invoiceCode,
                    recordId,
                    prescriptionId: skippedPrescription.id,
                    prescriptionStatus: skippedPrescription.status,
                    reason: skipMedicineReason
                },
                ipAddress
            });
        }

        if (patient.user_id) {
            await notificationModel.create(connection, {
                userId: patient.user_id,
                type: 'invoice_created',
                title: `Hóa đơn mới ${invoiceCode}`,
                body: bhytApplied
                    ? `Bạn có hóa đơn ${invoiceCode} (Quỹ BHYT trả ${bhytCoveredAmount.toLocaleString('vi-VN')} VNĐ, bạn cần thanh toán ${patientPayable.toLocaleString('vi-VN')} VNĐ).`
                    : `Bạn có hóa đơn ${invoiceCode} với tổng thanh toán ${patientPayable.toLocaleString('vi-VN')} VNĐ.`
            });
        }

        return invoiceId;
    });

    return getInvoiceById(createdInvoiceId, currentUser);
};

/**
 * Ghi nhận thanh toán cho hóa đơn (POST /api/invoices/:id/payments)
 * Hỗ trợ thanh toán 1 phần (partial) hoặc đủ (paid), chặn thu vượt số tiền còn lại
 */
export const recordPayment = async (invoiceId, body, currentUser, ipAddress = null) => {
    const amount = roundMoney(body.amount);
    const method = body.method;
    const referenceNo = toNullableTrimmed(body.referenceNo);

    const paymentId = await runInTransaction(async (connection) => {
        const invoice = await billingModel.findInvoiceByIdForUpdate(invoiceId, connection);
        if (!invoice) {
            throw createHttpError('Không tìm thấy hóa đơn', 404);
        }

        if (['cancelled', 'refunded'].includes(invoice.status)) {
            throw createHttpError(
                `Không thể thu tiền cho hóa đơn đang ở trạng thái '${invoice.status}'`,
                400
            );
        }

        if (invoice.status === 'paid') {
            throw createHttpError('Hóa đơn này đã được thanh toán đủ trước đó', 400);
        }

        const patientPayable = roundMoney(invoice.patient_payable);
        const paidSoFar = roundMoney(
            await billingModel.sumPaymentsByInvoiceId(invoiceId, connection)
        );
        const remaining = roundMoney(patientPayable - paidSoFar);

        if (remaining <= 0) {
            throw createHttpError('Hóa đơn này đã không còn số dư cần thanh toán', 400);
        }

        if (amount > remaining) {
            throw createHttpError(
                `Số tiền thanh toán (${amount.toLocaleString('vi-VN')}) vượt quá số tiền khách còn phải trả (${remaining.toLocaleString('vi-VN')})`,
                400
            );
        }

        const insertedPaymentId = await billingModel.createPayment(connection, {
            invoiceId,
            method,
            amount,
            referenceNo,
            receivedBy: currentUser.id
        });

        const newPaidTotal = roundMoney(paidSoFar + amount);
        const nextStatus = newPaidTotal >= patientPayable ? 'paid' : 'partial';

        await billingModel.updateInvoiceSummary(
            invoiceId,
            { status: nextStatus },
            connection
        );

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'invoice_payment',
            entityType: 'invoice',
            entityId: invoiceId,
            detail: {
                paymentId: insertedPaymentId,
                invoiceCode: invoice.invoice_code,
                method,
                amount,
                referenceNo,
                previousStatus: invoice.status,
                newStatus: nextStatus
            },
            ipAddress
        });

        if (nextStatus === 'paid') {
            const patient = await patientModel.findById(invoice.patient_id, connection);
            if (patient?.user_id) {
                await notificationModel.create(connection, {
                    userId: patient.user_id,
                    type: 'invoice_paid',
                    title: `Đã thanh toán đủ hóa đơn ${invoice.invoice_code}`,
                    body: `Hóa đơn ${invoice.invoice_code} (${patientPayable.toLocaleString('vi-VN')} VNĐ) đã được thanh toán hoàn tất. Cảm ơn quý khách!`
                });
            }
        }

        return insertedPaymentId;
    });

    const invoice = await getInvoiceById(invoiceId, currentUser);
    return {
        paymentId,
        invoice
    };
};

/**
 * Lấy lịch sử các lần thanh toán của một hóa đơn (GET /api/invoices/:id/payments)
 */
export const listInvoicePayments = async (invoiceId, currentUser) => {
    await loadAuthorizedInvoice(invoiceId, currentUser);
    const rows = await billingModel.listPaymentsByInvoiceId(invoiceId);
    return rows.map(formatPaymentRow);
};

/**
 * Hủy, hoàn tiền, giảm giá bổ sung hoặc ghi nhận điều chỉnh hóa đơn (POST /api/invoices/:id/adjustments)
 * Luôn tạo bản ghi trong invoice_adjustments + audit_logs, không bao giờ xóa hóa đơn
 */
export const createInvoiceAdjustment = async (
    invoiceId,
    body,
    currentUser,
    ipAddress = null
) => {
    const adjType = body.adjType;
    const reason = body.reason.trim();
    const rawAmount =
        body.amount !== undefined && body.amount !== null && body.amount !== ''
            ? roundMoney(body.amount)
            : null;

    const adjustmentId = await runInTransaction(async (connection) => {
        const invoice = await billingModel.findInvoiceByIdForUpdate(invoiceId, connection);
        if (!invoice) {
            throw createHttpError('Không tìm thấy hóa đơn', 404);
        }

        const subtotal = roundMoney(invoice.subtotal);
        const currentDiscount = roundMoney(invoice.discount);
        const bhytCoveredAmount = roundMoney(invoice.bhyt_covered_amount || 0);
        const currentPatientPayable = roundMoney(invoice.patient_payable);
        const paidSoFar = roundMoney(
            await billingModel.sumPaymentsByInvoiceId(invoiceId, connection)
        );
        const refundedSoFar = roundMoney(
            await billingModel.sumRefundsByInvoiceId(invoiceId, connection)
        );

        let recordedAmount = rawAmount ?? 0;
        let nextStatus = invoice.status;
        let nextDiscount = undefined;
        let nextTotal = undefined;
        let nextPatientPayable = undefined;
        let nextBhytClaimStatus = undefined;

        if (adjType === 'cancel') {
            if (['cancelled', 'refunded'].includes(invoice.status)) {
                throw createHttpError(
                    `Hóa đơn đang ở trạng thái '${invoice.status}', không thể hủy thêm`,
                    400
                );
            }
            if (paidSoFar > 0) {
                throw createHttpError(
                    'Hóa đơn đã phát sinh thanh toán, không thể hủy trực tiếp. Vui lòng tạo phiếu hoàn tiền (refund).',
                    400
                );
            }
            recordedAmount = currentPatientPayable;
            nextStatus = 'cancelled';
            if (invoice.bhyt_claim_status && invoice.bhyt_claim_status !== 'none') {
                nextBhytClaimStatus = 'none';
            }
        } else if (adjType === 'refund') {
            if (['cancelled', 'refunded'].includes(invoice.status)) {
                throw createHttpError(
                    `Hóa đơn đang ở trạng thái '${invoice.status}', không thể hoàn tiền thêm`,
                    400
                );
            }
            const refundableRemaining = roundMoney(paidSoFar - refundedSoFar);
            if (refundableRemaining <= 0) {
                throw createHttpError(
                    'Hóa đơn chưa có số tiền thanh toán hợp lệ để hoàn trả',
                    400
                );
            }
            const refundAmount = rawAmount !== null ? rawAmount : refundableRemaining;
            if (refundAmount <= 0) {
                throw createHttpError('Số tiền hoàn trả phải lớn hơn 0', 400);
            }
            if (refundAmount > refundableRemaining) {
                throw createHttpError(
                    `Số tiền hoàn (${refundAmount.toLocaleString('vi-VN')}) vượt quá số tiền có thể hoàn (${refundableRemaining.toLocaleString('vi-VN')})`,
                    400
                );
            }
            recordedAmount = refundAmount;
            if (roundMoney(refundedSoFar + refundAmount) >= paidSoFar) {
                nextStatus = 'refunded';
                if (invoice.bhyt_claim_status && invoice.bhyt_claim_status !== 'none') {
                    nextBhytClaimStatus = 'none';
                }
            }
        } else if (adjType === 'discount') {
            if (!['unpaid', 'partial'].includes(invoice.status)) {
                throw createHttpError(
                    `Chỉ có thể giảm giá bổ sung cho hóa đơn chưa thanh toán đủ (hiện tại: '${invoice.status}')`,
                    400
                );
            }
            const extraDiscount = rawAmount;
            const computedDiscount = roundMoney(currentDiscount + extraDiscount);
            const maxDiscountAllowed = roundMoney(subtotal - bhytCoveredAmount);
            if (computedDiscount > maxDiscountAllowed) {
                throw createHttpError(
                    'Tổng mức giảm giá sau điều chỉnh vượt quá phần bệnh nhân phải trả sau BHYT',
                    400
                );
            }
            const computedTotal = roundMoney(subtotal - computedDiscount);
            const computedPatientPayable = roundMoney(subtotal - bhytCoveredAmount - computedDiscount);
            if (computedPatientPayable < paidSoFar) {
                throw createHttpError(
                    'Số tiền bệnh nhân phải trả sau giảm giá nhỏ hơn số tiền khách đã nộp; vui lòng thực hiện hoàn tiền (refund) cho phần chênh lệch.',
                    400
                );
            }
            recordedAmount = extraDiscount;
            nextDiscount = computedDiscount;
            nextTotal = computedTotal;
            nextPatientPayable = computedPatientPayable;
            nextStatus = paidSoFar >= computedPatientPayable ? 'paid' : invoice.status;
        } else if (adjType === 'correction') {
            if (invoice.status === 'cancelled') {
                throw createHttpError('Không thể ghi nhận điều chỉnh cho hóa đơn đã hủy', 400);
            }
            recordedAmount = rawAmount ?? 0;
        }

        const insertedAdjId = await billingModel.createAdjustment(connection, {
            invoiceId,
            adjType,
            amount: recordedAmount,
            reason,
            createdBy: currentUser.id
        });

        if (
            nextStatus !== invoice.status ||
            nextDiscount !== undefined ||
            nextTotal !== undefined ||
            nextPatientPayable !== undefined ||
            nextBhytClaimStatus !== undefined
        ) {
            await billingModel.updateInvoiceSummary(
                invoiceId,
                {
                    status: nextStatus,
                    discount: nextDiscount,
                    total: nextTotal,
                    patientPayable: nextPatientPayable,
                    bhytClaimStatus: nextBhytClaimStatus
                },
                connection
            );
        }

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'invoice_adjustment',
            entityType: 'invoice',
            entityId: invoiceId,
            detail: {
                adjustmentId: insertedAdjId,
                invoiceCode: invoice.invoice_code,
                adjType,
                amount: recordedAmount,
                reason,
                previousStatus: invoice.status,
                newStatus: nextStatus
            },
            ipAddress
        });

        return insertedAdjId;
    });

    const invoice = await getInvoiceById(invoiceId, currentUser);
    return {
        adjustmentId,
        invoice
    };
};

/**
 * Lấy lịch sử điều chỉnh / hủy / hoàn tiền của một hóa đơn (GET /api/invoices/:id/adjustments)
 */
export const listInvoiceAdjustments = async (invoiceId, currentUser) => {
    await loadAuthorizedInvoice(invoiceId, currentUser);
    const rows = await billingModel.listAdjustmentsByInvoiceId(invoiceId);
    return rows.map(formatAdjustmentRow);
};

/**
 * Lấy danh sách lượt khám đã hoàn tất chưa lập hóa đơn cho lễ tân/admin
 */
export const listBillableRecords = async ({ patientId = null } = {}) => {
    const rows = await billingModel.listBillableRecords({ patientId });
    return rows.map((r) => ({
        recordId: r.record_id,
        patientId: r.patient_id,
        patientCode: r.patient_code,
        patientName: r.patient_name,
        patientPhone: r.patient_phone || null,
        visitDate: r.visit_date,
        doctorName: r.doctor_name || null,
        specialtyName: r.specialty_name || null,
        prescriptionId: r.prescription_id || null,
        prescriptionStatus: r.prescription_status || null
    }));
};

/**
 * Xem trước các dịch vụ chỉ định và thuốc thực cấp sẽ tự động gom vào hóa đơn từ hồ sơ khám
 */
export const getBillableRecordPreview = async (recordId) => {
    const [labOrders, medItems, prescRows] = await Promise.all([
        billingModel.listBillableLabOrdersByRecordId(recordId),
        billingModel.listBillablePrescriptionItemsByRecordId(recordId),
        billingModel.listBillableRecords({ limit: 100 }).then((rows) =>
            rows.filter((r) => Number(r.record_id) === Number(recordId))
        )
    ]);
    const rec = prescRows[0] || null;
    const services = labOrders.map((s) => ({
        serviceId: s.service_id,
        name: s.service_name,
        quantity: 1,
        unitPrice: Number(s.service_price || 0),
        lineTotal: Number(s.service_price || 0)
    }));
    const medicines = medItems.map((m) => {
        const qty = Number(m.quantity_base || 0);
        const price = Number(m.unit_price || 0);
        return {
            medicineId: m.medicine_id,
            name: `${m.medicine_name}${m.strength ? ` ${m.strength}` : ''}`,
            quantity: qty,
            unitPrice: price,
            lineTotal: roundMoney(qty * price)
        };
    });
    return {
        recordId: Number(recordId),
        prescriptionId: rec?.prescription_id || null,
        prescriptionStatus: rec?.prescription_status || null,
        services,
        medicines
    };
};

// =====================================================================
// VNPAY-QR (SANDBOX)
// =====================================================================

/**
 * Đọc cấu hình cổng thanh toán VNPAY-QR từ biến môi trường (.env)
 */
const getVnpayConfig = () => {
    const tmnCode = String(process.env.VNPAY_TMN_CODE || '').trim();
    const hashSecret = String(process.env.VNPAY_HASH_SECRET || '').trim();
    const vnpUrl = String(
        process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html'
    ).trim();
    const returnUrl = String(
        process.env.VNPAY_RETURN_URL || 'http://localhost:3000/api/payments/vnpay/return'
    ).trim();
    const bankCode = String(
        process.env.VNPAY_BANK_CODE !== undefined ? process.env.VNPAY_BANK_CODE : 'VNPAYQR'
    ).trim();
    const expireMinutes = Math.min(
        Math.max(Number(process.env.VNPAY_EXPIRE_MINUTES || 15), 5),
        60
    );
    return { tmnCode, hashSecret, vnpUrl, returnUrl, bankCode, expireMinutes };
};

/**
 * Chuyển đổi đối tượng Date sang chuỗi MySQL DATETIME (YYYY-MM-DD HH:mm:ss) theo giờ Việt Nam
 */
const formatVnMySqlDateTime = (date) => {
    const s = formatVnPayDateTime(date);
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}`;
};

/**
 * Tạo hoặc mở lại link thanh toán VNPAY-QR cho hóa đơn còn nợ (POST /api/invoices/:id/vnpay/create-url)
 * - Số tiền luôn do server tính = patient_payable - số đã thu
 * - Nếu đã có giao dịch pending còn hạn với cùng số tiền, trả lại đúng link đó để lễ tân mở lại
 */
export const createVnpayPaymentUrl = async (invoiceId, currentUser, { ipAddr = '127.0.0.1', ipAddress = null } = {}) => {
    const cfg = getVnpayConfig();
    if (!cfg.tmnCode || !cfg.hashSecret) {
        throw createHttpError('Chưa cấu hình VNPAY_TMN_CODE hoặc VNPAY_HASH_SECRET trong backend/.env', 400);
    }

    return runInTransaction(async (connection) => {
        const invoice = await billingModel.findInvoiceByIdForUpdate(invoiceId, connection);
        if (!invoice) {
            throw createHttpError('Không tìm thấy hóa đơn', 404);
        }
        if (['cancelled', 'refunded'].includes(invoice.status)) {
            throw createHttpError(`Không thể thu tiền cho hóa đơn đang ở trạng thái '${invoice.status}'`, 400);
        }
        if (invoice.status === 'paid') {
            throw createHttpError('Hóa đơn này đã được thanh toán đủ trước đó', 400);
        }

        const patientPayable = roundMoney(invoice.patient_payable);
        const paidSoFar = roundMoney(await billingModel.sumPaymentsByInvoiceId(invoiceId, connection));
        const remaining = roundMoney(patientPayable - paidSoFar);
        if (remaining <= 0) {
            throw createHttpError('Hóa đơn này đã không còn số dư cần thanh toán', 400);
        }

        await billingModel.expireStalePendingVnpayByInvoiceId(invoiceId, connection);
        const existingPending = await billingModel.findActivePendingVnpayByInvoiceIdForUpdate(
            invoiceId,
            connection
        );

        if (existingPending) {
            if (roundMoney(existingPending.amount) === remaining) {
                return {
                    reused: true,
                    txnRef: existingPending.txn_ref,
                    amount: roundMoney(existingPending.amount),
                    bankCode: existingPending.bank_code,
                    paymentUrl: existingPending.payment_url,
                    expiresAt: existingPending.expires_at,
                    status: existingPending.status
                };
            }
            // Số dư đã thay đổi (ví dụ vừa thu một phần tiền mặt), hết hạn giao dịch cũ để tạo link mới đúng số dư
            await billingModel.updateVnpayTransactionById(
                existingPending.id,
                { status: 'expired' },
                connection
            );
        }

        const now = new Date();
        const expireDateObj = new Date(now.getTime() + cfg.expireMinutes * 60 * 1000);
        const createDateStr = formatVnPayDateTime(now);
        const expireDateStr = formatVnPayDateTime(expireDateObj);
        const expiresAtSql = formatVnMySqlDateTime(expireDateObj);

        const txnRef = `VNP${invoice.id}T${Date.now().toString(36).toUpperCase()}${randomInt(100, 999)}`;
        const orderInfo = `Thanh toan hoa don ${invoice.invoice_code}`.replace(/[^a-zA-Z0-9\s_-]/g, '');

        const paymentUrl = buildVnpayPaymentUrl({
            vnpUrl: cfg.vnpUrl,
            tmnCode: cfg.tmnCode,
            hashSecret: cfg.hashSecret,
            txnRef,
            amountVnd: remaining,
            orderInfo,
            returnUrl: cfg.returnUrl,
            ipAddr,
            createDate: createDateStr,
            expireDate: expireDateStr,
            bankCode: cfg.bankCode
        });

        await billingModel.createVnpayTransaction(connection, {
            invoiceId,
            txnRef,
            amount: remaining,
            vnpAmount: Math.round(remaining * 100),
            bankCode: cfg.bankCode || '',
            paymentUrl,
            createdBy: currentUser.id,
            expiresAt: expiresAtSql
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'vnpay_create_url',
            entityType: 'invoice',
            entityId: invoiceId,
            detail: {
                invoiceCode: invoice.invoice_code,
                txnRef,
                amount: remaining,
                bankCode: cfg.bankCode || null,
                expiresAt: expiresAtSql
            },
            ipAddress: ipAddress || ipAddr
        });

        return {
            reused: false,
            txnRef,
            amount: remaining,
            bankCode: cfg.bankCode,
            paymentUrl,
            expiresAt: expiresAtSql,
            status: 'pending'
        };
    });
};

/**
 * Xử lý IPN server-to-server từ VNPay (GET /api/payments/vnpay/ipn)
 * Luôn kiểm tra chữ ký HMAC-SHA512 trước mọi xử lý và trả đúng RspCode chuẩn VNPay
 */
export const handleVnpayIpn = async (rawQuery = {}) => {
    const cfg = getVnpayConfig();
    if (!cfg.hashSecret) {
        return { RspCode: '99', Message: 'VNPay not configured' };
    }

    if (!verifyVnpaySignature(rawQuery, cfg.hashSecret)) {
        return { RspCode: '97', Message: 'Invalid signature' };
    }

    const txnRef = String(rawQuery.vnp_TxnRef || '').trim();
    if (!txnRef) {
        return { RspCode: '01', Message: 'Order not found' };
    }

    try {
        return await runInTransaction(async (connection) => {
            const txn = await billingModel.findVnpayTransactionByTxnRefForUpdate(txnRef, connection);
            if (!txn) {
                return { RspCode: '01', Message: 'Order not found' };
            }

            // Chỉ trả 02 khi giao dịch đã kết thúc (paid, failed, cancelled, manual_reconcile).
            // Giao dịch 'expired' vẫn cho kiểm tra tiếp bên dưới nếu IPN báo thành công muộn.
            if (['paid', 'failed', 'cancelled', 'manual_reconcile'].includes(txn.status)) {
                return { RspCode: '02', Message: 'Order already confirmed' };
            }

            const rawVnpAmount = Number(rawQuery.vnp_Amount);
            if (!Number.isFinite(rawVnpAmount) || rawVnpAmount !== Number(txn.vnp_amount)) {
                return { RspCode: '04', Message: 'Invalid amount' };
            }

            const responseCode = String(rawQuery.vnp_ResponseCode || '').trim();
            const txnStatus = String(rawQuery.vnp_TransactionStatus || '').trim();
            const vnpTxnNo = String(rawQuery.vnp_TransactionNo || '').trim() || null;
            const vnpBankPaid = String(rawQuery.vnp_BankCode || '').trim() || null;
            const vnpPayDate = String(rawQuery.vnp_PayDate || '').trim() || null;
            const ipnPayloadJson = JSON.stringify(rawQuery);

            const isSuccess = responseCode === '00' && (!txnStatus || txnStatus === '00');

            if (!isSuccess) {
                const nextFailStatus = responseCode === '24' ? 'cancelled' : 'failed';
                await billingModel.updateVnpayTransactionById(
                    txn.id,
                    {
                        status: nextFailStatus,
                        vnp_transaction_no: vnpTxnNo,
                        vnp_bank_code_paid: vnpBankPaid,
                        vnp_response_code: responseCode || null,
                        vnp_transaction_status: txnStatus || null,
                        vnp_pay_date: vnpPayDate,
                        ipn_payload: ipnPayloadJson
                    },
                    connection
                );
                return { RspCode: '00', Message: 'Confirm Success' };
            }

            // Giao dịch thành công phía VNPay -> khóa hóa đơn kiểm tra điều kiện ghi tiền
            const invoice = await billingModel.findInvoiceByIdForUpdate(txn.invoice_id, connection);
            if (!invoice) {
                return { RspCode: '01', Message: 'Order not found' };
            }

            const patientPayable = roundMoney(invoice.patient_payable);
            const paidSoFar = roundMoney(
                await billingModel.sumPaymentsByInvoiceId(invoice.id, connection)
            );
            const remaining = roundMoney(patientPayable - paidSoFar);
            const txnAmount = roundMoney(txn.amount);

            if (['cancelled', 'refunded'].includes(invoice.status) || remaining < txnAmount) {
                // Nếu hóa đơn đã hủy/hoàn hoặc số dư còn nợ nhỏ hơn tiền VNPAY trả về -> chuyển sang đối soát thủ công, không ghi âm hoặc dư thanh toán
                const reasonNote = ['cancelled', 'refunded'].includes(invoice.status)
                    ? `Tiền VNPAY về sau khi hóa đơn đã '${invoice.status}'`
                    : `Tiền VNPAY (${txnAmount.toLocaleString('vi-VN')}đ) vượt số dư còn nợ (${remaining.toLocaleString('vi-VN')}đ — có thể đã thu tiền mặt trước đó)`;

                await billingModel.updateVnpayTransactionById(
                    txn.id,
                    {
                        status: 'manual_reconcile',
                        vnp_transaction_no: vnpTxnNo,
                        vnp_bank_code_paid: vnpBankPaid,
                        vnp_response_code: responseCode,
                        vnp_transaction_status: txnStatus || '00',
                        vnp_pay_date: vnpPayDate,
                        ipn_payload: ipnPayloadJson,
                        reconcile_note: reasonNote.slice(0, 255)
                    },
                    connection
                );

                await auditLogModel.create(connection, {
                    userId: txn.created_by,
                    action: 'vnpay_manual_reconcile',
                    entityType: 'invoice',
                    entityId: invoice.id,
                    detail: {
                        invoiceCode: invoice.invoice_code,
                        txnRef: txn.txn_ref,
                        vnpTransactionNo: vnpTxnNo,
                        amount: txnAmount,
                        invoiceStatus: invoice.status,
                        remaining,
                        reason: reasonNote
                    }
                });

                return { RspCode: '00', Message: 'Confirm Success' };
            }

            const paymentId = await billingModel.createPayment(connection, {
                invoiceId: invoice.id,
                method: 'vnpay_qr',
                amount: txnAmount,
                referenceNo: vnpTxnNo || txn.txn_ref,
                receivedBy: txn.created_by
            });

            const newPaidTotal = roundMoney(paidSoFar + txnAmount);
            const nextInvoiceStatus = newPaidTotal >= patientPayable ? 'paid' : 'partial';

            await billingModel.updateInvoiceSummary(
                invoice.id,
                { status: nextInvoiceStatus },
                connection
            );

            await billingModel.updateVnpayTransactionById(
                txn.id,
                {
                    status: 'paid',
                    vnp_transaction_no: vnpTxnNo,
                    vnp_bank_code_paid: vnpBankPaid,
                    vnp_response_code: responseCode,
                    vnp_transaction_status: txnStatus || '00',
                    vnp_pay_date: vnpPayDate,
                    ipn_payload: ipnPayloadJson,
                    paid_at: formatVnMySqlDateTime(new Date())
                },
                connection
            );

            await auditLogModel.create(connection, {
                userId: txn.created_by,
                action: 'invoice_payment_vnpay',
                entityType: 'invoice',
                entityId: invoice.id,
                detail: {
                    paymentId,
                    invoiceCode: invoice.invoice_code,
                    txnRef: txn.txn_ref,
                    vnpTransactionNo: vnpTxnNo,
                    amount: txnAmount,
                    previousStatus: invoice.status,
                    newStatus: nextInvoiceStatus,
                    wasExpiredBeforeIpn: txn.status === 'expired'
                }
            });

            if (nextInvoiceStatus === 'paid') {
                const patient = await patientModel.findById(invoice.patient_id, connection);
                if (patient?.user_id) {
                    await notificationModel.create(connection, {
                        userId: patient.user_id,
                        type: 'invoice_paid',
                        title: `Đã thanh toán đủ hóa đơn ${invoice.invoice_code}`,
                        body: `Hóa đơn ${invoice.invoice_code} (${patientPayable.toLocaleString('vi-VN')} VNĐ) đã được thanh toán qua VNPAY-QR. Cảm ơn quý khách!`
                    });
                }
            }

            return { RspCode: '00', Message: 'Confirm Success' };
        });
    } catch (err) {
        console.error('[VNPay IPN Error]', err);
        return { RspCode: '99', Message: 'Unknown error' };
    }
};

/**
 * Xử lý Return URL (chỉ xác thực chữ ký để hiển thị, KHÔNG ghi nhận tiền)
 */
export const handleVnpayReturn = async (rawQuery = {}) => {
    const cfg = getVnpayConfig();
    const validSig = cfg.hashSecret ? verifyVnpaySignature(rawQuery, cfg.hashSecret) : false;
    return {
        validSig,
        txnRef: String(rawQuery.vnp_TxnRef || '').trim(),
        responseCode: String(rawQuery.vnp_ResponseCode || '').trim(),
        transactionNo: String(rawQuery.vnp_TransactionNo || '').trim(),
        amount: rawQuery.vnp_Amount ? Number(rawQuery.vnp_Amount) / 100 : 0
    };
};

/**
 * Lấy trạng thái giao dịch VNPAY-QR cho màn hình thu ngân (GET /api/invoices/:id/vnpay/status)
 */
export const getVnpayStatusForInvoice = async (invoiceId, txnRef = null) => {
    const invoice = await billingModel.findInvoiceDetailById(invoiceId);
    if (!invoice) {
        throw createHttpError('Không tìm thấy hóa đơn', 404);
    }

    const paidAmount = roundMoney(await billingModel.sumPaymentsByInvoiceId(invoiceId));
    const patientPayable = roundMoney(invoice.patient_payable);
    const remainingAmount = roundMoney(Math.max(0, patientPayable - paidAmount));

    const txns = await billingModel.listVnpayTransactionsByInvoiceId(invoiceId);
    const targetTxn = txnRef
        ? txns.find((t) => t.txn_ref === txnRef) || txns[0] || null
        : txns[0] || null;

    const nowMs = Date.now();
    const isActivePending =
        targetTxn &&
        targetTxn.status === 'pending' &&
        new Date(targetTxn.expires_at).getTime() > nowMs;

    return {
        invoiceId: invoice.id,
        invoiceCode: invoice.invoice_code,
        invoiceStatus: invoice.status,
        patientPayable,
        paidAmount,
        remainingAmount,
        hasManualReconcile: txns.some((t) => t.status === 'manual_reconcile'),
        transaction: targetTxn
            ? {
                  txnRef: targetTxn.txn_ref,
                  amount: Number(targetTxn.amount),
                  status:
                      targetTxn.status === 'pending' && !isActivePending
                          ? 'expired'
                          : targetTxn.status,
                  paymentUrl: isActivePending ? targetTxn.payment_url : null,
                  vnpTransactionNo: targetTxn.vnp_transaction_no || null,
                  reconcileNote: targetTxn.reconcile_note || null,
                  expiresAt: targetTxn.expires_at,
                  paidAt: targetTxn.paid_at
              }
            : null
    };
};

/**
 * Tạo thông tin + URL ảnh VietQR Quick Link cho hóa đơn còn nợ (GET /api/invoices/:id/vietqr)
 */
export const getVietQrForInvoice = async (invoiceId, requestedAmount = null) => {
    const invoice = await billingModel.findInvoiceDetailById(invoiceId);
    if (!invoice) {
        throw createHttpError('Không tìm thấy hóa đơn', 404);
    }
    if (['cancelled', 'refunded', 'paid'].includes(invoice.status)) {
        throw createHttpError(`Không thể tạo mã VietQR cho hóa đơn ở trạng thái '${invoice.status}'`, 400);
    }

    const patientPayable = roundMoney(invoice.patient_payable);
    const paidAmount = roundMoney(await billingModel.sumPaymentsByInvoiceId(invoiceId));
    const remaining = roundMoney(patientPayable - paidAmount);
    if (remaining <= 0) {
        throw createHttpError('Hóa đơn này đã không còn số dư cần thanh toán', 400);
    }

    let qrAmount = remaining;
    if (requestedAmount !== null && requestedAmount !== undefined && requestedAmount !== '') {
        const parsed = roundMoney(requestedAmount);
        if (!Number.isFinite(parsed) || parsed <= 0 || parsed > remaining) {
            throw createHttpError(
                `Số tiền VietQR phải lớn hơn 0 và không vượt quá số còn nợ (${remaining.toLocaleString('vi-VN')})`,
                400
            );
        }
        qrAmount = parsed;
    }

    const bankId = String(process.env.VIETQR_BANK_ID || 'MB').trim();
    const accountNo = String(process.env.VIETQR_ACCOUNT_NO || '0388232206').trim();
    const accountName = String(process.env.VIETQR_ACCOUNT_NAME || 'NGUYEN DINH HUY').trim();
    const addInfo = `MEDISMART ${invoice.invoice_code}`.trim();

    const qrImageUrl =
        `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png` +
        `?amount=${Math.round(qrAmount)}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent(accountName)}`;

    return {
        invoiceId: invoice.id,
        invoiceCode: invoice.invoice_code,
        bankId,
        accountNo,
        accountName,
        amount: qrAmount,
        remainingAmount: remaining,
        addInfo,
        qrImageUrl
    };
};
