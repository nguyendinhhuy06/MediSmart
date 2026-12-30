/**
 * MediSmart - Public Queue Display Controller (ES Module)
 * Màn hình gọi số công khai (KHÔNG cần đăng nhập, KHÔNG sidebar):
 * - Chỉ hiển thị số đang gọi, các số kế tiếp, tên bác sĩ/phòng, tên viết tắt
 * - Polling 6s, tự dừng khi tab ẩn, hiển thị "Cập nhật lúc hh:mm:ss" (Asia/Ho_Chi_Minh)
 * - Đọc số bằng tiếng Việt (Web Speech API vi-VN, ưu tiên giọng "Natural", đọc nối tiếp theo hàng đợi)
 */

import { api } from '../api.js';
import { escapeHtml } from '../utils/helpers.js';

const POLL_MS = 6000;
let pollTimer = null;
let sharedAudioCtx = null;

// Trạng thái theo dõi gọi số:
// hasLoadedInitialDisplay = true sau lần tải đầu tiên (kể cả khi hàng chờ ban đầu trống)
let hasLoadedInitialDisplay = false;
const knownCalledByRoom = new Map();

// Hàng đợi phát giọng nói để nhiều phòng gọi cùng lúc đọc lần lượt, không đè nhau
const speechQueue = [];
let isSpeaking = false;
let speechWatchdogTimer = null;
let cachedViVoice = null;
let voicesEvaluated = false;

/** Mở khóa hoặc khôi phục AudioContext trên trình duyệt để phát chuông báo gọi số. */
function ensureAudioUnlocked() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!sharedAudioCtx) {
            sharedAudioCtx = new AudioCtx();
        }
        if (sharedAudioCtx.state === 'suspended') {
            sharedAudioCtx.resume().catch(() => {});
        }
        return sharedAudioCtx;
    } catch (e) {
        return null;
    }
}

/** Lấy chuỗi giờ:phút:giây hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh). */
function getVnTimeHms() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { if (p.type !== 'literal') map[p.type] = p.value; });
    return `${map.hour}:${map.minute}:${map.second}`;
}

/** Phát âm thanh chuông báo nhẹ gồm 2 nốt bằng Web Audio API trước khi đọc số thứ tự. */
function playGentleChime() {
    try {
        const ctx = ensureAudioUnlocked();
        if (!ctx) return;
        const now = ctx.currentTime;
        const notes = [
            { freq: 659.25, start: 0, dur: 0.18 },
            { freq: 880.0, start: 0.16, dur: 0.35 }
        ];
        notes.forEach(({ freq, start, dur }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + start);
            gain.gain.setValueAtTime(0.001, now + start);
            gain.gain.linearRampToValueAtTime(0.22, now + start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + start);
            osc.stop(now + start + dur + 0.02);
        });
    } catch (e) {}
}

/** Hiển thị hoặc ẩn thông báo trạng thái giọng đọc trên màn hình chờ. */
function showVoiceNotice(message) {
    const el = document.getElementById('pubQueueVoiceNotice');
    if (!el) return;
    if (!message) {
        el.style.display = 'none';
        el.textContent = '';
        return;
    }
    el.textContent = message;
    el.style.display = 'block';
}

/** Kiểm tra người dùng có đang bật tùy chọn âm thanh gọi số hay không. */
function isSoundEnabled() {
    return Boolean(document.getElementById('pubQueueSoundToggle')?.checked);
}

/**
 * Chọn giọng tiếng Việt (vi-VN), ưu tiên giọng có tên chứa "Natural"
 */
function pickVietnameseVoice() {
    try {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            cachedViVoice = null;
            voicesEvaluated = true;
            if (isSoundEnabled()) {
                showVoiceNotice('Trình duyệt hiện tại không hỗ trợ Web Speech API (đọc giọng nói).');
            }
            return null;
        }

        const voices = window.speechSynthesis.getVoices() || [];
        if (!voices.length) {
            return null;
        }

        voicesEvaluated = true;
        const viVoices = voices.filter((v) =>
            String(v.lang || '').toLowerCase().replace('_', '-').startsWith('vi')
        );

        if (!viVoices.length) {
            cachedViVoice = null;
            if (isSoundEnabled()) {
                showVoiceNotice('Thiết bị/trình duyệt chưa cài đặt giọng đọc tiếng Việt (vi-VN). Vui lòng bật gói giọng tiếng Việt hoặc dùng Edge/Chrome có giọng Natural.');
            }
            return null;
        }

        const naturalVoice = viVoices.find((v) =>
            String(v.name || '').toLowerCase().includes('natural')
        );
        cachedViVoice = naturalVoice || viVoices[0];
        showVoiceNotice('');
        return cachedViVoice;
    } catch (e) {
        return null;
    }
}

/** Xóa bộ đếm thời gian watchdog bảo vệ khi đọc giọng nói. */
function clearSpeechWatchdog() {
    if (speechWatchdogTimer) {
        clearTimeout(speechWatchdogTimer);
        speechWatchdogTimer = null;
    }
}

