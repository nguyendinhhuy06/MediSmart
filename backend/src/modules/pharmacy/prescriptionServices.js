import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as billingModel from '../billing/billingModel.js';
import * as prescriptionModel from './prescriptionModel.js';
import * as pharmacyModel from './pharmacyModel.js';
import * as medicalRecordModel from '../medical-records/medicalRecordModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as accessLogModel from '../logs/accessLogModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';
import * as notificationModel from '../notifications/notificationModel.js';

/**
 * Xác định danh sách `patient_id` thuộc quyền truy cập của tài khoản bệnh nhân (bản thân + người thân).
 * @param {number} userId - ID tài khoản bệnh nhân đang đăng nhập.
 * @returns {Promise<Array<number>>} Mảng `patient_id` được phép xem.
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
 * Chuẩn hóa đối tượng tóm tắt đơn thuốc trả về cho API.
 * @param {object} row - Bản ghi đơn thuốc từ DB.
 * @returns {object} Đối tượng đơn thuốc dạng camelCase.
 */
const formatPrescriptionSummary = (row) => ({
    id: row.id,
    recordId: row.record_id,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyName: row.specialty_name,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone ?? null,
    status: row.status,
    note: row.note,
    allergyOverrideReason: row.allergy_override_reason,
    itemCount: row.item_count !== undefined ? Number(row.item_count) : undefined,
    createdAt: row.created_at
});

/**
 * Chuẩn hóa 1 dòng thuốc trong đơn kèm số lượng đã cấp phát và còn lại theo đơn vị cơ sở.
 * @param {object} row - Bản ghi `prescription_items` từ DB.
 * @returns {object} Đối tượng dòng thuốc dạng camelCase.
 */
const formatPrescriptionItem = (row) => ({
    id: row.id,
    medicineId: row.medicine_id,
    medicineCode: row.medicine_code,
    medicineName: row.medicine_name,
    strength: row.strength,
    dosageForm: row.dosage_form,
    unitId: row.unit_id,
    unitName: row.unit_name,
    conversionFactor: Number(row.conversion_factor || 1),
    quantity: Number(row.quantity),
    quantityBase: Number(row.quantity_base),
    dispensedBase: Number(row.dispensed_base || 0),
    remainingBase: Math.max(0, Number(row.quantity_base) - Number(row.dispensed_base || 0)),
    dosage: row.dosage,
    days: row.days ?? null,
    unitPrice: Number(row.unit_price),
    estimatedTotal: Math.round(Number(row.unit_price) * Number(row.quantity_base) * 100) / 100
});

/**
 * Kiểm tra quyền bác sĩ phụ trách hồ sơ / đơn thuốc hoặc admin.
 * @param {number} doctorId - ID bác sĩ phụ trách hồ sơ/đơn thuốc.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @param {object} executor - Kết nối DB/transaction.
 */
const assertDoctorOwnsOrAdmin = async (doctorId, currentUser, executor) => {
    if (currentUser.role === 'admin') return;
    if (currentUser.role !== 'doctor') {
        throw createHttpError('Chỉ bác sĩ phụ trách hoặc quản trị viên mới có quyền thao tác đơn thuốc', 403);
    }
    const myDocId = await medicalRecordModel.findDoctorIdByUserId(currentUser.id, executor);
    if (!myDocId || Number(myDocId) !== Number(doctorId)) {
        throw createHttpError('Bạn không phải bác sĩ phụ trách hồ sơ khám / đơn thuốc này', 403);
    }
};

/**
 * Chuẩn hóa danh sách dòng thuốc từ DB (tự tra giá chuẩn, đơn vị quy đổi, `quantity_base`)
 * và đối chiếu cảnh báo dị ứng hoạt chất + trùng hoạt chất cho bệnh nhân.
 * @param {number} patientId - ID bệnh nhân.
 * @param {Array<object>} rawItems - Mảng dòng thuốc từ request.
 * @param {string|null} allergyOverrideReason - Lý do xác nhận vượt cảnh báo dị ứng (nếu có).
 * @param {object} connection - Kết nối transaction.
 * @returns {Promise<{ preparedItems: Array<object>, allergyWarnings: Array<object>, duplicateIngredientWarnings: Array<object> }>} Dữ liệu dòng thuốc đã chuẩn hóa và các cảnh báo lâm sàng.
 */
