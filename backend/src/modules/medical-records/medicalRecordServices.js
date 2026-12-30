import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as medicalRecordModel from './medicalRecordModel.js';
import * as patientModel from '../patients/patientModel.js';
import * as appointmentModel from '../appointments/appointmentModel.js';
import * as accessLogModel from '../logs/accessLogModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';
import * as notificationModel from '../notifications/notificationModel.js';

/**
 * Parse an toàn cột JSON từ MySQL (hỗ trợ cả trường hợp driver trả string hoặc object)
 */
const parseJsonColumn = (raw) => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

/**
 * Tính tuổi theo năm sinh (YYYY-MM-DD), trả về null nếu chưa có ngày sinh
 */
const computeAgeFromDob = (dobStr) => {
    if (!dobStr) return null;
    const dob = new Date(`${dobStr}T00:00:00Z`);
    if (Number.isNaN(dob.getTime())) return null;
    const now = new Date();
    let age = now.getUTCFullYear() - dob.getUTCFullYear();
    const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
    if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
        age -= 1;
    }
    return age >= 0 ? age : null;
};

/**
 * Xác định danh sách patient_id thuộc quyền của tài khoản bệnh nhân (bản thân + người thân)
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
 * Chuẩn hóa đối tượng hồ sơ khám bệnh trả về cho API
 */
const formatRecordSummary = (row, diagnoses = []) => ({
    id: row.id,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientDob: row.patient_dob ?? null,
    patientGender: row.patient_gender ?? null,
    patientPhone: row.patient_phone ?? null,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyId: row.specialty_id,
    specialtyName: row.specialty_name,
    appointmentId: row.appointment_id ?? null,
    appointmentCode: row.appointment_code ?? null,
    visitDate: row.visit_date,
    chiefComplaint: row.chief_complaint,
    symptoms: row.symptoms,
    vitals: parseJsonColumn(row.vitals_json),
    conclusion: row.conclusion,
    plan: row.plan,
    followUpDate: row.follow_up_date,
    status: row.status,
    diagnoses: diagnoses.map((d) => ({
        id: d.id,
        icd10Code: d.icd10_code,
        icd10Name: d.icd10_name,
        isPrimary: Boolean(d.is_primary),
        note: d.note
    })),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
});

/**
 * Chuẩn hóa đối tượng chỉ định cận lâm sàng (lab_orders)
 */
const formatLabOrderRow = (row) => ({
    id: row.id,
    recordId: row.record_id ?? undefined,
    serviceId: row.service_id,
    serviceCode: row.service_code,
    serviceName: row.service_name,
    category: row.category,
    servicePrice: row.service_price !== undefined && row.service_price !== null ? Number(row.service_price) : 0,
    status: row.status,
    resultText: row.result_text,
    resultFile: row.result_file,
    orderedAt: row.ordered_at,
    resultedAt: row.resulted_at
});

/**
 * Kiểm tra quyền bác sĩ/admin thao tác chỉnh sửa một hồ sơ khám cụ thể
 */
const assertDoctorOwnsOrAdmin = async (recordDoctorId, currentUser, executor) => {
    if (currentUser.role === 'admin') return;
    if (currentUser.role !== 'doctor') {
        throw createHttpError('Chỉ bác sĩ phụ trách hoặc quản trị viên mới có quyền thực hiện thao tác này', 403);
    }
    const myDocId = await medicalRecordModel.findDoctorIdByUserId(currentUser.id, executor);
    if (!myDocId || Number(myDocId) !== Number(recordDoctorId)) {
        throw createHttpError('Bạn không phải bác sĩ phụ trách hồ sơ khám này', 403);
    }
};

/**
 * Tra cứu danh mục mã bệnh ICD-10 (GET /api/icd10)
 */
export const searchIcd10Codes = async (filters) => {
    const rows = await medicalRecordModel.searchIcd10Codes(filters);
    return rows.map((r) => ({ code: r.code, name: r.name }));
};

/**
 * Tóm tắt lâm sàng nhanh của 1 bệnh nhân phục vụ bác sĩ khi khám (GET /api/medical-records/patients/:patientId/summary)
 * Hoạt động với mọi hồ sơ bệnh nhân (kể cả khách walk-in / bệnh nhân chưa đăng ký tài khoản online)
 * Tự động ghi nhận truy cập vào bảng access_logs
 */
