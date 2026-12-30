import pool from '../../config/database.js';

// =====================================================================
// 1. TRI THỨC PHÒNG KHÁM (clinic_knowledge)
// =====================================================================

/**
 * Tra cứu danh sách tri thức phòng khám theo chủ đề và từ khóa (bảng clinic_knowledge)
 */
export const listKnowledge = async (
    { topic = null, q = null, includeInactive = false } = {},
    executor = pool
) => {
    const conditions = includeInactive ? ['1 = 1'] : ['ck.is_active = 1'];
    const params = [];

    if (topic) {
        conditions.push('ck.topic = ?');
        params.push(topic);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push('(ck.topic LIKE ? OR ck.title LIKE ? OR ck.content LIKE ?)');
        params.push(keyword, keyword, keyword);
    }

    const [rows] = await executor.execute(
        `SELECT
            ck.id,
            ck.topic,
            ck.title,
            ck.content,
            ck.is_active,
            ck.updated_by,
            u.full_name AS updated_by_name,
            ck.updated_at
         FROM clinic_knowledge ck
         LEFT JOIN users u ON u.id = ck.updated_by
         WHERE ${conditions.join(' AND ')}
         ORDER BY ck.topic ASC, ck.id ASC`,
        params
    );
    return rows;
};

/**
 * Tìm một mục tri thức phòng khám theo ID
 */
export const findKnowledgeById = async (knowledgeId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            ck.id,
            ck.topic,
            ck.title,
            ck.content,
            ck.is_active,
            ck.updated_by,
            u.full_name AS updated_by_name,
            ck.updated_at
         FROM clinic_knowledge ck
         LEFT JOIN users u ON u.id = ck.updated_by
         WHERE ck.id = ?
         LIMIT 1`,
        [knowledgeId]
    );
    return rows[0] || null;
};

/**
 * Thêm mới một mục tri thức phòng khám
 */
export const createKnowledge = async (
    executor = pool,
    { topic, title, content, isActive = true, updatedBy = null }
) => {
    const [result] = await executor.execute(
        `INSERT INTO clinic_knowledge (topic, title, content, is_active, updated_by)
         VALUES (?, ?, ?, ?, ?)`,
        [topic, title, content, isActive ? 1 : 0, updatedBy]
    );
    return result.insertId;
};

/**
 * Cập nhật một phần thông tin mục tri thức phòng khám theo ID (bảng clinic_knowledge)
 */
export const updateKnowledgeById = async (knowledgeId, fields, executor = pool) => {
    // Ánh xạ tên trường camelCase sang tên cột trong DB để dựng câu UPDATE động
    const columnMap = {
        topic: 'topic',
        title: 'title',
        content: 'content',
        isActive: 'is_active',
        updatedBy: 'updated_by'
    };

    const setClauses = [];
    const params = [];

    for (const [field, column] of Object.entries(columnMap)) {
        if (fields[field] !== undefined) {
            setClauses.push(`${column} = ?`);
            params.push(field === 'isActive' ? (fields[field] ? 1 : 0) : fields[field]);
        }
    }

    if (setClauses.length === 0) return;

    params.push(knowledgeId);
    await executor.execute(
        `UPDATE clinic_knowledge SET ${setClauses.join(', ')} WHERE id = ?`,
        params
    );
};

// =====================================================================
// 2. ĐỒNG Ý SỬ DỤNG AI (ai_consents)
// =====================================================================

/**
 * Ghi nhận đồng ý sử dụng trợ lý AI kèm phiên bản chính sách (bảng ai_consents)
 */
export const createConsent = async (
    executor = pool,
    { userId = null, sessionKey = null, consentType = 'ai_chat', policyVersion }
) => {
    const [result] = await executor.execute(
        `INSERT INTO ai_consents (user_id, session_key, consent_type, policy_version)
         VALUES (?, ?, ?, ?)`,
        [userId, sessionKey, consentType, policyVersion]
    );
    return result.insertId;
};

/**
 * Tìm bản ghi đồng ý sử dụng AI theo ID
 */
export const findConsentById = async (consentId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT id, user_id, session_key, consent_type, policy_version, accepted_at, revoked_at
         FROM ai_consents
         WHERE id = ?
         LIMIT 1`,
        [consentId]
    );
    return rows[0] || null;
};