const preparePrescriptionItemsAndCheckAllergies = async (
    patientId,
    rawItems,
    allergyOverrideReason,
    connection
) => {
    const medicineIds = rawItems.map((i) => Number(i.medicineId));

    const [medicines, units, ingredients, allergies] = await Promise.all([
        prescriptionModel.findActiveMedicinesByIds(medicineIds, connection),
        prescriptionModel.listUnitsByMedicineIds(medicineIds, connection),
        prescriptionModel.listIngredientsByMedicineIds(medicineIds, connection),
        patientModel.listAllergiesByPatientId(patientId, connection)
    ]);

    const medMap = new Map(medicines.map((m) => [Number(m.id), m]));
    const unitsByMed = new Map();
    for (const u of units) {
        const mid = Number(u.medicine_id);
        if (!unitsByMed.has(mid)) unitsByMed.set(mid, []);
        unitsByMed.get(mid).push(u);
    }

    // 1. Đối chiếu dị ứng hoạt chất (active_ingredient_id)
    const allergyByIngredient = new Map();
    for (const a of allergies) {
        if (a.active_ingredient_id) {
            allergyByIngredient.set(Number(a.active_ingredient_id), a);
        }
    }

    const allergyWarnings = [];
    const ingredientUsage = new Map();
    for (const ing of ingredients) {
        const med = medMap.get(Number(ing.medicine_id));
        const ingId = Number(ing.ingredient_id);

        if (!ingredientUsage.has(ingId)) {
            ingredientUsage.set(ingId, { ingredientName: ing.ingredient_name, medicines: [] });
        }
        if (med) {
            ingredientUsage.get(ingId).medicines.push(med.name);
        }

        const matchedAllergy = allergyByIngredient.get(ingId);
        if (matchedAllergy && med) {
            allergyWarnings.push({
                medicineId: Number(med.id),
                medicineName: med.name,
                ingredientId: ingId,
                ingredientName: ing.ingredient_name,
                allergen: matchedAllergy.allergen,
                severity: matchedAllergy.severity,
                reaction: matchedAllergy.reaction
            });
        }
    }

    if (allergyWarnings.length > 0 && !allergyOverrideReason) {
        const err = createHttpError(
            `Cảnh báo dị ứng hoạt chất (${allergyWarnings.map((w) => `${w.medicineName} chứa ${w.ingredientName}`).join('; ')}). Vui lòng đổi thuốc hoặc nhập allergyOverrideReason để xác nhận kê đơn.`,
            409
        );
        err.allergyWarnings = allergyWarnings;
        throw err;
    }

    const duplicateIngredientWarnings = [];
    for (const [ingredientId, info] of ingredientUsage.entries()) {
        if (info.medicines.length > 1) {
            duplicateIngredientWarnings.push({
                ingredientId,
                ingredientName: info.ingredientName,
                medicines: info.medicines
            });
        }
    }

    // 2. Quy đổi đơn vị & chụp giá chuẩn theo đơn vị cơ sở từ DB
    const preparedItems = [];
    for (const raw of rawItems) {
        const medId = Number(raw.medicineId);
        const med = medMap.get(medId);
        if (!med) {
            throw createHttpError(`Thuốc #${medId} không tồn tại hoặc đã ngừng kinh doanh`, 400);
        }

        const medUnits = unitsByMed.get(medId) || [];
        let chosenUnit = null;
        if (raw.unitId !== undefined && raw.unitId !== null && raw.unitId !== '') {
            chosenUnit = medUnits.find((u) => Number(u.id) === Number(raw.unitId));
            if (!chosenUnit) {
                throw createHttpError(
                    `Đơn vị tính unitId #${raw.unitId} không thuộc thuốc '${med.name}'`,
                    400
                );
            }
        } else {
            chosenUnit = medUnits.find((u) => Number(u.is_base_unit) === 1) || medUnits[0];
            if (!chosenUnit) {
                throw createHttpError(
                    `Thuốc '${med.name}' chưa được cấu hình đơn vị tính trong medicine_units`,
                    400
                );
            }
        }

        const quantity = Number(raw.quantity);
        const factor = Number(chosenUnit.conversion_factor) || 1;
        const quantityBase = quantity * factor;

        preparedItems.push({
            medicineId: medId,
            unitId: Number(chosenUnit.id),
            quantity,
            quantityBase,
            dosage: raw.dosage.trim(),
            days:
                raw.days !== undefined && raw.days !== null && raw.days !== ''
                    ? Number(raw.days)
                    : null,
            unitPrice: Number(med.sale_price)
        });
    }

    return { preparedItems, allergyWarnings, duplicateIngredientWarnings };
};

/**
 * Tra cứu danh sách đơn thuốc theo vai trò & bộ lọc (GET /api/prescriptions).
 * Bệnh nhân chỉ xem đơn đã phát hành của bản thân/người thân; dược sĩ không xem đơn nháp; bác sĩ xem đơn của mình hoặc đơn đã phát hành.
 * @param {object} filters - Bộ lọc truy vấn.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @returns {Promise<Array<object>>} Danh sách đơn thuốc đã chuẩn hóa.
 */