export const getPatientClinicalSummary = async (patientId, currentUser) => {
    const patient = await patientModel.findById(patientId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
    }

    const [allergies, conditions, recentRows, latestPresc] = await Promise.all([
        patientModel.listAllergiesByPatientId(patientId),
        patientModel.listConditionsByPatientId(patientId),
        medicalRecordModel.listConfirmedByPatientIds([patientId]),
        medicalRecordModel.findLatestPrescriptionByPatientId(patientId)
    ]);

    const topVisits = recentRows.slice(0, 5);
    const recordIds = topVisits.map((r) => r.id);

    const [allDiagnoses, latestPrescItems] = await Promise.all([
        medicalRecordModel.listDiagnosesByRecordIds(recordIds),
        latestPresc ? medicalRecordModel.listPrescriptionItems(latestPresc.id) : Promise.resolve([])
    ]);

    const diagMap = new Map();
    for (const d of allDiagnoses) {
        if (!diagMap.has(d.record_id)) diagMap.set(d.record_id, []);
        diagMap.get(d.record_id).push(d);
    }

    const latestVisitWithVitals = topVisits.find((v) => v.vitals_json !== null && v.vitals_json !== undefined);

    // Ghi nhận nhật ký truy cập hồ sơ bệnh nhân theo quy định bảo mật y tế
    await accessLogModel.create(undefined, {
        userId: currentUser.id,
        patientId,
        recordId: null,
        action: 'view'
    });

    return {
        patient: {
            id: patient.id,
            patientCode: patient.patient_code,
            fullName: patient.full_name,
            dateOfBirth: patient.date_of_birth,
            age: computeAgeFromDob(patient.date_of_birth),
            gender: patient.gender,
            phone: patient.phone,
            hasOnlineAccount: Boolean(patient.user_id),
            note: patient.note
        },
        allergies: allergies.map((a) => ({
            id: a.id,
            allergen: a.allergen,
            activeIngredientId: a.active_ingredient_id,
            reaction: a.reaction,
            severity: a.severity
        })),
        conditions: conditions.map((c) => ({
            id: c.id,
            conditionName: c.condition_name,
            note: c.note
        })),
        latestVitals: latestVisitWithVitals
            ? {
                  visitDate: latestVisitWithVitals.visit_date,
                  recordId: latestVisitWithVitals.id,
                  vitals: parseJsonColumn(latestVisitWithVitals.vitals_json)
              }
            : null,
        latestPrescription: latestPresc
            ? {
                  id: latestPresc.id,
                  recordId: latestPresc.record_id,
                  status: latestPresc.status,
                  doctorName: latestPresc.doctor_name,
                  note: latestPresc.note,
                  createdAt: latestPresc.created_at,
                  items: latestPrescItems.map((i) => ({
                      id: i.id,
                      medicineId: i.medicine_id,
                      medicineName: i.medicine_name,
                      strength: i.strength,
                      unitName: i.unit_name,
                      quantity: Number(i.quantity),
                      dosage: i.dosage,
                      days: i.days
                  }))
              }
            : null,
        totalConfirmedVisits: recentRows.length,
        recentVisits: topVisits.map((r) => formatRecordSummary(r, diagMap.get(r.id) || []))
    };
};

/**
 * Tra cứu danh sách hồ sơ khám bệnh theo vai trò và bộ lọc (GET /api/medical-records)
 */
export const listMedicalRecords = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    // Phân quyền phạm vi dữ liệu theo vai trò người gọi (patient / doctor / admin)
    if (currentUser.role === 'patient') {
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (queryFilters.patientId) {
            if (!allowedPatientIds.includes(Number(queryFilters.patientId))) {
                throw createHttpError('Bạn không có quyền xem hồ sơ khám của bệnh nhân này', 403);
            }
            queryFilters.patientIds = [Number(queryFilters.patientId)];
        } else {
            queryFilters.patientIds = allowedPatientIds;
        }
        // Bệnh nhân chỉ được thấy hồ sơ khám đã xác nhận (confirmed)
        queryFilters.status = 'confirmed';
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
        throw createHttpError('Bạn không có quyền xem danh sách hồ sơ khám', 403);
    }

    const rows = await medicalRecordModel.listRecords(queryFilters);
    const recordIds = rows.map((r) => r.id);
    const diagnoses = await medicalRecordModel.listDiagnosesByRecordIds(recordIds);

    const diagMap = new Map();
    for (const d of diagnoses) {
        if (!diagMap.has(d.record_id)) diagMap.set(d.record_id, []);
        diagMap.get(d.record_id).push(d);
    }

    return rows.map((r) => formatRecordSummary(r, diagMap.get(r.id) || []));
};