/**
 * Thu hồi đồng ý sử dụng AI (đánh dấu revoked_at = NOW())
 */
export const revokeConsentById = async (consentId, executor = pool) => {
    await executor.execute(
        `UPDATE ai_consents SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL`,
        [consentId]
    );
};

// =====================================================================
// 3. HỘI THOẠI & TIN NHẮN AI (ai_conversations & ai_messages)
// =====================================================================

/**
 * Tạo hội thoại AI mới gắn với consent hợp lệ và thời hạn lưu trữ tối thiểu (mặc định 30 ngày)
 */
export const createConversation = async (
    executor = pool,
    { userId = null, sessionKey = null, consentId = null, retentionDays = 30 }
) => {
    const safeDays = Math.max(Number(retentionDays) || 30, 1);
    const [result] = await executor.execute(
        `INSERT INTO ai_conversations (user_id, session_key, consent_id, expires_at)
         VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
        [userId, sessionKey, consentId, safeDays]
    );
    return result.insertId;
};

/**
 * Tìm một hội thoại AI theo ID kèm trạng thái chuyển lễ tân, nhân viên phụ trách và trạng thái consent
 */
export const findConversationById = async (conversationId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.user_id,
            u.full_name AS user_full_name,
            u.phone AS user_phone,
            c.session_key,
            c.consent_id,
            c.mode,
            c.assigned_staff_id,
            su.full_name AS assigned_staff_name,
            c.contact_name,
            c.contact_phone,
            c.handoff_reason,
            c.handoff_at,
            c.created_at,
            c.expires_at,
            ac.revoked_at AS consent_revoked_at
         FROM ai_conversations c
         LEFT JOIN ai_consents ac ON ac.id = c.consent_id
         LEFT JOIN users u ON u.id = c.user_id
         LEFT JOIN users su ON su.id = c.assigned_staff_id
         WHERE c.id = ?
         LIMIT 1`,
        [conversationId]
    );
    return rows[0] || null;
};

/**
 * Lấy danh sách hội thoại AI của đúng người dùng hoặc session khách (chưa hết hạn)
 */
