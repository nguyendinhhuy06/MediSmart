/**
 * MediSmart - Trang Hỗ trợ Chat trực tuyến cho Lễ tân / Admin
 * Nối BE thật: GET /api/ai/staff/conversations, GET /api/ai/conversations/:id/messages,
 * POST /api/ai/conversations/:id/claim, POST /api/ai/conversations/:id/staff-messages,
 * POST /api/ai/conversations/:id/close.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { getUser } from '../auth.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml } from '../utils/helpers.js';

const POLL_MS = 4000;

const MODE_MAP = {
    waiting_staff: { label: 'Chờ tiếp nhận', variant: 'danger' },
    staff: { label: 'Đang hỗ trợ', variant: 'primary' },
    callback_pending: { label: 'Chờ gọi lại', variant: 'warning' },
    bot: { label: 'Bot AI', variant: 'neutral' },
    closed: { label: 'Đã đóng', variant: 'success' }
};

let conversations = [];
let selectedConvId = null;
let selectedMessages = [];
let modeFilter = 'all';
let pollTimer = null;
let isSending = false;

/** Chuyển chuỗi thời gian ISO sang định dạng dd/mm HH:mm theo múi giờ Việt Nam. */
function formatVnTime(iso) {
    if (!iso) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(iso));
    } catch {
        return '—';
    }
}

/** Render bố cục 2 cột (danh sách hàng chờ chat bên trái, khung hội thoại bên phải) và gắn sự kiện. */
function renderShell() {
    const root = document.getElementById('receptionChatRoot');
    if (!root) return;

    root.innerHTML = `
        <div class="staff-chat-layout">
            <section class="staff-chat-panel" aria-label="Hàng chờ chat">
                <div class="staff-chat-panel__head">
                    <strong>Hàng chờ Chat (<span id="chatQueueCount">0</span>)</strong>
                    <select id="chatModeFilter" class="form-select" style="width:auto;min-height:36px;font-size:13px;">
                        <option value="all">Tất cả cần hỗ trợ</option>
                        <option value="waiting_staff">Chờ tiếp nhận</option>
                        <option value="staff">Đang hỗ trợ</option>
                        <option value="callback_pending">Chờ gọi lại</option>
                    </select>
                </div>
                <div class="staff-chat-list" id="staffChatList"></div>
            </section>

            <section class="staff-chat-panel" aria-label="Nội dung hội thoại">
                <div class="staff-chat-panel__head" id="staffChatDetailHead">
                    <span class="text-muted">Chọn một hội thoại bên trái để xem lịch sử và tiếp nhận hỗ trợ.</span>
                </div>
                <div class="staff-chat-msgs" id="staffChatMsgs">
                    <div class="text-muted" style="text-align:center;margin:auto;">Chưa chọn hội thoại nào.</div>
                </div>
                <form class="staff-chat-composer" id="staffChatComposer" style="display:none;">
                    <input type="text" id="staffChatInput" class="form-input" placeholder="Nhập tin nhắn trả lời khách..." autocomplete="off" style="flex:1;min-height:42px;">
                    <button type="submit" class="btn btn-primary" id="staffChatSendBtn" style="min-height:42px;">Gửi</button>
                </form>
            </section>
        </div>
    `;

    // Lọc theo trạng thái hội thoại
    document.getElementById('chatModeFilter')?.addEventListener('change', (e) => {
        modeFilter = e.target.value;
        loadConversations();
    });

    // Chọn hội thoại từ danh sách bên trái để xem chi tiết tin nhắn
    document.getElementById('staffChatList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-conv-id]');
        if (!btn) return;
        selectedConvId = Number(btn.getAttribute('data-conv-id'));
        renderList();
        loadSelectedMessages();
    });

    // Gửi tin nhắn phản hồi của nhân viên qua POST /api/ai/conversations/:id/staff-messages
    document.getElementById('staffChatComposer')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSending || !selectedConvId) return;
        const input = document.getElementById('staffChatInput');
        const content = input?.value?.trim() || '';
        if (!content) return;

        isSending = true;
        const btn = document.getElementById('staffChatSendBtn');
        if (btn) btn.disabled = true;
        try {
            await api.post(`/ai/conversations/${selectedConvId}/staff-messages`, { content });
            if (input) input.value = '';
            await loadSelectedMessages();
        } catch (err) {
            Toast.error(err?.message || 'Không thể gửi tin nhắn.');
        } finally {
            isSending = false;
            if (btn) btn.disabled = false;
            input?.focus();
        }
    });
}

