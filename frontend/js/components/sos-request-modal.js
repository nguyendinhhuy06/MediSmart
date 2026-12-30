/**
 * MediSmart - Modal gửi yêu cầu SOS tới phòng khám (dùng chung cho khách chưa đăng nhập & Cổng bệnh nhân)
 * Gọi POST /api/emergency-requests — bắt buộc SĐT, chống bấm gửi 2 lần, hiện mã yêu cầu,
 * luôn giữ nút gọi 115 nổi bật và cảnh báo form không thay thế cấp cứu.
 */

import { api } from '../api.js';
import { getUser } from '../auth.js';
import { escapeHtml } from '../utils/helpers.js';

/** Cờ chống gửi trùng yêu cầu SOS khi người dùng bấm liên tiếp. */
let isSubmittingSos = false;

/**
 * Mở modal gửi yêu cầu hỗ trợ khẩn cấp (SOS) tới phòng khám.
 * Tự động điền sẵn họ tên/SĐT nếu người dùng đã đăng nhập, luôn hiển thị nút gọi 115,
 * kiểm tra SĐT hợp lệ và gửi POST `/emergency-requests`.
 * @param {Object} [options={}] - Tùy chọn mở modal.
 * @param {HTMLElement|null} [options.triggerEl=null] - Phần tử kích hoạt để khôi phục focus khi đóng modal.
 */
