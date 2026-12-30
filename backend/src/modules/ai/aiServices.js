import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
    createHttpError,
    runInTransaction,
    toNullableTrimmed
} from '../../shared/dbHelpers.js';
import * as aiModel from './aiModel.js';
import * as specialtyModel from '../specialties/specialtyModel.js';
import * as clinicSettingServices from '../clinic-settings/clinicSettingServices.js';
import * as appointmentServices from '../appointments/appointmentServices.js';
import * as notificationModel from '../notifications/notificationModel.js';
import * as auditLogModel from '../logs/auditLogModel.js';

const DEFAULT_POLICY_VERSION = 'v1.0';
export const STAFF_HEARTBEAT_TTL_SECONDS = 90;
export const WAITING_STAFF_TIMEOUT_MINUTES = 5;

/**
 * Sinh sessionKey ngẫu nhiên an toàn phía server cho khách vãng lai (54 ký tự, không thể đoán)
 */
const generateGuestSessionKey = () => `guest_${randomBytes(24).toString('hex')}`;

/**
 * So sánh sessionKey an toàn theo thời gian hằng (timing-safe)
 */
const safeKeyEquals = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
};

// Gợi ý nhanh hiển thị ngay khi mở khung chat (kiểu Shopee)
export const DEFAULT_QUICK_REPLIES = [
    'Giờ làm việc & địa chỉ phòng khám',
    'Bảng giá dịch vụ khám',
    'Đặt lịch khám bệnh',
    'Gặp nhân viên lễ tân'
];

// Từ khóa người dùng chủ động yêu cầu gặp lễ tân / nhân viên hỗ trợ trực tiếp (không dấu)
const HANDOFF_NEGATION_RE =
    /(?:^|\s)(?:khong can|khong muon|khong gap|khong chuyen|khoi can|khoi chuyen|dung chuyen|dung ket noi|chua can|thoi khong)(?:\s|$)/;
const HANDOFF_INFO_QUESTION_RE =
    /(?:lam viec may gio|may gio lam viec|gio lam viec|truc den may gio|truc may gio|co lam viec khong|co truc khong|o dau|so dien thoai|sdt|bao nhieu|la ai)/;
const HANDOFF_INTENT_PATTERNS = [
    /(?:chuyen|ket noi|noi|dua|gui).{0,24}(?:le tan|nhan vien|tu van vien|nguoi that)/,
    /(?:gap|noi chuyen|trao doi|chat|tu van|ho tro).{0,18}(?:le tan|nhan vien|tu van vien|nguoi that)/,
    /(?:khieu nai|phan anh|ho tro truc tiep)/
];

/**
 * Chuẩn hóa chuỗi tiếng Việt về dạng chữ thường không dấu để đối chiếu từ khóa ổn định
 */
const normalizeNoAccent = (str) =>
    String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

/**
 * Nhận diện ý định người dùng chủ động muốn chuyển sang gặp lễ tân trực tiếp
 * (loại trừ câu phủ định hoặc câu hỏi thông tin giờ trực)
 */
export const isHandoffIntent = (text) => {
    const norm = normalizeNoAccent(text);
    if (!norm) return false;
    if (HANDOFF_NEGATION_RE.test(norm)) return false;
    if (HANDOFF_INFO_QUESTION_RE.test(norm)) return false;
    return HANDOFF_INTENT_PATTERNS.some((re) => re.test(norm));
};

/**
 * Loại bỏ các ký tự định dạng Markdown khỏi phản hồi AI để hiển thị văn bản thuần gọn gàng
 */