/**
 * Tạo mới hồ sơ khám bệnh ở trạng thái nháp draft (POST /api/medical-records)
 * Tự đồng bộ trạng thái lịch hẹn sang in_progress nếu có gắn appointmentId và ghi access_logs
 */
export const createMedicalRecord = async (body, currentUser) => {
    const patientId = Number(body.patientId);
    const appointmentId =
        body.appointmentId !== undefined && body.appointmentId !== null && body.appointmentId !== ''
            ? Number(body.appointmentId)
            : null;
    const vitals = body.vitals ?? body.vitalsJson;

    const createdId = await runInTransaction(async (connection) => {
        const patient = await patientModel.findById(patientId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        let targetDoctorId;
        if (currentUser.role === 'doctor') {
            targetDoctorId = await medicalRecordModel.findDoctorIdByUserId(
                currentUser.id,
                connection
            );
            if (!targetDoctorId) {
                throw createHttpError('Tài khoản bác sĩ chưa gắn hồ sơ bác sĩ hợp lệ', 403);
            }
        } else {
            const doc = await medicalRecordModel.findActiveDoctorById(
                Number(body.doctorId),
                connection
            );
            if (!doc) {
                throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng hoạt động', 400);
            }
            targetDoctorId = Number(doc.id);
        }

        // Nếu gắn lịch hẹn: kiểm tra tính hợp lệ, tránh trùng hồ sơ và chuyển lịch hẹn sang in_progress
        if (appointmentId) {
            const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
            if (!appt) {
                throw createHttpError('Không tìm thấy lịch hẹn gắn với hồ sơ khám', 404);
            }
            if (Number(appt.patient_id) !== patientId) {
                throw createHttpError('Lịch hẹn không khớp với bệnh nhân đã chọn', 400);
            }
            if (['cancelled', 'no_show'].includes(appt.status)) {
                throw createHttpError(
                    `Không thể tạo hồ sơ khám cho lịch hẹn đã ở trạng thái '${appt.status}'`,
                    400
                );
            }
            const dupRecord = await medicalRecordModel.findByAppointmentId(
                appointmentId,
                connection
            );
            if (dupRecord) {
                throw createHttpError('Lịch hẹn này đã có hồ sơ khám bệnh trước đó', 409);
            }

            if (['pending', 'confirmed', 'checked_in'].includes(appt.status)) {
                await appointmentModel.updateStatus(appointmentId, 'in_progress', null, connection);
                await appointmentModel.createStatusLog(connection, {
                    appointmentId,
                    changedBy: currentUser.id,
                    oldStatus: appt.status,
                    newStatus: 'in_progress',
                    reason: 'Bác sĩ mở hồ sơ khám bệnh'
                });
            }
        }

        const recordId = await medicalRecordModel.createRecord(connection, {
            patientId,
            doctorId: targetDoctorId,
            appointmentId,
            chiefComplaint: toNullableTrimmed(body.chiefComplaint),
            symptoms: toNullableTrimmed(body.symptoms),
            vitalsJson: vitals !== undefined && vitals !== null ? JSON.stringify(vitals) : null,
            conclusion: toNullableTrimmed(body.conclusion),
            plan: toNullableTrimmed(body.plan),
            followUpDate: toNullableTrimmed(body.followUpDate)
        });

        // Thêm danh sách chẩn đoán ban đầu nếu bác sĩ gửi kèm ngay lúc tạo
        if (Array.isArray(body.diagnoses) && body.diagnoses.length > 0) {
            const seenCodes = new Set();
            let hasPrimary = false;
            for (const item of body.diagnoses) {
                const code = item.icd10Code.trim().toUpperCase();
                if (seenCodes.has(code)) continue;
                seenCodes.add(code);

                const icd = await medicalRecordModel.findIcd10ByCode(code, connection);
                if (!icd) {
                    throw createHttpError(`Mã bệnh ICD-10 '${code}' không tồn tại trong danh mục`, 400);
                }

                const isPrimary = Boolean(item.isPrimary) && !hasPrimary;
                if (isPrimary) hasPrimary = true;

                await medicalRecordModel.addDiagnosis(connection, {
                    recordId,
                    icd10Code: icd.code,
                    isPrimary,
                    note: toNullableTrimmed(item.note)
                });
            }
        }

        // Thêm danh sách chỉ định cận lâm sàng ban đầu nếu bác sĩ gửi kèm ngay lúc tạo (POST /api/exams)
        if (Array.isArray(body.labOrders) && body.labOrders.length > 0) {
            for (const item of body.labOrders) {
                const serviceId = Number(
                    typeof item === 'object' && item !== null ? item.serviceId : item
                );
                const service = await medicalRecordModel.findActiveServiceById(
                    serviceId,
                    connection
                );
                if (!service) {
                    throw createHttpError(
                        `Dịch vụ cận lâm sàng #${serviceId} không tồn tại hoặc đã ngừng hoạt động`,
                        400
                    );
                }
                await medicalRecordModel.createLabOrder(connection, {
                    recordId,
                    serviceId
                });
            }
        }

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId,
            recordId,
            action: 'create'
        });

        return recordId;
    });

    return getMedicalRecordById(createdId, currentUser, { skipAccessLog: true });
};

