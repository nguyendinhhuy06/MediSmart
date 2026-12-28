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

const AI_SESSION_KEY_STORAGE = 'medismart_ai_session_key';
const AI_CONSENT_ID_STORAGE = 'medismart_ai_consent_id';
const AI_ACTIVE_CONV_STORAGE = 'medismart_ai_active_conv_id';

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

const NEGATION_PREFIX_RE =
    /(?:^|\s)(?:khong|khong co|khong bi|khong he|khong thay|khong con|chua|chua tung|het|ko|k)(?:\s+(?:bi|co|cam thay))?$/;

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

function getStoredSessionKey() {
    try {
        return sessionStorage.getItem(AI_SESSION_KEY_STORAGE) || null;
    } catch {
        return null;
    }
}

function saveSessionKey(key) {
    if (!key) return;
    try {
        sessionStorage.setItem(AI_SESSION_KEY_STORAGE, key);
    } catch {}
}

function getStoredConvId() {
    try {
        const v = sessionStorage.getItem(AI_ACTIVE_CONV_STORAGE);
        return v ? Number(v) : null;
    } catch {
        return null;
    }
}

function saveConvId(id) {
    try {
        if (id) sessionStorage.setItem(AI_ACTIVE_CONV_STORAGE, String(id));
        else sessionStorage.removeItem(AI_ACTIVE_CONV_STORAGE);
    } catch {}
}

function withSessionQuery(path) {
    if (isLoggedIn()) return path;
    const sk = getStoredSessionKey();
    if (!sk) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}sessionKey=${encodeURIComponent(sk)}`;
}

function withSessionBody(body = {}) {
    if (isLoggedIn()) return body;
    const sk = getStoredSessionKey();
    return sk ? { ...body, sessionKey: sk } : body;
}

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

function mapBeStatusToUi(status) {
    if (status === 'waiting_staff') return 'waiting_reception';
    if (status === 'staff_active') return 'in_progress';
    if (status === 'callback_pending') return 'offline_message';
    return status || 'bot';
}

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

function getStoredConsentId() {
    try {
        const v = sessionStorage.getItem(AI_CONSENT_ID_STORAGE);
        return v ? Number(v) : null;
    } catch {
        return null;
    }
}

function saveConsentId(id) {
    if (!id) return;
    try {
        sessionStorage.setItem(AI_CONSENT_ID_STORAGE, String(id));
    } catch {}
}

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

export async function resetPatientConversation() {
    saveConvId(null);
    return getOrCreatePatientConversation();
}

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

export async function sendPatientMessage(convId, text) {
    if (!convId) {
        const fresh = await getOrCreatePatientConversation();
        convId = fresh.id;
    }
    await api.post(
        `/ai/conversations/${convId}/messages`,
        withSessionBody({ content: text })
    );
    const updated = await getConversationById(convId);
    return { conv: updated };
}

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

export function checkReceptionWaitTimeout(conv) {
    return conv?.rawStatus === 'callback_pending';
}