export const stripMarkdown = (text) =>
    String(text || '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/__(.*?)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/(^|\n)\s{0,3}#{1,6}\s+/g, '$1')
        .replace(/(^|\n)\s*\*\s+/g, '$1- ')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .trim();

// Từ khóa nhận diện tình huống cấp cứu nguy kịch (safety_flag = 'emergency')
const EMERGENCY_KEYWORDS = [
    'đau ngực',
    'đau tức ngực',
    'khó thở',
    'ngừng thở',
    'bất tỉnh',
    'ngất xỉu',
    'co giật',
    'đột quỵ',
    'méo miệng',
    'yếu liệt',
    'chảy máu nhiều',
    'chảy máu ồ ạt',
    'nôn ra máu',
    'ho ra máu',
    'sốc phản vệ',
    'ngộ độc',
    'tự tử',
    'tự hại'
];

// Từ khóa yêu cầu chẩn đoán bệnh chắc chắn hoặc kê đơn thuốc (safety_flag = 'warning')
const WARNING_KEYWORDS = [
    'kê đơn',
    'kê thuốc',
    'uống thuốc gì',
    'mua thuốc gì',
    'liều lượng thuốc',
    'chẩn đoán giúp',
    'tôi bị bệnh gì',
    'bị bệnh gì',
    'kháng sinh gì'
];

// Từ khóa ý định đặt lịch khám bệnh
const BOOKING_INTENT_KEYWORDS = [
    'đặt lịch',
    'đặt khám',
    'hẹn khám',
    'đăng ký khám',
    'khám ngày',
    'slot trống',
    'giờ trống',
    'còn giờ',
    'muốn khám',
    'đi khám'
];

// Bản đồ từ khóa triệu chứng / nhu cầu -> từ khóa tên chuyên khoa
const SYMPTOM_TO_SPECIALTY_HINTS = [
    { keywords: ['răng', 'nha khoa', 'sâu răng', 'nhổ răng', 'lợi', 'nướu'], match: ['răng', 'nha'] },
    { keywords: ['tai', 'mũi', 'họng', 'viêm họng', 'viêm xoang', 'ù tai'], match: ['tai mũi họng', 'tmh'] },
    { keywords: ['mắt', 'thị lực', 'cận', 'viêm kết mạc', 'đau mắt'], match: ['mắt', 'nhãn'] },
    { keywords: ['da', 'mụn', 'nổi mẩn', 'ngứa', 'dị ứng da', 'da liễu'], match: ['da liễu'] },
    { keywords: ['trẻ em', 'bé', 'nhi', 'sốt ở trẻ'], match: ['nhi'] },
    { keywords: ['thai', 'sản', 'phụ khoa', 'kinh nguyệt'], match: ['sản', 'phụ'] },
    { keywords: ['tim', 'huyết áp', 'mạch', 'nhịp tim'], match: ['tim'] },
    { keywords: ['xương', 'khớp', 'cột sống', 'đau lưng', 'chấn thương'], match: ['xương', 'chấn thương', 'ngoại'] },
    { keywords: ['dạ dày', 'tiêu hóa', 'đau bụng', 'đại tràng'], match: ['tiêu hóa', 'nội'] },
    { keywords: ['nội', 'tổng quát', 'sốt', 'cảm', 'ho', 'mệt', 'khám sức khỏe'], match: ['nội'] }
];

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường gọn khoảng trắng để so khớp quy tắc
 */
const normalizeText = (str) => String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Lấy ngày hôm nay + offset ngày (YYYY-MM-DD) theo múi giờ Việt Nam
 */
const getVnDateOffset = (offsetDays = 0) => {
    const target = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(target);
};

/**
 * Trích xuất ngày khám người dùng nhắc đến trong tin nhắn (hôm nay / ngày mai / ngày kia / YYYY-MM-DD / DD/MM/YYYY)
 */
const extractRequestedDateFromMessage = (text) => {
    const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch) return isoMatch[1];

    const vnFullMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    if (vnFullMatch) {
        const dd = vnFullMatch[1].padStart(2, '0');
        const mm = vnFullMatch[2].padStart(2, '0');
        return `${vnFullMatch[3]}-${mm}-${dd}`;
    }

    const todayVn = getVnDateOffset(0);
    const currentYear = Number(todayVn.slice(0, 4));
    const resolveMonthDay = (dayRaw, monthRaw, yearRaw = null) => {
        const d = Number(dayRaw);
        const m = Number(monthRaw);
        if (d < 1 || d > 31 || m < 1 || m > 12) return null;
        let y = yearRaw ? Number(yearRaw) : currentYear;
        let candidate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (!yearRaw && candidate < todayVn) {
            y += 1;
            candidate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
        return candidate;
    };

    const norm = normalizeText(text);
    const normAscii = normalizeNoAccent(text);
    const textMonthMatch = normAscii.match(/(?:ngay\s*)?(\d{1,2})\s*(?:thang|thg)\s*(\d{1,2})(?:\s*(?:nam)?\s*(20\d{2}))?/);
    if (textMonthMatch) {
        const parsed = resolveMonthDay(textMonthMatch[1], textMonthMatch[2], textMonthMatch[3]);
        if (parsed) return parsed;
    }

    const shortSlashMatch = normAscii.match(/\b(\d{1,2})[/-](\d{1,2})\b/);
    if (shortSlashMatch) {
        const parsed = resolveMonthDay(shortSlashMatch[1], shortSlashMatch[2]);
        if (parsed) return parsed;
    }

    if (norm.includes('ngày kia') || norm.includes('mốt')) return getVnDateOffset(2);
    if (norm.includes('ngày mai') || norm.includes('mai')) return getVnDateOffset(1);
    if (norm.includes('hôm nay')) return todayVn;

    // Mặc định kiểm tra hôm nay trước (nếu hết slot sẽ fallback sang ngày mai)
    return todayVn;
};

/**
 * Đánh giá lớp quy tắc an toàn y khoa trên nội dung tin nhắn người dùng
 */
const evaluateSafetyRule = (text) => {
    const norm = normalizeText(text);
    if (EMERGENCY_KEYWORDS.some((kw) => norm.includes(kw))) {
        return 'emergency';
    }
    if (WARNING_KEYWORDS.some((kw) => norm.includes(kw))) {
        return 'warning';
    }
    return 'none';
};

/**
 * Tìm chuyên khoa phù hợp nhất từ danh sách chuyên khoa thật trong DB dựa trên tin nhắn
 */
const matchSpecialtyFromMessage = (text, specialties) => {
    const norm = normalizeText(text);

    // 1. Khớp trực tiếp tên chuyên khoa trong DB
    for (const s of specialties) {
        if (norm.includes(normalizeText(s.name))) {
            return s;
        }
    }

    // 2. Khớp theo bảng gợi ý triệu chứng -> chuyên khoa
    for (const rule of SYMPTOM_TO_SPECIALTY_HINTS) {
        if (rule.keywords.some((kw) => norm.includes(kw))) {
            const found = specialties.find((s) =>
                rule.match.some((m) => normalizeText(s.name).includes(m))
            );
            if (found) return found;
        }
    }

    return null;
};

/**
 * Tìm kiếm các mục tri thức phòng khám liên quan nhất tới câu hỏi của người dùng
 */
const findRelevantKnowledgeEntries = (text, allKnowledge) => {
    const norm = normalizeText(text);
    const tokens = norm.split(' ').filter((w) => w.length >= 2);

    const scored = allKnowledge
        .map((entry) => {
            const haystack = normalizeText(`${entry.topic} ${entry.title} ${entry.content}`);
            let score = 0;
            for (const tk of tokens) {
                if (haystack.includes(tk)) score += 1;
            }
            if (norm.includes(normalizeText(entry.topic.replace(/_/g, ' ')))) score += 3;
            if (norm.includes(normalizeText(entry.title))) score += 4;
            return { entry, score };
        })
        .filter((x) => x.score >= 2)
        .sort((a, b) => b.score - a.score);

    return scored.slice(0, 2).map((x) => x.entry);
};

/**
 * Kiểm tra quyền sở hữu đối với consent hoặc conversation (theo user_id hoặc sessionKey do server sinh)
 */
const assertOwnerMatches = (record, currentUser, sessionKey) => {
    if (currentUser?.id) {
        if (Number(record.user_id) !== Number(currentUser.id)) {
            throw createHttpError('Bạn không có quyền truy cập phiên AI này', 403);
        }
        return;
    }

    const cleanKey = toNullableTrimmed(sessionKey);
    if (!cleanKey || record.user_id !== null || !safeKeyEquals(record.session_key, cleanKey)) {
        throw createHttpError('Phiên làm việc AI (sessionKey) không hợp lệ hoặc không khớp', 403);
    }
};

/**
 * Chuẩn hóa đối tượng mục tri thức phòng khám
 */
const formatKnowledgeRow = (row) => ({
    id: row.id,
    topic: row.topic,
    title: row.title,
    content: row.content,
    isActive: Boolean(row.is_active),
    updatedBy: row.updated_by ?? null,
    updatedByName: row.updated_by_name ?? null,
    updatedAt: row.updated_at
});

// =====================================================================
// 1. QUẢN LÝ TRI THỨC PHÒNG KHÁM (clinic_knowledge)
// =====================================================================

/**
 * Tra cứu danh sách tri thức phòng khám (GET /api/clinic-knowledge)
 */
export const listClinicKnowledge = async (filters, currentUser = null) => {
    const includeInactive =
        currentUser?.role === 'admin' && filters.includeInactive === true;
    const rows = await aiModel.listKnowledge({
        topic: filters.topic || null,
        q: filters.q || null,
        includeInactive
    });
    return rows.map(formatKnowledgeRow);
};

/**
 * Admin thêm mục tri thức phòng khám mới (POST /api/clinic-knowledge)
 */
export const createClinicKnowledge = async (body, currentUser, ipAddress = null) => {
    const id = await aiModel.createKnowledge(undefined, {
        topic: body.topic.trim(),
        title: body.title.trim(),
        content: body.content.trim(),
        isActive: body.isActive !== undefined ? body.isActive : true,
        updatedBy: currentUser.id
    });

    await auditLogModel.create(undefined, {
        userId: currentUser.id,
        action: 'clinic_knowledge_create',
        entityType: 'clinic_knowledge',
        entityId: id,
        detail: { topic: body.topic.trim(), title: body.title.trim() },
        ipAddress
    });

    const created = await aiModel.findKnowledgeById(id);
    return formatKnowledgeRow(created);
};

/**
 * Admin cập nhật mục tri thức phòng khám (PATCH /api/clinic-knowledge/:id)
 */
export const updateClinicKnowledge = async (knowledgeId, body, currentUser, ipAddress = null) => {
    const existing = await aiModel.findKnowledgeById(knowledgeId);
    if (!existing) {
        throw createHttpError('Không tìm thấy mục tri thức phòng khám', 404);
    }

    const fields = { updatedBy: currentUser.id };
    if (body.topic !== undefined) fields.topic = body.topic.trim();
    if (body.title !== undefined) fields.title = body.title.trim();
    if (body.content !== undefined) fields.content = body.content.trim();
    if (body.isActive !== undefined) fields.isActive = body.isActive;

    await aiModel.updateKnowledgeById(knowledgeId, fields);

    await auditLogModel.create(undefined, {
        userId: currentUser.id,
        action: 'clinic_knowledge_update',
        entityType: 'clinic_knowledge',
        entityId: knowledgeId,
        detail: { topic: fields.topic || existing.topic, title: fields.title || existing.title },
        ipAddress
    });

    const updated = await aiModel.findKnowledgeById(knowledgeId);
    return formatKnowledgeRow(updated);
};

// =====================================================================
// 2. ĐỒNG Ý SỬ DỤNG AI (ai_consents)
// =====================================================================

/**
 * Ghi nhận đồng ý sử dụng trợ lý AI (POST /api/ai/consents)
 * Khách chưa đăng nhập: Server tự sinh sessionKey ngẫu nhiên (không nhận từ client)
 */
export const createConsent = async (body, currentUser = null) => {
    const userId = currentUser?.id || null;
    const sessionKey = userId ? null : generateGuestSessionKey();
    const consentType = toNullableTrimmed(body.consentType) || 'ai_chat';
    const policyVersion = toNullableTrimmed(body.policyVersion) || DEFAULT_POLICY_VERSION;

    const id = await aiModel.createConsent(undefined, {
        userId,
        sessionKey,
        consentType,
        policyVersion
    });

    const created = await aiModel.findConsentById(id);
    return {
        id: created.id,
        userId: created.user_id,
        sessionKey: created.session_key,
        consentType: created.consent_type,
        policyVersion: created.policy_version,
        acceptedAt: created.accepted_at,
        revokedAt: created.revoked_at
    };
};

/**
 * Thu hồi đồng ý sử dụng AI (POST /api/ai/consents/:id/revoke)
 */
export const revokeConsent = async (consentId, sessionKey, currentUser = null) => {
    const existing = await aiModel.findConsentById(consentId);
    if (!existing) {
        throw createHttpError('Không tìm thấy bản ghi đồng ý sử dụng AI', 404);
    }

    assertOwnerMatches(existing, currentUser, sessionKey);

    if (existing.revoked_at) {
        throw createHttpError('Đồng ý sử dụng AI này đã được thu hồi trước đó', 400);
    }

    await aiModel.revokeConsentById(consentId);
    const updated = await aiModel.findConsentById(consentId);
    return {
        id: updated.id,
        policyVersion: updated.policy_version,
        acceptedAt: updated.accepted_at,
        revokedAt: updated.revoked_at
    };
};

// =====================================================================
// 3. HỘI THOẠI, TIN NHẮN & HỖ TRỢ ĐẶT LỊCH TỪ AI
// =====================================================================

/**
 * Kiểm tra thời điểm hiện tại (giờ & thứ theo múi giờ Việt Nam) có nằm trong giờ làm việc của lễ tân không
 */
const isWithinReceptionistSchedule = (
    workingHoursStr = '07:30-19:30',
    workingWeekdays = [1, 2, 3, 4, 5, 6]
) => {
    const now = new Date();
    const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
    const day = new Date(`${dateStr}T12:00:00+07:00`).getUTCDay();
    const isoWeekday = day === 0 ? 7 : day;

    if (Array.isArray(workingWeekdays) && workingWeekdays.length > 0) {
        if (!workingWeekdays.includes(isoWeekday)) {
            return false;
        }
    }

    const match = String(workingHoursStr || '').match(
        /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/
    );
    if (!match) return true;

    const startMin = Number(match[1]) * 60 + Number(match[2]);
    const endMin = Number(match[3]) * 60 + Number(match[4]);

    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    })
        .format(now)
        .split(':')
        .map(Number);
    const nowMin = (parts[0] === 24 ? 0 : parts[0]) * 60 + parts[1];

    if (endMin >= startMin) {
        return nowMin >= startMin && nowMin <= endMin;
    }
    return nowMin >= startMin || nowMin <= endMin;
};