/**
 * Xem chi tiết 1 hồ sơ khám bệnh kèm chẩn đoán, cận lâm sàng, đơn thuốc, hóa đơn và lịch sử sửa (GET /api/medical-records/:id)
 */
export const getMedicalRecordById = async (
    recordId,
    currentUser,
    { skipAccessLog = false } = {}
) => {
    const record = await medicalRecordModel.findDetailById(recordId);
    if (!record) {
        throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
    }

    // Kiểm tra quyền xem theo vai trò và trạng thái bản nháp
    if (currentUser.role === 'patient') {
        if (record.status !== 'confirmed') {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(record.patient_id))) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }
    } else if (currentUser.role === 'doctor') {
        if (record.status === 'draft') {
            const myDocId = await medicalRecordModel.findDoctorIdByUserId(currentUser.id);
            if (!myDocId || Number(myDocId) !== Number(record.doctor_id)) {
                throw createHttpError('Bạn không có quyền xem bản nháp hồ sơ khám của bác sĩ khác', 403);
            }
        }
    } else if (currentUser.role !== 'admin') {
        throw createHttpError('Bạn không có quyền xem hồ sơ khám bệnh', 403);
    }

    const [diagnoses, labOrders, prescription, invoices, revisions] = await Promise.all([
        medicalRecordModel.listDiagnosesByRecordIds([recordId]),
        medicalRecordModel.listLabOrdersByRecordId(recordId),
        medicalRecordModel.findIssuedPrescriptionByRecordId(recordId),
        medicalRecordModel.listInvoicesByRecordId(recordId),
        currentUser.role !== 'patient'
            ? medicalRecordModel.listRevisionsByRecordId(recordId)
            : Promise.resolve([])
    ]);

    const prescItems = prescription
        ? await medicalRecordModel.listPrescriptionItems(prescription.id)
        : [];

    if (!skipAccessLog) {
        await accessLogModel.create(undefined, {
            userId: currentUser.id,
            patientId: record.patient_id,
            recordId: record.id,
            action: 'view'
        });
    }

    const result = {
        ...formatRecordSummary(record, diagnoses),
        labOrders: labOrders.map(formatLabOrderRow),
        prescription: prescription
            ? {
                  id: prescription.id,
                  status: prescription.status,
                  note: prescription.note,
                  createdAt: prescription.created_at,
                  items: prescItems.map((i) => ({
                      id: i.id,
                      medicineId: i.medicine_id,
                      medicineCode: i.medicine_code,
                      medicineName: i.medicine_name,
                      strength: i.strength,
                      dosageForm: i.dosage_form,
                      unitId: i.unit_id,
                      unitName: i.unit_name,
                      quantity: Number(i.quantity),
                      quantityBase: Number(i.quantity_base),
                      dosage: i.dosage,
                      days: i.days,
                      unitPrice: Number(i.unit_price)
                  }))
              }
            : null,
        invoices: invoices.map((inv) => ({
            id: inv.id,
            invoiceCode: inv.invoice_code,
            subtotal: Number(inv.subtotal),
            discount: Number(inv.discount),
            total: Number(inv.total),
            status: inv.status,
            createdAt: inv.created_at
        }))
    };

    if (currentUser.role !== 'patient') {
        result.revisions = revisions.map((rev) => ({
            id: rev.id,
            changedBy: rev.changed_by,
            changedByName: rev.changed_by_name,
            changedAt: rev.changed_at,
            before: parseJsonColumn(rev.before_json),
            after: parseJsonColumn(rev.after_json),
            reason: rev.reason
        }));
    }

    return result;
};