export const listPrescriptions = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    if (currentUser.role === 'patient') {
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (queryFilters.patientId) {
            if (!allowedPatientIds.includes(Number(queryFilters.patientId))) {
                throw createHttpError('Bạn không có quyền xem đơn thuốc của hồ sơ này', 403);
            }
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        } else {
            queryFilters.patientIds = allowedPatientIds;
        }
        queryFilters.excludeDraft = true;
    } else if (currentUser.role === 'pharmacist') {
        queryFilters.excludeDraft = true;
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        }
    } else if (currentUser.role === 'doctor') {
        const myDocId = await medicalRecordModel.findDoctorIdByUserId(currentUser.id);
        if (!myDocId) return [];
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
            queryFilters.viewerDoctorId = myDocId;
        } else if (!queryFilters.doctorId) {
            queryFilters.doctorId = myDocId;
        } else if (Number(queryFilters.doctorId) !== Number(myDocId)) {
            queryFilters.viewerDoctorId = myDocId;
        }
    } else if (currentUser.role === 'admin') {
        if (queryFilters.patientId) {
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        }
    } else {
        throw createHttpError('Bạn không có quyền xem danh sách đơn thuốc', 403);
    }

    const rows = await prescriptionModel.listPrescriptions(queryFilters);
    return rows.map(formatPrescriptionSummary);
};

/**
 * Xem chi tiết 1 đơn thuốc kèm danh sách dòng thuốc (GET /api/prescriptions/:id).
 * @param {number} prescriptionId - ID đơn thuốc.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @returns {Promise<object>} Chi tiết đơn thuốc và danh sách thuốc.
 */
export const getPrescriptionById = async (prescriptionId, currentUser) => {
    const presc = await prescriptionModel.findDetailById(prescriptionId);
    if (!presc) {
        throw createHttpError('Không tìm thấy đơn thuốc', 404);
    }

    if (currentUser.role === 'patient') {
        if (presc.status === 'draft') {
            throw createHttpError('Không tìm thấy đơn thuốc', 404);
        }
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(presc.patient_id))) {
            throw createHttpError('Không tìm thấy đơn thuốc', 404);
        }
    } else if (currentUser.role === 'pharmacist') {
        if (presc.status === 'draft') {
            throw createHttpError('Đơn thuốc đang ở trạng thái nháp, chưa được bác sĩ phát hành', 403);
        }
    } else if (currentUser.role === 'doctor') {
        if (presc.status === 'draft') {
            const myDocId = await medicalRecordModel.findDoctorIdByUserId(currentUser.id);
            if (!myDocId || Number(myDocId) !== Number(presc.doctor_id)) {
                throw createHttpError('Bạn không có quyền xem đơn thuốc nháp của bác sĩ khác', 403);
            }
        }
    } else if (currentUser.role !== 'admin') {
        throw createHttpError('Bạn không có quyền xem đơn thuốc này', 403);
    }

    const items = await prescriptionModel.listItemsByPrescriptionId(prescriptionId);
    const formattedItems = items.map(formatPrescriptionItem);
    const estimatedTotal =
        Math.round(formattedItems.reduce((sum, i) => sum + i.estimatedTotal, 0) * 100) / 100;

    return {
        ...formatPrescriptionSummary(presc),
        estimatedTotal,
        items: formattedItems
    };
};

/**
 * Bác sĩ kê đơn thuốc mới từ hồ sơ khám (POST /api/prescriptions).
 * Tự kiểm tra dị ứng hoạt chất, quy đổi `quantity_base`, chụp giá `sale_price` tại thời điểm kê và ghi `access_logs`.
 * @param {object} body - Payload kê đơn thuốc.
 * @param {object} currentUser - Thông tin bác sĩ/admin thực hiện.
 * @returns {Promise<object>} Chi tiết đơn thuốc vừa tạo kèm danh sách cảnh báo.
 */
