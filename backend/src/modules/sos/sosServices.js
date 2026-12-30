import { randomInt } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as sosModel from './sosModel.js';
import * as clinicSettingServices from '../clinic-settings/clinicSettingServices.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

/**
 * Bảng chuyển trạng thái hợp lệ cho yêu cầu SOS (máy trạng thái hữu hạn).
 */
const SOS_ALLOWED_TRANSITIONS = {
    new: ['processing', 'contacted', 'closed'],
    processing: ['contacted', 'closed'],
    contacted: ['processing', 'closed'],
    closed: []
};

/**
 * Sinh mã yêu cầu SOS duy nhất tối đa 20 ký tự theo ngày Việt Nam (VD: `SOS-261225-51924`).
 * @returns {string} Mã yêu cầu SOS.
 */
const genSosCode = () => {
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
    return `SOS-${yymmdd}-${randomInt(10000, 100000)}`;
};

/**
 * Chuẩn hóa đối tượng yêu cầu SOS trả về cho API.
 * @param {object} row - Bản ghi `emergency_requests` từ DB.
 * @returns {object} Đối tượng SOS dạng camelCase.
 */
const formatSosRow = (row) => ({
    id: row.id,
    requestCode: row.request_code,
    userId: row.user_id ?? null,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    message: row.message,
    locationText: row.location_text,
    status: row.status,
    assignedTo: row.assigned_to ?? null,
    assignedToName: row.assigned_to_name ?? null,
    isOverdue: Boolean(row.is_overdue),
    createdAt: row.created_at,
    dueAt: row.due_at,
    closedAt: row.closed_at
});

/**
 * Tính thống kê nhanh số lượng yêu cầu SOS theo từng trạng thái và số ca quá hạn phản hồi.
 * @param {Array<object>} rows - Danh sách bản ghi SOS từ DB.
 * @returns {object} Thống kê đếm tổng, từng trạng thái và `overdue`.
 */
const buildSosSummary = (rows) => {
    const summary = {
        total: rows.length,
        new: 0,
        processing: 0,
        contacted: 0,
        closed: 0,
        overdue: 0
    };
    for (const r of rows) {
        if (summary[r.status] !== undefined) {
            summary[r.status] += 1;
        }
        if (r.is_overdue) {
            summary.overdue += 1;
        }
    }
    return summary;
};

/**
 * Tiếp nhận yêu cầu SOS khẩn cấp (POST /api/emergency-requests — hỗ trợ cả khách vãng lai & tài khoản đăng nhập).
 * Tự tính hạn phản hồi `due_at` theo `sos_response_minutes`, ghi `emergency_status_logs` và phát thông báo tới nhân viên trực.
 * @param {object} body - Payload thông tin người liên hệ, vị trí và mô tả tình trạng.
 * @param {object|null} [currentUser=null] - Thông tin người dùng nếu đã đăng nhập.
 * @returns {Promise<object>} Yêu cầu SOS vừa tạo kèm thông tin hotline khẩn cấp.
 */
export const createSosRequest = async (body, currentUser = null) => {
    const contactPhone = String(body.contactPhone ?? body.phone ?? '')
        .trim()
        .replace(/[\s.-]/g, '');
    let contactName = toNullableTrimmed(body.contactName ?? body.callerName ?? body.patientName);
    const message = toNullableTrimmed(body.message ?? body.description);
    const locationText = toNullableTrimmed(body.locationText ?? body.location);

    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const responseMinutes = Number(clinicSettings.sosResponseMinutes) || 5;

    const createdId = await runInTransaction(async (connection) => {
        if (!contactName && currentUser?.id) {
            contactName = await sosModel.findUserFullNameById(currentUser.id, connection);
        }

        const requestCode = genSosCode();
        const requestId = await sosModel.createRequest(connection, {
            requestCode,
            userId: currentUser?.id || null,
            contactName,
            contactPhone,
            message,
            locationText,
            responseMinutes
        });

        await sosModel.createStatusLog(connection, {
            requestId,
            oldStatus: null,
            newStatus: 'new',
            changedBy: currentUser?.id || null,
            note: 'Tiếp nhận yêu cầu SOS mới'
        });

        // Phát thông báo cảnh báo khẩn tới nhân viên trực (lễ tân, bác sĩ, quản trị)
        const staffIds = await sosModel.listActiveDutyStaffUserIds(connection);
        const callerLabel = contactName ? `${contactName} (${contactPhone})` : contactPhone;
        for (const staffId of staffIds) {
            await notificationModel.create(connection, {
                userId: staffId,
                type: 'sos_created',
                title: `[KHẨN CẤP] Yêu cầu SOS mới ${requestCode}`,
                body: `Người liên hệ: ${callerLabel}. ${message || 'Cần liên hệ hỗ trợ khẩn cấp ngay.'}`
            });
        }

        return requestId;
    });

    const created = await sosModel.findRequestDetailById(createdId);
    return {
        ...formatSosRow(created),
        sosResponseMinutes: responseMinutes,
        hotlineDisplay: clinicSettings.hotlineDisplay,
        emergencyTel: clinicSettings.emergencyTel
    };
};

/**
 * Tra cứu danh sách yêu cầu SOS theo vai trò và bộ lọc (GET /api/emergency-requests).
 * Bệnh nhân chỉ xem được các yêu cầu SOS của chính mình.
 * @param {object} filters - Bộ lọc trạng thái, người phụ trách, quá hạn, ngày và từ khóa.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @returns {Promise<{ items: Array<object>, meta: { summary: object } }>} Danh sách SOS và thống kê tổng quan.
 */