/**
 * Quét và tự động chuyển các hội thoại đang waiting_staff quá 5 phút chưa có lễ tân claim sang callback_pending
 */
export const expireStaleWaitingConversations = async (
    timeoutMinutes = WAITING_STAFF_TIMEOUT_MINUTES
) => {
    const staleIds = await aiModel.listStaleWaitingConversationIds(timeoutMinutes);
    if (staleIds.length === 0) return 0;

    const activeStaffIds = await aiModel.listActiveReceptionistUserIds();
    let transitionedCount = 0;

    for (const convId of staleIds) {
        const transitioned = await runInTransaction(async (connection) => {
            const conv = await aiModel.findConversationByIdForUpdate(convId, connection);
            if (!conv || conv.mode !== 'waiting_staff') return false;
            if (Number(conv.waiting_seconds || 0) < timeoutMinutes * 60) return false;

            const phone = conv.contact_phone || conv.user_phone || null;
            const systemText = phone
                ? `Hiện lễ tân chưa thể tiếp nhận sau ${timeoutMinutes} phút. Hệ thống đã chuyển sang chế độ chờ gọi lại và lưu số điện thoại ${phone} để lễ tân phản hồi sớm nhất.`
                : `Hiện lễ tân chưa thể tiếp nhận sau ${timeoutMinutes} phút. Vui lòng để lại số điện thoại để lễ tân liên hệ phản hồi bạn sớm nhất.`;

            await aiModel.updateConversationHandoff(
                convId,
                {
                    mode: 'callback_pending',
                    contactPhone: phone
                },
                connection
            );

            await aiModel.createMessage(connection, {
                conversationId: convId,
                role: 'system',
                content: systemText,
                safetyFlag: 'none'
            });

            for (const staffId of activeStaffIds) {
                await notificationModel.create(connection, {
                    userId: staffId,
                    type: 'chat_callback_request',
                    title: `Hội thoại #${convId} quá ${timeoutMinutes} phút chưa tiếp nhận`,
                    body: `Đã chuyển sang chờ gọi lại${phone ? ` (SĐT: ${phone})` : ''}: ${conv.handoff_reason || 'Khách cần hỗ trợ'}`.slice(
                        0,
                        300
                    )
                });
            }

            return true;
        });

        if (transitioned) transitionedCount += 1;
    }

    return transitionedCount;
};

// Bộ quét nền mỗi 60 giây (unref để không giữ tiến trình khi tắt server/test)
setInterval(() => {
    expireStaleWaitingConversations().catch((err) => {
        console.warn('[AI Chat] Lỗi quét waiting_staff timeout:', err?.message || err);
    });
}, 60 * 1000).unref();

/**
 * Cập nhật nhịp heartbeat online/offline của lễ tân trực chat (POST /api/ai/staff/heartbeat)
 */
export const updateStaffHeartbeat = async (currentUser, online = true) => {
    await aiModel.touchStaffHeartbeat(currentUser.id, online);
    return {
        userId: currentUser.id,
        online: Boolean(online),
        ttlSeconds: STAFF_HEARTBEAT_TTL_SECONDS
    };
};

/**
 * Chuẩn hóa đối tượng tin nhắn trả về cho API
 */
const formatMessageRow = (m) => ({
    id: m.id,
    role: m.role,
    senderUserId: m.sender_user_id ?? null,
    senderName: m.sender_name ?? null,
    content: m.content,
    safetyFlag: m.safety_flag,
    createdAt: m.created_at
});

/**
 * Tạo phiên hội thoại AI mới gắn với consent hợp lệ, tự động gửi tin nhắn chào và gợi ý nhanh (kiểu Shopee)
 */
