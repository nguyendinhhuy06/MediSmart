/**
 * MediSmart - Shared AI Chat Drawer Panel Component (ES Module)
 * Dùng chung cho toàn bộ Cổng Bệnh nhân (mở drawer bên phải trên desktop,
 * toàn màn hình trên mobile <= 768px).
 */

import {
    detectEmergencyRedFlag,
    getOrCreatePatientConversation,
    getConversationById,
    resetPatientConversation,
    recordEmergencyBannerMessage,
    sendPatientMessage,
    handoffToReception,
    cancelReceptionHandoff,
    submitOfflineMessage,
    checkReceptionWaitTimeout,
    getClinicSupportInfo
} from '../services/ai-chat-service.js';
import { escapeHtml } from '../utils/helpers.js';

/**
 * Đảm bảo tệp CSS của khung chat AI (`chat.css`) đã được nạp vào `<head>`.
 * Tránh chèn thẻ `<link>` trùng lặp nếu đã tồn tại trên trang.
 */
function ensureChatCssLoaded() {
    const cssUrl = new URL('../../css/chat.css', import.meta.url).href;
    const exists = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .some((l) => l.href === cssUrl || l.getAttribute('href')?.endsWith('chat.css'));
    if (!exists) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = cssUrl;
        document.head.appendChild(link);
    }
}

/**
 * Tạo đường dẫn tới trang đặt lịch khám của bệnh nhân tùy theo vị trí trang hiện tại.
 * @param {string|number|null} [specialtyId=null] - ID chuyên khoa gợi ý để điền sẵn trên trang đặt lịch.
 * @returns {string} Đường dẫn tương đối tới trang `booking.html`.
 */
function getBookingPageHref(specialtyId = null) {
    const isSubPage = window.location.pathname.includes('/pages/');
    const base = isSubPage ? '../patient/booking.html' : 'pages/patient/booking.html';
    return specialtyId ? `${base}?specialtyId=${encodeURIComponent(specialtyId)}` : base;
}

/** Tập hợp các biểu tượng SVG inline dùng trong giao diện khung chat AI. */
const SVG = {
    bot: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
    staff: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
    phone: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    send: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    refresh: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>'
};

/**
 * Bộ điều khiển (Controller) cho Drawer Chat AI dùng chung trên Cổng Bệnh nhân.
 * Quản lý trạng thái đóng/mở, dựng DOM drawer, polling cập nhật tin nhắn lễ tân,
 * phát hiện cảnh báo cấp cứu 115 và form để lại lời nhắn offline.
 */
class AiChatPanelController {
    /**
     * Khởi tạo trạng thái mặc định cho controller khung chat AI.
     */
    constructor() {
        this.isOpen = false;
        this.conv = null;
        this.clinicInfo = { hotlineDisplay: '1900 1234', hotlineTel: '19001234', workingHoursText: 'Thứ 2 – Thứ 7: 07:00 – 20:00 | Chủ nhật: 07:30 – 11:30' };
        this.isTyping = false;
        this.failedDraft = null;
        this.showOfflineForm = false;
        this.triggerEl = null;
        this.pollTimer = null;
        this.mounted = false;
    }