/** Dừng toàn bộ hàng đợi đọc giọng nói và hủy phát âm hiện tại. */
function stopAllSpeech() {
    speechQueue.length = 0;
    isSpeaking = false;
    clearSpeechWatchdog();
    try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
    } catch (e) {}
}

/** Xử lý tuần tự từng câu thông báo trong hàng đợi speechQueue qua SpeechSynthesis API. */
function processSpeechQueue() {
    if (!isSoundEnabled()) {
        stopAllSpeech();
        return;
    }
    if (isSpeaking || speechQueue.length === 0) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const voice = cachedViVoice || pickVietnameseVoice();
    if (voicesEvaluated && !voice) {
        showVoiceNotice('Thiết bị/trình duyệt chưa cài đặt giọng đọc tiếng Việt (vi-VN). Không thể phát thông báo giọng nói.');
    }

    const nextItem = speechQueue.shift();
    if (!nextItem) return;

    isSpeaking = true;

    const finishCurrent = () => {
        clearSpeechWatchdog();
        isSpeaking = false;
        if (isSoundEnabled() && speechQueue.length > 0) {
            setTimeout(processSpeechQueue, 180);
        }
    };

    try {
        if (nextItem.withChime) {
            playGentleChime();
        }

        const utter = new SpeechSynthesisUtterance(nextItem.text);
        if (voice) {
            utter.voice = voice;
            utter.lang = voice.lang || 'vi-VN';
        } else {
            utter.lang = 'vi-VN';
        }
        utter.rate = 0.95;
        utter.pitch = 1.0;

        utter.onend = finishCurrent;
        utter.onerror = finishCurrent;

        // Phòng trường hợp một số trình duyệt không bắn sự kiện onend
        speechWatchdogTimer = setTimeout(finishCurrent, 12000);
        window.speechSynthesis.speak(utter);
    } catch (e) {
        finishCurrent();
    }
}

/** Đưa một câu thông báo gọi số vào hàng đợi phát âm thanh. */
function enqueueSpeech(text, { withChime = true } = {}) {
    if (!isSoundEnabled() || !text) return;
    speechQueue.push({ text, withChime });
    processSpeechQueue();
}