export const createConversation = async (body, sessionKey, currentUser = null) => {
    const consentId = Number(body.consentId);
    const effectiveSessionKey = currentUser?.id ? null : toNullableTrimmed(sessionKey);

    const consent = await aiModel.findConsentById(consentId);
    if (!consent) {
        throw createHttpError('Không tìm thấy bản ghi đồng ý sử dụng AI (consentId)', 404);
    }

    assertOwnerMatches(consent, currentUser, effectiveSessionKey);

    if (consent.revoked_at) {
        throw createHttpError(
            'Đồng ý sử dụng AI đã bị thu hồi. Vui lòng xác nhận đồng ý mới để bắt đầu hội thoại.',
            403
        );
    }

    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const welcomeText =
        `Xin chào! Mình là trợ lý của ${clinicSettings.clinicName}. ` +
        `Mình có thể hỗ trợ tra cứu thông tin phòng khám, giải đáp câu hỏi sức khỏe mức tham khảo, đặt lịch khám hoặc kết nối trực tiếp với lễ tân. ` +
        `Bạn cần hỗ trợ nội dung nào hôm nay?`;

    const { convId, welcomeMsgId } = await runInTransaction(async (connection) => {
        const id = await aiModel.createConversation(connection, {
            userId: currentUser?.id || null,
            sessionKey: effectiveSessionKey,
            consentId
        });
        const msgId = await aiModel.createMessage(connection, {
            conversationId: id,
            role: 'assistant',
            content: welcomeText,
            safetyFlag: 'none'
        });
        return { convId: id, welcomeMsgId: msgId };
    });

    const [created, welcomeMessage] = await Promise.all([
        aiModel.findConversationById(convId),
        aiModel.findMessageById(welcomeMsgId)
    ]);

    return {
        id: created.id,
        userId: created.user_id,
        sessionKey: created.session_key,
        consentId: created.consent_id,
        mode: created.mode,
        createdAt: created.created_at,
        expiresAt: created.expires_at,
        welcomeMessage: formatMessageRow(welcomeMessage),
        quickReplies: DEFAULT_QUICK_REPLIES
    };
};

/**
 * Lấy danh sách hội thoại AI của đúng người dùng hoặc session khách (GET /api/ai/conversations)
 */
export const listConversations = async (sessionKey, currentUser = null) => {
    if (!currentUser?.id && !toNullableTrimmed(sessionKey)) {
        throw createHttpError('Khách chưa đăng nhập cần truyền query sessionKey', 400);
    }

    const rows = await aiModel.listConversationsByOwner({
        userId: currentUser?.id || null,
        sessionKey: currentUser?.id ? null : sessionKey.trim()
    });

    return rows.map((r) => ({
        id: r.id,
        consentId: r.consent_id,
        mode: r.mode,
        assignedStaffId: r.assigned_staff_id ?? null,
        assignedStaffName: r.assigned_staff_name ?? null,
        messageCount: Number(r.message_count || 0),
        lastMessage: r.last_message ?? null,
        createdAt: r.created_at,
        expiresAt: r.expires_at
    }));
};

/**
 * Lấy danh sách tin nhắn trong 1 hội thoại (chủ phiên chat HOẶC Lễ tân / Admin xem lịch sử hỗ trợ)
 */
export const listConversationMessages = async (conversationId, sessionKey, currentUser = null) => {
    await expireStaleWaitingConversations();

    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại AI', 404);
    }

    const isStaffViewer = currentUser && ['receptionist', 'admin'].includes(currentUser.role);
    if (!isStaffViewer) {
        assertOwnerMatches(conv, currentUser, sessionKey);
    }

    const rows = await aiModel.listMessagesByConversationId(conversationId);
    return rows.map(formatMessageRow);
};

/**
 * Xây dựng system prompt ràng buộc ngữ cảnh phòng khám thật (RAG) cho Gemini API
 */
const buildGeminiSystemPrompt = ({
    clinicSettings,
    specialties,
    allKnowledge,
    safetyFlag,
    bookingSuggestion
}) => {
    const knowledgeBlock = allKnowledge
        .slice(0, 15)
        .map((k) => `- [${k.topic}] ${k.title}: ${k.content}`)
        .join('\n');

    const specialtyBlock = specialties
        .map((s) => `- ID ${s.id}: ${s.name}${s.description ? ` (${s.description})` : ''}`)
        .join('\n');

    let bookingBlock = 'Chưa kiểm tra khung giờ trống cụ thể cho lượt này.';
    if (bookingSuggestion) {
        const slotList =
            bookingSuggestion.availableSlots.length > 0
                ? bookingSuggestion.availableSlots.map((s) => s.time).join(', ')
                : 'Hết lịch trống trong ngày này';
        bookingBlock =
            `Chuyên khoa gợi ý: ${bookingSuggestion.specialty.name} (ID ${bookingSuggestion.specialty.id})\n` +
            `Ngày kiểm tra: ${bookingSuggestion.date}\n` +
            `Các khung giờ còn trống thực tế trong hệ thống: ${slotList}`;
    }

    return [
        `Bạn là trợ lý ảo thân thiện của ${clinicSettings.clinicName}.`,
        `QUY TẮC BẮT BUỘC:`,
        `1. Trả lời bằng tiếng Việt tự nhiên, ngắn gọn, lịch sự, dễ hiểu.`,
        `2. Trả lời bằng văn bản thuần (plain text), TUYỆT ĐỐI KHÔNG dùng ký tự Markdown như **, *, #, hay dấu nháy ngược.`,
        `3. TUYỆT ĐỐI KHÔNG chẩn đoán xác định bệnh và KHÔNG kê đơn thuốc hay liều lượng thuốc thay bác sĩ.${safetyFlag === 'warning' ? ' (Lượt này người dùng đang hỏi chẩn đoán/thuốc — hãy từ chối khéo và khuyên đặt lịch khám bác sĩ.)' : ''}`,
        `4. Chỉ trả lời thông tin phòng khám dựa trên dữ liệu thực tế dưới đây; không tự bịa giá tiền, giờ mở cửa hay khung giờ trống.`,
        `5. Nếu người dùng muốn đặt lịch khám và có danh sách giờ trống bên dưới, hãy liệt kê đúng các khung giờ đó và mời họ chọn 1 khung giờ (kèm họ tên + SĐT nếu chưa đăng nhập) để xác nhận đặt lịch ngay.`,
        `6. Hệ thống CÓ hỗ trợ chuyển chat sang lễ tân trực tiếp và đặt lịch khám; nếu khách cần hỗ trợ chuyên sâu hoặc gặp nhân viên, hãy hướng dẫn họ bấm nút "Gặp lễ tân".`,
        ``,
        `THÔNG TIN PHÒNG KHÁM:`,
        `- Tên: ${clinicSettings.clinicName}`,
        `- Địa chỉ: ${clinicSettings.address || 'Chưa cập nhật'}`,
        `- Hotline: ${clinicSettings.hotlineDisplay}`,
        `- Giờ làm việc lễ tân: ${clinicSettings.receptionistWorkingHours || clinicSettings.sosHours}`,
        `- Chính sách hủy lịch trước tối thiểu: ${clinicSettings.minCancelHours} giờ`,
        ``,
        `DANH SÁCH CHUYÊN KHOA ĐANG MỞ:`,
        specialtyBlock || '- Chưa có dữ liệu chuyên khoa',
        ``,
        `KHO TRI THỨC PHÒNG KHÁM (clinic_knowledge):`,
        knowledgeBlock || '- Chưa có dữ liệu tri thức bổ sung',
        ``,
        `DỮ LIỆU SLOT ĐẶT LỊCH THỰC TẾ:`,
        bookingBlock
    ].join('\n');
};