/**
 * Cập nhật hồ sơ khám bệnh (PATCH /api/medical-records/:id)
 * Nếu hồ sơ đã xác nhận (confirmed): bắt buộc có revisionReason/reason và tự động ghi bảng bất biến record_revisions
 */
export const updateMedicalRecord = async (recordId, body, currentUser, ipAddress = null) => {
    const revisionReason = toNullableTrimmed(body.revisionReason ?? body.reason);

    await runInTransaction(async (connection) => {
        const record = await medicalRecordModel.findByIdForUpdate(recordId, connection);
        if (!record) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }

        await assertDoctorOwnsOrAdmin(record.doctor_id, currentUser, connection);

        if (record.status === 'confirmed' && !revisionReason) {
            throw createHttpError(
                'Hồ sơ khám đã được xác nhận. Vui lòng nhập lý do chỉnh sửa (revisionReason) để lưu lịch sử kiểm toán.',
                400
            );
        }

        const updateFields = {};
        if (body.chiefComplaint !== undefined) {
            updateFields.chiefComplaint = toNullableTrimmed(body.chiefComplaint);
        }
        if (body.symptoms !== undefined) {
            updateFields.symptoms = toNullableTrimmed(body.symptoms);
        }
        if (body.vitals !== undefined || body.vitalsJson !== undefined) {
            const rawVitals = body.vitals !== undefined ? body.vitals : body.vitalsJson;
            updateFields.vitalsJson = rawVitals === null ? null : JSON.stringify(rawVitals);
        }
        if (body.conclusion !== undefined) {
            updateFields.conclusion = toNullableTrimmed(body.conclusion);
        }
        if (body.plan !== undefined) {
            updateFields.plan = toNullableTrimmed(body.plan);
        }
        if (body.followUpDate !== undefined) {
            updateFields.followUpDate = toNullableTrimmed(body.followUpDate);
        }

        // Nếu hồ sơ đã xác nhận, lưu snapshot trước/sau vào record_revisions và ghi audit_logs
        if (record.status === 'confirmed') {
            const beforeSnapshot = {
                chiefComplaint: record.chief_complaint,
                symptoms: record.symptoms,
                vitals: parseJsonColumn(record.vitals_json),
                conclusion: record.conclusion,
                plan: record.plan,
                followUpDate: record.follow_up_date
            };
            const afterSnapshot = {
                chiefComplaint:
                    updateFields.chiefComplaint !== undefined
                        ? updateFields.chiefComplaint
                        : record.chief_complaint,
                symptoms:
                    updateFields.symptoms !== undefined
                        ? updateFields.symptoms
                        : record.symptoms,
                vitals:
                    updateFields.vitalsJson !== undefined
                        ? parseJsonColumn(updateFields.vitalsJson)
                        : parseJsonColumn(record.vitals_json),
                conclusion:
                    updateFields.conclusion !== undefined
                        ? updateFields.conclusion
                        : record.conclusion,
                plan: updateFields.plan !== undefined ? updateFields.plan : record.plan,
                followUpDate:
                    updateFields.followUpDate !== undefined
                        ? updateFields.followUpDate
                        : record.follow_up_date
            };

            await medicalRecordModel.createRevision(connection, {
                recordId,
                changedBy: currentUser.id,
                beforeObj: beforeSnapshot,
                afterObj: afterSnapshot,
                reason: revisionReason
            });

            await auditLogModel.create(connection, {
                userId: currentUser.id,
                action: 'medical_record_revise',
                entityType: 'medical_record',
                entityId: recordId,
                detail: { patientId: record.patient_id, reason: revisionReason },
                ipAddress
            });
        }

        await medicalRecordModel.updateRecordById(recordId, updateFields, connection);

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: record.patient_id,
            recordId,
            action: 'update'
        });
    });

    return getMedicalRecordById(recordId, currentUser, { skipAccessLog: true });
};