export function openSosRequestModal({ triggerEl = null } = {}) {
    document.getElementById('msSosReqBackdrop')?.remove();
    const user = getUser();

    const backdrop = document.createElement('div');
    backdrop.id = 'msSosReqBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.cssText =
        'position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.62);display:flex;align-items:center;justify-content:center;padding:16px;';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'msSosReqTitle');

    const defaultName = user?.full_name || user?.name || '';
    const defaultPhone = user?.phone || '';

    backdrop.innerHTML = `
        <div style="max-width:500px;width:100%;background:var(--surface,#fff);border-radius:16px;border:1px solid var(--border,#E2E8F0);box-shadow:0 20px 45px rgba(15,23,42,0.22);overflow:hidden;">
            <div style="padding:16px 20px;background:#FEF2F2;border-bottom:1px solid #FECACA;display:flex;justify-content:space-between;align-items:center;gap:12px;">
                <h3 id="msSosReqTitle" style="margin:0;font-size:17px;color:#B91C1C;font-weight:700;">Gửi yêu cầu hỗ trợ khẩn cấp (SOS)</h3>
                <button type="button" id="msSosCloseBtn" aria-label="Đóng" style="border:none;background:transparent;font-size:22px;line-height:1;cursor:pointer;color:#991B1B;">&times;</button>
            </div>

            <div id="msSosBody" style="padding:18px 20px;display:flex;flex-direction:column;gap:12px;font-size:14px;">
                <div style="background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;padding:10px 12px;color:#991B1B;line-height:1.45;">
                    <strong>Cảnh báo quan trọng:</strong> Form này <strong>không thay thế cho cuộc gọi cấp cứu y tế</strong>. Nếu đang nguy kịch (đau ngực, khó thở, bất tỉnh, chảy máu nhiều), hãy bấm gọi 115 ngay lập tức!
                    <div style="margin-top:8px;">
                        <a href="tel:115" class="btn btn-danger btn-sm" style="display:inline-flex;align-items:center;gap:6px;background:#DC2626;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:700;">
                            📞 GỌI CẤP CỨU 115 NGAY
                        </a>
                    </div>
                </div>

                <form id="msSosForm" novalidate style="display:flex;flex-direction:column;gap:10px;">
                    <div class="form-group" style="margin:0;">
                        <label for="msSosPhone" class="form-label">Số điện thoại liên hệ <span style="color:#DC2626;">*</span></label>
                        <input type="tel" id="msSosPhone" class="form-input" value="${escapeHtml(defaultPhone)}" placeholder="Ví dụ: 0912345678" required style="width:100%;min-height:42px;">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="msSosName" class="form-label">Họ tên người cần hỗ trợ (tùy chọn)</label>
                        <input type="text" id="msSosName" class="form-input" value="${escapeHtml(defaultName)}" placeholder="Nhập họ tên..." maxlength="120" style="width:100%;min-height:42px;">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="msSosLocation" class="form-label">Vị trí / Địa chỉ hiện tại (tùy chọn)</label>
                        <input type="text" id="msSosLocation" class="form-input" placeholder="Số nhà, đường, quận..." maxlength="255" style="width:100%;min-height:42px;">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="msSosMessage" class="form-label">Mô tả ngắn tình trạng (tùy chọn)</label>
                        <textarea id="msSosMessage" class="form-textarea" rows="2" maxlength="500" placeholder="Mô tả triệu chứng hoặc yêu cầu hỗ trợ..." style="width:100%;"></textarea>
                    </div>
                    <div id="msSosErr" role="alert" style="color:#DC2626;font-size:13px;min-height:18px;"></div>
                    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                        <button type="button" class="btn btn-outline" id="msSosCancelBtn" style="min-height:42px;">Hủy</button>
                        <button type="submit" class="btn btn-danger" id="msSosSubmitBtn" style="min-height:42px;background:#DC2626;color:#fff;border:none;">Gửi yêu cầu SOS</button>
                    </div>
                </form>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);

    // Dọn dẹp modal và khôi phục focus khi đóng qua nút đóng, backdrop hoặc phím Escape
    const close = () => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        if (triggerEl && typeof triggerEl.focus === 'function') triggerEl.focus();
    };
    const onKey = (e) => {
        if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
    });
    backdrop.querySelector('#msSosCloseBtn')?.addEventListener('click', close);
    backdrop.querySelector('#msSosCancelBtn')?.addEventListener('click', close);

    const form = backdrop.querySelector('#msSosForm');
    const errEl = backdrop.querySelector('#msSosErr');
    const submitBtn = backdrop.querySelector('#msSosSubmitBtn');

    // Kiểm tra SĐT Việt Nam hợp lệ và gửi yêu cầu SOS kèm khóa chống gửi 2 lần
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmittingSos) return;
        if (errEl) errEl.textContent = '';

        const contactPhone = backdrop.querySelector('#msSosPhone')?.value?.trim().replace(/[\s.-]/g, '') || '';
        const contactName = backdrop.querySelector('#msSosName')?.value?.trim() || undefined;
        const locationText = backdrop.querySelector('#msSosLocation')?.value?.trim() || undefined;
        const message = backdrop.querySelector('#msSosMessage')?.value?.trim() || undefined;

        if (!contactPhone) {
            if (errEl) errEl.textContent = 'Vui lòng nhập số điện thoại liên hệ.';
            return;
        }
        if (!/^(0|\+84)\d{8,10}$/.test(contactPhone)) {
            if (errEl) errEl.textContent = 'Số điện thoại không hợp lệ (VD: 0912345678).';
            return;
        }

        isSubmittingSos = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang gửi SOS...';
        }

        try {
            const res = await api.post('/emergency-requests', {
                contactPhone,
                contactName,
                locationText,
                message
            });
            const d = res?.data || {};
            const bodyEl = backdrop.querySelector('#msSosBody');
            if (bodyEl) {
                bodyEl.innerHTML = `
                    <div style="background:#ECFDF5;border:1px solid #6EE7B7;border-radius:10px;padding:14px;color:#065F46;">
                        <div style="font-size:16px;font-weight:700;margin-bottom:6px;">Đã tiếp nhận yêu cầu SOS!</div>
                        <div>Mã yêu cầu của bạn: <strong style="font-size:16px;">${escapeHtml(d.requestCode || `SOS-${d.id || ''}`)}</strong></div>
                        <div style="margin-top:6px;font-size:13px;">Nhân viên trực phòng khám đã nhận cảnh báo và sẽ liên hệ lại số <strong>${escapeHtml(d.contactPhone || contactPhone)}</strong> trong vòng ${escapeHtml(String(d.sosResponseMinutes || 5))} phút.</div>
                    </div>
                    <div style="background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;padding:10px 12px;color:#991B1B;font-size:13px;">
                        Nếu tình trạng chuyển biến xấu, <strong>đừng chờ đợi — hãy gọi 115 ngay!</strong>
                        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
                            <a href="tel:115" style="background:#DC2626;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:700;">📞 Gọi 115 ngay</a>
                            <button type="button" class="btn btn-outline" id="msSosDoneBtn">Đóng</button>
                        </div>
                    </div>
                `;
                bodyEl.querySelector('#msSosDoneBtn')?.addEventListener('click', close);
            }
        } catch (err) {
            if (errEl) {
                errEl.textContent =
                    err?.message || 'Không thể gửi yêu cầu SOS. Nếu khẩn cấp hãy gọi ngay 115!';
            }
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Gửi yêu cầu SOS';
            }
        } finally {
            isSubmittingSos = false;
        }
    });

    backdrop.querySelector('#msSosPhone')?.focus();
}