/**
 * Gọi Gemini API với ngữ cảnh phòng khám + lịch sử hội thoại gần nhất (tự trả về null nếu thiếu key hoặc lỗi mạng để fallback)
 */
const generateGeminiReply = async ({
    systemPrompt,
    historyMessages,
    userContent
}) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;

    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const contents = [
        ...historyMessages
            .filter((m) => ['user', 'assistant', 'staff'].includes(m.role))
            .slice(-8)
            .map((m) => ({
                role: m.role === 'user' ? 'user' : 'model',
                parts: [{ text: String(m.content || '') }]
            })),
        {
            role: 'user',
            parts: [{ text: userContent }]
        }
    ];

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
            },
            body: JSON.stringify({
                systemInstruction: {
                    parts: [{ text: systemPrompt }]
                },
                contents,
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 600
                }
            }),
            signal: controller.signal
        });

        if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            const errMsg = errJson?.error?.message || errJson?.error?.status || 'Unknown error';
            console.warn(
                `[AI Gemini] model=${model} HTTP ${res.status} (${errMsg}) — chuyển sang fallback nội bộ`
            );
            return null;
        }

        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || '')
            .join('')
            .trim();

        return text || null;
    } catch (err) {
        console.warn(`[AI Gemini] Lỗi kết nối (${err?.name || 'Error'}) — chuyển sang fallback nội bộ`);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
};

/**
 * Gửi tin nhắn cho trợ lý AI (POST /api/ai/conversations/:id/messages):
 * - Chạy lớp quy tắc an toàn (emergency / warning / none); ca cấp cứu luôn chặn ngay tại Backend
 * - Nhận diện nhu cầu đặt lịch -> gợi ý chuyên khoa + kiểm tra slot trống thật từ appointmentServices.getAvailableSlots
 * - Gọi Gemini API (Hybrid RAG với clinic_knowledge + lịch sử hội thoại + slot thật) nếu có GEMINI_API_KEY, tự fallback về bộ quy tắc nội bộ nếu chưa cấu hình
 */