export const listConversationsByOwner = async (
    { userId = null, sessionKey = null, limit = 30 },
    executor = pool
) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const whereClause = userId ? 'c.user_id = ?' : 'c.user_id IS NULL AND c.session_key = ?';
    const ownerParam = userId || sessionKey;

    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.user_id,
            c.session_key,
            c.consent_id,
            c.mode,
            c.assigned_staff_id,
            su.full_name AS assigned_staff_name,
            c.contact_name,
            c.contact_phone,
            c.handoff_reason,
            c.handoff_at,
            c.created_at,
            c.expires_at,
            (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count,
            (SELECT m2.content FROM ai_messages m2 WHERE m2.conversation_id = c.id ORDER BY m2.id DESC LIMIT 1) AS last_message
         FROM ai_conversations c
         LEFT JOIN users su ON su.id = c.assigned_staff_id
         WHERE ${whereClause}
           AND (c.expires_at IS NULL OR c.expires_at > NOW())
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT ${safeLimit}`,
        [ownerParam]
    );
    return rows;
};

/**
 * Lấy danh sách hội thoại cho Lễ tân / Admin (ưu tiên ca đang chờ tiếp nhận và gọi lại lên đầu)
 */
export const listConversationsForStaff = async (
    { mode = null, assignedStaffId = null, q = null, limit = 50 } = {},
    executor = pool
) => {
    const conditions = ['1 = 1'];
    const params = [];

    if (mode) {
        conditions.push('c.mode = ?');
        params.push(mode);
    } else {
        conditions.push("c.mode IN ('waiting_staff', 'callback_pending', 'staff')");
    }

    if (assignedStaffId) {
        conditions.push('c.assigned_staff_id = ?');
        params.push(assignedStaffId);
    }

    if (q) {
        const keyword = `%${q}%`;
        conditions.push(
            '(c.contact_name LIKE ? OR c.contact_phone LIKE ? OR u.full_name LIKE ? OR u.phone LIKE ? OR c.handoff_reason LIKE ?)'
        );
        params.push(keyword, keyword, keyword, keyword, keyword);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.user_id,
            u.full_name AS user_full_name,
            u.phone AS user_phone,
            c.session_key,
            c.mode,
            c.assigned_staff_id,
            su.full_name AS assigned_staff_name,
            c.contact_name,
            c.contact_phone,
            c.handoff_reason,
            c.handoff_at,
            c.created_at,
            (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count,
            (SELECT m2.content FROM ai_messages m2 WHERE m2.conversation_id = c.id ORDER BY m2.id DESC LIMIT 1) AS last_message
         FROM ai_conversations c
         LEFT JOIN users u ON u.id = c.user_id
         LEFT JOIN users su ON su.id = c.assigned_staff_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
            FIELD(c.mode, 'waiting_staff', 'callback_pending', 'staff', 'bot', 'closed'),
            CASE WHEN c.mode IN ('waiting_staff', 'callback_pending') THEN c.handoff_at END ASC,
            CASE WHEN c.mode IN ('waiting_staff', 'callback_pending') THEN c.id END ASC,
            c.handoff_at DESC,
            c.id DESC
         LIMIT ${safeLimit}`,
        params
    );
    return rows;
};

/**
 * Cập nhật trạng thái chuyển lễ tân, nhân viên phụ trách và thông tin liên hệ gọi lại của hội thoại
 */
export const updateConversationHandoff = async (
    conversationId,
    {
        mode,
        assignedStaffId = undefined,
        contactName = undefined,
        contactPhone = undefined,
        handoffReason = undefined,
        setHandoffAtNow = false
    },
    executor = pool
) => {
    const setClauses = ['mode = ?'];
    const params = [mode];

    if (assignedStaffId !== undefined) {
        setClauses.push('assigned_staff_id = ?');
        params.push(assignedStaffId);
    }
    if (contactName !== undefined) {
        setClauses.push('contact_name = ?');
        params.push(contactName);
    }
    if (contactPhone !== undefined) {
        setClauses.push('contact_phone = ?');
        params.push(contactPhone);
    }
    if (handoffReason !== undefined) {
        setClauses.push('handoff_reason = ?');
        params.push(handoffReason);
    }
    if (setHandoffAtNow) {
        setClauses.push('handoff_at = NOW()');
    }

    params.push(conversationId);
    await executor.execute(
        `UPDATE ai_conversations SET ${setClauses.join(', ')} WHERE id = ?`,
        params
    );
};

/**
 * Lấy danh sách user_id của các lễ tân đang hoạt động (dùng khi gửi thông báo ngoài giờ/callback)
 */
