/**
 * MediSmart - Public Queue Display Controller (ES Module)
 * Màn hình gọi số công khai (KHÔNG cần đăng nhập, KHÔNG sidebar):
 * - Chỉ hiển thị số đang gọi, các số kế tiếp, tên bác sĩ/phòng, tên viết tắt
 * - Polling 6s, tự dừng khi tab ẩn, hiển thị "Cập nhật lúc hh:mm:ss" (Asia/Ho_Chi_Minh)
 * - Tự khôi phục khi mất mạng ("Đang kết nối lại")
 * - Công tắc âm thanh gọi số (mặc định tắt để tuân thủ autoplay)
 */

import { api } from '../api.js';
import { escapeHtml } from '../utils/helpers.js';

const POLL_MS = 6000;
let pollTimer = null;
let lastCalledSignature = '';
let sharedAudioCtx = null;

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

let cachedViFemaleVoice = null;

function pickVietnameseFemaleVoice() {
    try {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
        const voices = window.speechSynthesis.getVoices() || [];
        if (!voices.length) return null;

        const viVoices = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith('vi'));
        if (!viVoices.length) return null;

        const femaleKeywords = ['hoaimy', 'hoài my', 'linh', 'chi', 'mai', 'lan', 'nga', 'huong', 'hương', 'female', 'woman', 'nu', 'nữ', 'google tiếng việt'];
        const preferred = viVoices.find((v) => {
            const name = String(v.name || '').toLowerCase();
            return femaleKeywords.some((kw) => name.includes(kw));
        });
        cachedViFemaleVoice = preferred || viVoices[0];
        return cachedViFemaleVoice;
    } catch (e) {
        return null;
    }
}

function speakCallAnnouncement(ticketCode, room) {
    try {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
        const codeSpoken = String(ticketCode || '').split('').join(' ');
        const text = `Xin mời số ${codeSpoken} vào ${room || 'phòng khám'}`;
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        const voice = cachedViFemaleVoice || pickVietnameseFemaleVoice();
        if (voice) {
            utter.voice = voice;
            utter.lang = voice.lang || 'vi-VN';
        } else {
            utter.lang = 'vi-VN';
        }
        utter.rate = 0.95;
        utter.pitch = 1.08;
        window.speechSynthesis.speak(utter);
    } catch (e) {}
}

function renderBoards(boards = []) {
    const container = document.getElementById('pubQueueBoards');
    if (!container) return;

    const prevMap = new Map(
        lastCalledSignature
            ? lastCalledSignature.split('|').map((entry) => {
                const [did, tc, ca] = entry.split(':');
                return [did, `${tc}:${ca}`];
            })
            : []
    );

    const sig = boards.map((b) => `${b.doctorId}:${b.current?.ticketCode || ''}:${b.current?.calledAt || ''}`).join('|');
    const soundOn = Boolean(document.getElementById('pubQueueSoundToggle')?.checked);
    if (lastCalledSignature && sig !== lastCalledSignature && soundOn) {
        const newlyCalled = boards.find((b) => {
            if (!b.current?.ticketCode) return false;
            const prev = prevMap.get(String(b.doctorId)) || ':';
            return prev !== `${b.current.ticketCode}:${b.current.calledAt || ''}`;
        });
        playGentleChime();
        if (newlyCalled?.current) {
            setTimeout(() => {
                speakCallAnnouncement(newlyCalled.current.ticketCode, newlyCalled.room);
            }, 380);
        }
    }
    lastCalledSignature = sig;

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

function startPolling() {
    stopPolling();
    if (document.hidden) return;
    fetchDisplay();
    pollTimer = setInterval(() => {
        if (!document.hidden) fetchDisplay();
    }, POLL_MS);
}

function stopPolling() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        pickVietnameseFemaleVoice();
        window.speechSynthesis.addEventListener?.('voiceschanged', pickVietnameseFemaleVoice);
    }

    document.getElementById('pubQueueSoundToggle')?.addEventListener('change', (e) => {
        if (e.target.checked) {
            ensureAudioUnlocked();
            playGentleChime();
        }
    });

    document.getElementById('pubQueueFullscreenBtn')?.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
            document.exitFullscreen?.().catch(() => {});
        }
    });

    window.addEventListener('storage', (e) => {
        if (e.key === 'medismart_mock_queue' && !document.hidden) {
            fetchDisplay();
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopPolling();
        else startPolling();
    });

    startPolling();
});
