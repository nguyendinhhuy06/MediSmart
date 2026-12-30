/**
 * MediSmart - AI Assistant Service Layer (Live BE /api/ai/*)
 * Nối trực tiếp Backend Express + MySQL:
 * - POST /api/ai/consents
 * - POST /api/ai/conversations
 * - GET  /api/ai/conversations/:id/messages
 * - POST /api/ai/conversations/:id/messages
 * - POST /api/ai/conversations/:id/handoff
 * Giữ kiểm tra từ khóa cấp cứu 115 ngay phía client (hoạt động cả khi mất mạng).
 */

import { api } from '../api.js';
import { isLoggedIn } from '../auth.js';

/** Khóa lưu sessionKey cho khách vãng lai (chưa đăng nhập) trong sessionStorage */
const AI_SESSION_KEY_STORAGE = 'medismart_ai_session_key';
/** Khóa lưu ID bản ghi đồng ý sử dụng AI (consent) trong sessionStorage */
const AI_CONSENT_ID_STORAGE = 'medismart_ai_consent_id';
/** Khóa lưu ID hội thoại AI đang mở trong sessionStorage */
const AI_ACTIVE_CONV_STORAGE = 'medismart_ai_active_conv_id';

/** Danh sách cụm từ dấu hiệu cấp cứu (đã bỏ dấu) để cảnh báo nhanh 115 phía client */
const RED_FLAG_PHRASES = [
    'dau nguc',
    'tuc nguc',
    'kho tho',
    'tho doc',
    'ngung tho',
    'ngat xiu',
    'bat tinh',
    'chay mau nhieu',
    'xuat huyet',
    'non ra mau',
    'ho ra mau',
    'co giat',
    'dot quy',
    'yeu liet',
    'meo mieng',
    'me man',
    'ngo doc',
    'tu tu',
    'dau bung du doi'
];

/** Biểu thức chính quy phát hiện tiền tố phủ định ("không", "chưa", "hết"...) đứng trước triệu chứng */
const NEGATION_PREFIX_RE =
    /(?:^|\s)(?:khong|khong co|khong bi|khong he|khong thay|khong con|chua|chua tung|het|ko|k)(?:\s+(?:bi|co|cam thay))?$/;

/**
 * Chuẩn hóa chuỗi tiếng Việt: bỏ dấu, chuyển đ/Đ -> d/D, viết thường và gộp khoảng trắng
 * @param {string} input - Chuỗi đầu vào
 * @returns {string} Chuỗi không dấu đã chuẩn hóa
 */