export const createPrescription = async (body, currentUser) => {
    const recordId = Number(body.recordId);
    const note = toNullableTrimmed(body.note);
    const allergyOverrideReason = toNullableTrimmed(body.allergyOverrideReason);

    const { createdId, allergyWarnings, duplicateIngredientWarnings } = await runInTransaction(
        async (connection) => {
            const record = await medicalRecordModel.findByIdForUpdate(recordId, connection);
            if (!record) {
                throw createHttpError('Không tìm thấy hồ sơ khám bệnh (recordId)', 404);
            }

            await assertDoctorOwnsOrAdmin(record.doctor_id, currentUser, connection);

            const existing = await prescriptionModel.findByRecordId(recordId, connection);
            if (existing) {
                throw createHttpError(
                    'Hồ sơ khám này đã có đơn thuốc (vui lòng sửa đơn nháp hiện có thay vì tạo mới)',
                    409
                );
            }

            const checked = await preparePrescriptionItemsAndCheckAllergies(
                Number(record.patient_id),
                body.items,
                allergyOverrideReason,
                connection
            );

            const prescriptionId = await prescriptionModel.createPrescription(connection, {
                recordId,
                doctorId: Number(record.doctor_id),
                patientId: Number(record.patient_id),
                note,
                allergyOverrideReason
            });

            for (const item of checked.preparedItems) {
                await prescriptionModel.createPrescriptionItem(connection, {
                    prescriptionId,
                    ...item
                });
            }

            await accessLogModel.create(connection, {
                userId: currentUser.id,
                patientId: Number(record.patient_id),
                recordId,
                action: 'create'
            });

            return {
                createdId: prescriptionId,
                allergyWarnings: checked.allergyWarnings,
                duplicateIngredientWarnings: checked.duplicateIngredientWarnings
            };
        }
    );

    const detail = await getPrescriptionById(createdId, currentUser);
    return {
        ...detail,
        warnings: {
            allergyWarnings,
            duplicateIngredientWarnings
        }
    };
};

/**
 * Chỉnh sửa đơn thuốc khi đang ở trạng thái bản nháp `draft` (PATCH /api/prescriptions/:id).
 * @param {number} prescriptionId - ID đơn thuốc.
 * @param {object} body - Payload cập nhật danh sách thuốc, ghi chú hoặc lý do vượt dị ứng.
 * @param {object} currentUser - Thông tin bác sĩ/admin thực hiện.
 * @returns {Promise<object>} Chi tiết đơn thuốc sau cập nhật kèm cảnh báo.
 */
export const updatePrescription = async (prescriptionId, body, currentUser) => {
    const { allergyWarnings, duplicateIngredientWarnings } = await runInTransaction(
        async (connection) => {
            const presc = await prescriptionModel.findByIdForUpdate(prescriptionId, connection);
            if (!presc) {
                throw createHttpError('Không tìm thấy đơn thuốc', 404);
            }

            await assertDoctorOwnsOrAdmin(presc.doctor_id, currentUser, connection);

            if (presc.status !== 'draft') {
                throw createHttpError(
                    'Chỉ có thể chỉnh sửa đơn thuốc khi đang ở trạng thái bản nháp (draft)',
                    400
                );
            }

            const nextOverrideReason =
                body.allergyOverrideReason !== undefined
                    ? toNullableTrimmed(body.allergyOverrideReason)
                    : presc.allergy_override_reason;

            let warnings = { allergyWarnings: [], duplicateIngredientWarnings: [] };

            if (body.items !== undefined) {
                const checked = await preparePrescriptionItemsAndCheckAllergies(
                    Number(presc.patient_id),
                    body.items,
                    nextOverrideReason,
                    connection
                );
                warnings = {
                    allergyWarnings: checked.allergyWarnings,
                    duplicateIngredientWarnings: checked.duplicateIngredientWarnings
                };

                await prescriptionModel.deleteItemsByPrescriptionId(prescriptionId, connection);
                for (const item of checked.preparedItems) {
                    await prescriptionModel.createPrescriptionItem(connection, {
                        prescriptionId,
                        ...item
                    });
                }
            }

            const updateFields = {};
            if (body.note !== undefined) updateFields.note = toNullableTrimmed(body.note);
            if (body.allergyOverrideReason !== undefined) {
                updateFields.allergyOverrideReason = nextOverrideReason;
            }
            if (Object.keys(updateFields).length > 0) {
                await prescriptionModel.updatePrescription(
                    prescriptionId,
                    updateFields,
                    connection
                );
            }

            await accessLogModel.create(connection, {
                userId: currentUser.id,
                patientId: Number(presc.patient_id),
                recordId: Number(presc.record_id),
                action: 'update'
            });

            return warnings;
        }
    );

    const detail = await getPrescriptionById(prescriptionId, currentUser);
    return {
        ...detail,
        warnings: {
            allergyWarnings,
            duplicateIngredientWarnings
        }
    };
};

/**
 * Phát hành đơn thuốc chính thức (POST /api/prescriptions/:id/issue — chuyển `draft` -> `issued`).
 * Ghi `access_logs`, `audit_logs` và gửi thông báo tới tài khoản bệnh nhân (nếu có).
 * @param {number} prescriptionId - ID đơn thuốc.
 * @param {object} currentUser - Thông tin bác sĩ/admin phát hành.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết đơn thuốc sau khi phát hành.
 */