/**
 * Xác nhận hoàn tất hồ sơ khám bệnh (POST /api/medical-records/:id/confirm)
 * Chuyển trạng thái draft -> confirmed, đồng bộ lịch hẹn sang completed và gửi thông báo cho bệnh nhân
 */
export const confirmMedicalRecord = async (recordId, currentUser, ipAddress = null) => {
    await runInTransaction(async (connection) => {
        const record = await medicalRecordModel.findByIdForUpdate(recordId, connection);
        if (!record) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }

        await assertDoctorOwnsOrAdmin(record.doctor_id, currentUser, connection);

        if (record.status === 'confirmed') {
            throw createHttpError('Hồ sơ khám này đã được xác nhận trước đó', 400);
        }

        const diagCount = await medicalRecordModel.countDiagnosesByRecordId(recordId, connection);
        const hasConclusion = Boolean(record.conclusion && record.conclusion.trim());
        if (!hasConclusion && diagCount === 0) {
            throw createHttpError(
                'Vui lòng nhập kết luận khám hoặc ít nhất một chẩn đoán ICD-10 trước khi xác nhận hồ sơ',
                400
            );
        }

        await medicalRecordModel.updateRecordById(recordId, { status: 'confirmed' }, connection);

        // Đồng bộ trạng thái lịch hẹn gắn với hồ sơ sang 'completed'
        if (record.appointment_id) {
            const appt = await appointmentModel.findByIdForUpdate(
                record.appointment_id,
                connection
            );
            if (appt && ['checked_in', 'in_progress'].includes(appt.status)) {
                await appointmentModel.updateStatus(appt.id, 'completed', null, connection);
                await appointmentModel.createStatusLog(connection, {
                    appointmentId: appt.id,
                    changedBy: currentUser.id,
                    oldStatus: appt.status,
                    newStatus: 'completed',
                    reason: 'Hoàn tất xác nhận hồ sơ khám bệnh'
                });
            }
        }

        // Đồng bộ phiếu hàng đợi hôm nay (theo ngày giờ Việt Nam) sang 'done' nếu đang hoạt động
        const todayVnDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
        const linkedTicket = record.appointment_id
            ? await appointmentModel.findQueueTicketByAppointmentId(record.appointment_id, connection)
            : await appointmentModel.findActiveQueueDuplicateToday(
                  record.patient_id,
                  record.doctor_id,
                  todayVnDate,
                  connection
              );
        if (linkedTicket && ['waiting', 'called', 'in_progress'].includes(linkedTicket.status)) {
            await appointmentModel.updateQueueTicketStatus(linkedTicket.id, 'done', connection);
            await appointmentModel.createQueueStatusLog(connection, {
                ticketId: linkedTicket.id,
                changedBy: currentUser.id,
                oldStatus: linkedTicket.status,
                newStatus: 'done',
                reason: 'Hoàn tất xác nhận hồ sơ khám bệnh'
            });
        }

        // Tự động phát hành các đơn thuốc bản nháp có thuốc kèm theo khi xác nhận hồ sơ khám
        const [draftPrescriptions] = await connection.execute(
            `SELECT id FROM prescriptions WHERE record_id = ? AND status = 'draft' FOR UPDATE`,
            [recordId]
        );
        for (const dp of draftPrescriptions) {
            const [[countRow]] = await connection.execute(
                `SELECT COUNT(*) AS cnt FROM prescription_items WHERE prescription_id = ?`,
                [dp.id]
            );
            const itemCount = Number(countRow?.cnt || 0);
            if (itemCount > 0) {
                await connection.execute(
                    `UPDATE prescriptions SET status = 'issued' WHERE id = ?`,
                    [dp.id]
                );
                await auditLogModel.create(connection, {
                    userId: currentUser.id,
                    action: 'prescription_issue',
                    entityType: 'prescription',
                    entityId: dp.id,
                    detail: { recordId, patientId: record.patient_id, itemCount, autoIssuedOnConfirm: true },
                    ipAddress
                });
            }
        }

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: record.patient_id,
            recordId,
            action: 'update'
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'medical_record_confirm',
            entityType: 'medical_record',
            entityId: recordId,
            detail: { patientId: record.patient_id, appointmentId: record.appointment_id },
            ipAddress
        });

        // Gửi thông báo cho tài khoản bệnh nhân (nếu có) khi kết quả khám đã sẵn sàng
        const patient = await patientModel.findById(record.patient_id, connection);
        if (patient?.user_id) {
            await notificationModel.create(connection, {
                userId: patient.user_id,
                type: 'record_confirmed',
                title: 'Kết quả khám bệnh đã sẵn sàng',
                body: 'Hồ sơ khám bệnh của bạn đã được bác sĩ xác nhận. Bạn có thể xem chi tiết trong mục Hồ sơ khám.'
            });
        }
    });

    return getMedicalRecordById(recordId, currentUser, { skipAccessLog: true });
};

