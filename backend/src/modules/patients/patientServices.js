import { randomBytes, randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import pool from '../../config/database.js';
import * as patientModel from './patientModel.js';
import * as userModel from '../users/userModel.js';
import * as roleModel from '../users/roleModel.js';
import { checkPasswordStrength } from '../../shared/passwordStrength.js';
import * as activeIngredientModel from '../pharmacy/activeIngredientModel.js';
import * as appointmentModel from '../appointments/appointmentModel.js';
import * as medicalRecordModel from '../medical-records/medicalRecordModel.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as accessLogModel from '../logs/accessLogModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';
import * as clinicSettingServices from '../clinic-settings/clinicSettingServices.js';
import { normalizeAppointmentDateTime } from './patientValidators.js';

/**
 * Tạo đối tượng lỗi HTTP kèm statusCode để errorMiddleware xử lý đồng nhất.
 */
const createHttpError = (message, statusCode) =>
    Object.assign(new Error(message), { statusCode });

/**
 * Sinh mã bệnh nhân duy nhất dạng BN + timestamp base36 + hex ngẫu nhiên.
 */
const genPatientCode = () =>
    `BN${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;

/**
 * Sinh mã lịch hẹn duy nhất dạng APT-XXXXNNNN.
 */
const genAppointmentCode = () =>
    `APT-${Date.now().toString(36).slice(-4).toUpperCase()}${randomInt(1000, 10000)}`;

/**
 * Chuẩn hóa chuỗi đầu vào: cắt khoảng trắng thừa, trả null nếu rỗng (tùy chọn lowercase).
 */
const toNullableTrimmed = (value, lowercase = false) => {
    if (value === null || value === undefined || value === '') return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return lowercase ? trimmed.toLowerCase() : trimmed;
};

/**
 * Helper dùng chung cho cả Bệnh nhân (/me) và Nhân viên (/:id): ghép hồ sơ + dị ứng + bệnh nền
 */
const buildFullPatientProfile = async (patient, viewerUserId = null) => {
    const [allergies, conditions] = await Promise.all([
        patientModel.listAllergiesByPatientId(patient.id),
        patientModel.listConditionsByPatientId(patient.id)
    ]);

    const isSelfOwned = (createdBy) =>
        viewerUserId !== null && createdBy !== null && createdBy !== undefined && Number(createdBy) === Number(viewerUserId);

    return {
        id: patient.id,
        patientCode: patient.patient_code,
        userId: patient.user_id,
        username: patient.username || null,
        email: patient.email || null,
        fullName: patient.full_name,
        dateOfBirth: patient.date_of_birth,
        gender: patient.gender,
        phone: patient.phone,
        address: patient.address,
        emergencyContactName: patient.emergency_contact_name,
        emergencyContactPhone: patient.emergency_contact_phone,
        note: patient.note,
        createdAt: patient.created_at,
        updatedAt: patient.updated_at,
        allergies: allergies.map((a) => ({
            id: a.id,
            allergen: a.allergen,
            activeIngredientId: a.active_ingredient_id,
            reaction: a.reaction,
            severity: a.severity,
            createdBy: a.created_by ?? null,
            canEdit: viewerUserId === null ? true : isSelfOwned(a.created_by),
            isClinicRecorded: viewerUserId === null ? false : !isSelfOwned(a.created_by),
            createdAt: a.created_at
        })),
        conditions: conditions.map((c) => ({
            id: c.id,
            conditionName: c.condition_name,
            note: c.note,
            createdBy: c.created_by ?? null,
            canEdit: viewerUserId === null ? true : isSelfOwned(c.created_by),
            isClinicRecorded: viewerUserId === null ? false : !isSelfOwned(c.created_by),
            createdAt: c.created_at
        }))
    };
};

/**
 * Lấy hồ sơ bệnh nhân của tài khoản đang đăng nhập kèm dị ứng và bệnh nền
 */
export const getMyProfile = async (userId) => {
    const patient = await patientModel.findByUserId(userId);

    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }

    return buildFullPatientProfile(patient, userId);
};

/**
 * Cập nhật thông tin hồ sơ cá nhân của bệnh nhân (đồng bộ cả bảng patients và users trong transaction)
 */
export const updateMyProfile = async (userId, data) => {
    const normalized = {};

    if (data.fullName !== undefined) normalized.fullName = data.fullName.trim();
    if (data.dateOfBirth !== undefined) normalized.dateOfBirth = data.dateOfBirth;
    if (data.gender !== undefined) normalized.gender = data.gender;
    if (data.phone !== undefined) normalized.phone = toNullableTrimmed(data.phone);
    if (data.email !== undefined) normalized.email = toNullableTrimmed(data.email, true);
    if (data.address !== undefined) normalized.address = toNullableTrimmed(data.address);
    if (data.emergencyContactName !== undefined) {
        normalized.emergencyContactName = toNullableTrimmed(data.emergencyContactName);
    }
    if (data.emergencyContactPhone !== undefined) {
        normalized.emergencyContactPhone = toNullableTrimmed(data.emergencyContactPhone);
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const patient = await patientModel.findByUserId(userId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
        }

        await patientModel.updateById(connection, patient.id, normalized);
        await userModel.updateProfileFields(connection, userId, normalized);

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Email đã được sử dụng cho tài khoản khác', 409);
        }
        throw error;
    } finally {
        connection.release();
    }

    return getMyProfile(userId);
};

/**
 * Hàm lõi: thêm dị ứng cho hồ sơ patientId (tự động đối chiếu hoạt chất nếu trùng tên)
 */
export const addAllergyForPatient = async (patientId, actorUserId, data) => {
    const allergen = data.allergen.trim();

    const duplicated = await patientModel.findActiveAllergyByName(patientId, allergen);
    if (duplicated) {
        throw createHttpError('Dị ứng này đã được khai báo trước đó', 409);
    }

    let activeIngredientId = null;
    if (data.activeIngredientId !== undefined && data.activeIngredientId !== null) {
        const ingredient = await activeIngredientModel.findById(Number(data.activeIngredientId));
        if (!ingredient) {
            throw createHttpError('Hoạt chất không tồn tại', 400);
        }
        activeIngredientId = ingredient.id;
    } else {
        const matched = await activeIngredientModel.findByName(allergen);
        activeIngredientId = matched ? matched.id : null;
    }

    const allergyId = await patientModel.createAllergy(pool, {
        patientId,
        allergen,
        activeIngredientId,
        reaction: toNullableTrimmed(data.reaction ?? null),
        severity: data.severity || null,
        createdBy: actorUserId
    });

    const allergy = await patientModel.findAllergyById(allergyId);
    return {
        id: allergy.id,
        allergen: allergy.allergen,
        activeIngredientId: allergy.active_ingredient_id,
        reaction: allergy.reaction,
        severity: allergy.severity,
        createdAt: allergy.created_at
    };
};

/**
 * Hàm lõi: xóa mềm dị ứng thuộc hồ sơ patientId
 */
export const removeAllergyForPatient = async (patientId, allergyId) => {
    const deleted = await patientModel.softDeleteAllergy(patientId, allergyId);
    if (!deleted) {
        throw createHttpError('Không tìm thấy thông tin dị ứng cần xóa', 404);
    }
};

/**
 * Hàm lõi: cập nhật nội dung dị ứng thuộc hồ sơ patientId
 */
export const editAllergyForPatient = async (patientId, allergyId, data) => {
    const existing = await patientModel.findAllergyById(allergyId);
    if (!existing || Number(existing.patient_id) !== Number(patientId)) {
        throw createHttpError('Không tìm thấy thông tin dị ứng cần cập nhật', 404);
    }

    const updates = {};

    if (data.allergen !== undefined) {
        const allergen = data.allergen.trim();
        const duplicated = await patientModel.findActiveAllergyByName(patientId, allergen);
        if (duplicated && Number(duplicated.id) !== Number(allergyId)) {
            throw createHttpError('Dị ứng này đã được khai báo trước đó', 409);
        }
        updates.allergen = allergen;

        if (data.activeIngredientId === undefined) {
            const matched = await activeIngredientModel.findByName(allergen);
            updates.activeIngredientId = matched ? matched.id : null;
        }
    }

    if (data.activeIngredientId !== undefined) {
        if (data.activeIngredientId === null) {
            updates.activeIngredientId = null;
        } else {
            const ingredient = await activeIngredientModel.findById(Number(data.activeIngredientId));
            if (!ingredient) {
                throw createHttpError('Hoạt chất không tồn tại', 400);
            }
            updates.activeIngredientId = ingredient.id;
        }
    }

    if (data.reaction !== undefined) {
        updates.reaction = toNullableTrimmed(data.reaction);
    }

    if (data.severity !== undefined) {
        updates.severity = data.severity || null;
    }

    await patientModel.updateAllergy(patientId, allergyId, updates);

    const updated = await patientModel.findAllergyById(allergyId);
    return {
        id: updated.id,
        allergen: updated.allergen,
        activeIngredientId: updated.active_ingredient_id,
        reaction: updated.reaction,
        severity: updated.severity,
        createdAt: updated.created_at
    };
};

/**
 * Hàm lõi: thêm bệnh nền / tiền sử bệnh cho hồ sơ patientId
 */
export const addConditionForPatient = async (patientId, actorUserId, data) => {
    const conditionName = data.conditionName.trim();

    const duplicated = await patientModel.findActiveConditionByName(patientId, conditionName);
    if (duplicated) {
        throw createHttpError('Bệnh nền này đã được khai báo trước đó', 409);
    }

    const conditionId = await patientModel.createCondition(pool, {
        patientId,
        conditionName,
        note: toNullableTrimmed(data.note ?? null),
        createdBy: actorUserId
    });

    const condition = await patientModel.findConditionById(conditionId);
    return {
        id: condition.id,
        conditionName: condition.condition_name,
        note: condition.note,
        createdAt: condition.created_at
    };
};

/**
 * Hàm lõi: xóa mềm bệnh nền thuộc hồ sơ patientId
 */
export const removeConditionForPatient = async (patientId, conditionId) => {
    const deleted = await patientModel.softDeleteCondition(patientId, conditionId);
    if (!deleted) {
        throw createHttpError('Không tìm thấy thông tin bệnh nền cần xóa', 404);
    }
};

/**
 * Tìm hồ sơ bệnh nhân theo userId đang đăng nhập (ném 404 nếu không tồn tại)
 */
const requireMyPatient = async (userId) => {
    const patient = await patientModel.findByUserId(userId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }
    return patient;
};

/**
 * Tìm hồ sơ bệnh nhân theo patientId (ném 404 nếu không tồn tại)
 */
const requirePatientById = async (patientId) => {
    const patient = await patientModel.findById(patientId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
    }
    return patient;
};

/**
 * Bệnh nhân tự khai báo thêm dị ứng trên cổng cá nhân (/me/allergies)
 */
export const createMyAllergy = async (userId, data) => {
    const patient = await requireMyPatient(userId);
    return addAllergyForPatient(patient.id, userId, data);
};

/**
 * Bệnh nhân xóa mềm dị ứng trên cổng cá nhân (/me/allergies/:id)
 * Chỉ cho phép xóa mục có created_by là chính bệnh nhân; mục do phòng khám nhập hoặc NULL trả 403
 */
export const deleteMyAllergy = async (userId, allergyId) => {
    const patient = await requireMyPatient(userId);
    const existing = await patientModel.findAllergyById(allergyId);
    if (!existing || Number(existing.patient_id) !== Number(patient.id)) {
        throw createHttpError('Không tìm thấy thông tin dị ứng cần xóa', 404);
    }
    if (existing.created_by === null || existing.created_by === undefined || Number(existing.created_by) !== Number(userId)) {
        throw createHttpError('Bạn không có quyền xóa thông tin dị ứng do phòng khám ghi nhận', 403);
    }
    return removeAllergyForPatient(patient.id, allergyId);
};

/**
 * Bệnh nhân sửa thông tin dị ứng trên cổng cá nhân (/me/allergies/:id)
 * Chỉ cho phép sửa mục có created_by là chính bệnh nhân; mục do phòng khám nhập hoặc NULL trả 403
 */
export const updateMyAllergy = async (userId, allergyId, data) => {
    const patient = await requireMyPatient(userId);
    const existing = await patientModel.findAllergyById(allergyId);
    if (!existing || Number(existing.patient_id) !== Number(patient.id)) {
        throw createHttpError('Không tìm thấy thông tin dị ứng cần cập nhật', 404);
    }
    if (existing.created_by === null || existing.created_by === undefined || Number(existing.created_by) !== Number(userId)) {
        throw createHttpError('Bạn không có quyền chỉnh sửa thông tin dị ứng do phòng khám ghi nhận', 403);
    }
    return editAllergyForPatient(patient.id, allergyId, data);
};

/**
 * Bệnh nhân tự khai báo thêm bệnh nền trên cổng cá nhân (/me/conditions)
 */
export const createMyCondition = async (userId, data) => {
    const patient = await requireMyPatient(userId);
    return addConditionForPatient(patient.id, userId, data);
};

/**
 * Bệnh nhân xóa mềm bệnh nền trên cổng cá nhân (/me/conditions/:id)
 * Chỉ cho phép xóa mục có created_by là chính bệnh nhân; mục do phòng khám nhập hoặc NULL trả 403
 */
export const deleteMyCondition = async (userId, conditionId) => {
    const patient = await requireMyPatient(userId);
    const existing = await patientModel.findConditionById(conditionId);
    if (!existing || Number(existing.patient_id) !== Number(patient.id)) {
        throw createHttpError('Không tìm thấy thông tin bệnh nền cần xóa', 404);
    }
    if (existing.created_by === null || existing.created_by === undefined || Number(existing.created_by) !== Number(userId)) {
        throw createHttpError('Bạn không có quyền xóa thông tin bệnh nền do phòng khám ghi nhận', 403);
    }
    return removeConditionForPatient(patient.id, conditionId);
};

/**
 * Bệnh nhân xem danh sách hồ sơ người thân gắn với tài khoản của mình
 */
export const getMyRelations = async (userId) => {
    const rows = await patientModel.listRelationsByAccountUserId(userId);
    return rows.map((row) => ({
        id: row.id,
        relationship: row.relationship,
        createdAt: row.created_at,
        patient: {
            id: row.patient_id,
            patientCode: row.patient_code,
            fullName: row.full_name,
            dateOfBirth: row.date_of_birth,
            gender: row.gender,
            phone: row.phone,
            address: row.address
        }
    }));
};

/**
 * Bệnh nhân tạo hồ sơ người thân (user_id = NULL) và gắn vào patient_relations trong 1 transaction
 */
export const createMyRelation = async (userId, data) => {
    const relationship = data.relationship.trim();
    const fullName = data.fullName.trim();
    const dateOfBirth = data.dateOfBirth;
    const gender = data.gender;
    const phone = toNullableTrimmed(data.phone ?? null);
    const address = toNullableTrimmed(data.address ?? null);

    const connection = await pool.getConnection();
    let relationId;

    try {
        await connection.beginTransaction();

        const myPatient = await patientModel.findByUserId(userId, connection);
        if (
            myPatient &&
            myPatient.full_name.toLowerCase() === fullName.toLowerCase() &&
            myPatient.date_of_birth === dateOfBirth
        ) {
            throw createHttpError('Không thể thêm chính bản thân vào danh sách người thân', 400);
        }

        const duplicated = await patientModel.findLinkedRelativeByNameAndDob(
            userId,
            fullName,
            dateOfBirth,
            connection
        );
        if (duplicated) {
            throw createHttpError('Người thân này đã có trong danh sách của bạn', 409);
        }

        const relativePatientId = await patientModel.create(connection, {
            patientCode: genPatientCode(),
            userId: null,
            fullName,
            dateOfBirth,
            gender,
            phone,
            address,
            createdBy: userId
        });

        relationId = await patientModel.createRelation(connection, {
            accountUserId: userId,
            patientId: relativePatientId,
            relationship
        });

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const row = await patientModel.findRelationById(relationId);
    return {
        id: row.id,
        relationship: row.relationship,
        createdAt: row.created_at,
        patient: {
            id: row.patient_id,
            patientCode: row.patient_code,
            fullName: row.full_name,
            dateOfBirth: row.date_of_birth,
            gender: row.gender,
            phone: row.phone,
            address: row.address
        }
    };
};

/**
 * Bệnh nhân gỡ liên kết người thân khỏi tài khoản của mình
 */
export const deleteMyRelation = async (userId, relationId) => {
    const deleted = await patientModel.deleteRelationByIdAndUser(relationId, userId);
    if (!deleted) {
        throw createHttpError('Không tìm thấy liên kết người thân cần xóa', 404);
    }
};

/**
 * Lấy danh sách patient_id mà tài khoản bệnh nhân được phép quản lý (bản thân + người thân)
 */
export const getAccessiblePatientIds = async (userId, executor = pool) => {
    const [myPatient, relations] = await Promise.all([
        patientModel.findByUserId(userId, executor),
        patientModel.listRelationsByAccountUserId(userId, executor)
    ]);

    if (!myPatient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }

    const ids = new Set([Number(myPatient.id)]);
    for (const rel of relations) {
        ids.add(Number(rel.patient_id));
    }

    return {
        myPatient,
        allowedPatientIds: Array.from(ids)
    };
};

/**
 * Bệnh nhân xem danh sách lịch hẹn của mình (và người thân nếu không truyền lọc patientId)
 */
export const getMyAppointments = async (userId, { status = null, patientId = null } = {}) => {
    const { allowedPatientIds } = await getAccessiblePatientIds(userId);

    let targetIds = allowedPatientIds;
    if (patientId !== null) {
        if (!allowedPatientIds.includes(Number(patientId))) {
            throw createHttpError('Bạn không có quyền xem lịch hẹn của hồ sơ bệnh nhân này', 403);
        }
        targetIds = [Number(patientId)];
    }

    const rows = await appointmentModel.listByPatientIds(targetIds, { status });

    return rows.map(formatPatientAppointment);
};

/**
 * Chuẩn hóa bản ghi lịch hẹn bệnh nhân từ DB sang định dạng camelCase cho API.
 */
const formatPatientAppointment = (row) => ({
    id: row.id,
    appointmentCode: row.appointment_code,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    specialtyId: row.specialty_id,
    specialtyName: row.specialty_name,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    source: row.source,
    reason: row.reason,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

/**
 * Bệnh nhân hủy lịch hẹn của bản thân hoặc người thân:
 * kiểm tra trạng thái, chính sách cancel_before_hours và ghi appointment_status_logs trong transaction
 */
export const cancelMyAppointment = async (userId, appointmentId, data) => {
    const cancelReason = String(data.reason ?? data.cancelReason).trim();
    const [{ allowedPatientIds }, clinicSettings] = await Promise.all([
        getAccessiblePatientIds(userId),
        clinicSettingServices.getClinicSettings()
    ]);

    const minCancelHours = Number(clinicSettings.minCancelHours ?? 2);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
        if (!appt || !allowedPatientIds.includes(Number(appt.patient_id))) {
            throw createHttpError('Không tìm thấy lịch hẹn', 404);
        }

        if (appt.status === 'cancelled') {
            throw createHttpError('Lịch hẹn này đã được hủy trước đó', 400);
        }

        if (!['pending', 'confirmed'].includes(appt.status)) {
            throw createHttpError('Không thể hủy lịch hẹn ở trạng thái hiện tại', 400);
        }

        const minutesUntilStart = Number(appt.minutes_until_start);
        if (minutesUntilStart <= 0) {
            throw createHttpError('Không thể hủy lịch hẹn đã qua giờ khám', 400);
        }

        if (minutesUntilStart < minCancelHours * 60) {
            throw createHttpError(
                `Chỉ được hủy lịch trước giờ hẹn tối thiểu ${minCancelHours} giờ. Vui lòng liên hệ hotline phòng khám để được hỗ trợ.`,
                400
            );
        }

        await appointmentModel.markCancelled(appointmentId, cancelReason, connection);
        await appointmentModel.createStatusLog(connection, {
            appointmentId,
            changedBy: userId,
            oldStatus: appt.status,
            newStatus: 'cancelled',
            reason: cancelReason
        });

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const updated = await appointmentModel.findDetailById(appointmentId);
    return formatPatientAppointment(updated);
};

/**
 * Bệnh nhân đổi ngày/giờ khám hoặc đổi bác sĩ cho lịch hẹn của bản thân / người thân
 */
export const rescheduleMyAppointment = async (userId, appointmentId, data) => {
    const [{ allowedPatientIds }, clinicSettings] = await Promise.all([
        getAccessiblePatientIds(userId),
        clinicSettingServices.getClinicSettings()
    ]);

    const minCancelHours = Number(clinicSettings.minCancelHours ?? 2);
    const fallbackSlotMinutes = Number(clinicSettings.defaultSlotMinutes ?? 20);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const appt = await appointmentModel.findByIdForUpdate(appointmentId, connection);
        if (!appt || !allowedPatientIds.includes(Number(appt.patient_id))) {
            throw createHttpError('Không tìm thấy lịch hẹn', 404);
        }

        if (!['pending', 'confirmed'].includes(appt.status)) {
            throw createHttpError('Không thể đổi lịch hẹn ở trạng thái hiện tại', 400);
        }

        const minutesUntilStart = Number(appt.minutes_until_start);
        if (minutesUntilStart <= 0) {
            throw createHttpError('Không thể đổi lịch hẹn đã qua giờ khám', 400);
        }

        if (minutesUntilStart < minCancelHours * 60) {
            throw createHttpError(
                `Chỉ được đổi lịch trước giờ hẹn tối thiểu ${minCancelHours} giờ. Vui lòng liên hệ hotline phòng khám để được hỗ trợ.`,
                400
            );
        }

        const nextDoctorId =
            data.doctorId !== undefined ? Number(data.doctorId) : Number(appt.doctor_id);
        const nextStartTime =
            data.startTime !== undefined
                ? normalizeAppointmentDateTime(data.startTime)
                : appt.start_time;
        const nextReason =
            data.reason !== undefined ? toNullableTrimmed(data.reason) : undefined;

        const slotChanged =
            nextDoctorId !== Number(appt.doctor_id) || nextStartTime !== appt.start_time;

        let nextEndTime = appt.end_time;
        let nextStatus = appt.status;

        if (slotChanged) {
            // Khóa dòng bác sĩ trước khi kiểm tra giao giờ để tránh gap-lock deadlock
            const doctor = await appointmentModel.lockDoctorForBooking(nextDoctorId, connection);
            if (!doctor) {
                throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng nhận lịch', 400);
            }

            const slotMinutes = Number(doctor.default_slot_minutes) || fallbackSlotMinutes;
            const win = await appointmentModel.computeSlotWindow(
                nextStartTime,
                slotMinutes,
                connection
            );

            if (Number(win.minutes_from_now) <= 0) {
                throw createHttpError('Thời gian hẹn mới phải lớn hơn thời điểm hiện tại', 400);
            }

            nextEndTime = win.end_time;

            const hasException = await appointmentModel.hasDoctorExceptionConflict(
                nextDoctorId,
                win.appt_date,
                win.start_clock,
                win.end_clock,
                connection
            );
            if (hasException) {
                throw createHttpError('Bác sĩ nghỉ làm việc vào khung giờ đã chọn', 409);
            }

            const inSchedule = await appointmentModel.isWithinDoctorSchedule(
                nextDoctorId,
                win.iso_weekday,
                win.start_clock,
                win.end_clock,
                connection,
                clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6]
            );
            if (!inSchedule) {
                throw createHttpError('Khung giờ đã chọn nằm ngoài ca làm việc của bác sĩ', 409);
            }

            const doctorOverlap = await appointmentModel.hasDoctorTimeOverlap(
                nextDoctorId,
                nextStartTime,
                nextEndTime,
                appointmentId,
                connection
            );
            if (doctorOverlap) {
                throw createHttpError('Bác sĩ đã có lịch hẹn vào khung giờ này', 409);
            }

            const patientOverlap = await appointmentModel.hasPatientTimeOverlap(
                appt.patient_id,
                nextStartTime,
                nextEndTime,
                appointmentId,
                connection
            );
            if (patientOverlap) {
                throw createHttpError('Hồ sơ bệnh nhân này đã có lịch hẹn khác trùng khung giờ', 409);
            }

            // Đổi giờ/bác sĩ thì chuyển lại về pending để lễ tân xác nhận lại nếu trước đó đã confirmed
            nextStatus = 'pending';
        }

        await appointmentModel.updateReschedule(
            appointmentId,
            {
                doctorId: nextDoctorId,
                startTime: nextStartTime,
                endTime: nextEndTime,
                status: nextStatus,
                reason: nextReason
            },
            connection
        );

        if (slotChanged) {
            await appointmentModel.createStatusLog(connection, {
                appointmentId,
                changedBy: userId,
                oldStatus: appt.status,
                newStatus: nextStatus,
                oldStartTime: appt.start_time,
                newStartTime: nextStartTime,
                oldDoctorId: Number(appt.doctor_id),
                newDoctorId: nextDoctorId,
                reason: toNullableTrimmed(data.rescheduleReason ?? null) || 'Bệnh nhân đổi lịch hẹn'
            });
        }

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Bác sĩ đã có lịch hẹn vào khung giờ này', 409);
        }
        throw error;
    } finally {
        connection.release();
    }

    const updated = await appointmentModel.findDetailById(appointmentId);
    return formatPatientAppointment(updated);
};

/**
 * Parse an toàn cột JSON (hỗ trợ trường hợp driver trả về chuỗi JSON hoặc object).
 */
const parseJsonField = (raw) => {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

/**
 * Bệnh nhân xem danh sách lịch sử các lần khám đã xác nhận (của bản thân và người thân)
 */
export const getMyMedicalRecords = async (userId, { patientId = null, q = null } = {}) => {
    const { allowedPatientIds } = await getAccessiblePatientIds(userId);

    let targetIds = allowedPatientIds;
    if (patientId !== null) {
        if (!allowedPatientIds.includes(Number(patientId))) {
            throw createHttpError('Bạn không có quyền xem bệnh án của hồ sơ bệnh nhân này', 403);
        }
        targetIds = [Number(patientId)];
    }

    const records = await medicalRecordModel.listConfirmedByPatientIds(targetIds, { q });
    const recordIds = records.map((r) => r.id);
    const diagnoses = await medicalRecordModel.listDiagnosesByRecordIds(recordIds);

    const diagMap = new Map();
    for (const d of diagnoses) {
        if (!diagMap.has(d.record_id)) {
            diagMap.set(d.record_id, []);
        }
        diagMap.get(d.record_id).push({
            id: d.id,
            icd10Code: d.icd10_code,
            icd10Name: d.icd10_name,
            isPrimary: Boolean(d.is_primary),
            note: d.note
        });
    }

    return records.map((rec) => ({
        id: rec.id,
        patientId: rec.patient_id,
        patientCode: rec.patient_code,
        patientName: rec.patient_name,
        doctorId: rec.doctor_id,
        doctorName: rec.doctor_name,
        specialtyId: rec.specialty_id,
        specialtyName: rec.specialty_name,
        appointmentId: rec.appointment_id,
        visitDate: rec.visit_date,
        chiefComplaint: rec.chief_complaint,
        symptoms: rec.symptoms,
        vitals: parseJsonField(rec.vitals_json),
        conclusion: rec.conclusion,
        plan: rec.plan,
        followUpDate: rec.follow_up_date,
        status: rec.status,
        hasPrescription: Boolean(rec.prescription_id),
        prescriptionStatus: rec.prescription_status || null,
        diagnoses: diagMap.get(rec.id) || []
    }));
};

/**
 * Bệnh nhân xem chi tiết 1 lần khám đã xác nhận (kèm chẩn đoán, cận lâm sàng, đơn thuốc, hóa đơn) và ghi access_logs
 */
export const getMyMedicalRecordDetail = async (userId, recordId) => {
    const { allowedPatientIds } = await getAccessiblePatientIds(userId);
    const rec = await medicalRecordModel.findConfirmedById(recordId);

    if (!rec || !allowedPatientIds.includes(Number(rec.patient_id))) {
        throw createHttpError('Không tìm thấy hồ sơ khám bệnh', 404);
    }

    const [diagnoses, labOrders, prescriptionRow, invoiceRows] = await Promise.all([
        medicalRecordModel.listDiagnosesByRecordIds([rec.id]),
        medicalRecordModel.listLabOrdersByRecordId(rec.id),
        medicalRecordModel.findIssuedPrescriptionByRecordId(rec.id),
        medicalRecordModel.listInvoicesByRecordId(rec.id),
        accessLogModel.create(pool, {
            userId,
            patientId: rec.patient_id,
            recordId: rec.id,
            action: 'view'
        })
    ]);

    let prescription = null;
    if (prescriptionRow) {
        const items = await medicalRecordModel.listPrescriptionItems(prescriptionRow.id);
        prescription = {
            id: prescriptionRow.id,
            status: prescriptionRow.status,
            note: prescriptionRow.note,
            createdAt: prescriptionRow.created_at,
            items: items.map((it) => ({
                id: it.id,
                medicineId: it.medicine_id,
                medicineCode: it.medicine_code,
                medicineName: it.medicine_name,
                strength: it.strength,
                dosageForm: it.dosage_form,
                unitId: it.unit_id,
                unitName: it.unit_name,
                quantity: it.quantity,
                quantityBase: it.quantity_base,
                dosage: it.dosage,
                days: it.days,
                unitPrice: Number(it.unit_price)
            }))
        };
    }

    const invoiceIds = invoiceRows.map((inv) => inv.id);
    const invoiceItems = await medicalRecordModel.listInvoiceItemsByInvoiceIds(invoiceIds);
    const itemsByInv = new Map();
    for (const item of invoiceItems) {
        if (!itemsByInv.has(item.invoice_id)) {
            itemsByInv.set(item.invoice_id, []);
        }
        itemsByInv.get(item.invoice_id).push({
            id: item.id,
            itemType: item.item_type,
            serviceId: item.service_id,
            medicineId: item.medicine_id,
            description: item.description,
            quantity: item.quantity,
            unitPrice: Number(item.unit_price),
            lineTotal: Number(item.line_total)
        });
    }

    return {
        id: rec.id,
        patientId: rec.patient_id,
        patientCode: rec.patient_code,
        patientName: rec.patient_name,
        patientDob: rec.patient_dob,
        patientGender: rec.patient_gender,
        doctorId: rec.doctor_id,
        doctorName: rec.doctor_name,
        specialtyId: rec.specialty_id,
        specialtyName: rec.specialty_name,
        appointmentId: rec.appointment_id,
        visitDate: rec.visit_date,
        chiefComplaint: rec.chief_complaint,
        symptoms: rec.symptoms,
        vitals: parseJsonField(rec.vitals_json),
        conclusion: rec.conclusion,
        plan: rec.plan,
        followUpDate: rec.follow_up_date,
        status: rec.status,
        diagnoses: diagnoses.map((d) => ({
            id: d.id,
            icd10Code: d.icd10_code,
            icd10Name: d.icd10_name,
            isPrimary: Boolean(d.is_primary),
            note: d.note
        })),
        labOrders: labOrders.map((lo) => ({
            id: lo.id,
            serviceId: lo.service_id,
            serviceCode: lo.service_code,
            serviceName: lo.service_name,
            category: lo.category,
            status: lo.status,
            resultText: lo.result_text,
            resultFile: lo.result_file,
            orderedAt: lo.ordered_at,
            resultedAt: lo.resulted_at
        })),
        prescription,
        invoices: invoiceRows.map((inv) => ({
            id: inv.id,
            invoiceCode: inv.invoice_code,
            subtotal: Number(inv.subtotal),
            discount: Number(inv.discount),
            total: Number(inv.total),
            status: inv.status,
            createdAt: inv.created_at,
            items: itemsByInv.get(inv.id) || []
        }))
    };
};

/**
 * Dashboard tổng quan cổng bệnh nhân:
 * gom thông tin hồ sơ, số liệu thống kê, lịch hẹn gần nhất, số thứ tự chờ khám hôm nay và 3 lần khám gần nhất
 */
export const getMyOverview = async (userId) => {
    const { myPatient, allowedPatientIds } = await getAccessiblePatientIds(userId);

    const [
        allergies,
        conditions,
        upcomingRows,
        activeQueueRow,
        allConfirmedRecords,
        unreadNotificationsCount
    ] = await Promise.all([
        patientModel.listAllergiesByPatientId(myPatient.id),
        patientModel.listConditionsByPatientId(myPatient.id),
        appointmentModel.listUpcomingByPatientIds(allowedPatientIds),
        appointmentModel.findActiveQueueTicketTodayByPatientIds(allowedPatientIds),
        medicalRecordModel.listConfirmedByPatientIds(allowedPatientIds),
        notificationModel.countUnreadByUserId(userId)
    ]);

    const recentSlice = allConfirmedRecords.slice(0, 3);
    const recentDiagnoses = await medicalRecordModel.listDiagnosesByRecordIds(
        recentSlice.map((r) => r.id)
    );
    const diagMap = new Map();
    for (const d of recentDiagnoses) {
        if (!diagMap.has(d.record_id)) {
            diagMap.set(d.record_id, []);
        }
        diagMap.get(d.record_id).push({
            id: d.id,
            icd10Code: d.icd10_code,
            icd10Name: d.icd10_name,
            isPrimary: Boolean(d.is_primary),
            note: d.note
        });
    }

    return {
        profile: {
            id: myPatient.id,
            patientCode: myPatient.patient_code,
            fullName: myPatient.full_name,
            dateOfBirth: myPatient.date_of_birth,
            gender: myPatient.gender,
            phone: myPatient.phone,
            email: myPatient.email,
            allergyCount: allergies.length,
            conditionCount: conditions.length,
            relativeCount: Math.max(allowedPatientIds.length - 1, 0)
        },
        stats: {
            upcomingAppointmentsCount: upcomingRows.length,
            completedVisitsCount: allConfirmedRecords.length,
            unreadNotificationsCount
        },
        nextAppointment: upcomingRows.length > 0 ? formatPatientAppointment(upcomingRows[0]) : null,
        activeQueueTicket: activeQueueRow
            ? {
                  id: activeQueueRow.id,
                  patientId: activeQueueRow.patient_id,
                  patientName: activeQueueRow.patient_name,
                  doctorId: activeQueueRow.doctor_id,
                  doctorName: activeQueueRow.doctor_name,
                  specialtyName: activeQueueRow.specialty_name,
                  queueDate: activeQueueRow.queue_date,
                  ticketNumber: activeQueueRow.ticket_number,
                  status: activeQueueRow.status,
                  priority: activeQueueRow.priority,
                  peopleAhead:
                      activeQueueRow.status === 'waiting'
                          ? Number(activeQueueRow.people_ahead || 0)
                          : 0,
                  checkedInAt: activeQueueRow.checked_in_at
              }
            : null,
        recentRecords: recentSlice.map((rec) => ({
            id: rec.id,
            patientId: rec.patient_id,
            patientName: rec.patient_name,
            doctorName: rec.doctor_name,
            specialtyName: rec.specialty_name,
            visitDate: rec.visit_date,
            conclusion: rec.conclusion,
            followUpDate: rec.follow_up_date,
            hasPrescription: Boolean(rec.prescription_id),
            diagnoses: diagMap.get(rec.id) || []
        }))
    };
};

/**
 * Bệnh nhân đặt lịch hẹn trực tuyến cho bản thân hoặc người thân:
 * hỗ trợ chọn bác sĩ cụ thể hoặc để hệ thống tự xếp bác sĩ trống trong chuyên khoa
 */
export const createMyAppointment = async (userId, data) => {
    const [{ myPatient, allowedPatientIds }, clinicSettings] = await Promise.all([
        getAccessiblePatientIds(userId),
        clinicSettingServices.getClinicSettings()
    ]);

    const targetPatientId =
        data.patientId !== undefined && data.patientId !== null && data.patientId !== ''
            ? Number(data.patientId)
            : Number(myPatient.id);

    if (!allowedPatientIds.includes(targetPatientId)) {
        throw createHttpError('Bạn không có quyền đặt lịch cho hồ sơ bệnh nhân này', 403);
    }

    const startTime = normalizeAppointmentDateTime(data.startTime);
    const reason = toNullableTrimmed(data.reason ?? null);
    const fallbackSlotMinutes = Number(clinicSettings.defaultSlotMinutes ?? 20);

    const requestedDoctorId =
        data.doctorId !== undefined && data.doctorId !== null && data.doctorId !== ''
            ? Number(data.doctorId)
            : null;
    const requestedSpecialtyId =
        data.specialtyId !== undefined && data.specialtyId !== null && data.specialtyId !== ''
            ? Number(data.specialtyId)
            : null;

    const connection = await pool.getConnection();
    let createdAppointmentId = null;

    try {
        await connection.beginTransaction();

        // Nếu đặt theo chuyên khoa mà không chỉ định bác sĩ, duyệt lần lượt các bác sĩ đang hoạt động để tìm slot trống
        let candidateDoctors = [];
        if (requestedDoctorId) {
            const doc = await appointmentModel.findActiveDoctorById(requestedDoctorId, connection);
            if (!doc) {
                throw createHttpError('Bác sĩ không tồn tại hoặc tạm ngừng nhận lịch', 400);
            }
            if (requestedSpecialtyId && Number(doc.specialty_id) !== requestedSpecialtyId) {
                throw createHttpError('Bác sĩ không thuộc chuyên khoa đã chọn', 400);
            }
            candidateDoctors = [doc];
        } else {
            candidateDoctors = await appointmentModel.listActiveDoctorsBySpecialty(
                requestedSpecialtyId,
                connection
            );
            if (candidateDoctors.length === 0) {
                throw createHttpError(
                    'Chuyên khoa này hiện chưa có bác sĩ sẵn sàng nhận lịch',
                    409
                );
            }
        }

        let lastRejectMessage = 'Khung giờ này đã kín lịch, vui lòng chọn khung giờ khác';

        for (const doc of candidateDoctors) {
            const lockedDoc = await appointmentModel.lockDoctorForBooking(doc.id, connection);
            if (!lockedDoc) continue;

            const slotMinutes = Number(lockedDoc.default_slot_minutes) || fallbackSlotMinutes;
            const win = await appointmentModel.computeSlotWindow(
                startTime,
                slotMinutes,
                connection
            );

            if (Number(win.minutes_from_now) <= 0) {
                throw createHttpError('Thời gian đặt lịch phải lớn hơn thời điểm hiện tại', 400);
            }

            const patientOverlap = await appointmentModel.hasPatientTimeOverlap(
                targetPatientId,
                startTime,
                win.end_time,
                0,
                connection
            );
            if (patientOverlap) {
                throw createHttpError(
                    'Hồ sơ bệnh nhân này đã có lịch hẹn khác trùng khung giờ',
                    409
                );
            }

            const hasException = await appointmentModel.hasDoctorExceptionConflict(
                lockedDoc.id,
                win.appt_date,
                win.start_clock,
                win.end_clock,
                connection
            );
            if (hasException) {
                lastRejectMessage = 'Bác sĩ nghỉ làm việc vào khung giờ đã chọn';
                continue;
            }

            const inSchedule = await appointmentModel.isWithinDoctorSchedule(
                lockedDoc.id,
                win.iso_weekday,
                win.start_clock,
                win.end_clock,
                connection,
                clinicSettings.workingWeekdays || [1, 2, 3, 4, 5, 6]
            );
            if (!inSchedule) {
                lastRejectMessage = 'Khung giờ đã chọn nằm ngoài ca làm việc của bác sĩ';
                continue;
            }

            const doctorOverlap = await appointmentModel.hasDoctorTimeOverlap(
                doc.id,
                startTime,
                win.end_time,
                0,
                connection
            );
            if (doctorOverlap) {
                lastRejectMessage = 'Bác sĩ đã có lịch hẹn vào khung giờ này';
                continue;
            }

            try {
                createdAppointmentId = await appointmentModel.create(connection, {
                    appointmentCode: genAppointmentCode(),
                    patientId: targetPatientId,
                    doctorId: doc.id,
                    startTime,
                    endTime: win.end_time,
                    source: 'online',
                    reason,
                    createdBy: userId
                });

                await appointmentModel.createStatusLog(connection, {
                    appointmentId: createdAppointmentId,
                    changedBy: userId,
                    oldStatus: null,
                    newStatus: 'pending',
                    newStartTime: startTime,
                    newDoctorId: doc.id,
                    reason: 'Bệnh nhân đặt lịch trực tuyến'
                });
                break;
            } catch (err) {
                if (err.code === 'ER_DUP_ENTRY') {
                    const msg = String(err.message || '').toLowerCase();
                    // Chỉ thử bác sĩ tiếp theo nếu trùng khóa slot của bác sĩ (uq_doctor_active_slot)
                    if (msg.includes('uq_doctor_active_slot')) {
                        lastRejectMessage = 'Bác sĩ vừa có người đặt vào khung giờ này';
                        continue;
                    }
                    throw createHttpError('Mã lịch hẹn phát sinh bị trùng, vui lòng thử lại', 409);
                }
                throw err;
            }
        }

        if (!createdAppointmentId) {
            throw createHttpError(lastRejectMessage, 409);
        }

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const created = await appointmentModel.findDetailById(createdAppointmentId);
    return formatPatientAppointment(created);
};

/**
 * Nhân viên (receptionist / doctor / admin) tra cứu danh sách hồ sơ bệnh nhân
 */
export const listPatientsForStaff = async (filters = {}) => {
    const rows = await patientModel.listForStaff(filters);
    return rows.map((row) => ({
        id: row.id,
        patientCode: row.patient_code,
        userId: row.user_id,
        hasAccount: Boolean(row.user_id),
        email: row.email || null,
        fullName: row.full_name,
        dateOfBirth: row.date_of_birth,
        gender: row.gender,
        phone: row.phone,
        address: row.address,
        note: row.note,
        allergyCount: Number(row.allergy_count || 0),
        isIncompleteProfile: !row.date_of_birth || !row.gender,
        createdAt: row.created_at
    }));
};

/**
 * Nhân viên xem chi tiết 1 hồ sơ bệnh nhân (tái sử dụng buildFullPatientProfile và ghi access_logs)
 */
export const getPatientDetailForStaff = async (patientId, actorUserId) => {
    const patient = await patientModel.findById(patientId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
    }

    const [profile] = await Promise.all([
        buildFullPatientProfile(patient),
        accessLogModel.create(pool, {
            userId: actorUserId,
            patientId: patient.id,
            recordId: null,
            action: 'view'
        })
    ]);

    return profile;
};

/**
 * Kiểm tra hồ sơ nghi trùng theo họ tên + ngày sinh / SĐT (GET /api/patients/duplicates)
 */
export const checkPatientDuplicates = async (query = {}) => {
    const rows = await patientModel.findPotentialDuplicates(query);
    return rows.map((r) => ({
        id: r.id,
        patientCode: r.patient_code,
        hasAccount: Boolean(r.user_id),
        fullName: r.full_name,
        dateOfBirth: r.date_of_birth,
        gender: r.gender,
        phone: r.phone,
        address: r.address
    }));
};

/**
 * Lễ tân / Admin tạo hồ sơ bệnh nhân mới tại quầy (POST /api/patients)
 */
export const createPatientForStaff = async (data, { actorUserId, ip }) => {
    const fullName = data.fullName.trim();
    const dateOfBirth = data.dateOfBirth;
    const gender = data.gender;
    const phone = toNullableTrimmed(data.phone ?? null);
    const address = toNullableTrimmed(data.address ?? null);
    const emergencyContactName = toNullableTrimmed(data.emergencyContactName ?? null);
    const emergencyContactPhone = toNullableTrimmed(data.emergencyContactPhone ?? null);
    const note = toNullableTrimmed(data.note ?? null);

    // Chặn tạo trùng khi đã có đúng hồ sơ trùng cả họ tên + ngày sinh (trừ khi truyền forceCreate: true)
    if (!data.forceCreate) {
        const dups = await patientModel.findPotentialDuplicates({ fullName, dateOfBirth });
        const exactMatch = dups.find(
            (d) =>
                d.full_name.trim().toLowerCase() === fullName.toLowerCase() &&
                d.date_of_birth === dateOfBirth
        );
        if (exactMatch) {
            throw createHttpError(
                `Đã tồn tại hồ sơ bệnh nhân trùng họ tên và ngày sinh (${exactMatch.patient_code}). Vui lòng kiểm tra lại hoặc truyền forceCreate: true nếu là hai người khác nhau.`,
                409
            );
        }
    }

    const connection = await pool.getConnection();
    let createdId;

    try {
        await connection.beginTransaction();

        createdId = await patientModel.create(connection, {
            patientCode: genPatientCode(),
            userId: null,
            fullName,
            dateOfBirth,
            gender,
            phone,
            address,
            note,
            createdBy: actorUserId
        });

        if (emergencyContactName || emergencyContactPhone) {
            await patientModel.updateById(connection, createdId, {
                emergencyContactName,
                emergencyContactPhone
            });
        }

        await accessLogModel.create(connection, {
            userId: actorUserId,
            patientId: createdId,
            action: 'create'
        });
        await auditLogModel.create(connection, {
            userId: actorUserId,
            action: 'create_patient',
            entityType: 'patient',
            entityId: createdId,
            detail: { fullName, dateOfBirth, gender },
            ipAddress: ip
        });

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const created = await patientModel.findById(createdId);
    return buildFullPatientProfile(created);
};

/**
 * Lễ tân / Admin cập nhật hồ sơ bệnh nhân (bổ sung ngày sinh, giới tính cho khách đặt online, sửa liên hệ, ghi chú)
 */
export const updatePatientForStaff = async (patientId, data, { actorUserId, ip }) => {
    const normalized = {};
    if (data.fullName !== undefined) normalized.fullName = data.fullName.trim();
    if (data.dateOfBirth !== undefined) normalized.dateOfBirth = data.dateOfBirth;
    if (data.gender !== undefined) normalized.gender = data.gender;
    if (data.phone !== undefined) normalized.phone = toNullableTrimmed(data.phone);
    if (data.email !== undefined) normalized.email = toNullableTrimmed(data.email, true);
    if (data.address !== undefined) normalized.address = toNullableTrimmed(data.address);
    if (data.emergencyContactName !== undefined) {
        normalized.emergencyContactName = toNullableTrimmed(data.emergencyContactName);
    }
    if (data.emergencyContactPhone !== undefined) {
        normalized.emergencyContactPhone = toNullableTrimmed(data.emergencyContactPhone);
    }
    if (data.note !== undefined) normalized.note = toNullableTrimmed(data.note);

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const existing = await patientModel.findById(patientId, connection);
        if (!existing) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        await patientModel.updateById(connection, patientId, normalized);
        if (existing.user_id) {
            await userModel.updateProfileFields(connection, existing.user_id, normalized);
        }

        await accessLogModel.create(connection, {
            userId: actorUserId,
            patientId,
            action: 'update'
        });
        await auditLogModel.create(connection, {
            userId: actorUserId,
            action: 'update_patient',
            entityType: 'patient',
            entityId: patientId,
            detail: {
                updatedFields: Object.keys(normalized),
                ...(toNullableTrimmed(data.reason) ? { reason: toNullableTrimmed(data.reason) } : {})
            },
            ipAddress: ip
        });

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Email đã được sử dụng cho tài khoản khác', 409);
        }
        throw error;
    } finally {
        connection.release();
    }

    const updated = await patientModel.findById(patientId);
    return buildFullPatientProfile(updated);
};

/**
 * Nhân viên lấy danh sách dị ứng còn hiệu lực của bệnh nhân /:id
 */
export const listPatientAllergiesForStaff = async (patientId) => {
    await requirePatientById(patientId);
    const rows = await patientModel.listAllergiesByPatientId(patientId);
    return rows.map((a) => ({
        id: a.id,
        allergen: a.allergen,
        activeIngredientId: a.active_ingredient_id,
        reaction: a.reaction,
        severity: a.severity,
        createdAt: a.created_at
    }));
};

/**
 * Nhân viên thêm dị ứng cho bệnh nhân /:id và ghi access_logs
 */
export const createPatientAllergyForStaff = async (patientId, actorUserId, data) => {
    await requirePatientById(patientId);
    const res = await addAllergyForPatient(patientId, actorUserId, data);
    await accessLogModel.create(pool, { userId: actorUserId, patientId, action: 'update' });
    return res;
};

/**
 * Nhân viên sửa thông tin dị ứng của bệnh nhân /:id và ghi access_logs
 */
export const updatePatientAllergyForStaff = async (patientId, allergyId, actorUserId, data) => {
    await requirePatientById(patientId);
    const res = await editAllergyForPatient(patientId, allergyId, data);
    await accessLogModel.create(pool, { userId: actorUserId, patientId, action: 'update' });
    return res;
};

/**
 * Nhân viên xóa mềm dị ứng của bệnh nhân /:id và ghi access_logs
 */
export const deletePatientAllergyForStaff = async (patientId, allergyId, actorUserId) => {
    await requirePatientById(patientId);
    await removeAllergyForPatient(patientId, allergyId);
    await accessLogModel.create(pool, { userId: actorUserId, patientId, action: 'update' });
};

/**
 * Nhân viên lấy danh sách bệnh nền còn hiệu lực của bệnh nhân /:id
 */
export const listPatientConditionsForStaff = async (patientId) => {
    await requirePatientById(patientId);
    const rows = await patientModel.listConditionsByPatientId(patientId);
    return rows.map((c) => ({
        id: c.id,
        conditionName: c.condition_name,
        note: c.note,
        createdAt: c.created_at
    }));
};

/**
 * Nhân viên thêm bệnh nền cho bệnh nhân /:id và ghi access_logs
 */
export const createPatientConditionForStaff = async (patientId, actorUserId, data) => {
    await requirePatientById(patientId);
    const res = await addConditionForPatient(patientId, actorUserId, data);
    await accessLogModel.create(pool, { userId: actorUserId, patientId, action: 'update' });
    return res;
};

/**
 * Nhân viên xóa mềm bệnh nền của bệnh nhân /:id và ghi access_logs
 */
export const deletePatientConditionForStaff = async (patientId, conditionId, actorUserId) => {
    await requirePatientById(patientId);
    await removeConditionForPatient(patientId, conditionId);
    await accessLogModel.create(pool, { userId: actorUserId, patientId, action: 'update' });
};

/**
 * Sinh mật khẩu tạm ngẫu nhiên 12 ký tự bằng node:crypto (gồm chữ hoa, chữ thường, số, ký tự đặc biệt)
 */
const generateSecureTempPassword = (userInputs = []) => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%^&*';
    const all = upper + lower + digits + symbols;

    for (let attempt = 0; attempt < 10; attempt++) {
        const chars = [
            upper[randomInt(upper.length)],
            upper[randomInt(upper.length)],
            lower[randomInt(lower.length)],
            lower[randomInt(lower.length)],
            digits[randomInt(digits.length)],
            digits[randomInt(digits.length)],
            symbols[randomInt(symbols.length)],
            symbols[randomInt(symbols.length)]
        ];
        while (chars.length < 12) {
            chars.push(all[randomInt(all.length)]);
        }
        // Xáo trộn Fisher-Yates bằng crypto.randomInt
        for (let i = chars.length - 1; i > 0; i--) {
            const j = randomInt(i + 1);
            [chars[i], chars[j]] = [chars[j], chars[i]];
        }
        const candidate = chars.join('');
        if (checkPasswordStrength(candidate, userInputs).isStrong) {
            return candidate;
        }
    }
    return `Ms@${randomBytes(6).toString('base64url')}9!`;
};

/**
 * Chuẩn hóa số điện thoại để so sánh (loại bỏ khoảng trắng, dấu chấm và gạch ngang).
 */
const normalizePhoneCompare = (phone) => String(phone || '').replace(/[\s.-]/g, '').trim();

/**
 * Lễ tân / Admin cấp tài khoản hoặc liên kết tài khoản cho hồ sơ bệnh nhân chưa có user_id
 * POST /api/patients/:id/account
 * - mode = 'create': tạo users (role patient, must_change_password = 1) + gán patients.user_id, trả tempPassword 1 lần
 * - mode = 'link_existing': chuyển liên kết từ tài khoản khách lỡ tự đăng ký (khớp SĐT & ngày sinh, hồ sơ mới chưa có dữ liệu)
 * - mode = 'link_relation': gắn hồ sơ vào patient_relations của chủ tài khoản (người thân dùng chung SĐT, có đồng ý)
 */
export const provisionPatientAccountForStaff = async (
    patientId,
    actorUserId,
    body = {},
    ipAddress = null
) => {
    const mode = body.mode ? String(body.mode).trim() : 'create';

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const patient = await patientModel.findByIdForUpdate(connection, patientId);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        if (patient.user_id !== null && patient.user_id !== undefined) {
            throw createHttpError(
                'Hồ sơ bệnh nhân này đã được liên kết với một tài khoản đăng nhập',
                409
            );
        }

        // -----------------------------------------------------------------
        // CHẾ ĐỘ 1: TẠO TÀI KHOẢN MỚI & GÁN VÀO HỒ SƠ CŨ
        // -----------------------------------------------------------------
        if (mode === 'create') {
            const phone =
                body.phone !== undefined && body.phone !== null && String(body.phone).trim() !== ''
                    ? normalizePhoneCompare(body.phone)
                    : normalizePhoneCompare(patient.phone);
            const email = toNullableTrimmed(body.email, true);
            const username =
                body.username !== undefined &&
                body.username !== null &&
                String(body.username).trim() !== ''
                    ? String(body.username).trim()
                    : phone || patient.patient_code.toLowerCase();

            const conflicts = await userModel.findConflictsForProvision(connection, {
                username,
                email,
                phone: phone || null
            });

            if (conflicts.length > 0) {
                const sameUsername = conflicts.find((c) => c.username === username);
                if (sameUsername) {
                    throw createHttpError(`Username '${username}' đã thuộc tài khoản khác`, 409);
                }
                const sameEmail = email
                    ? conflicts.find((c) => c.email && c.email.toLowerCase() === email)
                    : null;
                if (sameEmail) {
                    throw createHttpError(`Email '${email}' đã thuộc tài khoản khác`, 409);
                }
                const samePhone = phone
                    ? conflicts.find((c) => normalizePhoneCompare(c.phone) === phone)
                    : null;
                if (samePhone) {
                    throw createHttpError(
                        `Số điện thoại '${phone}' đã thuộc tài khoản '${samePhone.username}'. Nếu là người thân dùng chung SĐT hãy chọn liên kết người thân; nếu khách đã lỡ tự đăng ký hãy chọn chuyển liên kết tài khoản.`,
                        409
                    );
                }
            }

            const role = await roleModel.findIdByCode(connection, 'patient');
            if (!role) {
                throw createHttpError('Không tìm thấy vai trò patient trong hệ thống', 500);
            }

            const tempPassword = generateSecureTempPassword([
                username,
                email,
                patient.full_name,
                patient.patient_code
            ]);
            const passwordHash = await bcrypt.hash(tempPassword, 10);

            const newUserId = await userModel.create(connection, {
                roleId: role.id,
                username,
                email,
                phone: phone || null,
                passwordHash,
                fullName: patient.full_name,
                isActive: 1,
                mustChangePassword: 1
            });

            const assigned = await patientModel.assignUserId(connection, patient.id, newUserId);
            if (!assigned) {
                throw createHttpError(
                    'Không thể gán tài khoản cho hồ sơ bệnh nhân (có thể đã được cấp trước đó)',
                    409
                );
            }

            if (phone && phone !== normalizePhoneCompare(patient.phone)) {
                await patientModel.updateById(connection, patient.id, { phone });
            }

            // Ghi audit_logs — TUYỆT ĐỐI KHÔNG ghi tempPassword
            await auditLogModel.create(connection, {
                userId: actorUserId,
                action: 'patient_account_provision',
                entityType: 'patient',
                entityId: patient.id,
                detail: {
                    mode: 'create',
                    patientCode: patient.patient_code,
                    createdUserId: newUserId,
                    username,
                    identityVerified: true,
                    mustChangePassword: true
                },
                ipAddress
            });

            await connection.commit();
            return {
                mode: 'create',
                patientId: patient.id,
                patientCode: patient.patient_code,
                userId: newUserId,
                username,
                email,
                phone: phone || null,
                mustChangePassword: true,
                tempPassword
            };
        }

        // -----------------------------------------------------------------
        // CHẾ ĐỘ 2: CHUYỂN LIÊN KẾT TỪ TÀI KHOẢN KHÁCH ĐÃ LỠ TỰ ĐĂNG KÝ
        // -----------------------------------------------------------------
        if (mode === 'link_existing') {
            const identifier =
                body.existingAccount ?? body.existingUserId ?? body.username ?? body.phone;
            const targetUser = await userModel.findActivePatientUserByIdentifier(
                connection,
                identifier,
                { forUpdate: true }
            );
            if (!targetUser) {
                throw createHttpError(
                    'Không tìm thấy tài khoản bệnh nhân đang hoạt động tương ứng',
                    404
                );
            }
            if (targetUser.ambiguous) {
                throw createHttpError(
                    'Có nhiều tài khoản khớp thông tin này, vui lòng nhập chính xác username hoặc email',
                    409
                );
            }

            const existingProfile = await patientModel.findByUserIdForUpdate(
                connection,
                targetUser.id
            );

            if (existingProfile) {
                if (Number(existingProfile.id) === Number(patient.id)) {
                    throw createHttpError('Tài khoản này đã được liên kết với hồ sơ hiện tại', 409);
                }

                // Kiểm tra SĐT và ngày sinh giữa hai hồ sơ phải khớp
                const oldPhone = normalizePhoneCompare(patient.phone);
                const newPhone = normalizePhoneCompare(existingProfile.phone || targetUser.phone);
                const oldDob = patient.date_of_birth || null;
                const newDob = existingProfile.date_of_birth || null;

                if (!oldPhone || !newPhone || oldPhone !== newPhone) {
                    throw createHttpError(
                        'Số điện thoại của hồ sơ cũ và hồ sơ mới không khớp, không thể chuyển liên kết',
                        400
                    );
                }
                if (!oldDob || !newDob || oldDob !== newDob) {
                    throw createHttpError(
                        'Ngày sinh của hồ sơ cũ và hồ sơ mới không khớp, không thể chuyển liên kết',
                        400
                    );
                }

                // Kiểm tra hồ sơ mới chưa phát sinh dữ liệu
                const activity = await patientModel.countPatientActivity(
                    connection,
                    existingProfile.id
                );
                if (activity.total > 0) {
                    throw createHttpError(
                        'Hồ sơ của tài khoản này đã phát sinh dữ liệu (lịch hẹn, bệnh án, hóa đơn hoặc thông tin y tế), cần chức năng gộp hồ sơ của Quản trị viên',
                        409
                    );
                }

                // Bắt buộc gỡ user_id khỏi hồ sơ trống TRƯỚC khi gán sang hồ sơ cũ vì uq_patients_user
                await patientModel.unlinkAndSoftDeleteEmptyProfile(connection, existingProfile.id);
            }

            const assigned = await patientModel.assignUserId(
                connection,
                patient.id,
                targetUser.id
            );
            if (!assigned) {
                throw createHttpError(
                    'Không thể liên kết tài khoản cho hồ sơ bệnh nhân này',
                    409
                );
            }

            await auditLogModel.create(connection, {
                userId: actorUserId,
                action: 'patient_account_link_existing',
                entityType: 'patient',
                entityId: patient.id,
                detail: {
                    mode: 'link_existing',
                    patientCode: patient.patient_code,
                    linkedUserId: targetUser.id,
                    username: targetUser.username,
                    archivedEmptyPatientId: existingProfile?.id ?? null,
                    identityVerified: true
                },
                ipAddress
            });

            await connection.commit();
            return {
                mode: 'link_existing',
                patientId: patient.id,
                patientCode: patient.patient_code,
                userId: targetUser.id,
                username: targetUser.username,
                archivedEmptyPatientId: existingProfile?.id ?? null
            };
        }

        // -----------------------------------------------------------------
        // CHẾ ĐỘ 3: LIÊN KẾT NGƯỜI THÂN QUA patient_relations (DÙNG CHUNG SĐT)
        // -----------------------------------------------------------------
        const accountIdentifier = body.accountIdentifier ?? body.accountUserId ?? body.phone;
        const ownerUser = await userModel.findActivePatientUserByIdentifier(
            connection,
            accountIdentifier,
            { forUpdate: true }
        );
        if (!ownerUser) {
            throw createHttpError(
                'Không tìm thấy tài khoản chủ (role bệnh nhân) đang hoạt động tương ứng',
                404
            );
        }
        if (ownerUser.ambiguous) {
            throw createHttpError(
                'Có nhiều tài khoản khớp thông tin này, vui lòng nhập chính xác username hoặc email chủ tài khoản',
                409
            );
        }

        const existingRel = await patientModel.existsRelation(
            connection,
            ownerUser.id,
            patient.id
        );
        if (existingRel) {
            throw createHttpError(
                `Hồ sơ này đã được liên kết người thân (${existingRel.relationship}) với tài khoản '${ownerUser.username}'`,
                409
            );
        }

        const relationship = String(body.relationship).trim();
        const relationId = await patientModel.createRelationLink(connection, {
            accountUserId: ownerUser.id,
            patientId: patient.id,
            relationship
        });

        await auditLogModel.create(connection, {
            userId: actorUserId,
            action: 'patient_relation_link',
            entityType: 'patient',
            entityId: patient.id,
            detail: {
                mode: 'link_relation',
                patientCode: patient.patient_code,
                accountUserId: ownerUser.id,
                accountUsername: ownerUser.username,
                relationId,
                relationship,
                identityVerified: true,
                accountOwnerConsent: true
            },
            ipAddress
        });

        await connection.commit();
        return {
            mode: 'link_relation',
            relationId,
            patientId: patient.id,
            patientCode: patient.patient_code,
            accountUserId: ownerUser.id,
            accountUsername: ownerUser.username,
            relationship
        };
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            throw createHttpError('Tài khoản, email hoặc liên kết người thân đã tồn tại', 409);
        }
        throw error;
    } finally {
        connection.release();
    }
};