export function normalizeVietnamese(input) {
    return String(input || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Kiểm tra nhanh nội dung tin nhắn có chứa triệu chứng cấp cứu (red flag) không
 * Tách theo vế câu và loại trừ trường hợp người dùng phủ định ("không đau ngực", "chưa khó thở"...)
 * @param {string} text - Nội dung tin nhắn người dùng nhập
 * @returns {{isEmergency: boolean, matchedPhrase: string|null}}
 */
export function detectEmergencyRedFlag(text) {
    const normalized = normalizeVietnamese(text);
    if (!normalized) return { isEmergency: false, matchedPhrase: null };

    const clauses = normalized
        .split(/[,.;!?]+|\b(?:nhung|ma|tuy nhien|nhung ma|con)\b/)
        .map((c) => c.trim())
        .filter(Boolean);

    for (const clause of clauses) {
        const padded = ` ${clause} `;
        for (const phrase of RED_FLAG_PHRASES) {
            const idx = padded.indexOf(` ${phrase} `);
            if (idx === -1) continue;
            const before = padded.slice(0, idx).trim();
            if (NEGATION_PREFIX_RE.test(before)) continue;
            return { isEmergency: true, matchedPhrase: phrase };
        }
    }
    return { isEmergency: false, matchedPhrase: null };
}

/**
 * Đọc sessionKey của phiên AI cho khách vãng lai từ sessionStorage
 * @returns {string|null}
 */
function getStoredSessionKey() {
    try {
        return sessionStorage.getItem(AI_SESSION_KEY_STORAGE) || null;
    } catch {
        return null;
    }
}

/**
 * Lưu sessionKey của phiên AI vào sessionStorage
 * @param {string} key - Mã phiên do Backend cấp
 */
function saveSessionKey(key) {
    if (!key) return;
    try {
        sessionStorage.setItem(AI_SESSION_KEY_STORAGE, key);
    } catch {}
}

/**
 * Đọc ID hội thoại AI đang hoạt động từ sessionStorage
 * @returns {number|null}
 */
function getStoredConvId() {
    try {
        const v = sessionStorage.getItem(AI_ACTIVE_CONV_STORAGE);
        return v ? Number(v) : null;
    } catch {
        return null;
    }
}

/**
 * Lưu hoặc xóa ID hội thoại AI đang hoạt động trong sessionStorage
 * @param {number|string|null} id - ID hội thoại
 */
function saveConvId(id) {
    try {
        if (id) sessionStorage.setItem(AI_ACTIVE_CONV_STORAGE, String(id));
        else sessionStorage.removeItem(AI_ACTIVE_CONV_STORAGE);
    } catch {}
}

/**
 * Gắn query param `sessionKey` vào endpoint GET khi người dùng chưa đăng nhập
 * @param {string} path - Đường dẫn API
 * @returns {string}
 */
function withSessionQuery(path) {
    if (isLoggedIn()) return path;
    const sk = getStoredSessionKey();
    if (!sk) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}sessionKey=${encodeURIComponent(sk)}`;
}

/**
 * Gắn `sessionKey` vào payload body khi người dùng chưa đăng nhập
 * @param {Object} [body={}] - Dữ liệu gửi lên API
 * @returns {Object}
 */
function withSessionBody(body = {}) {
    if (isLoggedIn()) return body;
    const sk = getStoredSessionKey();
    return sk ? { ...body, sessionKey: sk } : body;
}

/**
 * Định dạng thời gian ISO sang giờ:phút theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
 * @param {string} iso - Chuỗi thời gian ISO
 * @returns {string} Chuỗi giờ phút (ví dụ: '14:30')
 */
function formatTimeVn(iso) {
    if (!iso) return '';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(iso));
    } catch {
        return '';
    }
}

/**
 * Ánh xạ trạng thái hội thoại từ Backend sang trạng thái hiển thị trên UI chat widget
 * @param {string} status - Trạng thái từ Backend (bot, waiting_staff, staff, callback_pending, closed)
 * @returns {string} Trạng thái UI tương ứng
 */
function mapBeStatusToUi(status) {
    if (status === 'waiting_staff') return 'waiting_reception';
    if (status === 'staff') return 'in_progress';
    if (status === 'callback_pending') return 'offline_message';
    return status || 'bot';
}

/**
 * Chuẩn hóa đối tượng tin nhắn từ Backend sang định dạng hiển thị của chat widget Frontend
 * @param {Object} m - Bản ghi tin nhắn từ Backend
 * @returns {Object} Tin nhắn đã chuẩn hóa cho UI
 */
function mapBeMessageToUi(m) {
    const role = m.role || m.sender || 'assistant';
    const sender =
        role === 'user' || role === 'patient'
            ? 'patient'
            : role === 'staff' || role === 'receptionist'
              ? 'receptionist'
              : 'bot';
    const meta = m.metadata || {};
    return {
        id: m.id,
        sender,
        senderName:
            sender === 'patient'
                ? 'Bạn'
                : sender === 'receptionist'
                  ? m.senderName || 'Lễ tân'
                  : role === 'system'
                    ? 'Hệ thống'
                    : 'Trợ lý AI',
        text: m.content || m.text || '',
        time: formatTimeVn(m.createdAt || new Date().toISOString()),
        isEmergency: Boolean(
            m.safetyFlag === 'emergency' || m.isRedFlag || meta.isEmergency || meta.redFlag
        ),
        bookingAction: meta.bookingAction || null,
        suggestHandoff: Boolean(meta.suggestHandoff || m.suggestHandoff)
    };
}

/**
 * Gom thông tin hội thoại và danh sách tin nhắn đã map thành state chuẩn cho UI
 * @param {Object} convRow - Thông tin hội thoại từ Backend
 * @param {Array} [messages=[]] - Danh sách tin nhắn thô
 * @returns {Object} State hội thoại dùng trong giao diện chat
 */
function buildConvState(convRow, messages = []) {
    const rawMode = convRow.mode || convRow.status || 'bot';
    return {
        id: convRow.id,
        status: mapBeStatusToUi(rawMode),
        rawStatus: rawMode,
        assignedStaffName: convRow.assignedStaffName || null,
        messages: messages.map(mapBeMessageToUi)
    };
}

/**
 * Đọc ID consent AI đã lưu trong sessionStorage
 * @returns {number|null}
 */
function getStoredConsentId() {
    try {
        const v = sessionStorage.getItem(AI_CONSENT_ID_STORAGE);
        return v ? Number(v) : null;
    } catch {
        return null;
    }
}

/**
 * Lưu ID consent AI vào sessionStorage
 * @param {number|string} id - Mã consent từ Backend
 */
function saveConsentId(id) {
    if (!id) return;
    try {
        sessionStorage.setItem(AI_CONSENT_ID_STORAGE, String(id));
    } catch {}
}

/**
 * Đảm bảo phiên hiện tại đã có bản ghi đồng ý sử dụng AI (consent) và sessionKey (nếu là khách)
 * @returns {Promise<number|null>} ID consent
 */
async function ensureConsentAndSession() {
    const existingConsent = getStoredConsentId();
    if (existingConsent && (isLoggedIn() || getStoredSessionKey())) {
        return existingConsent;
    }
    const res = await api.post('/ai/consents', { consentType: 'ai_chat' });
    if (res?.data?.sessionKey) {
        saveSessionKey(res.data.sessionKey);
    }
    if (res?.data?.id) {
        saveConsentId(res.data.id);
        return Number(res.data.id);
    }
    return null;
}

/**
 * Lấy thông tin hỗ trợ phòng khám (hotline, giờ làm việc) từ API /clinic-settings,
 * tự fallback về giá trị mặc định nếu mất kết nối
 * @returns {Promise<{hotlineDisplay: string, hotlineTel: string, workingHoursText: string}>}
 */
export async function getClinicSupportInfo() {
    try {
        const res = await api.get('/clinic-settings');
        const d = res?.data || {};
        return {
            hotlineDisplay: d.hotlineDisplay || '1900 1234',
            hotlineTel: d.hotlineTel || '19001234',
            workingHoursText: d.workingHours || 'Thứ 2 – Thứ 7: 07:30 – 19:30'
        };
    } catch {
        return {
            hotlineDisplay: '1900 1234',
            hotlineTel: '19001234',
            workingHoursText: 'Thứ 2 – Thứ 7: 07:30 – 19:30'
        };
    }
}

/**
 * Tải lại hội thoại AI đang lưu trong session hoặc khởi tạo hội thoại mới qua POST /api/ai/conversations
 * @returns {Promise<Object>} State hội thoại hiện tại
 */
export async function getOrCreatePatientConversation() {
    const consentId = await ensureConsentAndSession();
    const existingId = getStoredConvId();
    if (existingId) {
        const loaded = await getConversationById(existingId);
        if (loaded) return loaded;
    }

    const res = await api.post('/ai/conversations', withSessionBody({ consentId }));
    const d = res?.data || {};
    if (d.sessionKey) saveSessionKey(d.sessionKey);
    const conv = d.conversation || d;
    if (conv?.id) saveConvId(conv.id);
    const msgs = Array.isArray(d.messages)
        ? d.messages
        : d.welcomeMessage
          ? [d.welcomeMessage]
          : [];
    return buildConvState(conv, msgs);
}

/**
 * Lấy chi tiết và toàn bộ tin nhắn của một hội thoại AI theo ID
 * @param {number} convId - Mã hội thoại
 * @returns {Promise<Object|null>} State hội thoại hoặc null nếu lỗi / không tồn tại
 */
export async function getConversationById(convId) {
    if (!convId) return null;
    try {
        const [msgRes, listRes] = await Promise.all([
            api.get(withSessionQuery(`/ai/conversations/${convId}/messages`)),
            api.get(withSessionQuery('/ai/conversations')).catch(() => null)
        ]);
        const list = Array.isArray(listRes?.data) ? listRes.data : [];
        const convMeta = list.find((c) => Number(c.id) === Number(convId)) || {
            id: convId,
            mode: 'bot'
        };
        const rawMsgs = Array.isArray(msgRes?.data)
            ? msgRes.data
            : Array.isArray(msgRes?.data?.messages)
              ? msgRes.data.messages
              : [];
        return buildConvState(convMeta, rawMsgs);
    } catch {
        return null;
    }
}

/**
 * Đặt lại hội thoại mới bằng cách xóa convId đang lưu và tạo cuộc trò chuyện mới
 * @returns {Promise<Object>} State hội thoại mới
 */
export async function resetPatientConversation() {
    saveConvId(null);
    return getOrCreatePatientConversation();
}

/**
 * Bổ sung cục bộ tin nhắn người dùng và banner cảnh báo cấp cứu 115 vào state hội thoại
 * (hiển thị ngay lập tức kể cả khi mất kết nối mạng)
 * @param {Object|null} conv - State hội thoại hiện tại
 * @param {string} text - Tin nhắn người dùng vừa nhập
 * @returns {Object} State hội thoại mới chứa cảnh báo khẩn cấp
 */
export function recordEmergencyBannerMessage(conv, text) {
    const nowTime = formatTimeVn(new Date().toISOString());
    const nextMsgs = [
        ...(conv?.messages || []),
        { id: `em_u_${Date.now()}`, sender: 'patient', senderName: 'Bạn', text, time: nowTime },
        {
            id: `em_b_${Date.now() + 1}`,
            sender: 'bot',
            senderName: 'Cảnh báo khẩn cấp',
            text: 'Phát hiện dấu hiệu nguy cấp! Vui lòng gọi cấp cứu 115 ngay lập tức hoặc đến cơ sở y tế gần nhất.',
            time: nowTime,
            isEmergency: true
        }
    ];
    return { ...(conv || { id: null, status: 'bot' }), messages: nextMsgs };
}

/**
 * Gửi tin nhắn của bệnh nhân/khách lên AI Backend và tải lại lịch sử tin nhắn mới nhất
 * Nếu chưa có hội thoại hoặc hội thoại đã đóng ('closed') sẽ tự tạo hội thoại mới
 * @param {number|null} convId - Mã hội thoại hiện tại
 * @param {string} text - Nội dung tin nhắn
 * @param {string|null} [currentRawStatus=null] - Trạng thái thô hiện tại của hội thoại
 * @returns {Promise<{conv: Object|null, actionHint: Object|null}>}
 */
export async function sendPatientMessage(convId, text, currentRawStatus = null) {
    if (!convId || currentRawStatus === 'closed') {
        const fresh = await getOrCreatePatientConversation();
        convId = fresh.id;
    }
    const res = await api.post(
        `/ai/conversations/${convId}/messages`,
        withSessionBody({ content: text })
    );
    const updated = await getConversationById(convId);
    return { conv: updated, actionHint: res?.data?.actionHint || null };
}

/**
 * Hủy yêu cầu chuyển tiếp tới lễ tân và đưa hội thoại quay lại chế độ trợ lý AI
 * @param {number} convId - Mã hội thoại
 * @returns {Promise<Object|null>} State hội thoại sau khi hủy handoff
 */
export async function cancelReceptionHandoff(convId) {
    if (!convId) return null;
    await api.post(`/ai/conversations/${convId}/cancel-handoff`, withSessionBody({}));
    return getConversationById(convId);
}

/**
 * Yêu cầu chuyển cuộc trò chuyện từ AI sang nhân viên lễ tân (POST /api/ai/conversations/:id/handoff)
 * @param {number|null} convId - Mã hội thoại
 * @param {Object} [options] - Thông tin liên hệ bổ sung (phone, note)
 * @returns {Promise<{conv: Object|null, online: boolean, clinicInfo: Object}>}
 */
export async function handoffToReception(convId, { phone = null, note = null } = {}) {
    if (!convId) {
        const fresh = await getOrCreatePatientConversation();
        convId = fresh.id;
    }
    const payload = withSessionBody({
        ...(phone ? { contactPhone: phone } : {}),
        ...(note ? { reason: note } : {})
    });
    const res = await api.post(`/ai/conversations/${convId}/handoff`, payload);
    const updated = await getConversationById(convId);
    const clinicInfo = await getClinicSupportInfo();
    const rawStatus = res?.data?.mode || res?.data?.conversation?.mode || res?.data?.status || updated?.rawStatus;
    return {
        conv: updated,
        online: rawStatus !== 'callback_pending',
        clinicInfo
    };
}

/**
 * Gửi lời nhắn ngoại tuyến (kèm SĐT gọi lại) khi lễ tân không trực tuyến
 * @param {number|null} convId - Mã hội thoại
 * @param {Object} params - Thông tin lời nhắn (phone, message)
 * @returns {Promise<Object|null>} State hội thoại sau khi lưu callback_pending
 */
export async function submitOfflineMessage(convId, { phone, message }) {
    const cleanPhone = String(phone || '').trim();
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
        throw new Error('Vui lòng nhập nội dung cần hỗ trợ.');
    }
    if (!cleanPhone) {
        throw new Error('Vui lòng nhập số điện thoại để lễ tân gọi lại.');
    }
    const res = await handoffToReception(convId, { phone: cleanPhone, note: cleanMsg });
    return res.conv;
}

/**
 * Kiểm tra hội thoại có đang ở trạng thái chờ lễ tân gọi lại (`callback_pending`) hay không
 * @param {Object|null} conv - State hội thoại
 * @returns {boolean}
 */
export function checkReceptionWaitTimeout(conv) {
    return conv?.rawStatus === 'callback_pending';
}
