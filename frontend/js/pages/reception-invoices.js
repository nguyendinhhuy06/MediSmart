/**
 * MediSmart - Trang Hóa đơn & Thu phí (Lễ tân / Thu ngân)
 * Sử dụng Mock Data tập trung qua api.js (/invoices, /invoices/:id/payments, /services, /patients, /appointments).
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { DataTable } from '../components/data-table.js';
import { MoneyInput } from '../components/money-input.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';

const INVOICE_STATUS_MAP = {
    unpaid: { label: 'Chưa thanh toán', variant: 'danger' },
    partially_paid: { label: 'Thanh toán một phần', variant: 'warning' },
    paid: { label: 'Đã thanh toán', variant: 'success' },
    refunded: { label: 'Đã hoàn tiền', variant: 'neutral' }
};

const METHOD_LABEL = {
    cash: 'Tiền mặt',
    transfer: 'Chuyển khoản'
};

let invoicesState = [];
let summaryState = {};
let servicesCache = [];
let patientsCache = [];
let appointmentsCache = [];
let dataTableInstance = null;
let isSubmittingCreate = false;
let isSubmittingPayment = false;
let activeOverlayTrigger = null;

const filterState = {
    q: '',
    date: '',
    status: 'all',
    method: 'all'
};

function formatVnDateTime(isoStr) {
    if (!isoStr) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(isoStr));
    } catch (e) {
        return formatDate(isoStr);
    }
}

function getMethodsSummary(payments = []) {
    if (!Array.isArray(payments) || payments.length === 0) return 'Chưa có';
    const uniq = Array.from(new Set(payments.map(p => METHOD_LABEL[p.method] || p.method)));
    return uniq.join(', ');
}

function closeOverlays() {
    document.getElementById('invDrawerBackdrop')?.remove();
    document.getElementById('invDrawerPanel')?.remove();
    document.getElementById('invPayModalBackdrop')?.remove();
    if (activeOverlayTrigger && typeof activeOverlayTrigger.focus === 'function') {
        activeOverlayTrigger.focus();
    }
    activeOverlayTrigger = null;
}

function closePayModalOnly() {
    document.getElementById('invPayModalBackdrop')?.remove();
}

function renderPrintArea(inv) {
    const printEl = document.getElementById('invoicePrintArea');
    if (!printEl || !inv) return;

    const latestPayment = Array.isArray(inv.payments) && inv.payments.length > 0
        ? inv.payments[inv.payments.length - 1]
        : null;

    printEl.innerHTML = `
        <div class="inv-print-header">
            <div class="inv-print-brand">
                <img src="../../assets/icons/medismart-logo.png" alt="MediSmart">
                <div>
                    <div style="font-size:18px;font-weight:700;color:#1e40af;">PHÒNG KHÁM ĐA KHOA MEDISMART</div>
                    <div>123 Nguyễn Văn Cừ, Quận 5, TP. Hồ Chí Minh</div>
                    <div>Hotline: 1900 1234 • Website: medismart.vn</div>
                </div>
            </div>
            <div style="text-align:right;">
                <div style="font-size:18px;font-weight:700;">HÓA ĐƠN THU PHÍ</div>
                <div>Mã hóa đơn: <strong>${escapeHtml(inv.code)}</strong></div>
                <div>Ngày lập: ${escapeHtml(formatVnDateTime(inv.createdAt))}</div>
            </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
            <div>
                <div><strong>Mã bệnh nhân:</strong> ${escapeHtml(inv.patientCode || '—')}</div>
                <div><strong>Họ tên bệnh nhân:</strong> ${escapeHtml(inv.patientName || '—')}</div>
                <div><strong>Số điện thoại:</strong> ${escapeHtml(inv.patientPhone || '—')}</div>
            </div>
            <div>
                <div><strong>Lịch khám liên quan:</strong> ${escapeHtml(inv.appointmentCode || 'Không có')}</div>
                <div><strong>Nhân viên lập:</strong> ${escapeHtml(inv.createdByName || '—')}</div>
                <div><strong>Trạng thái:</strong> ${escapeHtml(INVOICE_STATUS_MAP[inv.status]?.label || inv.status)}</div>
            </div>
        </div>

        <table class="inv-print-table">
            <thead>
                <tr>
                    <th style="width:44px;">STT</th>
                    <th>Dịch vụ / Khoản phí</th>
                    <th style="text-align:right;">Đơn giá</th>
                    <th style="text-align:center;width:64px;">SL</th>
                    <th style="text-align:right;">Thành tiền</th>
                </tr>
            </thead>
            <tbody>
                ${(inv.items || []).map((it, idx) => `
                    <tr>
                        <td>${idx + 1}</td>
                        <td>${escapeHtml(it.name)}</td>
                        <td style="text-align:right;">${escapeHtml(formatCurrency(it.unitPrice ?? it.price ?? 0))}</td>
                        <td style="text-align:center;">${escapeHtml(String(it.quantity || 1))}</td>
                        <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(it.amount || 0))}</strong></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <table class="inv-print-totals">
            <tr>
                <td>Tổng tiền:</td>
                <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(inv.total || 0))}</strong></td>
            </tr>
            <tr>
                <td>Đã thanh toán:</td>
                <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(inv.paidAmount || 0))}</strong></td>
            </tr>
            <tr>
                <td>Còn nợ:</td>
                <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(inv.remainingAmount || 0))}</strong></td>
            </tr>
            <tr>
                <td>Phương thức thanh toán:</td>
                <td style="text-align:right;">${escapeHtml(getMethodsSummary(inv.payments))}</td>
            </tr>
            <tr>
                <td>Ngày thanh toán:</td>
                <td style="text-align:right;">${escapeHtml(latestPayment ? formatVnDateTime(latestPayment.paidAt) : 'Chưa thanh toán')}</td>
            </tr>
        </table>

        <div style="margin-top:28px;display:flex;justify-content:space-between;text-align:center;">
            <div style="width:45%;">
                <div style="font-weight:600;">Người nộp tiền</div>
                <div style="font-size:11px;color:#64748b;">(Ký, ghi rõ họ tên)</div>
            </div>
            <div style="width:45%;">
                <div style="font-weight:600;">Thu ngân</div>
                <div style="font-size:11px;color:#64748b;">${escapeHtml(inv.createdByName || '')}</div>
            </div>
        </div>
    `;
}

function handlePrintInvoice(inv) {
    renderPrintArea(inv);
    window.print();
}

function openDetailDrawer(inv, triggerEl) {
    closeOverlays();
    activeOverlayTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'invDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'invDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'invDetailDrawerTitle');

    const canPay = inv.status === 'unpaid' || inv.status === 'partially_paid';

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="invDetailDrawerTitle">Chi tiết hóa đơn ${escapeHtml(inv.code)}</h3>
                <p class="admin-drawer-subtitle">Lập lúc ${escapeHtml(formatVnDateTime(inv.createdAt))} bởi ${escapeHtml(inv.createdByName || '—')}</p>
            </div>
            <button type="button" class="btn-icon" id="invDetailCloseBtn" aria-label="Đóng chi tiết hóa đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>

        <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-4);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="text-muted">Trạng thái hóa đơn</span>
                <span>${renderStatusBadge(inv.status, { customMap: INVOICE_STATUS_MAP })}</span>
            </div>

            <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);display:grid;grid-template-columns:130px 1fr;gap:6px;font-size:var(--font-size-sm);">
                <span class="text-muted">Mã bệnh nhân:</span><strong>${escapeHtml(inv.patientCode || '—')}</strong>
                <span class="text-muted">Tên bệnh nhân:</span><strong>${escapeHtml(inv.patientName || '—')}</strong>
                <span class="text-muted">Điện thoại:</span><span>${escapeHtml(inv.patientPhone || '—')}</span>
                <span class="text-muted">Lịch khám:</span><span>${escapeHtml(inv.appointmentCode || 'Không gắn lịch')}</span>
                <span class="text-muted">Nhân viên lập:</span><span>${escapeHtml(inv.createdByName || '—')}</span>
            </div>

            <div>
                <h4 style="margin:0 0 var(--space-2);font-size:var(--font-size-base);">Danh sách dịch vụ & khoản phí</h4>
                <div style="border:1px solid var(--border);border-radius:var(--radius-md);overflow:hidden;">
                    <table class="table" style="width:100%;margin:0;">
                        <thead>
                            <tr>
                                <th>Tên dịch vụ</th>
                                <th style="text-align:right;">Đơn giá</th>
                                <th style="text-align:center;">SL</th>
                                <th style="text-align:right;">Thành tiền</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${(inv.items || []).map(it => `
                                <tr>
                                    <td>${escapeHtml(it.name)}</td>
                                    <td style="text-align:right;">${escapeHtml(formatCurrency(it.unitPrice ?? it.price ?? 0))}</td>
                                    <td style="text-align:center;">${escapeHtml(String(it.quantity || 1))}</td>
                                    <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(it.amount || 0))}</strong></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>

            <div style="background:var(--primary-50);border:1px solid var(--primary-light);border-radius:var(--radius-md);padding:var(--space-3);display:flex;flex-direction:column;gap:6px;font-size:var(--font-size-sm);">
                <div style="display:flex;justify-content:space-between;"><span>Tổng tiền hóa đơn:</span><strong>${escapeHtml(formatCurrency(inv.total || 0))}</strong></div>
                <div style="display:flex;justify-content:space-between;"><span>Đã thanh toán:</span><strong style="color:var(--success);">${escapeHtml(formatCurrency(inv.paidAmount || 0))}</strong></div>
                <div style="display:flex;justify-content:space-between;"><span>Còn nợ:</span><strong style="color:var(--danger);">${escapeHtml(formatCurrency(inv.remainingAmount || 0))}</strong></div>
            </div>

            <div>
                <h4 style="margin:0 0 var(--space-2);font-size:var(--font-size-base);">Lịch sử thanh toán (${(inv.payments || []).length} lần)</h4>
                ${(inv.payments && inv.payments.length > 0)
                    ? `<div style="display:flex;flex-direction:column;gap:var(--space-2);">
                        ${inv.payments.map((p, idx) => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                    <strong>Lần ${idx + 1}: ${escapeHtml(formatCurrency(p.amount))}</strong>
                                    <span class="badge badge-info">${escapeHtml(METHOD_LABEL[p.method] || p.method)}</span>
                                </div>
                                <div class="text-muted" style="font-size:var(--font-size-xs);margin-top:4px;">
                                    ${escapeHtml(formatVnDateTime(p.paidAt))} • Thu ngân: ${escapeHtml(p.staffName || '—')}
                                </div>
                                ${p.note ? `<div style="margin-top:4px;">${escapeHtml(p.note)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>`
                    : '<div class="text-muted" style="font-size:var(--font-size-sm);">Chưa có giao dịch thanh toán nào.</div>'}
            </div>
        </div>

        <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);flex-wrap:wrap;">
            <button type="button" class="btn btn-outline" id="invDetailPrintBtn" style="min-height:44px;">
                <i data-lucide="printer" style="width:16px;height:16px;"></i>
                <span>In hóa đơn</span>
            </button>
            ${canPay ? `
                <button type="button" class="btn btn-primary" id="invDetailPayBtn" style="min-height:44px;">
                    <i data-lucide="credit-card" style="width:16px;height:16px;"></i>
                    <span>Thu tiền</span>
                </button>
            ` : ''}
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    backdrop.addEventListener('click', closeOverlays);
    panel.querySelector('#invDetailCloseBtn')?.addEventListener('click', closeOverlays);
    panel.querySelector('#invDetailPrintBtn')?.addEventListener('click', () => handlePrintInvoice(inv));
    panel.querySelector('#invDetailPayBtn')?.addEventListener('click', () => openPaymentModal(inv, panel.querySelector('#invDetailPayBtn')));
    panel.querySelector('#invDetailCloseBtn')?.focus();
}

function openPaymentModal(inv, triggerEl) {
    if (inv.status === 'paid' || inv.status === 'refunded' || Number(inv.remainingAmount || 0) <= 0) {
        Toast.warning('Hóa đơn đã hoàn tất thanh toán.');
        return;
    }
    closePayModalOnly();
    if (!activeOverlayTrigger) activeOverlayTrigger = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'invPayModalBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = 'var(--z-modal, 1010)';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'invPayModalTitle');

    const remaining = Number(inv.remainingAmount || 0);
    const idempotencyKey = `pay_${inv.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    backdrop.innerHTML = `
        <div class="modal show" style="max-width:480px;width:calc(100% - 24px);">
            <div class="modal-header">
                <h3 class="modal-title" id="invPayModalTitle">Thu tiền hóa đơn ${escapeHtml(inv.code)}</h3>
                <button type="button" class="btn-icon" id="invPayCloseBtn" aria-label="Đóng hộp thoại thanh toán">
                    <i data-lucide="x" style="width:18px;height:18px;"></i>
                </button>
            </div>
            <form id="invPayForm" novalidate>
                <div class="modal-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                    <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);display:flex;flex-direction:column;gap:4px;">
                        <div style="display:flex;justify-content:space-between;"><span>Bệnh nhân:</span><strong>${escapeHtml(inv.patientName)}</strong></div>
                        <div style="display:flex;justify-content:space-between;"><span>Tổng tiền (không đổi):</span><strong>${escapeHtml(formatCurrency(inv.total))}</strong></div>
                        <div style="display:flex;justify-content:space-between;"><span>Đã thanh toán:</span><span>${escapeHtml(formatCurrency(inv.paidAmount))}</span></div>
                        <div style="display:flex;justify-content:space-between;"><span>Còn nợ:</span><strong style="color:var(--danger);">${escapeHtml(formatCurrency(remaining))}</strong></div>
                    </div>

                    <div>
                        <label class="form-label">Hình thức thu</label>
                        <div class="inv-pay-mode-group">
                            <button type="button" class="inv-pay-mode-btn active" data-pay-mode="full">Thanh toán toàn bộ</button>
                            <button type="button" class="inv-pay-mode-btn" data-pay-mode="partial">Thanh toán một phần</button>
                        </div>
                    </div>

                    <div id="invPayAmountMount"></div>

                    <div class="form-group">
                        <label for="invPayMethodSelect" class="form-label">Phương thức thanh toán <span class="required">*</span></label>
                        <select id="invPayMethodSelect" class="form-select" style="min-height:44px;">
                            <option value="cash">Tiền mặt</option>
                            <option value="transfer">Chuyển khoản</option>
                        </select>
                    </div>

                    <div class="form-group">
                        <label for="invPayNoteInput" class="form-label">Ghi chú giao dịch</label>
                        <input type="text" id="invPayNoteInput" class="form-input" placeholder="Ví dụ: Thu tiền tại quầy / Mã GD ngân hàng" style="min-height:44px;">
                    </div>

                    <div id="invPayFormError" class="form-error" role="alert"></div>
                </div>
                <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
                    <button type="button" class="btn btn-outline" id="invPayCancelBtn" style="min-height:44px;">Hủy</button>
                    <button type="submit" class="btn btn-primary" id="invPaySubmitBtn" style="min-height:44px;">Xác nhận thu tiền</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(backdrop);
    if (window.lucide) window.lucide.createIcons();

    const moneyMount = backdrop.querySelector('#invPayAmountMount');
    const moneyInput = new MoneyInput({
        container: moneyMount,
        id: 'invPayAmountInput',
        label: 'Số tiền thanh toán (VND)',
        value: String(remaining),
        required: true
    });

    const amountEl = document.getElementById('invPayAmountInput');
    if (amountEl) amountEl.readOnly = true;

    backdrop.querySelectorAll('[data-pay-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
            backdrop.querySelectorAll('[data-pay-mode]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const mode = btn.getAttribute('data-pay-mode');
            if (!amountEl) return;
            if (mode === 'full') {
                amountEl.value = String(remaining);
                amountEl.readOnly = true;
                amountEl.dispatchEvent(new Event('input'));
            } else {
                amountEl.readOnly = false;
                amountEl.value = '';
                amountEl.focus();
                amountEl.dispatchEvent(new Event('input'));
            }
        });
    });

    backdrop.querySelector('#invPayCloseBtn')?.addEventListener('click', closePayModalOnly);
    backdrop.querySelector('#invPayCancelBtn')?.addEventListener('click', closePayModalOnly);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closePayModalOnly();
    });

    const form = backdrop.querySelector('#invPayForm');
    const submitBtn = backdrop.querySelector('#invPaySubmitBtn');
    const formErr = backdrop.querySelector('#invPayFormError');

    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmittingPayment) return;

        const parsed = moneyInput.getValue();
        if (!parsed.valid || parsed.value <= 0) {
            if (formErr) formErr.textContent = parsed.error || 'Số tiền thanh toán phải lớn hơn 0 và không được âm.';
            return;
        }
        if (parsed.value > remaining) {
            if (formErr) formErr.textContent = `Số tiền thanh toán không được vượt quá số tiền còn nợ (${formatCurrency(remaining)}).`;
            return;
        }

        isSubmittingPayment = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang xử lý...';
        }
        if (formErr) formErr.textContent = '';

        try {
            const method = backdrop.querySelector('#invPayMethodSelect')?.value || 'cash';
            const note = backdrop.querySelector('#invPayNoteInput')?.value || '';
            const res = await api.post(`/invoices/${inv.id}/payments`, {
                amount: parsed.value,
                method,
                note,
                idempotencyKey
            });
            Toast.success(res.message || 'Đã ghi nhận thanh toán.');
            closeOverlays();
            await loadInvoices();
            if (res.data) {
                openDetailDrawer(res.data);
            }
        } catch (err) {
            if (formErr) formErr.textContent = err?.message || 'Không thể thanh toán hóa đơn.';
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Xác nhận thu tiền';
            }
        } finally {
            isSubmittingPayment = false;
        }
    });
}

function openCreateInvoiceDrawer(triggerEl) {
    closeOverlays();
    activeOverlayTrigger = triggerEl || document.activeElement;

    const existingApptIds = new Set(
        invoicesState
            .filter(i => i.appointmentId && i.status !== 'refunded')
            .map(i => Number(i.appointmentId))
    );

    const backdrop = document.createElement('div');
    backdrop.id = 'invDrawerBackdrop';
    backdrop.className = 'admin-drawer-backdrop show';

    const panel = document.createElement('aside');
    panel.id = 'invDrawerPanel';
    panel.className = 'admin-form-drawer show';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'invCreateDrawerTitle');

    let draftItems = [];

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="invCreateDrawerTitle">Lập hóa đơn mới</h3>
                <p class="admin-drawer-subtitle">Tạo từ lịch khám, dịch vụ chỉ định hoặc khoản phí phát sinh</p>
            </div>
            <button type="button" class="btn-icon" id="invCreateCloseBtn" aria-label="Đóng tạo hóa đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <form id="invCreateForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div class="form-group">
                    <label for="invApptSelect" class="form-label">Liên kết lịch khám (tùy chọn)</label>
                    <select id="invApptSelect" class="form-select" style="min-height:44px;">
                        <option value="">-- Không gắn lịch khám (lập lẻ) --</option>
                        ${appointmentsCache
                            .filter(a => a.status !== 'cancelled' && a.status !== 'no_show')
                            .map(a => {
                                const hasInv = existingApptIds.has(Number(a.id));
                                return `<option value="${escapeHtml(String(a.id))}" data-has-inv="${hasInv ? '1' : '0'}">${escapeHtml(a.code || `APT-${a.id}`)} • ${escapeHtml(a.patientName || '')} (${escapeHtml(formatDate(a.date))})${hasInv ? ' [Đã có HĐ]' : ''}</option>`;
                            }).join('')}
                    </select>
                </div>

                <div class="form-group">
                    <label for="invPatientSelect" class="form-label">Bệnh nhân <span class="required">*</span></label>
                    <select id="invPatientSelect" class="form-select" style="min-height:44px;" required>
                        <option value="">-- Chọn bệnh nhân --</option>
                        ${patientsCache.map(p => `<option value="${escapeHtml(String(p.id))}">${escapeHtml(p.code || `BN-${p.id}`)} • ${escapeHtml(p.fullName)} (${escapeHtml(p.phone || '')})</option>`).join('')}
                    </select>
                </div>

                <div style="border-top:1px solid var(--border);padding-top:var(--space-3);">
                    <label class="form-label">Thêm dịch vụ từ bảng giá</label>
                    <div style="display:flex;gap:var(--space-2);">
                        <select id="invServiceAddSelect" class="form-select" style="min-height:44px;flex:1;">
                            <option value="">-- Chọn dịch vụ chỉ định --</option>
                            ${servicesCache.filter(s => s.isActive !== false).map(s => `<option value="${escapeHtml(String(s.id))}">${escapeHtml(s.name)} (${escapeHtml(formatCurrency(s.price))})</option>`).join('')}
                        </select>
                        <button type="button" class="btn btn-outline" id="invAddServiceBtn" style="min-height:44px;">+ Thêm</button>
                    </div>
                </div>

                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-2);">
                        <label class="form-label" style="margin:0;">Danh sách dịch vụ & phí phát sinh <span class="required">*</span></label>
                        <button type="button" class="btn btn-sm btn-outline" id="invAddExtraFeeBtn" style="min-height:36px;">+ Phí phát sinh</button>
                    </div>
                    <div id="invDraftItemsList"></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:var(--space-3);background:var(--primary-50);border-radius:var(--radius-md);margin-top:var(--space-2);">
                        <strong>Tổng tiền hóa đơn:</strong>
                        <strong id="invCreateTotalPreview" style="font-size:var(--font-size-lg);color:var(--primary-dark);">0₫</strong>
                    </div>
                </div>

                <div id="invCreateFormError" class="form-error" role="alert"></div>
            </div>
            <div class="admin-drawer-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);">
                <button type="button" class="btn btn-outline" id="invCreateCancelBtn" style="min-height:44px;">Hủy</button>
                <button type="submit" class="btn btn-primary" id="invCreateSubmitBtn" style="min-height:44px;">Lưu hóa đơn</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    if (window.lucide) window.lucide.createIcons();

    const listEl = panel.querySelector('#invDraftItemsList');
    const totalEl = panel.querySelector('#invCreateTotalPreview');
    const errEl = panel.querySelector('#invCreateFormError');

    function renderDraftItems() {
        if (!listEl || !totalEl) return;
        if (draftItems.length === 0) {
            listEl.innerHTML = '<div class="text-muted" style="font-size:var(--font-size-sm);padding:8px 0;">Chưa có dịch vụ nào. Chọn từ lịch khám, bảng giá hoặc thêm phí phát sinh.</div>';
            totalEl.textContent = formatCurrency(0);
            return;
        }
        listEl.innerHTML = draftItems.map((it, idx) => `
            <div class="inv-item-row" data-idx="${idx}">
                <input type="text" class="form-input inv-draft-name" value="${escapeHtml(it.name)}" placeholder="Tên dịch vụ / khoản phí" aria-label="Tên dịch vụ dòng ${idx + 1}" style="min-height:40px;">
                <input type="number" min="0" step="1000" class="form-input inv-draft-price" value="${escapeHtml(String(it.unitPrice))}" placeholder="Đơn giá" aria-label="Đơn giá dòng ${idx + 1}" style="min-height:40px;">
                <input type="number" min="1" step="1" class="form-input inv-draft-qty" value="${escapeHtml(String(it.quantity))}" placeholder="SL" aria-label="Số lượng dòng ${idx + 1}" style="min-height:40px;">
                <button type="button" class="btn btn-sm btn-outline inv-draft-remove" aria-label="Xóa dòng ${idx + 1}" style="min-height:40px;color:var(--danger);">×</button>
            </div>
        `).join('');

        const total = draftItems.reduce((s, it) => s + (Math.max(0, Number(it.unitPrice || 0)) * Math.max(1, Number(it.quantity || 1))), 0);
        totalEl.textContent = formatCurrency(total);

        listEl.querySelectorAll('.inv-item-row').forEach(rowEl => {
            const idx = Number(rowEl.getAttribute('data-idx'));
            rowEl.querySelector('.inv-draft-name')?.addEventListener('input', (e) => {
                draftItems[idx].name = e.target.value;
            });
            rowEl.querySelector('.inv-draft-price')?.addEventListener('input', (e) => {
                const v = Number(e.target.value);
                draftItems[idx].unitPrice = Number.isFinite(v) && v >= 0 ? v : 0;
                const t = draftItems.reduce((s, it) => s + (Number(it.unitPrice || 0) * Number(it.quantity || 1)), 0);
                totalEl.textContent = formatCurrency(t);
            });
            rowEl.querySelector('.inv-draft-qty')?.addEventListener('input', (e) => {
                const q = Math.max(1, parseInt(e.target.value || '1', 10) || 1);
                draftItems[idx].quantity = q;
                const t = draftItems.reduce((s, it) => s + (Number(it.unitPrice || 0) * Number(it.quantity || 1)), 0);
                totalEl.textContent = formatCurrency(t);
            });
            rowEl.querySelector('.inv-draft-remove')?.addEventListener('click', () => {
                draftItems.splice(idx, 1);
                renderDraftItems();
            });
        });
    }

    renderDraftItems();

    panel.querySelector('#invApptSelect')?.addEventListener('change', (e) => {
        const apptId = e.target.value;
        if (!apptId) return;
        const appt = appointmentsCache.find(a => String(a.id) === String(apptId));
        if (!appt) return;
        const patSelect = panel.querySelector('#invPatientSelect');
        if (patSelect && appt.patientId) patSelect.value = String(appt.patientId);
        draftItems = [{
            serviceId: appt.serviceId || null,
            name: appt.serviceName || `Khám ${appt.specialty || 'chuyên khoa'}`,
            category: 'service',
            unitPrice: Number(appt.fee || 300000),
            quantity: 1
        }];
        renderDraftItems();
    });

    panel.querySelector('#invAddServiceBtn')?.addEventListener('click', () => {
        const sel = panel.querySelector('#invServiceAddSelect');
        const sid = sel?.value;
        if (!sid) return;
        const svc = servicesCache.find(s => String(s.id) === String(sid));
        if (!svc) return;
        draftItems.push({
            serviceId: svc.id,
            name: svc.name,
            category: 'service',
            unitPrice: Number(svc.price || 0),
            quantity: 1
        });
        renderDraftItems();
    });

    panel.querySelector('#invAddExtraFeeBtn')?.addEventListener('click', () => {
        draftItems.push({
            serviceId: null,
            name: 'Phí vật tư / dịch vụ phát sinh',
            category: 'extra',
            unitPrice: 50000,
            quantity: 1
        });
        renderDraftItems();
    });

    backdrop.addEventListener('click', closeOverlays);
    panel.querySelector('#invCreateCloseBtn')?.addEventListener('click', closeOverlays);
    panel.querySelector('#invCreateCancelBtn')?.addEventListener('click', closeOverlays);

    const form = panel.querySelector('#invCreateForm');
    const submitBtn = panel.querySelector('#invCreateSubmitBtn');

    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmittingCreate) return;
        if (errEl) errEl.textContent = '';

        const patientId = panel.querySelector('#invPatientSelect')?.value;
        const appointmentId = panel.querySelector('#invApptSelect')?.value || null;
        if (!patientId) {
            if (errEl) errEl.textContent = 'Vui lòng chọn bệnh nhân.';
            return;
        }
        if (draftItems.length === 0) {
            if (errEl) errEl.textContent = 'Vui lòng thêm ít nhất 1 dịch vụ hoặc khoản phí.';
            return;
        }

        isSubmittingCreate = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang lưu...';
        }

        try {
            const res = await api.post('/invoices', {
                patientId: Number(patientId),
                appointmentId: appointmentId ? Number(appointmentId) : null,
                items: draftItems
            });
            Toast.success(res.message || 'Đã tạo hóa đơn mới.');
            closeOverlays();
            await loadInvoices();
            if (res.data) openDetailDrawer(res.data);
        } catch (err) {
            if (errEl) errEl.textContent = err?.message || 'Không thể tạo hóa đơn.';
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Lưu hóa đơn';
            }
        } finally {
            isSubmittingCreate = false;
        }
    });
}

function renderShellAndFilters() {
    const root = document.getElementById('invoicesMainView');
    if (!root) return;

    root.innerHTML = `
        <section class="inv-header">
            <div>
                <h2>Hóa đơn & Thu phí</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Quản lý hóa đơn khám bệnh, thu tiền toàn bộ hoặc nhiều đợt và in biên lai.</p>
            </div>
            <button type="button" class="btn btn-primary" id="invCreateOpenBtn" style="min-height:44px;">
                <i data-lucide="plus" style="width:16px;height:16px;"></i>
                <span>Lập hóa đơn mới</span>
            </button>
        </section>

        <section class="inv-summary-grid" aria-label="Tổng hợp hóa đơn">
            <div class="inv-summary-card">
                <div class="inv-summary-label">Số hóa đơn</div>
                <div class="inv-summary-val" id="invSumCount">0</div>
            </div>
            <div class="inv-summary-card">
                <div class="inv-summary-label">Tổng giá trị</div>
                <div class="inv-summary-val" id="invSumTotal">0₫</div>
            </div>
            <div class="inv-summary-card">
                <div class="inv-summary-label">Đã thanh toán</div>
                <div class="inv-summary-val" id="invSumPaid" style="color:var(--success);">0₫</div>
            </div>
            <div class="inv-summary-card">
                <div class="inv-summary-label">Còn nợ</div>
                <div class="inv-summary-val" id="invSumRemaining" style="color:var(--danger);">0₫</div>
            </div>
        </section>

        <section class="inv-card">
            <div class="inv-filters">
                <div class="form-group" style="margin:0;">
                    <label for="invSearchInput" class="form-label">Tìm kiếm</label>
                    <input type="text" id="invSearchInput" class="form-input" placeholder="Mã hóa đơn, tên hoặc mã BN..." value="${escapeHtml(filterState.q)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="invDateInput" class="form-label">Ngày tạo</label>
                    <input type="date" id="invDateInput" class="form-input" value="${escapeHtml(filterState.date)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="invStatusFilter" class="form-label">Trạng thái</label>
                    <select id="invStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="unpaid">Chưa thanh toán</option>
                        <option value="partially_paid">Thanh toán một phần</option>
                        <option value="paid">Đã thanh toán</option>
                        <option value="refunded">Đã hoàn tiền</option>
                    </select>
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="invMethodFilter" class="form-label">Phương thức TT</label>
                    <select id="invMethodFilter" class="form-select">
                        <option value="all">Tất cả phương thức</option>
                        <option value="cash">Tiền mặt</option>
                        <option value="transfer">Chuyển khoản</option>
                    </select>
                </div>
                <button type="button" class="btn btn-outline" id="invClearFiltersBtn">Xóa lọc</button>
            </div>
            <div id="invTableWrap"></div>
        </section>
    `;

    const tableWrap = document.getElementById('invTableWrap');
    dataTableInstance = new DataTable({
        container: tableWrap,
        searchable: false,
        pageSize: 10,
        emptyTitle: 'Không có hóa đơn phù hợp',
        emptyDescription: 'Thử thay đổi bộ lọc hoặc lập hóa đơn mới.',
        columns: [
            {
                key: 'code',
                label: 'Mã hóa đơn',
                render: (_v, row) => `<strong>${escapeHtml(row.code)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt))}</div>`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) => `<strong>${escapeHtml(row.patientName)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.patientCode)}</div>`
            },
            {
                key: 'appointmentCode',
                label: 'Lịch khám',
                render: (_v, row) => escapeHtml(row.appointmentCode || '—')
            },
            {
                key: 'total',
                label: 'Tổng tiền',
                render: (_v, row) => `<strong>${escapeHtml(formatCurrency(row.total || 0))}</strong>`
            },
            {
                key: 'paidAmount',
                label: 'Đã trả / Còn nợ',
                render: (_v, row) => `
                    <div style="color:var(--success);font-weight:600;">${escapeHtml(formatCurrency(row.paidAmount || 0))}</div>
                    <div style="color:var(--danger);font-size:11px;">Nợ: ${escapeHtml(formatCurrency(row.remainingAmount || 0))}</div>
                `
            },
            {
                key: 'status',
                label: 'Trạng thái',
                render: (_v, row) => renderStatusBadge(row.status, { customMap: INVOICE_STATUS_MAP })
            },
            {
                key: 'createdByName',
                label: 'Nhân viên lập',
                render: (_v, row) => escapeHtml(row.createdByName || '—')
            },
            {
                key: 'actions',
                label: 'Thao tác',
                render: (_v, row) => {
                    const canPay = row.status === 'unpaid' || row.status === 'partially_paid';
                    return `
                        <div class="inv-actions-cell">
                            <button type="button" class="btn btn-sm btn-outline inv-btn-detail" data-inv-id="${escapeHtml(String(row.id))}">Chi tiết</button>
                            ${canPay ? `<button type="button" class="btn btn-sm btn-primary inv-btn-pay" data-inv-id="${escapeHtml(String(row.id))}">Thu tiền</button>` : ''}
                            <button type="button" class="btn btn-sm btn-outline inv-btn-print" data-inv-id="${escapeHtml(String(row.id))}">In</button>
                        </div>
                    `;
                }
            }
        ]
    });

    tableWrap?.addEventListener('click', (e) => {
        const detailBtn = e.target.closest('.inv-btn-detail');
        if (detailBtn) {
            const inv = invoicesState.find(i => String(i.id) === detailBtn.getAttribute('data-inv-id'));
            if (inv) openDetailDrawer(inv, detailBtn);
            return;
        }
        const payBtn = e.target.closest('.inv-btn-pay');
        if (payBtn) {
            const inv = invoicesState.find(i => String(i.id) === payBtn.getAttribute('data-inv-id'));
            if (inv) openPaymentModal(inv, payBtn);
            return;
        }
        const printBtn = e.target.closest('.inv-btn-print');
        if (printBtn) {
            const inv = invoicesState.find(i => String(i.id) === printBtn.getAttribute('data-inv-id'));
            if (inv) handlePrintInvoice(inv);
        }
    });

    document.getElementById('invCreateOpenBtn')?.addEventListener('click', (e) => {
        openCreateInvoiceDrawer(e.currentTarget);
    });

    document.getElementById('invSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        loadInvoices();
    });
    document.getElementById('invDateInput')?.addEventListener('change', (e) => {
        filterState.date = e.target.value;
        loadInvoices();
    });
    document.getElementById('invStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadInvoices();
    });
    document.getElementById('invMethodFilter')?.addEventListener('change', (e) => {
        filterState.method = e.target.value;
        loadInvoices();
    });
    document.getElementById('invClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.date = '';
        filterState.status = 'all';
        filterState.method = 'all';
        document.getElementById('invSearchInput').value = '';
        document.getElementById('invDateInput').value = '';
        document.getElementById('invStatusFilter').value = 'all';
        document.getElementById('invMethodFilter').value = 'all';
        loadInvoices();
    });

    if (window.lucide) window.lucide.createIcons();
}

function updateSummaryCards() {
    const s = summaryState || {};
    const cEl = document.getElementById('invSumCount');
    const tEl = document.getElementById('invSumTotal');
    const pEl = document.getElementById('invSumPaid');
    const rEl = document.getElementById('invSumRemaining');
    if (cEl) cEl.textContent = String(s.totalCount ?? invoicesState.length);
    if (tEl) tEl.textContent = formatCurrency(s.totalAmount || 0);
    if (pEl) pEl.textContent = formatCurrency(s.paidAmount || 0);
    if (rEl) rEl.textContent = formatCurrency(s.remainingAmount || 0);
}

async function loadInvoices() {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.date) params.set('date', filterState.date);
        if (filterState.status !== 'all') params.set('status', filterState.status);
        if (filterState.method !== 'all') params.set('method', filterState.method);
        const res = await api.get(`/invoices?${params.toString()}`);
        invoicesState = Array.isArray(res.data) ? res.data : [];
        summaryState = res.summary || {};
        updateSummaryCards();
        dataTableInstance?.setData(invoicesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách hóa đơn.');
    }
}

async function loadReferenceData() {
    const [svcRes, patRes, apptRes] = await Promise.allSettled([
        api.get('/services'),
        api.get('/patients'),
        api.get('/appointments')
    ]);
    servicesCache = svcRes.status === 'fulfilled' && Array.isArray(svcRes.value?.data) ? svcRes.value.data : [];
    patientsCache = patRes.status === 'fulfilled' && Array.isArray(patRes.value?.data) ? patRes.value.data : [];
    appointmentsCache = apptRes.status === 'fulfilled' && Array.isArray(apptRes.value?.data) ? apptRes.value.data : [];
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (document.getElementById('invPayModalBackdrop')) {
            closePayModalOnly();
        } else if (document.getElementById('invDrawerPanel')) {
            closeOverlays();
        }
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const shell = initStaffShell({ allowedRoles: ['receptionist'], activePage: 'invoices' });
    if (!shell) return;
    const root = document.getElementById('invoicesMainView');
    if (root) renderSkeleton(root, 4);

    try {
        await loadReferenceData();
        renderShellAndFilters();
        await loadInvoices();
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Hóa đơn.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