/**
 * Thêm chẩn đoán ICD-10 vào hồ sơ khám (POST /api/medical-records/:id/diagnoses)
 */
export const addDiagnosisToRecord = async (recordId, body, currentUser) => {
    const icd10Code = body.icd10Code.trim().toUpperCase();
    const isPrimary = body.isPrimary === true;
    const note = toNullableTrimmed(body.note);
    const revisionReason = toNullableTrimmed(body.revisionReason ?? body.reason);

    await runInTransaction(async (connection) => {
        const record = await medicalRecordModel.findByIdForUpdate(recordId, connection);
        if (!record) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }

        await assertDoctorOwnsOrAdmin(record.doctor_id, currentUser, connection);

        if (record.status === 'confirmed' && !revisionReason) {
            throw createHttpError(
                'Hồ sơ đã xác nhận. Vui lòng nhập lý do bổ sung chẩn đoán (revisionReason)',
                400
            );
        }

        const icd = await medicalRecordModel.findIcd10ByCode(icd10Code, connection);
        if (!icd) {
            throw createHttpError(`Mã bệnh ICD-10 '${icd10Code}' không tồn tại trong danh mục`, 400);
        }

        // Nếu đặt làm chẩn đoán chính, hạ cờ is_primary của các chẩn đoán cũ trước
        if (isPrimary) {
            await medicalRecordModel.clearPrimaryDiagnosis(recordId, connection);
        }

        try {
            await medicalRecordModel.addDiagnosis(connection, {
                recordId,
                icd10Code: icd.code,
                isPrimary,
                note
            });
        } catch (err) {
            if (err?.code === 'ER_DUP_ENTRY') {
                throw createHttpError(`Mã chẩn đoán '${icd.code}' đã có trong hồ sơ này`, 409);
            }
            throw err;
        }

        // Ghi lịch sử chỉnh sửa nếu thêm chẩn đoán vào hồ sơ đã xác nhận
        if (record.status === 'confirmed') {
            await medicalRecordModel.createRevision(connection, {
                recordId,
                changedBy: currentUser.id,
                beforeObj: null,
                afterObj: { addedDiagnosis: { icd10Code: icd.code, isPrimary, note } },
                reason: revisionReason
            });
        }

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: record.patient_id,
            recordId,
            action: 'update'
        });
    });

    const diagnoses = await medicalRecordModel.listDiagnosesByRecordIds([recordId]);
    return diagnoses.map((d) => ({
        id: d.id,
        icd10Code: d.icd10_code,
        icd10Name: d.icd10_name,
        isPrimary: Boolean(d.is_primary),
        note: d.note
    }));
};

/**
 * Xóa một dòng chẩn đoán ICD-10 khỏi hồ sơ khám đang ở trạng thái bản nháp (DELETE /api/record-diagnoses/:id)
 */