/** Render danh sách các hội thoại đang chờ hỗ trợ / đang hỗ trợ ở cột trái. */
function renderList() {
    const listEl = document.getElementById('staffChatList');
    const countEl = document.getElementById('chatQueueCount');
    if (countEl) countEl.textContent = String(conversations.length);
    if (!listEl) return;

    if (!conversations.length) {
        listEl.innerHTML = '<div class="text-muted" style="padding:20px;text-align:center;font-size:13px;">Chưa có hội thoại nào trong hàng chờ.</div>';
        return;
    }

    listEl.innerHTML = conversations
        .map((c) => {
            const active = Number(c.id) === Number(selectedConvId);
            const title = c.contactName || c.userFullName || `Khách #${c.id}`;
            return `
                <button type="button" class="staff-chat-item ${active ? 'is-active' : ''}" data-conv-id="${c.id}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%;">
                        <strong>${escapeHtml(title)}</strong>
                        ${renderStatusBadge(c.mode, { customMap: MODE_MAP })}
                    </div>
                    <div class="text-muted" style="font-size:12px;">
                        ${c.contactPhone ? `SĐT: ${escapeHtml(c.contactPhone)} • ` : ''}${escapeHtml(formatVnTime(c.handoffRequestedAt || c.createdAt))}
                    </div>
                    ${c.handoffReason ? `<div style="font-size:12px;color:var(--text-secondary);">Lý do: ${escapeHtml(c.handoffReason)}</div>` : ''}
                    ${c.assignedStaffName ? `<div style="font-size:11px;color:var(--primary);">Phụ trách: ${escapeHtml(c.assignedStaffName)}</div>` : ''}
                </button>
            `;
        })
        .join('');
}

/** Render tiêu đề, nút thao tác (Nhận, Kết thúc, Trả lại AI) và nội dung tin nhắn của hội thoại đang chọn. */
function renderSelectedConversation() {
    const headEl = document.getElementById('staffChatDetailHead');
    const msgsEl = document.getElementById('staffChatMsgs');
    const composer = document.getElementById('staffChatComposer');
    const conv = conversations.find((c) => Number(c.id) === Number(selectedConvId));
    const me = getUser();

    if (!conv) {
        if (headEl) headEl.innerHTML = '<span class="text-muted">Chọn một hội thoại bên trái để xem lịch sử và tiếp nhận hỗ trợ.</span>';
        if (msgsEl) msgsEl.innerHTML = '<div class="text-muted" style="text-align:center;margin:auto;">Chưa chọn hội thoại nào.</div>';
        if (composer) composer.style.display = 'none';
        return;
    }

    const title = conv.contactName || conv.userFullName || `Khách #${conv.id}`;
    const isMine = conv.assignedStaffId && Number(conv.assignedStaffId) === Number(me?.id);
    const canClaim = conv.mode === 'waiting_staff' || conv.mode === 'callback_pending';
    const canReply = conv.mode === 'staff' && (isMine || me?.role === 'admin');
    const canClose = conv.mode === 'staff' || conv.mode === 'waiting_staff' || conv.mode === 'callback_pending';

    if (headEl) {
        headEl.innerHTML = `
            <div>
                <strong id="staffConvHeadTitle"></strong>
                <span style="margin-left:6px;">${renderStatusBadge(conv.mode, { customMap: MODE_MAP })}</span>
                <div class="text-muted" id="staffConvHeadMeta" style="font-size:12px;"></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${canClaim ? `<button type="button" class="btn btn-sm btn-primary" id="btnClaimConv">Nhận hội thoại</button>` : ''}
                ${canClose ? `<button type="button" class="btn btn-sm btn-outline" id="btnCloseEndConv">Kết thúc</button>` : ''}
                ${conv.mode === 'staff' ? `<button type="button" class="btn btn-sm btn-outline" id="btnReturnBotConv">Trả lại AI</button>` : ''}
            </div>
        `;
        const headTitleEl = document.getElementById('staffConvHeadTitle');
        if (headTitleEl) headTitleEl.textContent = `#${conv.id} — ${title}`;
        const headMetaEl = document.getElementById('staffConvHeadMeta');
        if (headMetaEl) {
            headMetaEl.textContent = `${conv.contactPhone ? `SĐT: ${conv.contactPhone} • ` : ''}${conv.assignedStaffName ? `Lễ tân: ${conv.assignedStaffName}` : 'Chưa có lễ tân nhận'}`;
        }

        // Nhận tiếp quản hội thoại qua POST /api/ai/conversations/:id/claim
        document.getElementById('btnClaimConv')?.addEventListener('click', async () => {
            const btn = document.getElementById('btnClaimConv');
            if (btn) btn.disabled = true;
            try {
                await api.post(`/ai/conversations/${conv.id}/claim`, {});
                Toast.success('Đã tiếp nhận hội thoại.');
                await loadConversations();
                await loadSelectedMessages();
            } catch (err) {
                Toast.error(err?.message || 'Không thể nhận hội thoại (có thể lễ tân khác vừa nhận).');
                await loadConversations();
            }
        });

        // Kết thúc phiên hỗ trợ hoặc trả hội thoại về cho bot AI qua POST /api/ai/conversations/:id/close
        const handleCloseOrReturn = async (returnToBot) => {
            const btn = document.getElementById(returnToBot ? 'btnReturnBotConv' : 'btnCloseEndConv');
            if (btn) btn.disabled = true;
            try {
                await api.post(`/ai/conversations/${conv.id}/close`, { returnToBot });
                Toast.info(returnToBot ? 'Đã trả hội thoại về trợ lý AI.' : 'Đã kết thúc phiên hỗ trợ.');
                await loadConversations();
                await loadSelectedMessages();
            } catch (err) {
                Toast.error(err?.message || 'Không thể cập nhật hội thoại.');
                if (btn) btn.disabled = false;
            }
        };

        document.getElementById('btnCloseEndConv')?.addEventListener('click', () => handleCloseOrReturn(false));
        document.getElementById('btnReturnBotConv')?.addEventListener('click', () => handleCloseOrReturn(true));
    }

    if (msgsEl) {
        msgsEl.textContent = '';
        if (!selectedMessages.length) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'text-muted';
            emptyEl.style.cssText = 'text-align:center;margin:auto;';
            emptyEl.textContent = 'Chưa có tin nhắn.';
            msgsEl.appendChild(emptyEl);
        } else {
            const frag = document.createDocumentFragment();
            for (const m of selectedMessages) {
                const role = m.role || 'assistant';
                const cls =
                    role === 'user'
                        ? 'staff-chat-bubble--user'
                        : role === 'staff'
                          ? 'staff-chat-bubble--staff'
                          : role === 'system'
                            ? 'staff-chat-bubble--system'
                            : 'staff-chat-bubble--assistant';
                const who =
                    role === 'user'
                        ? 'Khách'
                        : role === 'staff'
                          ? m.senderName || 'Lễ tân'
                          : role === 'system'
                            ? 'Hệ thống'
                            : 'Trợ lý AI';

                const bubble = document.createElement('div');
                bubble.className = `staff-chat-bubble ${cls}`;
                if (m.safetyFlag === 'emergency') {
                    bubble.style.border = '2px solid var(--danger)';
                    bubble.style.background = '#FEF2F2';
                    bubble.style.color = '#991B1B';
                }

                const meta = document.createElement('div');
                meta.style.cssText = 'font-size:11px;opacity:0.85;margin-bottom:2px;';
                const whoStrong = document.createElement('strong');
                whoStrong.textContent = m.safetyFlag === 'emergency' ? `[KHẨN CẤP 115] ${who}` : who;
                meta.appendChild(whoStrong);
                meta.appendChild(document.createTextNode(` • ${formatVnTime(m.createdAt)}`));

                const contentEl = document.createElement('div');
                contentEl.style.whiteSpace = 'pre-line';
                contentEl.textContent = m.content || '';

                bubble.appendChild(meta);
                bubble.appendChild(contentEl);
                frag.appendChild(bubble);
            }
            msgsEl.appendChild(frag);
            msgsEl.scrollTop = msgsEl.scrollHeight;
        }
    }

    if (composer) {
        composer.style.display = canReply ? 'flex' : 'none';
    }
}