    /**
     * Gắn backdrop và drawer chat vào `document.body` một lần duy nhất,
     * đồng thời đăng ký các sự kiện đóng, làm mới hội thoại, gợi ý nhanh và gửi form.
     */
    mount() {
        if (this.mounted || typeof document === 'undefined') return;
        ensureChatCssLoaded();

        // Tạo lớp phủ nền mờ và khung drawer chính với thuộc tính accessibility (dialog)
        const backdrop = document.createElement('div');
        backdrop.className = 'ai-chat-backdrop';
        backdrop.id = 'aiChatBackdrop';

        const drawer = document.createElement('aside');
        drawer.className = 'ai-chat-drawer';
        drawer.id = 'aiChatDrawer';
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-modal', 'true');
        drawer.setAttribute('aria-labelledby', 'aiChatDrawerTitle');

        drawer.innerHTML = `
            <div class="ai-chat-drawer__header">
                <div class="ai-chat-drawer__brand">
                    <div class="ai-chat-drawer__avatar">${SVG.bot}</div>
                    <div>
                        <h2 class="ai-chat-drawer__title" id="aiChatDrawerTitle">Trợ lý AI Y Tế</h2>
                        <div class="ai-chat-drawer__trial">Hỗ trợ sức khỏe &amp; đặt lịch trực tuyến</div>
                    </div>
                </div>
                <div class="ai-chat-drawer__header-actions">
                    <button type="button" class="ai-chat-icon-btn" id="aiChatResetBtn" aria-label="Cuộc trò chuyện mới" title="Làm mới">
                        ${SVG.refresh}
                        <span>Mới</span>
                    </button>
                    <button type="button" class="ai-chat-icon-btn" id="aiChatCloseBtn" aria-label="Đóng khung chat">
                        ${SVG.close}
                        <span>Đóng</span>
                    </button>
                </div>
            </div>

            <div class="ai-chat-safety-banner" role="note">
                ${SVG.shield}
                <span>Lưu ý an toàn: Trợ lý AI không chẩn đoán bệnh và không kê đơn thuốc.</span>
            </div>

            <div id="aiChatStatusBannerArea"></div>

            <div class="ai-chat-messages" id="aiChatMessagesArea" aria-live="polite"></div>

            <div id="aiChatOfflineFormArea"></div>

            <div class="ai-chat-suggestions" aria-label="Gợi ý nhanh">
                <button type="button" class="ai-chat-chip" data-ai-suggest="symptoms">Hỏi triệu chứng</button>
                <button type="button" class="ai-chat-chip" data-ai-suggest="booking">Đặt lịch</button>
                <button type="button" class="ai-chat-chip" data-ai-suggest="reception">Gặp lễ tân</button>
            </div>

            <form class="ai-chat-input-bar" id="aiChatForm">
                <label for="aiChatInput" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);">Nhập câu hỏi hoặc triệu chứng</label>
                <input type="text" id="aiChatInput" placeholder="Nhập triệu chứng hoặc câu hỏi..." autocomplete="off">
                <button type="submit" class="ai-chat-send-btn" id="aiChatSendBtn" aria-label="Gửi tin nhắn">
                    ${SVG.send}
                    <span>Gửi</span>
                </button>
            </form>
        `;

        document.body.appendChild(backdrop);
        document.body.appendChild(drawer);

        backdrop.addEventListener('click', () => this.close());
        document.getElementById('aiChatCloseBtn')?.addEventListener('click', () => this.close());
        document.getElementById('aiChatResetBtn')?.addEventListener('click', async () => {
            try {
                this.conv = await resetPatientConversation(this.conv?.id);
                this.failedDraft = null;
                this.showOfflineForm = false;
                this.render();
            } catch (err) {
                this.failedDraft = { text: '', error: err?.message || 'Không thể tạo hội thoại mới.' };
                this.render();
            }
        });

        // Gắn sự kiện click cho các chip gợi ý nhanh (hỏi triệu chứng, đặt lịch, gặp lễ tân)
        drawer.querySelectorAll('[data-ai-suggest]').forEach((btn) => {
            btn.addEventListener('click', () => this.handleSuggestion(btn.dataset.aiSuggest));
        });

        document.getElementById('aiChatForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = document.getElementById('aiChatInput');
            const text = input?.value?.trim() || '';
            if (!text) return;
            input.value = '';
            this.sendText(text);
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen) {
                e.preventDefault();
                this.close();
            }
        });

        this.mounted = true;
    }

    /**
     * Mở drawer chat AI, tải hội thoại hiện tại của bệnh nhân và thông tin hỗ trợ phòng khám,
     * sau đó bắt đầu polling cập nhật tin nhắn mới.
     * @param {HTMLElement|null} [triggerEl=null] - Phần tử kích hoạt mở drawer để khôi phục focus khi đóng.
     * @returns {Promise<void>}
     */
    async open(triggerEl = null) {
        this.mount();
        this.triggerEl = triggerEl || document.activeElement;
        this.isOpen = true;

        document.getElementById('aiChatBackdrop')?.classList.add('is-open');
        document.getElementById('aiChatDrawer')?.classList.add('is-open');
        document.getElementById('aiFloatingLauncher')?.classList.add('is-hidden');
        document.body.style.overflow = 'hidden';

        this.isTyping = true;
        this.render();
        try {
            const [conv, clinicInfo] = await Promise.all([
                getOrCreatePatientConversation(),
                getClinicSupportInfo()
            ]);
            this.conv = conv;
            this.clinicInfo = clinicInfo;
        } catch (err) {
            this.failedDraft = { text: '', error: err?.message || 'Không thể kết nối Trợ lý AI.' };
        } finally {
            this.isTyping = false;
            this.render();
        }
        this.startPolling();
        setTimeout(() => document.getElementById('aiChatInput')?.focus(), 50);
    }

    /**
     * Đóng drawer chat AI, dừng polling và trả focus về phần tử đã mở drawer trước đó.
     */
    close() {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.stopPolling();
        document.getElementById('aiChatBackdrop')?.classList.remove('is-open');
        document.getElementById('aiChatDrawer')?.classList.remove('is-open');
        document.getElementById('aiFloatingLauncher')?.classList.remove('is-hidden');
        document.body.style.overflow = '';
        if (this.triggerEl && typeof this.triggerEl.focus === 'function') {
            this.triggerEl.focus();
        }
    }

    /**
     * Bắt đầu chu kỳ polling mỗi 4 giây để đồng bộ tin nhắn mới hoặc thay đổi trạng thái từ lễ tân.
     */
    startPolling() {
        this.stopPolling();
        this.pollTimer = setInterval(async () => {
            if (!this.isOpen || !this.conv?.id || this.isTyping) return;
            const latest = await getConversationById(this.conv.id);
            if (!latest) return;
            const changed =
                latest.messages.length !== (this.conv.messages || []).length ||
                latest.status !== this.conv.status;
            if (changed) {
                this.conv = latest;
                this.render();
            }
        }, 4000);
    }

    /**
     * Dừng bộ đếm thời gian polling khi đóng khung chat.
     */
    stopPolling() {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
    }

    /**
     * Xử lý khi người dùng bấm vào một chip gợi ý nhanh trên khung chat.
     * @param {'symptoms'|'booking'|'reception'} kind - Loại gợi ý được chọn.
     * @returns {Promise<void>}
     */
    async handleSuggestion(kind) {
        if (kind === 'symptoms') {
            const input = document.getElementById('aiChatInput');
            if (input) {
                input.value = 'Tôi bị đau đầu và sốt nhẹ';
                input.focus();
            }
            return;
        }
        if (kind === 'booking') {
            await this.sendText('Tôi muốn đặt lịch khám');
            return;
        }
        if (kind === 'reception') {
            await this.triggerReceptionHandoff();
        }
    }

    /**
     * Yêu cầu chuyển cuộc hội thoại hiện tại sang nhân viên lễ tân trực tuyến.
     * Nếu lễ tân ngoại tuyến, tự động mở form để lại lời nhắn.
     * @returns {Promise<void>}
     */
    async triggerReceptionHandoff() {
        this.isTyping = true;
        this.render();
        try {
            const res = await handoffToReception(this.conv.id);
            this.conv = res.conv;
            this.clinicInfo = res.clinicInfo || this.clinicInfo;
            if (!res.online) {
                this.showOfflineForm = true;
            }
        } finally {
            this.isTyping = false;
            this.render();
        }
    }

    /**
     * Gửi nội dung tin nhắn của bệnh nhân lên dịch vụ chat AI.
     * Thực hiện kiểm tra dấu hiệu cấp cứu cục bộ trước khi gọi API để phản hồi 115 tức thì.
     * @param {string} text - Nội dung tin nhắn bệnh nhân nhập.
     * @returns {Promise<void>}
     */
    async sendText(text) {
        this.failedDraft = null;

        // Kiểm tra dấu hiệu nguy hiểm NGAY TRÊN MÁY trước khi gửi (kể cả khi mất mạng vẫn hiện nút 115)
        const emergency = detectEmergencyRedFlag(text);
        if (emergency.isEmergency) {
            this.conv = recordEmergencyBannerMessage(this.conv, text);
            this.render();
            if (this.conv?.id) {
                sendPatientMessage(this.conv.id, text).catch(() => {});
            }
            return;
        }

        this.isTyping = true;
        this.render();

        try {
            const res = await sendPatientMessage(this.conv?.id, text, this.conv?.rawStatus);
            this.conv = res.conv || this.conv;
        } catch (err) {
            this.failedDraft = { text, error: err?.message || 'Lỗi mạng. Vui lòng thử lại.' };
        } finally {
            this.isTyping = false;
            this.render();
        }
    }

    /**
     * Render banner trạng thái phía trên danh sách tin nhắn
     * (chờ lễ tân quá hạn, đang chờ lễ tân, đang có lễ tân hỗ trợ, lời nhắn offline hoặc đã đóng).
     */
    renderStatusBanner() {
        const area = document.getElementById('aiChatStatusBannerArea');
        if (!area || !this.conv) return;

        const isTimedOut = checkReceptionWaitTimeout(this.conv);
        if (this.conv.status === 'waiting_reception' && isTimedOut) {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--busy" role="status">
                    <strong>Quầy lễ tân hiện đang bận</strong> (đã chờ hơn 3 phút). Bạn có thể để lại lời nhắn hoặc gọi trực tiếp phòng khám.
                    <div class="ai-chat-status-banner__actions">
                        <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--outline" id="aiOpenBusyMsgBtn">Để lại lời nhắn</button>
                        <a href="tel:${escapeHtml(this.clinicInfo.hotlineTel)}" class="ai-msg__cta-btn ai-msg__cta-btn--primary">
                            ${SVG.phone}
                            <span>Gọi ${escapeHtml(this.clinicInfo.hotlineDisplay)}</span>
                        </a>
                    </div>
                </div>
            `;
            document.getElementById('aiOpenBusyMsgBtn')?.addEventListener('click', () => {
                this.showOfflineForm = true;
                this.renderOfflineForm();
            });
            return;
        }

        if (this.conv.status === 'waiting_reception') {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--waiting" role="status">
                    <div><strong>Đang chờ lễ tân tiếp nhận</strong> — Vui lòng chờ nhân viên trong giây lát (tự chuyển gọi lại nếu quá 5 phút).</div>
                    <div class="ai-chat-status-banner__actions" style="margin-top:6px;">
                        <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--outline" id="aiCancelHandoffBtn">Hủy, quay lại trợ lý AI</button>
                    </div>
                </div>
            `;
            document.getElementById('aiCancelHandoffBtn')?.addEventListener('click', async () => {
                const btn = document.getElementById('aiCancelHandoffBtn');
                if (btn) btn.disabled = true;
                try {
                    const updated = await cancelReceptionHandoff(this.conv.id);
                    if (updated) this.conv = updated;
                    this.render();
                } catch {}
            });
            return;
        }

        if (this.conv.status === 'in_progress') {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--waiting" role="status">
                    <strong id="aiStaffAssignedName"></strong> đang hỗ trợ trực tiếp cuộc trò chuyện này.
                </div>
            `;
            const staffNameEl = document.getElementById('aiStaffAssignedName');
            if (staffNameEl) staffNameEl.textContent = this.conv.assignedStaffName || 'Lễ tân';
            return;
        }

        if (this.conv.status === 'offline_message') {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--offline" role="status">
                    <div><strong>Đã ghi nhận yêu cầu cho lễ tân.</strong> Trong lúc chờ phản hồi, trợ lý AI vẫn tiếp tục hỗ trợ bạn.</div>
                    <div class="ai-chat-status-banner__actions" style="margin-top:6px;">
                        <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--outline" id="aiOpenOfflinePhoneBtn">Để lại SĐT gọi lại</button>
                    </div>
                </div>
            `;
            document.getElementById('aiOpenOfflinePhoneBtn')?.addEventListener('click', () => {
                this.showOfflineForm = true;
                this.renderOfflineForm();
            });
            return;
        }

        if (this.conv.status === 'closed') {
            area.innerHTML = `
                <div class="ai-chat-status-banner" role="status">
                    Phiên hỗ trợ đã kết thúc. Nhập tin nhắn bên dưới để bắt đầu phiên trò chuyện mới.
                </div>
            `;
            return;
        }

        area.innerHTML = '';
    }

    /**
     * Render biểu mẫu để lại số điện thoại và lời nhắn khi lễ tân đang bận hoặc ngoại tuyến.
     */
    renderOfflineForm() {
        const area = document.getElementById('aiChatOfflineFormArea');
        if (!area) return;
        if (!this.showOfflineForm) {
            area.innerHTML = '';
            return;
        }
        area.innerHTML = `
            <form class="ai-offline-form" id="aiOfflineMsgForm">
                <div style="font-size: 16px; font-weight: 700; color: var(--text-primary);">Để lại lời nhắn cho Lễ tân</div>
                <input type="tel" id="aiOfflinePhone" placeholder="Số điện thoại liên hệ (VD: 0912345678)" aria-label="Số điện thoại liên hệ">
                <textarea id="aiOfflineText" rows="2" placeholder="Nhập nội dung cần hỗ trợ..." aria-label="Nội dung lời nhắn" required></textarea>
                <div style="display: flex; gap: 8px; justify-content: flex-end;">
                    <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--outline" id="aiOfflineCancelBtn">Đóng</button>
                    <button type="submit" class="ai-msg__cta-btn ai-msg__cta-btn--primary">Gửi lời nhắn</button>
                </div>
            </form>
        `;
        document.getElementById('aiOfflineCancelBtn')?.addEventListener('click', () => {
            this.showOfflineForm = false;
            this.renderOfflineForm();
        });
        document.getElementById('aiOfflineMsgForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const phone = document.getElementById('aiOfflinePhone')?.value || '';
            const message = document.getElementById('aiOfflineText')?.value || '';
            try {
                this.conv = await submitOfflineMessage(this.conv?.id, { phone, message });
                this.showOfflineForm = false;
                this.render();
            } catch (err) {
                alert(err.message);
            }
        });
    }

    /**
     * Render toàn bộ giao diện nội dung khung chat: banner trạng thái, form offline,
     * danh sách bong bóng tin nhắn, nút hành động CTA (115 / đặt lịch / gặp lễ tân) và lỗi gửi lại.
     */
    render() {
        this.renderStatusBanner();
        this.renderOfflineForm();

        const box = document.getElementById('aiChatMessagesArea');
        if (!box || !this.conv) return;

        const msgs = this.conv.messages || [];
        box.textContent = '';

        // Hiển thị trạng thái rỗng khi chưa có tin nhắn và không có thông báo lỗi/đang nhập
        if (msgs.length === 0 && !this.isTyping && !this.failedDraft) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'ai-chat-empty';
            emptyEl.textContent = 'Chưa có tin nhắn. Hãy chọn gợi ý hoặc nhập câu hỏi bên dưới.';
            box.appendChild(emptyEl);
            return;
        }

        // Dùng DocumentFragment để dựng DOM danh sách tin nhắn an toàn XSS và mượt mà
        const frag = document.createDocumentFragment();
        for (const m of msgs) {
            const roleClass = m.sender === 'patient'
                ? 'ai-msg--patient'
                : (m.sender === 'receptionist' ? 'ai-msg--receptionist' : 'ai-msg--bot');
            const roleIcon = m.sender === 'patient'
                ? ''
                : (m.sender === 'receptionist' ? SVG.staff : SVG.bot);
            const roleLabel = m.sender === 'patient'
                ? 'Bạn'
                : (m.senderName || (m.sender === 'receptionist' ? 'Lễ tân' : 'Trợ lý AI'));

            const msgWrap = document.createElement('div');
            msgWrap.className = `ai-msg ${roleClass}${m.isEmergency ? ' ai-msg--emergency' : ''}`;

            const metaEl = document.createElement('div');
            metaEl.className = 'ai-msg__meta';
            if (roleIcon) metaEl.insertAdjacentHTML('beforeend', roleIcon);
            const metaText = document.createElement('span');
            metaText.textContent = `${roleLabel} • ${m.time || ''}`;
            metaEl.appendChild(metaText);
            msgWrap.appendChild(metaEl);

            const bubbleEl = document.createElement('div');
            bubbleEl.className = 'ai-msg__bubble';

            const textEl = document.createElement('div');
            textEl.style.whiteSpace = 'pre-line';
            textEl.textContent = String(m.text || '');
            bubbleEl.appendChild(textEl);

            // Hiển thị nút gọi 115 khi tin nhắn là cảnh báo cấp cứu, hoặc nút đặt lịch / gặp lễ tân
            if (m.isEmergency) {
                const ctaRow = document.createElement('div');
                ctaRow.className = 'ai-msg__cta-row';
                const callLink = document.createElement('a');
                callLink.href = 'tel:115';
                callLink.className = 'ai-msg__cta-btn ai-msg__cta-btn--115';
                callLink.setAttribute('aria-label', 'Gọi cấp cứu 115 ngay');
                callLink.insertAdjacentHTML('beforeend', SVG.phone);
                const callLabel = document.createElement('span');
                callLabel.textContent = 'Gọi cấp cứu 115 ngay';
                callLink.appendChild(callLabel);
                ctaRow.appendChild(callLink);
                bubbleEl.appendChild(ctaRow);
            } else if (m.bookingAction || m.suggestHandoff) {
                const ctaRow = document.createElement('div');
                ctaRow.className = 'ai-msg__cta-row';
                if (m.bookingAction) {
                    const bookLink = document.createElement('a');
                    bookLink.href = getBookingPageHref(m.bookingAction.specialtyId);
                    bookLink.className = 'ai-msg__cta-btn ai-msg__cta-btn--primary';
                    bookLink.textContent = m.bookingAction.label || 'Đặt lịch khám';
                    ctaRow.appendChild(bookLink);
                }
                if (m.suggestHandoff) {
                    const handoffBtn = document.createElement('button');
                    handoffBtn.type = 'button';
                    handoffBtn.className = 'ai-msg__cta-btn ai-msg__cta-btn--outline';
                    handoffBtn.textContent = 'Gặp lễ tân';
                    handoffBtn.addEventListener('click', () => this.triggerReceptionHandoff());
                    ctaRow.appendChild(handoffBtn);
                }
                bubbleEl.appendChild(ctaRow);
            }

            msgWrap.appendChild(bubbleEl);
            frag.appendChild(msgWrap);
        }

        if (this.isTyping) {
            const typingEl = document.createElement('div');
            typingEl.className = 'ai-chat-typing';
            typingEl.setAttribute('role', 'status');
            typingEl.textContent =
                this.conv.status === 'waiting_reception' || this.conv.status === 'in_progress'
                    ? 'Đang gửi tin nhắn...'
                    : 'Trợ lý AI đang trả lời...';
            frag.appendChild(typingEl);
        }

        if (this.failedDraft) {
            const errBox = document.createElement('div');
            errBox.className = 'ai-chat-error-box';
            errBox.setAttribute('role', 'alert');
            const errSpan = document.createElement('span');
            errSpan.textContent = this.failedDraft.error;
            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'ai-msg__cta-btn ai-msg__cta-btn--primary';
            retryBtn.textContent = 'Gửi lại';
            retryBtn.addEventListener('click', () => {
                const retryText = this.failedDraft?.text;
                if (retryText) {
                    window.__MS_AI_SIMULATE_OFFLINE__ = false;
                    this.sendText(retryText);
                }
            });
            errBox.appendChild(errSpan);
            errBox.appendChild(retryBtn);
            frag.appendChild(errBox);
        }

        box.appendChild(frag);

        box.scrollTop = box.scrollHeight;
    }
}

