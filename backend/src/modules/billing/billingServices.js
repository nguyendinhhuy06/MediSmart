import { randomInt } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as billingModel from './billingModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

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
    const paidAmount = roundMoney(row.paid_amount || 0);
    const refundedAmount = roundMoney(row.refunded_amount || 0);
    const remainingAmount =
        row.status === 'cancelled' || row.status === 'refunded'
            ? 0
            : Math.max(0, roundMoney(total - paidAmount));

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
        paidAmount,
        refundedAmount,
        remainingAmount,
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
    lineTotal: roundMoney(row.line_total)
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
    const [items, payments, adjustments] = await Promise.all([
        billingModel.listItemsByInvoiceId(invoiceId),
        billingModel.listPaymentsByInvoiceId(invoiceId),
        billingModel.listAdjustmentsByInvoiceId(invoiceId)
    ]);

    return {
        ...formatInvoiceSummary(invoice),
        items: items.map(formatInvoiceItem),
        payments: payments.map(formatPaymentRow),
        adjustments: adjustments.map(formatAdjustmentRow)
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

    const createdInvoiceId = await runInTransaction(async (connection) => {
        const patient = await patientModel.findById(patientId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        let skippedPrescription = null;

        if (recordId) {
            const record = await billingModel.findMedicalRecordByIdForUpdate(recordId, connection);
            if (!record) {
                throw createHttpError('Không tìm thấy hồ sơ khám bệnh (recordId)', 404);
            }
            if (Number(record.patient_id) !== patientId) {
                throw createHttpError('Hồ sơ khám không khớp với bệnh nhân đã chọn', 400);
            }

            const existingInvoice = await billingModel.findBlockingInvoiceByRecordId(recordId, connection);
            if (existingInvoice) {
                const statusMsg = existingInvoice.status === 'refunded'
                    ? `Hồ sơ khám #${recordId} đã có hóa đơn ${existingInvoice.invoice_code} ở trạng thái hoàn tiền (refunded)`
                    : `Hồ sơ khám #${recordId} đã có hóa đơn còn hiệu lực (${existingInvoice.invoice_code}, trạng thái: ${existingInvoice.status})`;
                throw createHttpError(statusMsg, 409);
            }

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

        // 1. Chuẩn bị danh sách dòng hóa đơn chuẩn hóa từ DB
        const resolvedItems = [];

        if (shouldAutoImport) {
            const [labOrders, prescItems] = await Promise.all([
                billingModel.listBillableLabOrdersByRecordId(recordId, connection),
                billingModel.listBillablePrescriptionItemsByRecordId(recordId, connection)
            ]);

            for (const lo of labOrders) {
                const unitPrice = roundMoney(lo.service_price);
                resolvedItems.push({
                    itemType: 'service',
                    serviceId: Number(lo.service_id),
                    medicineId: null,
                    description: String(lo.service_name).slice(0, 200),
                    quantity: 1,
                    unitPrice,
                    lineTotal: unitPrice
                });
            }

            for (const pi of prescItems) {
                const unitPrice = roundMoney(pi.unit_price);
                const quantity = Number(pi.quantity_base);
                const label = pi.strength
                    ? `${pi.medicine_name} (${pi.strength})`
                    : pi.medicine_name;
                resolvedItems.push({
                    itemType: 'medicine',
                    serviceId: null,
                    medicineId: Number(pi.medicine_id),
                    description: String(label).slice(0, 200),
                    quantity,
                    unitPrice,
                    lineTotal: roundMoney(unitPrice * quantity)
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
                    const unitPrice = roundMoney(svc.price);
                    resolvedItems.push({
                        itemType: 'service',
                        serviceId: Number(svc.id),
                        medicineId: null,
                        description: String(svc.name).slice(0, 200),
                        quantity,
                        unitPrice,
                        lineTotal: roundMoney(unitPrice * quantity)
                    });
                } else {
                    const med = medicineMap.get(Number(item.medicineId));
                    if (!med) {
                        throw createHttpError(
                            `Thuốc #${item.medicineId} không tồn tại hoặc đã ngừng kinh doanh`,
                            400
                        );
                    }
                    const unitPrice = roundMoney(med.sale_price);
                    const label = med.strength ? `${med.name} (${med.strength})` : med.name;
                    resolvedItems.push({
                        itemType: 'medicine',
                        serviceId: null,
                        medicineId: Number(med.id),
                        description: String(label).slice(0, 200),
                        quantity,
                        unitPrice,
                        lineTotal: roundMoney(unitPrice * quantity)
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

        // 2. Backend tự tính subtotal, discount và total
        const subtotal = roundMoney(
            resolvedItems.reduce((sum, item) => sum + item.lineTotal, 0)
        );
        if (requestedDiscount > subtotal) {
            throw createHttpError(
                'Số tiền giảm giá (discount) không được lớn hơn tổng tiền hàng (subtotal)',
                400
            );
        }

        const total = roundMoney(subtotal - requestedDiscount);
        const initialStatus = total === 0 ? 'paid' : 'unpaid';
        const invoiceCode = genInvoiceCode();

        const invoiceId = await billingModel.createInvoice(connection, {
            invoiceCode,
            patientId,
            recordId,
            subtotal,
            discount: requestedDiscount,
            total,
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
                skipMedicinePurchase: Boolean(skippedPrescription)
            },
            ipAddress
        });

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
                body: `Bạn có hóa đơn ${invoiceCode} với tổng thanh toán ${total.toLocaleString('vi-VN')} VNĐ.`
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

        const total = roundMoney(invoice.total);
        const paidSoFar = roundMoney(
            await billingModel.sumPaymentsByInvoiceId(invoiceId, connection)
        );
        const remaining = roundMoney(total - paidSoFar);

        if (remaining <= 0) {
            throw createHttpError('Hóa đơn này đã không còn số dư cần thanh toán', 400);
        }

        if (amount > remaining) {
            throw createHttpError(
                `Số tiền thanh toán (${amount.toLocaleString('vi-VN')}) vượt quá số tiền còn lại (${remaining.toLocaleString('vi-VN')})`,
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
        const nextStatus = newPaidTotal >= total ? 'paid' : 'partial';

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
                    body: `Hóa đơn ${invoice.invoice_code} (${total.toLocaleString('vi-VN')} VNĐ) đã được thanh toán hoàn tất. Cảm ơn quý khách!`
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
        const currentTotal = roundMoney(invoice.total);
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
            recordedAmount = currentTotal;
            nextStatus = 'cancelled';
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
            if (computedDiscount > subtotal) {
                throw createHttpError(
                    'Tổng mức giảm giá sau điều chỉnh vượt quá tổng tiền hàng (subtotal)',
                    400
                );
            }
            const computedTotal = roundMoney(subtotal - computedDiscount);
            if (computedTotal < paidSoFar) {
                throw createHttpError(
                    'Tổng tiền sau giảm giá nhỏ hơn số tiền khách đã trả; vui lòng thực hiện hoàn tiền (refund) cho phần chênh lệch.',
                    400
                );
            }
            recordedAmount = extraDiscount;
            nextDiscount = computedDiscount;
            nextTotal = computedTotal;
            nextStatus = paidSoFar >= computedTotal ? 'paid' : invoice.status;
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
            nextTotal !== undefined
        ) {
            await billingModel.updateInvoiceSummary(
                invoiceId,
                {
                    status: nextStatus,
                    discount: nextDiscount,
                    total: nextTotal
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