export const listSosRequests = async (filters, currentUser) => {
    const queryFilters = { ...filters };

    if (currentUser.role === 'patient') {
        queryFilters.userId = currentUser.id;
        queryFilters.assignedTo = null;
    } else if (!['receptionist', 'doctor', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem danh sách yêu cầu SOS', 403);
    }

    const rows = await sosModel.listRequests(queryFilters);
    return {
        items: rows.map(formatSosRow),
        meta: {
            summary: buildSosSummary(rows)
        }
    };
};

/**
 * Xem chi tiết 1 yêu cầu SOS kèm lịch sử trạng thái `emergency_status_logs` (GET /api/emergency-requests/:id).
 * @param {number} requestId - ID yêu cầu SOS.
 * @param {object} currentUser - Thông tin người dùng hiện tại.
 * @returns {Promise<object>} Chi tiết yêu cầu SOS và mảng `statusLogs`.
 */
export const getSosRequestById = async (requestId, currentUser) => {
    const row = await sosModel.findRequestDetailById(requestId);
    if (!row) {
        throw createHttpError('Không tìm thấy yêu cầu SOS', 404);
    }

    if (currentUser.role === 'patient') {
        if (Number(row.user_id) !== Number(currentUser.id)) {
            throw createHttpError('Không tìm thấy yêu cầu SOS', 404);
        }
    } else if (!['receptionist', 'doctor', 'admin'].includes(currentUser.role)) {
        throw createHttpError('Bạn không có quyền xem yêu cầu SOS này', 403);
    }

    const logs = await sosModel.listStatusLogsByRequestId(requestId);
    return {
        ...formatSosRow(row),
        statusLogs: logs.map((l) => ({
            id: l.id,
            oldStatus: l.old_status,
            newStatus: l.new_status,
            changedBy: l.changed_by,
            changedByName: l.changed_by_name,
            note: l.note,
            changedAt: l.changed_at
        }))
    };
};

/**
 * Nhân viên trực cập nhật trạng thái & phân công xử lý SOS (PATCH /api/emergency-requests/:id/status).
 * Tự ghi `emergency_status_logs`, `audit_logs` và thông báo lại cho người gửi nếu có tài khoản.
 * @param {number} requestId - ID yêu cầu SOS.
 * @param {object} body - Payload trạng thái mới, người phụ trách và ghi chú.
 * @param {object} currentUser - Thông tin nhân viên thực hiện.
 * @param {string|null} [ipAddress=null] - Địa chỉ IP thực hiện thao tác.
 * @returns {Promise<object>} Chi tiết yêu cầu SOS sau khi cập nhật.
 */
export const updateSosRequestStatus = async (requestId, body, currentUser, ipAddress = null) => {
    const nextStatus = body.status;
    const note = toNullableTrimmed(body.note);
    const hasExplicitAssignee =
        body.assignedTo !== undefined && body.assignedTo !== null && body.assignedTo !== '';

    await runInTransaction(async (connection) => {
        const reqRow = await sosModel.findRequestByIdForUpdate(requestId, connection);
        if (!reqRow) {
            throw createHttpError('Không tìm thấy yêu cầu SOS', 404);
        }

        let nextAssignedTo = reqRow.assigned_to ? Number(reqRow.assigned_to) : null;
        if (hasExplicitAssignee) {
            const staff = await sosModel.findActiveDutyStaffById(
                Number(body.assignedTo),
                connection
            );
            if (!staff) {
                throw createHttpError(
                    'Nhân viên được phân công không tồn tại hoặc không có quyền trực SOS',
                    400
                );
            }
            nextAssignedTo = Number(staff.id);
        } else if (!nextAssignedTo && nextStatus !== 'new') {
            // Tự động gán nhân viên đang bấm tiếp nhận xử lý nếu chưa có người phụ trách
            nextAssignedTo = currentUser.id;
        }

        const statusChanged = reqRow.status !== nextStatus;
        const assigneeChanged =
            (reqRow.assigned_to ? Number(reqRow.assigned_to) : null) !== nextAssignedTo;

        if (!statusChanged && !assigneeChanged) {
            return;
        }

        if (statusChanged) {
            const allowedNext = SOS_ALLOWED_TRANSITIONS[reqRow.status] || [];
            if (!allowedNext.includes(nextStatus)) {
                throw createHttpError(
                    `Không thể chuyển trạng thái SOS từ '${reqRow.status}' sang '${nextStatus}'`,
                    400
                );
            }
        }

        await sosModel.updateRequestStatusAndAssignee(
            requestId,
            { status: nextStatus, assignedTo: nextAssignedTo },
            connection
        );

        await sosModel.createStatusLog(connection, {
            requestId,
            oldStatus: reqRow.status,
            newStatus: nextStatus,
            changedBy: currentUser.id,
            note
        });

        await auditLogModel.create(connection, {
            userId: currentUser.id,
            action: 'sos_status_update',
            entityType: 'emergency_request',
            entityId: requestId,
            detail: {
                requestCode: reqRow.request_code,
                oldStatus: reqRow.status,
                newStatus: nextStatus,
                assignedTo: nextAssignedTo,
                note
            },
            ipAddress
        });

        if (statusChanged && reqRow.user_id) {
            const statusTextMap = {
                processing: 'đang được nhân viên y tế tiếp nhận xử lý',
                contacted: 'đã được phòng khám liên hệ hỗ trợ',
                closed: 'đã hoàn tất xử lý và đóng yêu cầu'
            };
            await notificationModel.create(connection, {
                userId: reqRow.user_id,
                type: 'sos_updated',
                title: `Cập nhật yêu cầu SOS ${reqRow.request_code}`,
                body: `Yêu cầu SOS ${reqRow.request_code} ${statusTextMap[nextStatus] || 'đã được cập nhật'}.${note ? ` Ghi chú: ${note}` : ''}`
            });
        }
    });

    return getSosRequestById(requestId, currentUser);
};
