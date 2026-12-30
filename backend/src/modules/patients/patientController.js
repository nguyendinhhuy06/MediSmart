/**
 * Controller xử lý các request HTTP cho module Bệnh nhân (cổng bệnh nhân /me và quản lý hồ sơ tại quầy).
 */
import * as patientServices from './patientServices.js';
import * as insuranceCardServices from './insuranceCardServices.js';
import {
    validateUpdateMyProfile,
    validateCreateAllergy,
    validateUpdateAllergy,
    validateCreateCondition,
    validateCreateRelation,
    validateCancelAppointment,
    validateRescheduleAppointment,
    validateCreatePatientAppointment,
    validateCreatePatientByStaff,
    validateUpdatePatientByStaff,
    validateProvisionPatientAccount,
    parsePositiveIntId,
    APPOINTMENT_STATUSES
} from './patientValidators.js';

/**
 * Bệnh nhân xem hồ sơ cá nhân của chính mình (GET /api/patients/me)
 */
export const getMyProfile = async (req, res, next) => {
    try {
        const data = await patientServices.getMyProfile(req.user.id);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân cập nhật thông tin cá nhân của chính mình (PATCH /api/patients/me)
 */
export const updateMyProfile = async (req, res, next) => {
    try {
        const errors = validateUpdateMyProfile(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.updateMyProfile(req.user.id, req.body);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật hồ sơ cá nhân thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân khai báo thêm dị ứng (POST /api/patients/me/allergies)
 */
export const createMyAllergy = async (req, res, next) => {
    try {
        const errors = validateCreateAllergy(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.createMyAllergy(req.user.id, req.body);
        return res.status(201).json({
            success: true,
            message: 'Khai báo dị ứng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xóa dị ứng đã khai báo (DELETE /api/patients/me/allergies/:id)
 */
export const deleteMyAllergy = async (req, res, next) => {
    try {
        const allergyId = parsePositiveIntId(req.params.id);
        if (!allergyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã dị ứng không hợp lệ'
            });
        }

        await patientServices.deleteMyAllergy(req.user.id, allergyId);
        return res.status(200).json({
            success: true,
            message: 'Xóa thông tin dị ứng thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân sửa thông tin dị ứng đã khai báo (PATCH /api/patients/me/allergies/:id)
 */
export const updateMyAllergy = async (req, res, next) => {
    try {
        const allergyId = parsePositiveIntId(req.params.id);
        if (!allergyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã dị ứng không hợp lệ'
            });
        }

        const errors = validateUpdateAllergy(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.updateMyAllergy(req.user.id, allergyId, req.body);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật thông tin dị ứng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân khai báo thêm bệnh nền / tiền sử bệnh (POST /api/patients/me/conditions)
 */
export const createMyCondition = async (req, res, next) => {
    try {
        const errors = validateCreateCondition(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.createMyCondition(req.user.id, req.body);
        return res.status(201).json({
            success: true,
            message: 'Khai báo bệnh nền thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xóa bệnh nền đã khai báo (DELETE /api/patients/me/conditions/:id)
 */
export const deleteMyCondition = async (req, res, next) => {
    try {
        const conditionId = parsePositiveIntId(req.params.id);
        if (!conditionId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bệnh nền không hợp lệ'
            });
        }

        await patientServices.deleteMyCondition(req.user.id, conditionId);
        return res.status(200).json({
            success: true,
            message: 'Xóa thông tin bệnh nền thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xem danh sách hồ sơ người thân (GET /api/patients/me/relations)
 */
export const getMyRelations = async (req, res, next) => {
    try {
        const data = await patientServices.getMyRelations(req.user.id);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân thêm hồ sơ người thân (POST /api/patients/me/relations)
 */
export const createMyRelation = async (req, res, next) => {
    try {
        const errors = validateCreateRelation(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.createMyRelation(req.user.id, req.body);
        return res.status(201).json({
            success: true,
            message: 'Thêm hồ sơ người thân thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân gỡ liên kết người thân (DELETE /api/patients/me/relations/:id)
 */
export const deleteMyRelation = async (req, res, next) => {
    try {
        const relationId = parsePositiveIntId(req.params.id);
        if (!relationId) {
            return res.status(400).json({
                success: false,
                message: 'Mã liên kết người thân không hợp lệ'
            });
        }

        await patientServices.deleteMyRelation(req.user.id, relationId);
        return res.status(200).json({
            success: true,
            message: 'Đã gỡ liên kết người thân'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xem danh sách lịch hẹn của mình và người thân (GET /api/patients/me/appointments)
 * Query tùy chọn: ?status=pending&patientId=1
 */
export const getMyAppointments = async (req, res, next) => {
    try {
        let status = null;
        if (req.query.status !== undefined && req.query.status !== '') {
            const rawStatus = String(req.query.status).trim();
            if (!APPOINTMENT_STATUSES.includes(rawStatus)) {
                return res.status(400).json({
                    success: false,
                    message: 'Trạng thái lịch hẹn cần lọc không hợp lệ'
                });
            }
            status = rawStatus;
        }

        let patientId = null;
        if (req.query.patientId !== undefined && req.query.patientId !== '') {
            patientId = parsePositiveIntId(req.query.patientId);
            if (!patientId) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số patientId không hợp lệ'
                });
            }
        }

        const data = await patientServices.getMyAppointments(req.user.id, {
            status,
            patientId
        });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân hủy lịch hẹn kèm lý do (POST /api/patients/me/appointments/:id/cancel)
 */
export const cancelMyAppointment = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({
                success: false,
                message: 'Mã lịch hẹn không hợp lệ'
            });
        }

        const errors = validateCancelAppointment(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.cancelMyAppointment(
            req.user.id,
            appointmentId,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: 'Hủy lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân đổi ngày/giờ khám hoặc bác sĩ cho lịch hẹn (PATCH /api/patients/me/appointments/:id)
 */
export const rescheduleMyAppointment = async (req, res, next) => {
    try {
        const appointmentId = parsePositiveIntId(req.params.id);
        if (!appointmentId) {
            return res.status(400).json({
                success: false,
                message: 'Mã lịch hẹn không hợp lệ'
            });
        }

        const errors = validateRescheduleAppointment(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.rescheduleMyAppointment(
            req.user.id,
            appointmentId,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: 'Đổi lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xem danh sách lịch sử các lần khám đã xác nhận (GET /api/patients/me/records)
 * Query tùy chọn: ?patientId=1&q=huyết áp
 */
export const getMyMedicalRecords = async (req, res, next) => {
    try {
        let patientId = null;
        if (req.query.patientId !== undefined && req.query.patientId !== '') {
            patientId = parsePositiveIntId(req.query.patientId);
            if (!patientId) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số patientId không hợp lệ'
                });
            }
        }

        const q =
            typeof req.query.q === 'string' && req.query.q.trim()
                ? req.query.q.trim()
                : null;

        const data = await patientServices.getMyMedicalRecords(req.user.id, {
            patientId,
            q
        });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xem chi tiết 1 lần khám đã xác nhận (GET /api/patients/me/records/:id)
 */
export const getMyMedicalRecordDetail = async (req, res, next) => {
    try {
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({
                success: false,
                message: 'Mã hồ sơ khám bệnh không hợp lệ'
            });
        }

        const data = await patientServices.getMyMedicalRecordDetail(req.user.id, recordId);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Dashboard tổng quan cổng bệnh nhân (GET /api/patients/me/overview)
 */
export const getMyOverview = async (req, res, next) => {
    try {
        const data = await patientServices.getMyOverview(req.user.id);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân đặt lịch hẹn mới cho bản thân hoặc người thân (POST /api/patients/me/appointments)
 */
export const createMyAppointment = async (req, res, next) => {
    try {
        const errors = validateCreatePatientAppointment(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.createMyAppointment(req.user.id, req.body);
        return res.status(201).json({
            success: true,
            message: 'Đặt lịch hẹn thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên tìm kiếm danh sách hồ sơ bệnh nhân (GET /api/patients?q=...&phone=...&limit=50)
 */
export const listPatientsForStaff = async (req, res, next) => {
    try {
        // Chuẩn hóa bộ lọc tìm kiếm theo từ khóa, SĐT và giới hạn số bản ghi
        const q =
            typeof req.query.q === 'string' && req.query.q.trim()
                ? req.query.q.trim()
                : null;
        const phone =
            typeof req.query.phone === 'string' && req.query.phone.trim()
                ? req.query.phone.trim().replace(/[\s.-]/g, '')
                : null;

        let limit = 50;
        if (req.query.limit !== undefined && req.query.limit !== '') {
            const parsed = Number(req.query.limit);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
                return res.status(400).json({
                    success: false,
                    message: 'Tham số limit phải là số nguyên từ 1 đến 200'
                });
            }
            limit = parsed;
        }

        const data = await patientServices.listPatientsForStaff({ q, phone, limit });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xem chi tiết 1 hồ sơ bệnh nhân (GET /api/patients/:id)
 */
export const getPatientDetailForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({
                success: false,
                message: 'Mã hồ sơ bệnh nhân không hợp lệ'
            });
        }

        const data = await patientServices.getPatientDetailForStaff(patientId, req.user.id);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên kiểm tra hồ sơ bệnh nhân nghi trùng (GET /api/patients/duplicates?fullName=...&dateOfBirth=...&phone=...)
 */
export const checkPatientDuplicates = async (req, res, next) => {
    try {
        // Chuẩn hóa họ tên, ngày sinh và SĐT để đối chiếu hồ sơ nghi trùng
        const fullName =
            typeof req.query.fullName === 'string' && req.query.fullName.trim()
                ? req.query.fullName.trim()
                : null;
        const dateOfBirth =
            typeof req.query.dateOfBirth === 'string' && req.query.dateOfBirth.trim()
                ? req.query.dateOfBirth.trim()
                : null;
        const phone =
            typeof req.query.phone === 'string' && req.query.phone.trim()
                ? req.query.phone.trim().replace(/[\s.-]/g, '')
                : null;

        const data = await patientServices.checkPatientDuplicates({
            fullName,
            dateOfBirth,
            phone
        });
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin tạo hồ sơ bệnh nhân mới tại quầy (POST /api/patients)
 */
export const createPatientForStaff = async (req, res, next) => {
    try {
        const errors = validateCreatePatientByStaff(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await patientServices.createPatientForStaff(req.body, {
            actorUserId: req.user.id,
            ip: req.ip
        });
        return res.status(201).json({
            success: true,
            message: 'Tạo hồ sơ bệnh nhân thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin cập nhật hồ sơ bệnh nhân (PATCH /api/patients/:id)
 */
export const updatePatientForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({
                success: false,
                message: 'Mã hồ sơ bệnh nhân không hợp lệ'
            });
        }

        const errors = validateUpdatePatientByStaff(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }

        const data = await patientServices.updatePatientForStaff(patientId, req.body, {
            actorUserId: req.user.id,
            ip: req.ip
        });
        return res.status(200).json({
            success: true,
            message: 'Cập nhật hồ sơ bệnh nhân thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xem danh sách dị ứng của bệnh nhân (GET /api/patients/:id/allergies)
 */
export const listPatientAllergiesForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const data = await patientServices.listPatientAllergiesForStaff(patientId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên ghi nhận thêm dị ứng cho bệnh nhân (POST /api/patients/:id/allergies)
 */
export const createPatientAllergyForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const errors = validateCreateAllergy(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await patientServices.createPatientAllergyForStaff(
            patientId,
            req.user.id,
            req.body
        );
        return res.status(201).json({
            success: true,
            message: 'Ghi nhận dị ứng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên cập nhật thông tin dị ứng của bệnh nhân (PATCH /api/patients/:id/allergies/:allergyId)
 */
export const updatePatientAllergyForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        const allergyId = parsePositiveIntId(req.params.allergyId);
        if (!patientId || !allergyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bệnh nhân hoặc mã dị ứng không hợp lệ'
            });
        }
        const errors = validateUpdateAllergy(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await patientServices.updatePatientAllergyForStaff(
            patientId,
            allergyId,
            req.user.id,
            req.body
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật dị ứng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xóa mềm dị ứng của bệnh nhân (DELETE /api/patients/:id/allergies/:allergyId)
 */
export const deletePatientAllergyForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        const allergyId = parsePositiveIntId(req.params.allergyId);
        if (!patientId || !allergyId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bệnh nhân hoặc mã dị ứng không hợp lệ'
            });
        }
        await patientServices.deletePatientAllergyForStaff(patientId, allergyId, req.user.id);
        return res.status(200).json({
            success: true,
            message: 'Xóa thông tin dị ứng thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xem danh sách bệnh nền của bệnh nhân (GET /api/patients/:id/conditions)
 */
export const listPatientConditionsForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const data = await patientServices.listPatientConditionsForStaff(patientId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên ghi nhận thêm bệnh nền cho bệnh nhân (POST /api/patients/:id/conditions)
 */
export const createPatientConditionForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const errors = validateCreateCondition(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await patientServices.createPatientConditionForStaff(
            patientId,
            req.user.id,
            req.body
        );
        return res.status(201).json({
            success: true,
            message: 'Ghi nhận bệnh nền thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xóa mềm bệnh nền của bệnh nhân (DELETE /api/patients/:id/conditions/:conditionId)
 */
export const deletePatientConditionForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        const conditionId = parsePositiveIntId(req.params.conditionId);
        if (!patientId || !conditionId) {
            return res.status(400).json({
                success: false,
                message: 'Mã bệnh nhân hoặc mã bệnh nền không hợp lệ'
            });
        }
        await patientServices.deletePatientConditionForStaff(patientId, conditionId, req.user.id);
        return res.status(200).json({
            success: true,
            message: 'Xóa thông tin bệnh nền thành công'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin cấp tài khoản hoặc liên kết tài khoản cho hồ sơ bệnh nhân (POST /api/patients/:id/account)
 */
export const provisionPatientAccountForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }

        const errors = validateProvisionPatientAccount(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await patientServices.provisionPatientAccountForStaff(
            patientId,
            req.user.id,
            req.body,
            req.ip
        );

        // Chống lưu cache trên trình duyệt/proxy vì phản hồi có thể chứa mật khẩu tạm thời hiển thị 1 lần
        res.set('Cache-Control', 'no-store');
        res.set('Pragma', 'no-cache');

        const messageByMode = {
            create: 'Cấp tài khoản bệnh nhân thành công (mật khẩu tạm chỉ hiển thị một lần)',
            link_existing: 'Chuyển liên kết tài khoản sang hồ sơ bệnh nhân thành công',
            link_relation: 'Liên kết hồ sơ người thân vào tài khoản thành công'
        };

        return res.status(data.mode === 'link_existing' ? 200 : 201).json({
            success: true,
            message: messageByMode[data.mode] || 'Thao tác thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân xem danh sách thẻ BHYT của mình (GET /api/patients/me/insurance-cards)
 */
export const listMyInsuranceCards = async (req, res, next) => {
    try {
        const data = await insuranceCardServices.listMyInsuranceCards(req.user.id);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Bệnh nhân khai báo thẻ BHYT mới (POST /api/patients/me/insurance-cards)
 */
export const createMyInsuranceCard = async (req, res, next) => {
    try {
        const errors = insuranceCardServices.validateCreateInsuranceCard(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await insuranceCardServices.createMyInsuranceCard(req.user.id, req.body, req.ip || null);
        return res.status(201).json({
            success: true,
            message: 'Đã gửi khai báo thẻ BHYT. Vui lòng chờ lễ tân xác nhận.',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Nhân viên xem danh sách thẻ BHYT của bệnh nhân (GET /api/patients/:id/insurance-cards)
 */
export const listPatientInsuranceCardsForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const data = await insuranceCardServices.listPatientInsuranceCardsForStaff(patientId);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin thêm thẻ BHYT cho bệnh nhân (POST /api/patients/:id/insurance-cards)
 */
export const createPatientInsuranceCardForStaff = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }
        const errors = insuranceCardServices.validateCreateInsuranceCard(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await insuranceCardServices.createPatientInsuranceCardForStaff(
            patientId,
            req.body,
            req.user,
            req.ip || null
        );
        return res.status(201).json({
            success: true,
            message: 'Thêm thẻ BHYT cho bệnh nhân thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lễ tân / Admin xác nhận hoặc từ chối thẻ BHYT (PATCH /api/patients/:id/insurance-cards/:cardId/verify)
 */
export const verifyPatientInsuranceCard = async (req, res, next) => {
    try {
        const patientId = parsePositiveIntId(req.params.id);
        const cardId = parsePositiveIntId(req.params.cardId);
        if (!patientId || !cardId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân hoặc mã thẻ không hợp lệ' });
        }
        const errors = insuranceCardServices.validateVerifyInsuranceCard(req.body);
        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0], errors });
        }
        const data = await insuranceCardServices.verifyPatientInsuranceCard(
            patientId,
            cardId,
            req.body,
            req.user,
            req.ip || null
        );
        return res.status(200).json({
            success: true,
            message:
                req.body.status === 'verified'
                    ? 'Đã xác nhận thẻ BHYT hợp lệ'
                    : 'Đã từ chối xác nhận thẻ BHYT',
            data
        });
    } catch (error) {
        return next(error);
    }
};