export const deleteDiagnosis = async (diagnosisId, currentUser) => {
    await runInTransaction(async (connection) => {
        const diag = await medicalRecordModel.findDiagnosisById(diagnosisId, connection);
        if (!diag) {
            throw createHttpError('Không tìm thấy chẩn đoán cần xóa', 404);
        }

        await assertDoctorOwnsOrAdmin(diag.doctor_id, currentUser, connection);

        // Không cho phép xóa chẩn đoán sau khi hồ sơ khám đã xác nhận
        if (diag.record_status === 'confirmed') {
            throw createHttpError(
                'Không thể xóa chẩn đoán của hồ sơ khám đã xác nhận để bảo toàn lịch sử y khoa',
                400
            );
        }

        await medicalRecordModel.deleteDiagnosisById(diagnosisId, connection);
        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: diag.patient_id,
            recordId: diag.record_id,
            action: 'update'
        });
    });
};

/**
 * Lấy danh sách chỉ định cận lâm sàng của một hồ sơ khám (GET /api/medical-records/:id/lab-orders)
 */
export const listLabOrdersForRecord = async (recordId, currentUser) => {
    const record = await medicalRecordModel.findDetailById(recordId);
    if (!record) {
        throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
    }

    // Kiểm tra quyền xem theo vai trò và trạng thái bản nháp
    if (currentUser.role === 'patient') {
        if (record.status !== 'confirmed') {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }
        const allowedPatientIds = await resolveAllowedPatientIdsForUser(currentUser.id);
        if (!allowedPatientIds.includes(Number(record.patient_id))) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }
    } else if (!['doctor', 'receptionist', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem chỉ định cận lâm sàng', 403);
    }

    const rows = await medicalRecordModel.listLabOrdersByRecordId(recordId);
    return rows.map(formatLabOrderRow);
};

/**
 * Bác sĩ tạo chỉ định dịch vụ cận lâm sàng cho hồ sơ khám (POST /api/medical-records/:id/lab-orders)
 */
export const createLabOrder = async (recordId, body, currentUser) => {
    const serviceId = Number(body.serviceId);

    const labOrderId = await runInTransaction(async (connection) => {
        const record = await medicalRecordModel.findByIdForUpdate(recordId, connection);
        if (!record) {
            throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
        }

        await assertDoctorOwnsOrAdmin(record.doctor_id, currentUser, connection);

        const service = await medicalRecordModel.findActiveServiceById(serviceId, connection);
        if (!service) {
            throw createHttpError('Dịch vụ chỉ định không tồn tại hoặc đã ngừng hoạt động', 400);
        }

        const createdId = await medicalRecordModel.createLabOrder(connection, {
            recordId,
            serviceId
        });

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: record.patient_id,
            recordId,
            action: 'update'
        });

        return createdId;
    });

    const created = await medicalRecordModel.findLabOrderById(labOrderId);
    return formatLabOrderRow(created);
};

/**
 * Cập nhật kết quả hoặc hủy chỉ định cận lâm sàng (PATCH /api/lab-orders/:id/result)
 */
export const updateLabOrderResult = async (labOrderId, body, currentUser) => {
    const nextStatus = body.status || 'done';
    const resultText = toNullableTrimmed(body.resultText);
    const resultFile = toNullableTrimmed(body.resultFile);

    await runInTransaction(async (connection) => {
        const existing = await medicalRecordModel.findLabOrderById(labOrderId, connection);
        if (!existing) {
            throw createHttpError('Không tìm thấy chỉ định cận lâm sàng', 404);
        }

        if (existing.status === 'cancelled') {
            throw createHttpError('Chỉ định cận lâm sàng này đã bị hủy trước đó', 400);
        }

        await medicalRecordModel.updateLabOrderResult(
            labOrderId,
            { status: nextStatus, resultText, resultFile },
            connection
        );

        await accessLogModel.create(connection, {
            userId: currentUser.id,
            patientId: existing.patient_id,
            recordId: existing.record_id,
            action: 'update'
        });
    });

    const updated = await medicalRecordModel.findLabOrderById(labOrderId);
    return formatLabOrderRow(updated);
};