/** Tạo nội dung câu đọc tiếng Việt mời bệnh nhân theo số thứ tự và phòng khám. */
function buildCallAnnouncementText(current, room) {
    const rawNum = current?.ticketNumber ?? current?.ticketCode ?? '';
    const cleanNum = String(rawNum).replace(/^#/, '').trim();
    const roomName = String(room || 'phòng khám').trim();
    return `Xin mời bệnh nhân số ${cleanNum}, vào ${roomName}`;
}

/**
 * Render danh sách bảng gọi số theo từng phòng khám và tự động phát âm thanh cho các số mới được gọi.
 * @param {Array<Object>} boards - Danh sách bảng hiển thị của từng bác sĩ/phòng khám.
 */
function renderBoards(boards = []) {
    const container = document.getElementById('pubQueueBoards');
    if (!container) return;

    const newlyCalledList = [];

    for (const b of boards) {
        const roomKey = String(b.doctorId);
        const curSig = b.current?.ticketCode
            ? `${b.current.ticketCode}:${b.current.calledAt || ''}:${b.current.callCount ?? 0}`
            : '';

        if (!hasLoadedInitialDisplay) {
            if (curSig) knownCalledByRoom.set(roomKey, curSig);
        } else {
            const prevSig = knownCalledByRoom.get(roomKey) || '';
            if (curSig && curSig !== prevSig) {
                newlyCalledList.push({
                    text: buildCallAnnouncementText(b.current, b.room)
                });
            }
            if (curSig) {
                knownCalledByRoom.set(roomKey, curSig);
            } else {
                knownCalledByRoom.delete(roomKey);
            }
        }
    }

    hasLoadedInitialDisplay = true;

    if (isSoundEnabled() && newlyCalledList.length > 0) {
        newlyCalledList.forEach((item) => enqueueSpeech(item.text, { withChime: true }));
    }

    container.innerHTML = boards.map((b) => `
        <section class="pub-room-card" aria-label="${escapeHtml(b.room)} - ${escapeHtml(b.doctorName)}">
            <div>
                <div style="font-size: var(--font-size-lg); font-weight: var(--font-weight-bold); color: var(--text-primary);">${escapeHtml(b.room)}</div>
                <div style="font-size: var(--font-size-sm); color: var(--text-secondary);">${escapeHtml(b.doctorName)} • ${escapeHtml(b.specialty)}</div>
            </div>

            <div class="pub-current-box">
                <div style="font-size: var(--font-size-xs); font-weight: 600; color: #1D4ED8; text-transform: uppercase;">Đang mời vào khám</div>
                <div class="pub-current-ticket">${escapeHtml(b.current?.ticketCode || '---')}</div>
                <div style="font-size: var(--font-size-base); font-weight: 600; color: var(--text-primary); margin-top: 4px;">
                    ${escapeHtml(b.current?.patientInitials || 'Chờ gọi số')}
                </div>
            </div>

            <div>
                <div style="font-size: var(--font-size-xs); font-weight: 600; color: var(--text-secondary); margin-bottom: 6px;">Các số kế tiếp</div>
                ${b.next && b.next.length > 0
                    ? `<div style="display: flex; flex-wrap: wrap; gap: 8px;">
                        ${b.next.map((n) => `
                            <span class="pub-next-chip">
                                <span>${escapeHtml(n.ticketCode)}</span>
                                <span style="font-size: 0.85em; color: var(--text-secondary);">(${escapeHtml(n.patientInitials)})</span>
                                ${n.priorityLabel ? `<span class="badge badge-warning">${escapeHtml(n.priorityLabel)}</span>` : ''}
                            </span>
                        `).join('')}
                    </div>`
                    : `<p style="font-size: 13px; color: var(--text-secondary); margin: 0;">Chưa có số chờ kế tiếp.</p>`
                }
            </div>
        </section>
    `).join('');
}

/**
 * Gom danh sách lượt hàng chờ phẳng từ API /queues/display thành từng bảng theo bác sĩ/phòng khám.
 * @param {Array<Object>} items - Danh sách item hàng chờ từ BE.
 * @returns {Array<Object>} Mảng bảng hiển thị theo phòng.
 */
function buildBoardsFromDisplayItems(items = []) {
    const map = new Map();
    for (const item of items) {
        const key = String(item.doctorId);
        if (!map.has(key)) {
            map.set(key, {
                doctorId: item.doctorId,
                room: item.specialtyName ? `Phòng ${item.specialtyName}` : `Phòng khám #${item.doctorId}`,
                doctorName: item.doctorName || 'Bác sĩ',
                specialty: item.specialtyName || '',
                current: null,
                next: []
            });
        }
        const board = map.get(key);
        if (item.status === 'called' || item.status === 'in_progress') {
            if (!board.current || item.status === 'called') {
                board.current = {
                    ticketNumber: item.ticketNumber,
                    ticketCode: item.ticketCode || `#${item.ticketNumber}`,
                    patientInitials: item.displayPatientName || 'Bệnh nhân',
                    calledAt: item.calledAt || ''
                };
            }
        } else if (item.status === 'waiting') {
            board.next.push({
                ticketCode: item.ticketCode || `#${item.ticketNumber}`,
                patientInitials: item.displayPatientName || 'Bệnh nhân',
                priorityLabel: Number(item.priority || 0) > 0 ? 'Ưu tiên' : ''
            });
        }
    }
    return Array.from(map.values());
}

/** Gọi GET /api/queues/display để cập nhật bảng gọi số công khai và thời gian cập nhật. */
async function fetchDisplay() {
    const banner = document.getElementById('pubQueueReconnectBanner');
    const updatedEl = document.getElementById('pubQueueUpdatedAt');
    try {
        const res = await api.get('/queues/display');
        if (banner) banner.style.display = 'none';
        const boards = Array.isArray(res?.data)
            ? buildBoardsFromDisplayItems(res.data)
            : (res?.data?.boards || []);
        if (boards.length === 0) {
            hasLoadedInitialDisplay = true;
            knownCalledByRoom.clear();
            const container = document.getElementById('pubQueueBoards');
            if (container) {
                container.innerHTML = `<div class="pub-room-card" style="grid-column: 1 / -1; text-align: center; padding: 40px;"><strong>Hiện chưa có bệnh nhân nào trong hàng chờ hôm nay.</strong></div>`;
            }
        } else {
            renderBoards(boards);
        }
        if (updatedEl) updatedEl.textContent = `Cập nhật lúc ${getVnTimeHms()}`;
    } catch (err) {
        if (banner) banner.style.display = 'block';
    }
}

/** Bắt đầu chu kỳ polling cập nhật bảng gọi số mỗi 6 giây (chỉ chạy khi tab đang hiển thị). */
function startPolling() {
    stopPolling();
    if (document.hidden) return;
    fetchDisplay();
    pollTimer = setInterval(() => {
        if (!document.hidden) fetchDisplay();
    }, POLL_MS);
}

/** Dừng chu kỳ polling bảng gọi số. */
function stopPolling() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

// Khởi tạo màn hình gọi số công khai, gắn sự kiện bật tiếng, toàn màn hình và visibilitychange
document.addEventListener('DOMContentLoaded', () => {
    const soundToggle = document.getElementById('pubQueueSoundToggle');
    if (soundToggle) {
        // Sau khi tải lại trang, ô "Âm thanh gọi số" luôn mặc định bỏ tick
        soundToggle.checked = false;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        pickVietnameseVoice();
        window.speechSynthesis.addEventListener?.('voiceschanged', pickVietnameseVoice);
    }

    soundToggle?.addEventListener('change', (e) => {
        if (e.target.checked) {
            ensureAudioUnlocked();
            pickVietnameseVoice();
            enqueueSpeech('Đã bật âm thanh gọi số', { withChime: true });
        } else {
            stopAllSpeech();
            showVoiceNotice('');
        }
    });

    document.getElementById('pubQueueFullscreenBtn')?.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
            document.exitFullscreen?.().catch(() => {});
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopPolling();
        else startPolling();
    });

    startPolling();
});