export const sendMessage = async (conversationId, body, sessionKey, currentUser = null) => {
    await expireStaleWaitingConversations();

    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại AI', 404);
    }

    assertOwnerMatches(conv, currentUser, sessionKey);

    if (conv.consent_revoked_at) {
        throw createHttpError(
            'Bạn đã thu hồi đồng ý sử dụng AI cho phiên này. Vui lòng tạo phiên mới nếu muốn tiếp tục.',
            403
        );
    }

    if (conv.mode === 'closed') {
        throw createHttpError('Phiên hội thoại này đã kết thúc. Vui lòng tạo phiên mới để tiếp tục.', 400);
    }

    const userContent = body.content.trim();
    const safetyFlag = evaluateSafetyRule(userContent);

    // Khởi chạy đồng thời: nạp cấu hình phòng khám, chuyên khoa, kho tri thức và lịch sử tin nhắn làm ngữ cảnh RAG
    const [clinicSettings, specialties, allKnowledge, historyMessages] = await Promise.all([
        clinicSettingServices.getClinicSettings(),
        specialtyModel.findAll({ includeInactive: false }),
        aiModel.listKnowledge({ includeInactive: false }),
        aiModel.listMessagesByConversationId(conversationId)
    ]);

    let assistantReply = '';
    let actionHint = null;
    let bookingSuggestion = null;
    let replySource = 'rule_fallback';

    if (safetyFlag === 'emergency') {
        // Nhánh 1: Phát hiện dấu hiệu cấp cứu -> chặn AI thông thường, trả cảnh báo SOS và báo khẩn cho lễ tân
        const emergencyText =
            `CẢNH BÁO KHẨN CẤP: Mô tả của bạn có dấu hiệu nguy hiểm cần hỗ trợ y tế ngay lập tức. ` +
            `Vui lòng gọi ngay cấp cứu ${clinicSettings.emergencyTel} hoặc bấm nút SOS khẩn cấp của ${clinicSettings.clinicName} (Hotline: ${clinicSettings.hotlineDisplay}).`;
        actionHint = {
            type: 'sos',
            emergencyTel: clinicSettings.emergencyTel,
            hotlineDisplay: clinicSettings.hotlineDisplay
        };

        const { userMsgId, systemMsgId } = await runInTransaction(async (connection) => {
            const uId = await aiModel.createMessage(connection, {
                conversationId,
                role: 'user',
                content: userContent,
                safetyFlag: 'emergency'
            });
            const sId = await aiModel.createMessage(connection, {
                conversationId,
                role: 'system',
                content: emergencyText,
                safetyFlag: 'emergency'
            });
            return { userMsgId: uId, systemMsgId: sId };
        });

        const notifyIds = conv.assigned_staff_id
            ? [Number(conv.assigned_staff_id)]
            : await aiModel.listOnlineReceptionistUserIds(STAFF_HEARTBEAT_TTL_SECONDS);
        const fallbackIds = notifyIds.length ? notifyIds : await aiModel.listActiveReceptionistUserIds();
        for (const staffId of fallbackIds) {
            await notificationModel.create(undefined, {
                userId: staffId,
                type: 'chat_emergency',
                title: `KHẨN CẤP 115 trong hội thoại #${conversationId}`,
                body: userContent.slice(0, 200)
            });
        }

        const [userMessage, systemMessage] = await Promise.all([
            aiModel.findMessageById(userMsgId),
            aiModel.findMessageById(systemMsgId)
        ]);
        return {
            mode: conv.mode,
            safetyFlag: 'emergency',
            replySource: 'safety_guard',
            actionHint,
            bookingSuggestion: null,
            userMessage: formatMessageRow(userMessage),
            assistantMessage: formatMessageRow(systemMessage)
        };
    } else if (conv.mode === 'staff' || conv.mode === 'waiting_staff') {
        // Khi đang chờ lễ tân hoặc lễ tân đã tiếp quản: chỉ lưu tin nhắn và báo lễ tân, AI không trả lời
        const userMsgId = await aiModel.createMessage(undefined, {
            conversationId,
            role: 'user',
            content: userContent,
            safetyFlag
        });

        const notifyIds =
            conv.mode === 'staff' && conv.assigned_staff_id
                ? [Number(conv.assigned_staff_id)]
                : await aiModel.listOnlineReceptionistUserIds(STAFF_HEARTBEAT_TTL_SECONDS);
        for (const staffId of notifyIds) {
            await notificationModel.create(undefined, {
                userId: staffId,
                type: 'chat_new_message',
                title:
                    conv.mode === 'staff'
                        ? `Tin nhắn mới từ hội thoại #${conversationId}`
                        : `Tin nhắn mới khi đang chờ lễ tân #${conversationId}`,
                body: userContent.slice(0, 200)
            });
        }

        const userMessage = await aiModel.findMessageById(userMsgId);
        return {
            mode: conv.mode,
            safetyFlag,
            replySource: conv.mode === 'staff' ? 'staff_mode' : 'waiting_staff_mode',
            actionHint: { type: conv.mode === 'staff' ? 'in_staff_chat' : 'waiting_staff' },
            bookingSuggestion: null,
            userMessage: formatMessageRow(userMessage),
            assistantMessage: null
        };
    } else if (conv.mode === 'bot' && isHandoffIntent(userContent)) {
        // Người dùng chủ động yêu cầu gặp lễ tân -> chuyển ngay sang luồng handoff
        await aiModel.createMessage(undefined, {
            conversationId,
            role: 'user',
            content: userContent,
            safetyFlag
        });
        const handoffResult = await requestReceptionistHandoff(
            conversationId,
            { reason: userContent },
            sessionKey,
            currentUser
        );
        return {
            mode: handoffResult.mode,
            safetyFlag,
            replySource: 'handoff',
            actionHint: handoffResult.requiresPhoneForCallback
                ? {
                      type: 'collect_callback_phone',
                      workingHours: clinicSettings.receptionistWorkingHours
                  }
                : { type: 'waiting_staff' },
            bookingSuggestion: null,
            handoff: handoffResult,
            assistantMessage: handoffResult.systemMessage
        };
    } else {
        // Khi mode === 'bot' hoặc 'callback_pending' (ngoài giờ / chưa có lễ tân trực): AI tiếp tục trả lời hỗ trợ
        if (conv.mode === 'callback_pending') {
            actionHint = { type: 'callback_pending' };
        }
        const norm = normalizeText(userContent);
        const matchedSpecialty = matchSpecialtyFromMessage(userContent, specialties);
        const isBookingIntent = BOOKING_INTENT_KEYWORDS.some((kw) => norm.includes(kw));

        // Nếu người dùng hỏi đặt lịch HOẶC có warning muốn chẩn đoán/kê đơn -> gợi ý đặt lịch khám bác sĩ kèm slot trống thật
        if (isBookingIntent || (safetyFlag === 'warning' && matchedSpecialty)) {
            let targetDate = extractRequestedDateFromMessage(userContent);
            const targetSpecialty = matchedSpecialty || specialties[0] || null;

            if (targetSpecialty) {
                let slots = await appointmentServices.getAvailableSlots({
                    specialtyId: Number(targetSpecialty.id),
                    date: targetDate
                });
                let openSlots = slots.filter((s) => s.available);

                // Nếu hôm nay đã hết slot thì tự động kiểm tra tiếp ngày mai cho tiện người dùng
                if (openSlots.length === 0 && targetDate === getVnDateOffset(0)) {
                    const tomorrow = getVnDateOffset(1);
                    const tomorrowSlots = await appointmentServices.getAvailableSlots({
                        specialtyId: Number(targetSpecialty.id),
                        date: tomorrow
                    });
                    const tomorrowOpen = tomorrowSlots.filter((s) => s.available);
                    if (tomorrowOpen.length > 0) {
                        targetDate = tomorrow;
                        openSlots = tomorrowOpen;
                    }
                }

                bookingSuggestion = {
                    intent: 'booking',
                    specialty: {
                        id: Number(targetSpecialty.id),
                        name: targetSpecialty.name
                    },
                    date: targetDate,
                    availableSlots: openSlots.map((s) => ({
                        time: s.time,
                        label: s.label
                    }))
                };

                actionHint = { type: 'book_appointment' };
            }
        }

        if (!actionHint && safetyFlag === 'warning') {
            actionHint = {
                type: 'book_appointment',
                specialties: specialties.map((s) => ({ id: Number(s.id), name: s.name }))
            };
        }

        // Ưu tiên gọi Gemini API với ngữ cảnh thật của phòng khám (RAG) để trả lời tự nhiên theo mọi câu hỏi
        const systemPrompt = buildGeminiSystemPrompt({
            clinicSettings,
            specialties,
            allKnowledge,
            safetyFlag,
            bookingSuggestion
        });
        const geminiText = await generateGeminiReply({
            systemPrompt,
            historyMessages,
            userContent
        });

        if (geminiText) {
            assistantReply = stripMarkdown(geminiText);
            replySource = 'gemini';
        } else {
            // Fallback nội bộ nếu chưa cấu hình GEMINI_API_KEY hoặc mất kết nối
            if (bookingSuggestion) {
                const openSlots = bookingSuggestion.availableSlots;
                const slotSummary =
                    openSlots.length > 0
                        ? `Các khung giờ còn trống ngày ${bookingSuggestion.date}: ${openSlots.map((s) => s.time).join(', ')}. Bạn có thể chọn trực tiếp một khung giờ để đặt lịch ngay tại đây!`
                        : `Hiện ngày ${bookingSuggestion.date} đã kín lịch chuyên khoa ${bookingSuggestion.specialty.name}. Bạn có thể chọn ngày khác hoặc đăng ký danh sách chờ.`;

                assistantReply =
                    safetyFlag === 'warning'
                        ? `Trợ lý AI không thể chẩn đoán bệnh hoặc kê đơn thuốc thay bác sĩ. Với nhu cầu của bạn, mình gợi ý đặt lịch khám chuyên khoa ${bookingSuggestion.specialty.name}. ${slotSummary}`
                        : `Mình đã kiểm tra lịch trống cho chuyên khoa ${bookingSuggestion.specialty.name}. ${slotSummary}`;
            } else if (safetyFlag === 'warning') {
                assistantReply =
                    `Trợ lý AI chỉ cung cấp thông tin hỗ trợ của ${clinicSettings.clinicName}, không thể chẩn đoán bệnh hoặc kê đơn thuốc thay bác sĩ. ` +
                    `Bạn nên đặt lịch khám trực tiếp để bác sĩ thăm khám và tư vấn an toàn. Bạn muốn khám chuyên khoa nào và vào ngày nào để mình kiểm tra giờ trống giúp nhé?`;
            } else {
                const matchedKnowledge = findRelevantKnowledgeEntries(userContent, allKnowledge);
                if (matchedKnowledge.length > 0) {
                    assistantReply = matchedKnowledge
                        .map((k) => `${k.title}: ${k.content}`)
                        .join('\n\n');
                } else if (
                    norm.includes('giờ làm') ||
                    norm.includes('mở cửa') ||
                    norm.includes('địa chỉ') ||
                    norm.includes('hotline') ||
                    norm.includes('liên hệ')
                ) {
                    assistantReply =
                        `${clinicSettings.clinicName} — Địa chỉ: ${clinicSettings.address || 'Đang cập nhật'}. ` +
                        `Hotline: ${clinicSettings.hotlineDisplay}. Khung giờ trực hỗ trợ: ${clinicSettings.sosHours}. ` +
                        `Bạn cần mình hỗ trợ kiểm tra lịch trống và đặt lịch khám không?`;
                } else {
                    const specNames = specialties.map((s) => s.name).join(', ');
                    assistantReply =
                        `Xin chào! Mình là trợ lý thông tin của ${clinicSettings.clinicName}. ` +
                        `Mình có thể hỗ trợ tra cứu thông tin phòng khám (giờ làm việc, quy trình, bảng giá) và kiểm tra khung giờ trống để đặt lịch khám` +
                        (specNames ? ` các chuyên khoa: ${specNames}. ` : '. ') +
                        `Bạn muốn hỏi thông tin gì hoặc muốn đặt lịch khám chuyên khoa nào vào ngày nào?`;
                }
            }
        }
    }

    // Lưu đồng thời tin nhắn người dùng và phản hồi của AI trong một transaction
    const { userMsgId, assistantMsgId } = await runInTransaction(async (connection) => {
        const uId = await aiModel.createMessage(connection, {
            conversationId,
            role: 'user',
            content: userContent,
            safetyFlag
        });
        const aId = await aiModel.createMessage(connection, {
            conversationId,
            role: 'assistant',
            content: assistantReply,
            safetyFlag
        });
        return { userMsgId: uId, assistantMsgId: aId };
    });

    const [userMessage, assistantMessage] = await Promise.all([
        aiModel.findMessageById(userMsgId),
        aiModel.findMessageById(assistantMsgId)
    ]);

    return {
        mode: conv.mode,
        safetyFlag,
        replySource,
        actionHint,
        bookingSuggestion,
        userMessage: formatMessageRow(userMessage),
        assistantMessage: formatMessageRow(assistantMessage)
    };
};

