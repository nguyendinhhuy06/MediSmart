/**
 * Controller xử lý các request HTTP cho module Hồ sơ khám bệnh (medical-records).
 */
import * as medicalRecordServices from './medicalRecordServices.js';
import { parsePositiveIntId } from '../../shared/commonValidators.js';
import {
    validateSearchIcd10Query,
    validateListRecordsQuery,
    validateCreateRecord,
    validateUpdateRecord,
    validateAddDiagnosis,
    validateCreateLabOrder,
    validateUpdateLabOrderResult
} from './medicalRecordValidators.js';

/**
 * Tra cứu danh mục mã bệnh ICD-10 (GET /api/icd10)
 */
export const searchIcd10Codes = async (req, res, next) => {
    try {
        // Kiểm tra tính hợp lệ của query tìm kiếm mã ICD-10
        const parsed = validateSearchIcd10Query(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await medicalRecordServices.searchIcd10Codes(parsed);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem tóm tắt lâm sàng nhanh của bệnh nhân phục vụ bác sĩ khi khám (GET /api/medical-records/patients/:patientId/summary)
 */
export const getPatientClinicalSummary = async (req, res, next) => {
    try {
        // Kiểm tra định dạng mã bệnh nhân từ URL params
        const patientId = parsePositiveIntId(req.params.patientId);
        if (!patientId) {
            return res.status(400).json({ success: false, message: 'Mã bệnh nhân không hợp lệ' });
        }

        const data = await medicalRecordServices.getPatientClinicalSummary(patientId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tra cứu danh sách hồ sơ khám bệnh theo vai trò và bộ lọc (GET /api/medical-records)
 */
export const listMedicalRecords = async (req, res, next) => {
    try {
        // Validate bộ lọc danh sách hồ sơ (patientId, doctorId, status, khoảng ngày, limit)
        const parsed = validateListRecordsQuery(req.query);
        if (parsed.error) {
            return res.status(400).json({ success: false, message: parsed.error });
        }

        const data = await medicalRecordServices.listMedicalRecords(parsed, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo mới hồ sơ khám bệnh ở trạng thái nháp draft (POST /api/medical-records)
 */
export const createMedicalRecord = async (req, res, next) => {
    try {
        // Kiểm tra dữ liệu đầu vào theo vai trò người tạo (doctor hoặc admin)
        const errors = validateCreateRecord(req.body, req.user);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await medicalRecordServices.createMedicalRecord(req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Tạo hồ sơ khám bệnh thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xem chi tiết 1 hồ sơ khám bệnh (GET /api/medical-records/:id)
 */
export const getMedicalRecordById = async (req, res, next) => {
    try {
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const data = await medicalRecordServices.getMedicalRecordById(recordId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Cập nhật hồ sơ khám bệnh (PATCH /api/medical-records/:id — tự tạo record_revisions nếu đã confirmed)
 */
export const updateMedicalRecord = async (req, res, next) => {
    try {
        // Kiểm tra mã hồ sơ và thông tin cập nhật (kèm revisionReason nếu hồ sơ đã xác nhận)
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const errors = validateUpdateRecord(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await medicalRecordServices.updateMedicalRecord(
            recordId,
            req.body,
            req.user,
            req.ip
        );
        return res.status(200).json({
            success: true,
            message: 'Cập nhật hồ sơ khám bệnh thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xác nhận hoàn tất hồ sơ khám bệnh (POST /api/medical-records/:id/confirm)
 */
export const confirmMedicalRecord = async (req, res, next) => {
    try {
        // Kiểm tra định dạng mã hồ sơ cần xác nhận hoàn tất
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const data = await medicalRecordServices.confirmMedicalRecord(recordId, req.user, req.ip);
        return res.status(200).json({
            success: true,
            message: 'Xác nhận hồ sơ khám bệnh thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Thêm chẩn đoán ICD-10 vào hồ sơ khám (POST /api/medical-records/:id/diagnoses)
 */
export const addDiagnosisToRecord = async (req, res, next) => {
    try {
        // Validate mã hồ sơ và payload chẩn đoán ICD-10
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const errors = validateAddDiagnosis(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await medicalRecordServices.addDiagnosisToRecord(recordId, req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Thêm chẩn đoán thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Xóa 1 chẩn đoán ICD-10 khỏi hồ sơ khám đang nháp (DELETE /api/record-diagnoses/:id)
 */
export const deleteDiagnosis = async (req, res, next) => {
    try {
        // Kiểm tra mã dòng chẩn đoán cần xóa khỏi hồ sơ nháp
        const diagnosisId = parsePositiveIntId(req.params.id);
        if (!diagnosisId) {
            return res.status(400).json({ success: false, message: 'Mã chẩn đoán không hợp lệ' });
        }

        await medicalRecordServices.deleteDiagnosis(diagnosisId, req.user);
        return res.status(200).json({
            success: true,
            message: 'Đã xóa chẩn đoán khỏi hồ sơ khám'
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Lấy danh sách chỉ định cận lâm sàng của một hồ sơ khám (GET /api/medical-records/:id/lab-orders)
 */
export const listLabOrdersForRecord = async (req, res, next) => {
    try {
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const data = await medicalRecordServices.listLabOrdersForRecord(recordId, req.user);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

/**
 * Tạo chỉ định dịch vụ cận lâm sàng (POST /api/medical-records/:id/lab-orders)
 */
export const createLabOrder = async (req, res, next) => {
    try {
        // Kiểm tra mã hồ sơ và payload tạo chỉ định cận lâm sàng
        const recordId = parsePositiveIntId(req.params.id);
        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Mã hồ sơ khám không hợp lệ' });
        }

        const errors = validateCreateLabOrder(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await medicalRecordServices.createLabOrder(recordId, req.body, req.user);
        return res.status(201).json({
            success: true,
            message: 'Tạo chỉ định cận lâm sàng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * Cập nhật kết quả hoặc hủy chỉ định cận lâm sàng (PATCH /api/lab-orders/:id/result)
 */
export const updateLabOrderResult = async (req, res, next) => {
    try {
        // Kiểm tra mã chỉ định cận lâm sàng và dữ liệu kết quả/hủy
        const labOrderId = parsePositiveIntId(req.params.id);
        if (!labOrderId) {
            return res.status(400).json({ success: false, message: 'Mã chỉ định cận lâm sàng không hợp lệ' });
        }

        const errors = validateUpdateLabOrderResult(req.body);
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors[0],
                errors
            });
        }

        const data = await medicalRecordServices.updateLabOrderResult(labOrderId, req.body, req.user);
        return res.status(200).json({
            success: true,
            message: 'Cập nhật kết quả cận lâm sàng thành công',
            data
        });
    } catch (error) {
        return next(error);
    }
};