export const issuePrescription = async (prescriptionId, currentUser, ipAddress = null) => {
    await runInTransaction(async (connection) => {
        const presc = await prescriptionModel.findByIdForUpdate(prescriptionId, connection);
        if (!presc) {
            throw createHttpError('Không tìm thấy đơn thuốc', 404);
        }

        await assertDoctorOwnsOrAdmin(presc.doctor_id, currentUser, connection);

        if (presc.status !== 'draft') {
            throw createHttpError(
                `Chỉ có thể phát hành đơn thuốc đang ở trạng thái nháp (hiện tại: '${presc.status}')`,
                400
            );
        }

        const itemCount = await prescriptionModel.countItemsByPrescriptionId(
            prescriptionId,
            connection
        );
        if (itemCount === 0) {
            throw createHttpError('Không thể phát hành đơn thuốc chưa có dòng thuốc nào', 400);
        }

        await prescriptionModel.updatePrescription(
            prescriptionId,
            { status: 'issued' },
            connection
        );

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: Number(presc.patient_id),
            recordId: Number(presc.record_id),
            action: 'update'
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'prescription_issue',
            entityType: 'prescription',
            entityId: prescriptionId,
            detail: { recordId: presc.record_id, patientId: presc.patient_id, itemCount },
            ipAddress
        });

        const patient = await patientModel.findById(presc.patient_id, connection);
        if (patient?.user_id) {
            await notificationModel.create(connection, {
                userId: patient.user_id,
                type: 'prescription_issued',
                title: 'Đơn thuốc mới đã được phát hành',
                body: `Bác sĩ đã phát hành đơn thuốc #${prescriptionId}. Bạn có thể đến quầy dược để nhận thuốc.`
            });
        }
    });

    return getPrescriptionById(prescriptionId, currentUser);
};

// =====================================================================
// CỤM D3: CẤP PHÁT ĐƠN THUỐC THEO LÔ FEFO & HỦY PHIẾU CẤP PHÁT
// =====================================================================

/**
 * Chuẩn hóa 1 dòng lô thuốc đã cấp phát trong phiếu cấp phát.
 * @param {object} row - Bản ghi `dispensing_items` từ DB.
 * @returns {object} Đối tượng dòng cấp phát dạng camelCase.
 */
const formatDispensingItemRow = (row) => ({
    id: row.id,
    prescriptionItemId: row.prescription_item_id,
    batchId: row.batch_id,
    batchNo: row.batch_no,
    expiryDate: row.expiry_date,
    medicineId: row.medicine_id,
    medicineCode: row.medicine_code,
    medicineName: row.medicine_name,
    strength: row.strength,
    quantityBase: Number(row.quantity_base),
    unitPrice: Number(row.unit_price),
    lineTotal: Math.round(Number(row.unit_price) * Number(row.quantity_base) * 100) / 100
});

/**
 * Chuẩn hóa đối tượng phiếu cấp phát kèm danh sách lô thuốc đã xuất.
 * @param {object} row - Bản ghi `medicine_dispensing` từ DB.
 * @param {Array<object>} [items=[]] - Danh sách dòng lô thuốc thuộc phiếu.
 * @returns {object} Đối tượng phiếu cấp phát dạng camelCase.
 */
const formatDispensingRow = (row, items = []) => {
    const formattedItems = items.map(formatDispensingItemRow);
    const totalAmount =
        Math.round(formattedItems.reduce((sum, i) => sum + i.lineTotal, 0) * 100) / 100;
    return {
        id: row.id,
        prescriptionId: row.prescription_id,
        patientId: row.patient_id ?? undefined,
        patientCode: row.patient_code ?? undefined,
        patientName: row.patient_name ?? undefined,
        status: row.status,
        note: row.note,
        dispensedBy: row.dispensed_by,
        dispensedByName: row.dispensed_by_name,
        dispensedAt: row.dispensed_at,
        totalAmount,
        items: formattedItems
    };
};

/**
 * Tính lại trạng thái đơn thuốc (`issued` / `partially_dispensed` / `dispensed`) từ số lượng đã cấp phát.
 * @param {Array<object>} items - Danh sách dòng thuốc của đơn kèm `quantity_base` và `dispensed_base`.
 * @returns {'issued'|'partially_dispensed'|'dispensed'} Trạng thái mới của đơn thuốc.
 */
