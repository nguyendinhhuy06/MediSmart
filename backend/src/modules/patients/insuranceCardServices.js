import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import { ensureObject, isRealCalendarDate } from '../../shared/commonValidators.js';
import * as patientModel from './patientModel.js';
import * as insuranceCardModel from './insuranceCardModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

// Biểu thức kiểm tra mã thẻ BHYT 15 ký tự (2 chữ cái + mã quyền lợi 1..5 + 12 ký tự chữ/số) và mã BHXH 10 chữ số
const CARD_15_REGEX = /^[A-Z]{2}[1-5][0-9A-Z]{12}$/;
const CARD_10_REGEX = /^\d{10}$/;

/**
 * Chuẩn hóa dữ liệu thẻ BHYT từ DB sang định dạng camelCase trả về cho API.
 */
const formatCard = (row) => ({
    id: row.id,
    patientId: row.patient_id,
    cardNumber: row.card_number,
    benefitCode: Number(row.benefit_code),
    validFrom: row.valid_from,
    validTo: row.valid_to,
    initialFacilityCode: row.initial_facility_code || null,
    initialFacilityName: row.initial_facility_name,
    verificationStatus: row.verification_status,
    verifiedBy: row.verified_by ?? null,
    verifiedByName: row.verified_by_name || null,
    verifiedAt: row.verified_at || null,
    verificationNote: row.verification_note || null,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

/**
 * Validate dữ liệu khai báo thẻ BHYT mới
 * Quy tắc:
 * - Mã thẻ: 15 ký tự chuẩn BHYT (ký tự thứ 3 phải khớp benefitCode) HOẶC mã số BHXH 10 chữ số
 * - benefitCode: số nguyên 1..5
 * - validFrom, validTo: ngày lịch hợp lệ YYYY-MM-DD, validTo >= validFrom
 * - initialFacilityName: bắt buộc
 */
export const validateCreateInsuranceCard = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    const rawCard = typeof body.cardNumber === 'string'
        ? body.cardNumber.trim().toUpperCase().replace(/\s+/g, '')
        : '';
    const benefitCode = Number(body.benefitCode);

    if (!Number.isInteger(benefitCode) || benefitCode < 1 || benefitCode > 5) {
        errors.push('Ký hiệu mức hưởng (benefitCode) phải là số nguyên từ 1 đến 5');
    }

    if (!rawCard) {
        errors.push('Mã số thẻ BHYT (cardNumber) không được để trống');
    } else if (rawCard.length === 15) {
        if (!CARD_15_REGEX.test(rawCard)) {
            errors.push('Mã thẻ BHYT 15 ký tự không đúng định dạng (VD: DN4012345678901)');
        } else if (Number.isInteger(benefitCode) && Number(rawCard[2]) !== benefitCode) {
            errors.push(
                `Ký tự thứ 3 của mã thẻ 15 ký tự ('${rawCard[2]}') phải khớp với ký hiệu mức hưởng (${benefitCode})`
            );
        }
    } else if (rawCard.length === 10) {
        if (!CARD_10_REGEX.test(rawCard)) {
            errors.push('Mã số BHXH 10 ký tự phải chỉ gồm 10 chữ số');
        }
    } else {
        errors.push('Mã thẻ BHYT phải gồm 15 ký tự hoặc mã số BHXH 10 chữ số');
    }

    if (!isRealCalendarDate(body.validFrom)) {
        errors.push('Ngày bắt đầu hiệu lực (validFrom) phải đúng định dạng YYYY-MM-DD');
    }
    if (!isRealCalendarDate(body.validTo)) {
        errors.push('Ngày hết hiệu lực (validTo) phải đúng định dạng YYYY-MM-DD');
    }
    if (
        isRealCalendarDate(body.validFrom) &&
        isRealCalendarDate(body.validTo) &&
        body.validTo.trim() < body.validFrom.trim()
    ) {
        errors.push('Ngày hết hiệu lực (validTo) phải lớn hơn hoặc bằng ngày bắt đầu (validFrom)');
    }

    if (
        typeof body.initialFacilityName !== 'string' ||
        body.initialFacilityName.trim().length < 2 ||
        body.initialFacilityName.trim().length > 200
    ) {
        errors.push('Nơi đăng ký khám chữa bệnh ban đầu (initialFacilityName) phải từ 2 đến 200 ký tự');
    }

    if (
        body.initialFacilityCode !== undefined &&
        body.initialFacilityCode !== null &&
        body.initialFacilityCode !== ''
    ) {
        if (
            typeof body.initialFacilityCode !== 'string' ||
            body.initialFacilityCode.trim().length > 20
        ) {
            errors.push('Mã nơi đăng ký ban đầu (initialFacilityCode) tối đa 20 ký tự');
        }
    }

    return errors;
};

/**
 * Validate dữ liệu xác minh/từ chối thẻ BHYT (PATCH /api/patients/:id/insurance-cards/:cardId/verify)
 */
export const validateVerifyInsuranceCard = (rawBody = {}) => {
    const body = ensureObject(rawBody);
    const errors = [];

    if (!['verified', 'rejected'].includes(body.status)) {
        errors.push("Trạng thái xác minh status phải là 'verified' hoặc 'rejected'");
    }

    if (
        body.note !== undefined &&
        body.note !== null &&
        body.note !== '' &&
        (typeof body.note !== 'string' || body.note.trim().length > 255)
    ) {
        errors.push('Ghi chú xác minh (note) không được vượt quá 255 ký tự');
    }

    return errors;
};

/**
 * Kiểm tra xem khoảng hiệu lực [validFrom, validTo] có giao nhau với thẻ đã xác nhận (verified) khác không.
 */
const hasOverlapWithVerified = (cards, { validFrom, validTo, excludeCardId = 0 }) =>
    cards.find(
        (c) =>
            c.verification_status === 'verified' &&
            Number(c.id) !== Number(excludeCardId) &&
            c.valid_from <= validTo &&
            c.valid_to >= validFrom
    ) || null;

/**
 * Bệnh nhân xem danh sách thẻ BHYT của chính mình
 */
export const listMyInsuranceCards = async (userId) => {
    const patient = await patientModel.findByUserId(userId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }
    const rows = await insuranceCardModel.listByPatientId(patient.id);
    return rows.map(formatCard);
};

/**
 * Bệnh nhân khai báo thẻ BHYT mới (luôn ở trạng thái pending; không làm mất thẻ cũ)
 */
export const createMyInsuranceCard = async (userId, body, ipAddress = null) => {
    const patient = await patientModel.findByUserId(userId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân gắn với tài khoản này', 404);
    }

    const cardNumber = body.cardNumber.trim().toUpperCase().replace(/\s+/g, '');
    const benefitCode = Number(body.benefitCode);
    const validFrom = body.validFrom.trim();
    const validTo = body.validTo.trim();
    const initialFacilityCode = toNullableTrimmed(body.initialFacilityCode);
    const initialFacilityName = body.initialFacilityName.trim();

    const createdId = await runInTransaction(async (connection) => {
        const cardId = await insuranceCardModel.create(connection, {
            patientId: patient.id,
            cardNumber,
            benefitCode,
            validFrom,
            validTo,
            initialFacilityCode,
            initialFacilityName,
            verificationStatus: 'pending',
            createdBy: userId
        });

        await auditLogModel.create(connection, {
            userId,
            action: 'insurance_card_declare',
            entityType: 'patient_insurance_card',
            entityId: cardId,
            detail: {
                patientId: patient.id,
                cardNumber,
                benefitCode,
                validFrom,
                validTo,
                initialFacilityName
            },
            ipAddress
        });

        return cardId;
    });

    const row = await insuranceCardModel.findById(createdId);
    return formatCard(row);
};

/**
 * Nhân viên xem danh sách thẻ BHYT của bệnh nhân
 */
export const listPatientInsuranceCardsForStaff = async (patientId) => {
    const patient = await patientModel.findById(patientId);
    if (!patient) {
        throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
    }
    const rows = await insuranceCardModel.listByPatientId(patientId);
    return rows.map(formatCard);
};

/**
 * Lễ tân / Admin thêm thẻ BHYT cho bệnh nhân (tùy chọn verifyNow: true)
 */
export const createPatientInsuranceCardForStaff = async (
    patientId,
    body,
    currentUser,
    ipAddress = null
) => {
    const cardNumber = body.cardNumber.trim().toUpperCase().replace(/\s+/g, '');
    const benefitCode = Number(body.benefitCode);
    const validFrom = body.validFrom.trim();
    const validTo = body.validTo.trim();
    const initialFacilityCode = toNullableTrimmed(body.initialFacilityCode);
    const initialFacilityName = body.initialFacilityName.trim();
    const verifyNow = body.verifyNow === true;
    const verificationNote = toNullableTrimmed(body.note);

    const createdId = await runInTransaction(async (connection) => {
        const patient = await patientModel.findById(patientId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        // Khóa danh sách thẻ của bệnh nhân và chặn xác nhận ngay nếu trùng thời hạn với thẻ verified khác
        const existingCards = await insuranceCardModel.lockCardsByPatientId(patientId, connection);
        if (verifyNow) {
            const conflict = hasOverlapWithVerified(existingCards, { validFrom, validTo });
            if (conflict) {
                throw createHttpError(
                    `Không thể xác nhận: trùng thời hạn với thẻ BHYT đã xác nhận ${conflict.card_number} (${conflict.valid_from} → ${conflict.valid_to})`,
                    409
                );
            }
        }

        const cardId = await insuranceCardModel.create(connection, {
            patientId,
            cardNumber,
            benefitCode,
            validFrom,
            validTo,
            initialFacilityCode,
            initialFacilityName,
            verificationStatus: verifyNow ? 'verified' : 'pending',
            verifiedBy: verifyNow ? currentUser.id : null,
            verifiedAt: verifyNow ? new Date() : null,
            verificationNote,
            createdBy: currentUser.id
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: verifyNow ? 'insurance_card_create_and_verify' : 'insurance_card_create',
            entityType: 'patient_insurance_card',
            entityId: cardId,
            detail: {
                patientId,
                cardNumber,
                benefitCode,
                validFrom,
                validTo,
                initialFacilityName,
                verificationStatus: verifyNow ? 'verified' : 'pending'
            },
            ipAddress
        });

        return cardId;
    });

    const row = await insuranceCardModel.findById(createdId);
    return formatCard(row);
};

/**
 * Lễ tân / Admin xác nhận (verified) hoặc từ chối (rejected) thẻ BHYT của bệnh nhân
 * Chặn tuyệt đối 2 thẻ đã xác nhận trùng thời hạn của cùng 1 bệnh nhân
 */
export const verifyPatientInsuranceCard = async (
    patientId,
    cardId,
    body,
    currentUser,
    ipAddress = null
) => {
    const nextStatus = body.status;
    const note = toNullableTrimmed(body.note);

    await runInTransaction(async (connection) => {
        const patient = await patientModel.findById(patientId, connection);
        if (!patient) {
            throw createHttpError('Không tìm thấy hồ sơ bệnh nhân', 404);
        }

        const cards = await insuranceCardModel.lockCardsByPatientId(patientId, connection);
        const target = cards.find((c) => Number(c.id) === Number(cardId));
        if (!target) {
            throw createHttpError('Không tìm thấy thẻ BHYT của bệnh nhân này', 404);
        }

        // Khi chuyển sang trạng thái verified, kiểm tra không cho trùng thời hạn với thẻ đã xác nhận khác
        if (nextStatus === 'verified') {
            const conflict = hasOverlapWithVerified(cards, {
                validFrom: target.valid_from,
                validTo: target.valid_to,
                excludeCardId: target.id
            });
            if (conflict) {
                throw createHttpError(
                    `Không thể xác nhận: trùng thời hạn với thẻ BHYT đã xác nhận ${conflict.card_number} (${conflict.valid_from} → ${conflict.valid_to})`,
                    409
                );
            }
        }

        await insuranceCardModel.updateVerification(connection, target.id, {
            verificationStatus: nextStatus,
            verifiedBy: currentUser.id,
            verificationNote: note
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: nextStatus === 'verified' ? 'insurance_card_verify' : 'insurance_card_reject',
            entityType: 'patient_insurance_card',
            entityId: target.id,
            detail: {
                patientId,
                cardNumber: target.card_number,
                previousStatus: target.verification_status,
                newStatus: nextStatus,
                note
            },
            ipAddress
        });
    });

    const updated = await insuranceCardModel.findById(cardId);
    return formatCard(updated);
};