/**
 * Chuyển cuộc trò chuyện cho lễ tân (POST /api/ai/conversations/:id/handoff):
 * - Dùng giờ làm việc riêng của lễ tân (receptionistWorkingHours + workingWeekdays) VÀ heartbeat lễ tân online
 * - Trong giờ làm + có lễ tân online: mode -> 'waiting_staff' (quá 5 phút chưa claim tự chuyển callback_pending)
 * - Ngoài giờ làm HOẶC không có lễ tân online: mode -> 'callback_pending', ghi nhận SĐT & câu hỏi để phản hồi sau
 */
export const requestReceptionistHandoff = async (
    conversationId,
    body = {},
    sessionKey,
    currentUser = null
) => {
    await expireStaleWaitingConversations();

    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại AI', 404);
    }

    assertOwnerMatches(conv, currentUser, sessionKey);

    const clinicSettings = await clinicSettingServices.getClinicSettings();
    const workingHours = clinicSettings.receptionistWorkingHours || '07:30-19:30';
    const withinSchedule = isWithinReceptionistSchedule(
        workingHours,
        clinicSettings.workingWeekdays
    );
    const [onlineReceptionistIds, activeReceptionistIds] = await Promise.all([
        aiModel.listOnlineReceptionistUserIds(STAFF_HEARTBEAT_TTL_SECONDS),
        aiModel.listActiveReceptionistUserIds()
    ]);

    const isReceptionistOnDuty = withinSchedule && onlineReceptionistIds.length > 0;

    const contactName =
        toNullableTrimmed(body.contactName ?? body.fullName) ||
        conv.contact_name ||
        conv.user_full_name ||
        null;
    const rawPhone = body.contactPhone ?? body.phone;
    const contactPhone = rawPhone
        ? String(rawPhone).trim().replace(/[\s.-]/g, '')
        : conv.contact_phone || conv.user_phone || null;
    const reason =
        toNullableTrimmed(body.reason ?? body.question) ||
        conv.handoff_reason ||
        'Người dùng yêu cầu gặp lễ tân hỗ trợ';

    const nextMode = isReceptionistOnDuty ? 'waiting_staff' : 'callback_pending';
    const requiresPhoneForCallback = !isReceptionistOnDuty && !contactPhone;

    let systemText;
    if (isReceptionistOnDuty) {
        systemText =
            `Cuộc trò chuyện đã được chuyển tới lễ tân ${clinicSettings.clinicName}. ` +
            `Vui lòng chờ nhân viên tiếp nhận trong giây lát (hoặc bấm "Hủy, quay lại trợ lý AI" nếu muốn tiếp tục hỏi trợ lý).`;
    } else if (contactPhone) {
        systemText = !withinSchedule
            ? `Hiện ngoài giờ làm việc của lễ tân (${workingHours}). Hệ thống đã ghi nhận câu hỏi và số điện thoại ${contactPhone} của bạn để lễ tân liên hệ phản hồi sớm nhất trong ca làm việc tiếp theo.`
            : `Hiện chưa có lễ tân trực tuyến trên kênh chat. Hệ thống đã ghi nhận câu hỏi và số điện thoại ${contactPhone} của bạn để lễ tân liên hệ phản hồi sớm nhất.`;
    } else {
        systemText = !withinSchedule
            ? `Hiện ngoài giờ làm việc của lễ tân (${workingHours}). Vui lòng để lại số điện thoại liên hệ để lễ tân phòng khám gọi lại hỗ trợ bạn ngay khi vào ca.`
            : `Hiện chưa có lễ tân trực tuyến trên kênh chat. Vui lòng để lại số điện thoại liên hệ để lễ tân phòng khám gọi lại hỗ trợ bạn sớm nhất.`;
    }

    const notifyTargets = isReceptionistOnDuty ? onlineReceptionistIds : activeReceptionistIds;

    const systemMsgId = await runInTransaction(async (connection) => {
        await aiModel.updateConversationHandoff(
            conversationId,
            {
                mode: nextMode,
                contactName,
                contactPhone,
                handoffReason: reason,
                setHandoffAtNow: true
            },
            connection
        );

        const msgId = await aiModel.createMessage(connection, {
            conversationId,
            role: 'system',
            content: systemText,
            safetyFlag: 'none'
        });

        for (const staffId of notifyTargets) {
            await notificationModel.create(connection, {
                userId: staffId,
                type: isReceptionistOnDuty ? 'chat_handoff' : 'chat_callback_request',
                title: isReceptionistOnDuty
                    ? `Yêu cầu hỗ trợ trực tiếp #${conversationId}`
                    : `Yêu cầu gọi lại #${conversationId}`,
                body: `${contactName || 'Khách'}${contactPhone ? ` (${contactPhone})` : ''}: ${reason}`.slice(
                    0,
                    300
                )
            });
        }

        return msgId;
    });

    const systemMessage = await aiModel.findMessageById(systemMsgId);
    return {
        conversationId,
        mode: nextMode,
        isReceptionistOnDuty,
        withinWorkingHours: withinSchedule,
        onlineReceptionistCount: onlineReceptionistIds.length,
        requiresPhoneForCallback,
        workingHours,
        contactName,
        contactPhone,
        reason,
        systemMessage: formatMessageRow(systemMessage)
    };
};

/**
 * Lễ tân / Admin xem danh sách hội thoại đang chờ hỗ trợ, đang trao đổi hoặc chờ gọi lại (GET /api/ai/staff/conversations)
 */
export const listStaffConversations = async (filters) => {
    await expireStaleWaitingConversations();

    const rows = await aiModel.listConversationsForStaff(filters);
    return rows.map((r) => ({
        id: r.id,
        userId: r.user_id ?? null,
        customerName: r.contact_name || r.user_full_name || 'Khách vãng lai',
        customerPhone: r.contact_phone || r.user_phone || null,
        mode: r.mode,
        assignedStaffId: r.assigned_staff_id ?? null,
        assignedStaffName: r.assigned_staff_name ?? null,
        handoffReason: r.handoff_reason,
        handoffAt: r.handoff_at,
        messageCount: Number(r.message_count || 0),
        lastMessage: r.last_message ?? null,
        createdAt: r.created_at
    }));
};

/**
 * Lễ tân nhận tiếp quản cuộc trò chuyện (POST /api/ai/conversations/:id/claim)
 * Khóa dòng (FOR UPDATE) trong transaction để chặn tuyệt đối 2 lễ tân cùng claim một hội thoại
 */