const computeNextPrescriptionStatus = (items) => {
    let anyDispensed = false;
    let allFulfilled = items.length > 0;

    for (const item of items) {
        const prescribed = Number(item.quantity_base);
        const dispensed = Number(item.dispensed_base || 0);
        if (dispensed > 0) anyDispensed = true;
        if (dispensed < prescribed) allFulfilled = false;
    }

    if (allFulfilled) return 'dispensed';
    if (anyDispensed) return 'partially_dispensed';
    return 'issued';
};

/**
 * Tạo phiếu cấp phát thuốc từ đơn thuốc (POST /api/prescriptions/:id/dispensings).
 * Hỗ trợ cấp phát nhiều lần, tự động phân bổ theo lô hết hạn sớm nhất (FEFO), ghi `stock_transactions` (`dispense`)
 * và chặn cấp phát nếu hồ sơ khám đã lập hóa đơn.
 * @param {number} prescriptionId - ID đơn thuốc.
 * @param {object} body - Payload cấp phát (tùy chọn `items` và `note`).
 * @param {object} currentUser - Thông tin dược sĩ/admin thực hiện.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết phiếu cấp phát vừa tạo.
 */
export const createDispensing = async (prescriptionId, body, currentUser, ipAddress = null) => {
    const note = toNullableTrimmed(body.note);
    const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

    const createdDispensingId = await runInTransaction(async (connection) => {
        const presc = await prescriptionModel.findByIdForUpdate(prescriptionId, connection);
        if (!presc) {
            throw createHttpError('Không tìm thấy đơn thuốc', 404);
        }

        if (!['issued', 'partially_dispensed'].includes(presc.status)) {
            throw createHttpError(
                `Chỉ có thể cấp phát cho đơn thuốc ở trạng thái 'issued' hoặc 'partially_dispensed' (hiện tại: '${presc.status}')`,
                400
            );
        }

        if (presc.record_id) {
            const activeInvoice = await billingModel.findActiveInvoiceByRecordIdForUpdate(
                presc.record_id,
                connection
            );
            if (activeInvoice) {
                throw createHttpError(
                    `Hồ sơ khám #${presc.record_id} đã được lập hóa đơn (${activeInvoice.invoice_code}, trạng thái: ${activeInvoice.status}). Không thể cấp phát thêm thuốc khi chưa xử lý hóa đơn.`,
                    409
                );
            }
        }

        const prescItems = await prescriptionModel.listItemsByPrescriptionId(
            prescriptionId,
            connection
        );
        const prescItemMap = new Map(prescItems.map((i) => [Number(i.id), i]));

        // Chuẩn bị danh sách yêu cầu cấp phát (nếu không truyền items -> cấp hết phần còn lại)
        const requestedList =
            Array.isArray(body.items) && body.items.length > 0
                ? body.items.map((raw) => ({
                      prescriptionItemId: Number(raw.prescriptionItemId),
                      quantityBase:
                          raw.quantityBase !== undefined &&
                          raw.quantityBase !== null &&
                          raw.quantityBase !== ''
                              ? Number(raw.quantityBase)
                              : null,
                      batchId:
                          raw.batchId !== undefined && raw.batchId !== null && raw.batchId !== ''
                              ? Number(raw.batchId)
                              : null
                  }))
                : prescItems
                      .map((i) => ({
                          prescriptionItemId: Number(i.id),
                          quantityBase: Number(i.quantity_base) - Number(i.dispensed_base || 0),
                          batchId: null
                      }))
                      .filter((x) => x.quantityBase > 0);

        if (requestedList.length === 0) {
            throw createHttpError('Đơn thuốc này không còn thuốc nào cần cấp phát thêm', 400);
        }

        const dispensingId = await prescriptionModel.createDispensing(connection, {
            prescriptionId,
            note,
            dispensedBy: currentUser.id
        });

        let totalAllocatedLines = 0;

        for (const reqItem of requestedList) {
            const pItem = prescItemMap.get(reqItem.prescriptionItemId);
            if (!pItem) {
                throw createHttpError(
                    `Dòng thuốc #${reqItem.prescriptionItemId} không thuộc đơn thuốc #${prescriptionId}`,
                    400
                );
            }

            const remaining = Number(pItem.quantity_base) - Number(pItem.dispensed_base || 0);
            if (remaining <= 0) {
                throw createHttpError(
                    `Thuốc '${pItem.medicine_name}' đã được cấp phát đủ trước đó`,
                    400
                );
            }

            const qtyNeeded = reqItem.quantityBase !== null ? reqItem.quantityBase : remaining;
            if (qtyNeeded > remaining) {
                throw createHttpError(
                    `Số lượng cấp phát cho '${pItem.medicine_name}' (${qtyNeeded}) vượt quá số lượng còn lại trên đơn (${remaining})`,
                    400
                );
            }

            const allocations = [];

            if (reqItem.batchId) {
                const batch = await pharmacyModel.findBatchByIdForUpdate(
                    reqItem.batchId,
                    connection
                );
                if (!batch || Number(batch.medicine_id) !== Number(pItem.medicine_id)) {
                    throw createHttpError(
                        `Lô #${reqItem.batchId} không tồn tại hoặc không thuộc thuốc '${pItem.medicine_name}'`,
                        400
                    );
                }
                if (batch.expiry_date < todayStr) {
                    throw createHttpError(
                        `Lô ${batch.batch_no} của thuốc '${pItem.medicine_name}' đã hết hạn (${batch.expiry_date})`,
                        400
                    );
                }
                if (Number(batch.qty_remaining) < qtyNeeded) {
                    throw createHttpError(
                        `Lô ${batch.batch_no} chỉ còn ${batch.qty_remaining}, không đủ cấp phát ${qtyNeeded}`,
                        409
                    );
                }
                allocations.push({ batchId: Number(batch.id), takeQty: qtyNeeded });
            } else {
                // Phân bổ tự động theo FEFO (lô hết hạn sớm nhất còn tồn kho)
                const batches = await prescriptionModel.listAvailableBatchesFefoForUpdate(
                    Number(pItem.medicine_id),
                    connection
                );
                let leftToTake = qtyNeeded;
                let totalAvailable = 0;

                for (const b of batches) {
                    const avail = Number(b.qty_remaining);
                    totalAvailable += avail;
                    if (leftToTake <= 0) break;
                    const takeQty = Math.min(avail, leftToTake);
                    allocations.push({ batchId: Number(b.id), takeQty });
                    leftToTake -= takeQty;
                }

                if (leftToTake > 0) {
                    throw createHttpError(
                        `Không đủ tồn kho khả dụng cho thuốc '${pItem.medicine_name}' (cần ${qtyNeeded}, còn ${totalAvailable})`,
                        409
                    );
                }
            }

            // Ghi dispensing_items + stock_transactions ('dispense', qty_delta âm) -> trigger tự trừ tồn
            for (const alloc of allocations) {
                const dItemId = await prescriptionModel.createDispensingItem(connection, {
                    dispensingId,
                    prescriptionItemId: reqItem.prescriptionItemId,
                    batchId: alloc.batchId,
                    quantityBase: alloc.takeQty,
                    unitPrice: Number(pItem.unit_price)
                });

                await pharmacyModel.createStockTransaction(connection, {
                    batchId: alloc.batchId,
                    txnType: 'dispense',
                    qtyDelta: -alloc.takeQty,
                    dispensingItemId: dItemId,
                    reason: `Cấp phát đơn thuốc #${prescriptionId} (phiếu #${dispensingId})`,
                    createdBy: currentUser.id
                });

                totalAllocatedLines += 1;
            }
        }

        // Cập nhật lại trạng thái đơn thuốc (partially_dispensed hoặc dispensed)
        const refreshedItems = await prescriptionModel.listItemsByPrescriptionId(
            prescriptionId,
            connection
        );
        const nextStatus = computeNextPrescriptionStatus(refreshedItems);
        await prescriptionModel.updatePrescription(
            prescriptionId,
            { status: nextStatus },
            connection
        );

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'prescription_dispense',
            entityType: 'medicine_dispensing',
            entityId: dispensingId,
            detail: {
                prescriptionId,
                patientId: presc.patient_id,
                allocatedLines: totalAllocatedLines,
                newPrescriptionStatus: nextStatus
            },
            ipAddress
        });

        const patient = await patientModel.findById(presc.patient_id, connection);
        if (patient?.user_id) {
            await notificationModel.create(connection, {
                userId: patient.user_id,
                type: 'prescription_dispensed',
                title:
                    nextStatus === 'dispensed'
                        ? `Đã cấp phát đủ đơn thuốc #${prescriptionId}`
                        : `Đã cấp phát một phần đơn thuốc #${prescriptionId}`,
                body: `Phiếu cấp phát #${dispensingId} đã được hoàn tất tại quầy dược.`
            });
        }

        return dispensingId;
    });

    return getDispensingById(createdDispensingId);
};