/** Gọi GET /api/ai/staff/conversations để tải danh sách hội thoại cần hỗ trợ. */
async function loadConversations() {
    try {
        const qs = modeFilter !== 'all' ? `?mode=${encodeURIComponent(modeFilter)}` : '';
        const res = await api.get(`/ai/staff/conversations${qs}`);
        conversations = Array.isArray(res?.data) ? res.data : [];
        renderList();
        renderSelectedConversation();
    } catch (err) {
        console.warn('[Reception Chat] Lỗi tải danh sách:', err?.message);
    }
}

/** Gọi GET /api/ai/conversations/:id/messages để tải lịch sử tin nhắn của hội thoại đang chọn. */
async function loadSelectedMessages() {
    if (!selectedConvId) return;
    try {
        const res = await api.get(`/ai/conversations/${selectedConvId}/messages`);
        selectedMessages = Array.isArray(res?.data) ? res.data : [];
        renderSelectedConversation();
    } catch (err) {
        console.warn('[Reception Chat] Lỗi tải tin nhắn:', err?.message);
    }
}

// Khởi tạo trang Hỗ trợ Chat trực tuyến và thiết lập polling 4 giây một lần
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({
        allowedRoles: ['receptionist', 'admin'],
        activePage: 'reception-chat'
    });
    if (!shell) return;

    const root = document.getElementById('receptionChatRoot');
    if (root) renderSkeleton(root, 3);

    try {
        renderShell();
        await loadConversations();
        pollTimer = setInterval(async () => {
            await loadConversations();
            if (selectedConvId) await loadSelectedMessages();
        }, POLL_MS);
        window.addEventListener('beforeunload', () => {
            if (pollTimer) clearInterval(pollTimer);
        });
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Hỗ trợ Chat.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