export const listActiveReceptionistUserIds = async (executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT u.id
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.is_active = 1
           AND u.deleted_at IS NULL
           AND r.code = 'receptionist'`
    );
    return rows.map((r) => Number(r.id));
};

/**
 * Cập nhật nhịp heartbeat online trực chat của lễ tân (online = true -> NOW(), false -> NULL)
 */
export const touchStaffHeartbeat = async (userId, online = true, executor = pool) => {
    if (online) {
        await executor.execute(
            `UPDATE users SET chat_last_seen_at = NOW() WHERE id = ? AND deleted_at IS NULL`,
            [userId]
        );
    } else {
        await executor.execute(
            `UPDATE users SET chat_last_seen_at = NULL WHERE id = ? AND deleted_at IS NULL`,
            [userId]
        );
    }
};

/**
 * Lấy danh sách user_id của lễ tân đang ONLINE dựa trên heartbeat trong vòng ttlSeconds gần nhất
 */
export const listOnlineReceptionistUserIds = async (ttlSeconds = 90, executor = pool) => {
    const safeTtl = Math.max(Number(ttlSeconds) || 90, 10);
    const [rows] = await executor.execute(
        `SELECT u.id
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.is_active = 1
           AND u.deleted_at IS NULL
           AND r.code = 'receptionist'
           AND u.chat_last_seen_at IS NOT NULL
           AND u.chat_last_seen_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)`,
        [safeTtl]
    );
    return rows.map((r) => Number(r.id));
};

/**
 * Lấy danh sách ID hội thoại đang ở trạng thái waiting_staff quá timeoutMinutes phút chưa có lễ tân claim
 */
export const listStaleWaitingConversationIds = async (timeoutMinutes = 5, executor = pool) => {
    const safeMin = Math.max(Number(timeoutMinutes) || 5, 1);
    const [rows] = await executor.execute(
        `SELECT id
         FROM ai_conversations
         WHERE mode = 'waiting_staff'
           AND handoff_at IS NOT NULL
           AND handoff_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
        [safeMin]
    );
    return rows.map((r) => Number(r.id));
};

/**
 * Lấy và khóa dòng hội thoại theo ID (FOR UPDATE) trong transaction để chống 2 lễ tân cùng claim hoặc race với timeout
 */
export const findConversationByIdForUpdate = async (conversationId, executor) => {
    const [rows] = await executor.execute(
        `SELECT
            c.id,
            c.user_id,
            u.full_name AS user_full_name,
            u.phone AS user_phone,
            c.session_key,
            c.consent_id,
            c.mode,
            c.assigned_staff_id,
            su.full_name AS assigned_staff_name,
            c.contact_name,
            c.contact_phone,
            c.handoff_reason,
            c.handoff_at,
            TIMESTAMPDIFF(SECOND, c.handoff_at, NOW()) AS waiting_seconds
         FROM ai_conversations c
         LEFT JOIN users u ON u.id = c.user_id
         LEFT JOIN users su ON su.id = c.assigned_staff_id
         WHERE c.id = ?
         LIMIT 1
         FOR UPDATE`,
        [conversationId]
    );
    return rows[0] || null;
};

/**
 * Lưu 1 tin nhắn (user / assistant / staff / system) vào bảng ai_messages kèm cờ an toàn và người gửi
 */
export const createMessage = async (
    executor = pool,
    { conversationId, role, senderUserId = null, content, safetyFlag = 'none' }
) => {
    const [result] = await executor.execute(
        `INSERT INTO ai_messages (conversation_id, role, sender_user_id, content, safety_flag)
         VALUES (?, ?, ?, ?, ?)`,
        [conversationId, role, senderUserId, content, safetyFlag]
    );
    return result.insertId;
};

/**
 * Lấy toàn bộ tin nhắn trong 1 hội thoại theo thứ tự thời gian (kèm tên nhân viên nếu role = 'staff')
 */
export const listMessagesByConversationId = async (conversationId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            m.id,
            m.conversation_id,
            m.role,
            m.sender_user_id,
            u.full_name AS sender_name,
            m.content,
            m.safety_flag,
            m.created_at
         FROM ai_messages m
         LEFT JOIN users u ON u.id = m.sender_user_id
         WHERE m.conversation_id = ?
         ORDER BY m.id ASC`,
        [conversationId]
    );
    return rows;
};

/**
 * Tìm một tin nhắn theo ID
 */
export const findMessageById = async (messageId, executor = pool) => {
    const [rows] = await executor.execute(
        `SELECT
            m.id,
            m.conversation_id,
            m.role,
            m.sender_user_id,
            u.full_name AS sender_name,
            m.content,
            m.safety_flag,
            m.created_at
         FROM ai_messages m
         LEFT JOIN users u ON u.id = m.sender_user_id
         WHERE m.id = ?
         LIMIT 1`,
        [messageId]
    );
    return rows[0] || null;
};