/**
 * Lấy lịch sử các lần cấp phát của một đơn thuốc (GET /api/prescriptions/:id/dispensings).
 * @param {number} prescriptionId - ID đơn thuốc.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @returns {Promise<Array<object>>} Danh sách phiếu cấp phát kèm các dòng lô đã xuất.
 */
export const listDispensingsByPrescriptionId = async (prescriptionId, currentUser) => {
    // Tận dụng getPrescriptionById để kiểm tra tồn tại & phân quyền sở hữu
    await getPrescriptionById(prescriptionId, currentUser);

    const dispensings = await prescriptionModel.listDispensingsByPrescriptionId(prescriptionId);
    const ids = dispensings.map((d) => d.id);
    const allItems = await prescriptionModel.listDispensingItemsByDispensingIds(ids);

    const itemMap = new Map();
    for (const item of allItems) {
        if (!itemMap.has(item.dispensing_id)) itemMap.set(item.dispensing_id, []);
        itemMap.get(item.dispensing_id).push(item);
    }

    return dispensings.map((d) => formatDispensingRow(d, itemMap.get(d.id) || []));
};

/**
 * Xem chi tiết 1 phiếu cấp phát kèm danh sách các lô thuốc đã xuất (GET /api/dispensings/:id).
 * @param {number} dispensingId - ID phiếu cấp phát.
 * @returns {Promise<object>} Chi tiết phiếu cấp phát.
 */