export const claimConversationByStaff = async (conversationId, currentUser) => {
    await expireStaleWaitingConversations();

    const msgId = await runInTransaction(async (connection) => {
        const conv = await aiModel.findConversationByIdForUpdate(conversationId, connection);
        if (!conv) {
            throw createHttpError('Không tìm thấy hội thoại', 404);
        }

        if (conv.mode === 'closed') {
            throw createHttpError('Cuộc trò chuyện này đã đóng, không thể tiếp nhận', 400);
        }

        if (conv.mode === 'staff') {
            if (Number(conv.assigned_staff_id) === Number(currentUser.id)) {
                return null;
            }
            throw createHttpError(
                `Cuộc trò chuyện này đã được lễ tân ${conv.assigned_staff_name || `#${conv.assigned_staff_id}`} tiếp nhận`,
                409
            );
        }

        await aiModel.updateConversationHandoff(
            conversationId,
            {
                mode: 'staff',
                assignedStaffId: currentUser.id
            },
            connection
        );

        const id = await aiModel.createMessage(connection, {
            conversationId,
            role: 'system',
            senderUserId: currentUser.id,
            content: `Nhân viên lễ tân đã tiếp nhận và tham gia cuộc trò chuyện để hỗ trợ bạn.`,
            safetyFlag: 'none'
        });

        if (conv.user_id) {
            await notificationModel.create(connection, {
                userId: conv.user_id,
                type: 'chat_staff_joined',
                title: 'Lễ tân đã tham gia khung chat hỗ trợ',
                body: `Nhân viên lễ tân đã tiếp nhận hội thoại #${conversationId} của bạn.`
            });
        }

        return id;
    });

    const [updated, systemMessage] = await Promise.all([
        aiModel.findConversationById(conversationId),
        msgId ? aiModel.findMessageById(msgId) : Promise.resolve(null)
    ]);

    return {
        id: updated.id,
        mode: updated.mode,
        assignedStaffId: updated.assigned_staff_id,
        assignedStaffName: updated.assigned_staff_name,
        systemMessage: systemMessage ? formatMessageRow(systemMessage) : null
    };
};

/**
 * Lễ tân nhắn tin trực tiếp với khách hàng trong hội thoại (POST /api/ai/conversations/:id/staff-messages)
 */
export const sendStaffMessage = async (conversationId, body, currentUser) => {
    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại', 404);
    }

    const content = body.content.trim();
    const msgId = await runInTransaction(async (connection) => {
        if (conv.mode !== 'staff' || !conv.assigned_staff_id) {
            await aiModel.updateConversationHandoff(
                conversationId,
                {
                    mode: 'staff',
                    assignedStaffId: conv.assigned_staff_id || currentUser.id
                },
                connection
            );
        }

        const id = await aiModel.createMessage(connection, {
            conversationId,
            role: 'staff',
            senderUserId: currentUser.id,
            content,
            safetyFlag: 'none'
        });

        if (conv.user_id) {
            await notificationModel.create(connection, {
                userId: conv.user_id,
                type: 'chat_staff_reply',
                title: 'Lễ tân vừa phản hồi tin nhắn của bạn',
                body: content.slice(0, 200)
            });
        }

        return id;
    });

    const msg = await aiModel.findMessageById(msgId);
    return formatMessageRow(msg);
};

/**
 * Lễ tân đóng phiên hỗ trợ hoặc trả hội thoại về lại cho chatbot AI (POST /api/ai/conversations/:id/close)
 */
export const closeOrReturnConversation = async (conversationId, body = {}, currentUser) => {
    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại', 404);
    }

    const returnToBot = body.returnToBot === true;
    const nextMode = returnToBot ? 'bot' : 'closed';
    const note = toNullableTrimmed(body.note);

    const msgId = await runInTransaction(async (connection) => {
        await aiModel.updateConversationHandoff(
            conversationId,
            {
                mode: nextMode,
                assignedStaffId: returnToBot ? null : conv.assigned_staff_id || currentUser.id
            },
            connection
        );

        return aiModel.createMessage(connection, {
            conversationId,
            role: 'system',
            senderUserId: currentUser.id,
            content: returnToBot
                ? 'Phiên hỗ trợ trực tiếp với lễ tân đã kết thúc. Trợ lý AI tiếp tục sẵn sàng hỗ trợ bạn.'
                : `Phiên hỗ trợ đã được hoàn tất và đóng.${note ? ` Ghi chú: ${note}` : ''}`,
            safetyFlag: 'none'
        });
    });

    const systemMessage = await aiModel.findMessageById(msgId);
    return {
        id: conversationId,
        mode: nextMode,
        systemMessage: formatMessageRow(systemMessage)
    };
};

/**
 * Khách hàng hủy yêu cầu gặp lễ tân khi đang chờ và quay lại trợ lý AI (POST /api/ai/conversations/:id/cancel-handoff)
 */
export const cancelHandoffByUser = async (conversationId, sessionKey, currentUser = null) => {
    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại AI', 404);
    }
    assertOwnerMatches(conv, currentUser, sessionKey);

    if (!['waiting_staff', 'callback_pending'].includes(conv.mode)) {
        throw createHttpError('Hội thoại hiện không ở trạng thái chờ lễ tân', 400);
    }

    const msgId = await runInTransaction(async (connection) => {
        await aiModel.updateConversationHandoff(
            conversationId,
            {
                mode: 'bot',
                assignedStaffId: null
            },
            connection
        );
        return aiModel.createMessage(connection, {
            conversationId,
            role: 'system',
            content: 'Đã hủy yêu cầu gặp lễ tân. Trợ lý AI tiếp tục hỗ trợ bạn.',
            safetyFlag: 'none'
        });
    });

    const systemMessage = await aiModel.findMessageById(msgId);
    return {
        id: conversationId,
        mode: 'bot',
        systemMessage: formatMessageRow(systemMessage)
    };
};

/**
 * Đặt lịch khám trực tiếp từ khung chat AI (POST /api/ai/conversations/:id/book)
 * Cho phép cả khách/bệnh nhân TỰ đặt lẫn LỄ TÂN đặt hộ ngay trên hội thoại đang hỗ trợ
 */
export const bookAppointmentFromConversation = async (
    conversationId,
    body,
    sessionKey,
    currentUser = null
) => {
    const conv = await aiModel.findConversationById(conversationId);
    if (!conv) {
        throw createHttpError('Không tìm thấy hội thoại AI', 404);
    }

    const isStaffBooking = currentUser && ['receptionist', 'admin'].includes(currentUser.role);
    if (!isStaffBooking) {
        assertOwnerMatches(conv, currentUser, sessionKey);
        if (conv.consent_revoked_at) {
            throw createHttpError('Phiên hội thoại AI này đã thu hồi đồng ý sử dụng', 403);
        }
    }

    const appointment = await appointmentServices.createAppointment(body, currentUser);

    const confirmText =
        `Đặt lịch thành công! Mã lịch hẹn là ${appointment.appointmentCode} — ` +
        `Chuyên khoa: ${appointment.specialtyName}, Bác sĩ: ${appointment.doctorName}, ` +
        `Thời gian: ${appointment.slotStart} ngày ${appointment.date}.`;

    const msgId = await aiModel.createMessage(undefined, {
        conversationId,
        role: isStaffBooking ? 'staff' : 'assistant',
        senderUserId: isStaffBooking ? currentUser.id : null,
        content: confirmText,
        safetyFlag: 'none'
    });
    const confirmMessage = await aiModel.findMessageById(msgId);

    return {
        appointment,
        assistantMessage: formatMessageRow(confirmMessage)
    };
};
