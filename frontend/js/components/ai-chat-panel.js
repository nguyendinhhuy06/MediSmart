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
    submitOfflineMessage,
    checkReceptionWaitTimeout,
    getClinicSupportInfo
} from '../services/ai-chat-service.js';
import { escapeHtml } from '../utils/helpers.js';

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

function getBookingPageHref(specialtyId = null) {
    const isSubPage = window.location.pathname.includes('/pages/');
    const base = isSubPage ? '../patient/booking.html' : 'pages/patient/booking.html';
    return specialtyId ? `${base}?specialtyId=${encodeURIComponent(specialtyId)}` : base;
}

const SVG = {
    bot: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
    staff: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
    phone: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    send: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    refresh: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>'
};

class AiChatPanelController {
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

    mount() {
        if (this.mounted || typeof document === 'undefined') return;
        ensureChatCssLoaded();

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

    stopPolling() {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
    }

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
            const res = await sendPatientMessage(this.conv?.id, text);
            this.conv = res.conv || this.conv;
        } catch (err) {
            this.failedDraft = { text, error: err?.message || 'Lỗi mạng. Vui lòng thử lại.' };
        } finally {
            this.isTyping = false;
            this.render();
        }
    }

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
                    <strong>Đã chuyển lễ tân</strong> — Vui lòng chờ nhân viên tiếp nhận hội thoại của bạn.
                </div>
            `;
            return;
        }

        if (this.conv.status === 'in_progress') {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--waiting" role="status">
                    <strong>${escapeHtml(this.conv.assignedStaffName || 'Lễ tân')}</strong> đang hỗ trợ trực tiếp cuộc trò chuyện này.
                </div>
            `;
            return;
        }

        if (this.conv.status === 'offline_message') {
            area.innerHTML = `
                <div class="ai-chat-status-banner ai-chat-status-banner--offline" role="status">
                    <strong>Ngoài giờ trực lễ tân.</strong> Giờ làm việc: ${escapeHtml(this.clinicInfo.workingHoursText)}.
                </div>
            `;
            return;
        }

        area.innerHTML = '';
    }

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

    render() {
        this.renderStatusBanner();
        this.renderOfflineForm();

        const box = document.getElementById('aiChatMessagesArea');
        if (!box || !this.conv) return;

        const msgs = this.conv.messages || [];
        if (msgs.length === 0 && !this.isTyping && !this.failedDraft) {
            box.innerHTML = `<div class="ai-chat-empty">Chưa có tin nhắn. Hãy chọn gợi ý hoặc nhập câu hỏi bên dưới.</div>`;
            return;
        }

        const html = msgs.map((m) => {
            const roleClass = m.sender === 'patient'
                ? 'ai-msg--patient'
                : (m.sender === 'receptionist' ? 'ai-msg--receptionist' : 'ai-msg--bot');
            const emClass = m.isEmergency ? 'ai-msg--emergency' : '';
            const roleIcon = m.sender === 'patient'
                ? ''
                : (m.sender === 'receptionist' ? SVG.staff : SVG.bot);
            const roleLabel = m.sender === 'patient' ? 'Bạn' : (m.senderName || (m.sender === 'receptionist' ? 'Lễ tân' : 'Trợ lý AI'));

            let ctas = '';
            if (m.isEmergency) {
                ctas = `
                    <div class="ai-msg__cta-row">
                        <a href="tel:115" class="ai-msg__cta-btn ai-msg__cta-btn--115" aria-label="Gọi cấp cứu 115 ngay">
                            ${SVG.phone}
                            <span>Gọi cấp cứu 115 ngay</span>
                        </a>
                    </div>
                `;
            } else {
                const btns = [];
                if (m.bookingAction) {
                    btns.push(`
                        <a href="${escapeHtml(getBookingPageHref(m.bookingAction.specialtyId))}" class="ai-msg__cta-btn ai-msg__cta-btn--primary">
                            ${escapeHtml(m.bookingAction.label || 'Đặt lịch khám')}
                        </a>
                    `);
                }
                if (m.suggestHandoff) {
                    btns.push(`
                        <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--outline" data-ai-inline-handoff="1">
                            Gặp lễ tân
                        </button>
                    `);
                }
                if (btns.length) {
                    ctas = `<div class="ai-msg__cta-row">${btns.join('')}</div>`;
                }
            }

            return `
                <div class="ai-msg ${roleClass} ${emClass}">
                    <div class="ai-msg__meta">${roleIcon}<span>${escapeHtml(roleLabel)} • ${escapeHtml(m.time || '')}</span></div>
                    <div class="ai-msg__bubble">
                        <div>${escapeHtml(m.text)}</div>
                        ${ctas}
                    </div>
                </div>
            `;
        }).join('');

        const typingHtml = this.isTyping
            ? `<div class="ai-chat-typing" role="status">Trợ lý AI đang trả lời...</div>`
            : '';

        const errHtml = this.failedDraft
            ? `
                <div class="ai-chat-error-box" role="alert">
                    <span>${escapeHtml(this.failedDraft.error)}</span>
                    <button type="button" class="ai-msg__cta-btn ai-msg__cta-btn--primary" id="aiRetrySendBtn">Gửi lại</button>
                </div>
            `
            : '';

        box.innerHTML = html + typingHtml + errHtml;

        box.querySelectorAll('[data-ai-inline-handoff]').forEach((btn) => {
            btn.addEventListener('click', () => this.triggerReceptionHandoff());
        });

        document.getElementById('aiRetrySendBtn')?.addEventListener('click', () => {
            const retryText = this.failedDraft?.text;
            if (retryText) {
                window.__MS_AI_SIMULATE_OFFLINE__ = false;
                this.sendText(retryText);
            }
        });

        box.scrollTop = box.scrollHeight;
    }
}

const sharedAiPanel = new AiChatPanelController();

export function openAiChatPanel(triggerEl = null) {
    return sharedAiPanel.open(triggerEl);
}

export function closeAiChatPanel() {
    return sharedAiPanel.close();
}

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