export const getDispensingById = async (dispensingId) => {
    const row = await prescriptionModel.findDispensingDetailById(dispensingId);
    if (!row) {
        throw createHttpError('Không tìm thấy phiếu cấp phát thuốc', 404);
    }

    const items = await prescriptionModel.listDispensingItemsByDispensingIds([dispensingId]);
    return formatDispensingRow(row, items);
};

/**
 * Hủy phiếu cấp phát theo nghiệp vụ (POST /api/dispensings/:id/cancel):
 * Ghi bút toán kho đối ứng (`adjust`, `qty_delta` dương) để hoàn tồn qua trigger, không xóa log,
 * đồng thời tính lại trạng thái đơn thuốc cha.
 * @param {number} dispensingId - ID phiếu cấp phát.
 * @param {object} body - Payload chứa `reason` hủy phiếu.
 * @param {object} currentUser - Thông tin dược sĩ/admin thực hiện.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết phiếu cấp phát sau khi hủy.
 */
export const cancelDispensing = async (dispensingId, body, currentUser, ipAddress = null) => {
    const reason = body.reason.trim();

    await runInTransaction(async (connection) => {
        const disp = await prescriptionModel.findDispensingByIdForUpdate(dispensingId, connection);
        if (!disp) {
            throw createHttpError('Không tìm thấy phiếu cấp phát thuốc', 404);
        }

        if (disp.status === 'cancelled') {
            throw createHttpError('Phiếu cấp phát này đã được hủy trước đó', 400);
        }

        const presc = await prescriptionModel.findByIdForUpdate(disp.prescription_id, connection);
        const items = await prescriptionModel.listDispensingItemsByDispensingIds(
            [dispensingId],
            connection
        );

        const nextNote = disp.note
            ? `${disp.note} | Hủy: ${reason}`.slice(0, 255)
            : `Hủy: ${reason}`.slice(0, 255);
        await prescriptionModel.markDispensingCancelled(dispensingId, nextNote, connection);

        // Ghi bút toán kho đối ứng (qty_delta > 0) cho từng lô đã xuất -> trigger tự cộng hoàn tồn kho
        for (const item of items) {
            await pharmacyModel.findBatchByIdForUpdate(Number(item.batch_id), connection);
            await pharmacyModel.createStockTransaction(connection, {
                batchId: Number(item.batch_id),
                txnType: 'adjust',
                qtyDelta: Number(item.quantity_base),
                dispensingItemId: Number(item.id),
                reason: `Hoàn kho do hủy phiếu cấp phát #${dispensingId}: ${reason}`.slice(0, 255),
                createdBy: currentUser.id
            });
        }

        // Tính lại trạng thái đơn thuốc cha từ các phiếu completed còn lại
        let nextPrescStatus = presc?.status || 'issued';
        if (presc && presc.status !== 'cancelled') {
            const refreshedItems = await prescriptionModel.listItemsByPrescriptionId(
                disp.prescription_id,
                connection
            );
            nextPrescStatus = computeNextPrescriptionStatus(refreshedItems);
            await prescriptionModel.updatePrescription(
                disp.prescription_id,
                { status: nextPrescStatus },
                connection
            );
        }

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'dispensing_cancel',
            entityType: 'medicine_dispensing',
            entityId: dispensingId,
            detail: {
                prescriptionId: disp.prescription_id,
                restoredLines: items.length,
                newPrescriptionStatus: nextPrescStatus,
                reason
            },
            ipAddress
        });
    });

    return getDispensingById(dispensingId);
};