/** Thể hiện dùng chung của bộ điều khiển khung chat AI. */
const sharedAiPanel = new AiChatPanelController();

/**
 * Mở bảng chat Trợ lý AI dùng chung.
 * @param {HTMLElement|null} [triggerEl=null] - Nút hoặc phần tử kích hoạt mở chat.
 * @returns {Promise<void>}
 */
export function openAiChatPanel(triggerEl = null) {
    return sharedAiPanel.open(triggerEl);
}

/**
 * Đóng bảng chat Trợ lý AI dùng chung.
 * @returns {void}
 */
export function closeAiChatPanel() {
    return sharedAiPanel.close();
}

/**
 * Đảm bảo nút launcher nổi ("Trợ lý AI") được gắn vào góc màn hình của Cổng Bệnh nhân.
 * Không tạo trùng lặp nếu nút đã tồn tại trong DOM.
 */
export function ensureAiFloatingLauncher() {
    if (typeof document === 'undefined') return;
    ensureChatCssLoaded();
    if (document.getElementById('aiFloatingLauncher')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'aiFloatingLauncher';
    btn.className = 'ai-floating-launcher';
    btn.setAttribute('aria-label', 'Mở Trợ lý AI Y Tế');
    btn.innerHTML = `${SVG.bot}<span>Trợ lý AI</span>`;
    btn.addEventListener('click', () => openAiChatPanel(btn));
    document.body.appendChild(btn);
}
