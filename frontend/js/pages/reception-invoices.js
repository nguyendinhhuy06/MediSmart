/**
 * MediSmart - Trang Hóa đơn & Thu phí (Lễ tân / Thu ngân / Admin)
 * Nối BE thật: GET/POST /api/invoices, GET /api/invoices/:id,
 * POST /api/invoices/:id/payments, POST /api/invoices/:id/adjustments.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { DataTable } from '../components/data-table.js';
import { MoneyInput } from '../components/money-input.js';
import { promptReason } from '../components/reason-dialog.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { Toast } from '../components/toast.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';

const INVOICE_STATUS_MAP = {
    unpaid: { label: 'Chưa thanh toán', variant: 'warning' },
    partial: { label: 'Thanh toán một phần', variant: 'info' },
    paid: { label: 'Đã thanh toán', variant: 'success' },
    cancelled: { label: 'Đã hủy', variant: 'neutral' },
    refunded: { label: 'Đã hoàn tiền', variant: 'danger' }
};

const METHOD_LABEL = {
    cash: 'Tiền mặt',
    bank_transfer: 'Chuyển khoản',
    vnpay_qr: 'VNPAY-QR'
};

const ADJ_TYPE_LABEL = {
    cancel: 'Hủy hóa đơn',
    refund: 'Hoàn tiền',
    discount: 'Giảm giá bổ sung',
    correction: 'Điều chỉnh đối soát'
};

let invoicesState = [];
let servicesCache = [];
let medicinesCache = [];
let patientsCache = [];
let dataTableInstance = null;
let isSubmittingCreate = false;
let isSubmittingPayment = false;
let activeOverlayTrigger = null;

const filterState = {
    q: '',
    date: '',
    status: 'all'
};

/** Định dạng chuỗi thời gian ISO sang dd/mm/yyyy HH:mm theo giờ Việt Nam. */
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

/** Tổng hợp danh sách tên phương thức thanh toán không trùng lặp từ các lần thu tiền. */
function getMethodsSummary(payments = []) {
    if (!Array.isArray(payments) || payments.length === 0) return 'Chưa có';
    const uniq = Array.from(new Set(payments.map((p) => METHOD_LABEL[p.method] || p.method)));
    return uniq.join(', ');
}

/** Đóng toàn bộ drawer chi tiết/tạo hóa đơn và modal thu tiền đang mở, trả focus về nút kích hoạt. */
function closeOverlays() {
    document.getElementById('invDrawerBackdrop')?.remove();
    document.getElementById('invDrawerPanel')?.remove();
    document.getElementById('invPayModalBackdrop')?.remove();
    if (activeOverlayTrigger && typeof activeOverlayTrigger.focus === 'function') {
        activeOverlayTrigger.focus();
    }
    activeOverlayTrigger = null;
}

/** Đóng riêng modal thu tiền/VNPAY mà giữ nguyên drawer chi tiết hóa đơn phía sau. */
function closePayModalOnly() {
    document.getElementById('invPayModalBackdrop')?.remove();
}

/**
 * Đổ dữ liệu hóa đơn vào vùng `#invoicePrintArea` để phục vụ in biên lai.
 * @param {Object} inv - Chi tiết hóa đơn từ API /invoices/:id.
 */
function renderPrintArea(inv) {
    const printEl = document.getElementById('invoicePrintArea');
    if (!printEl || !inv) return;

    const latestPayment =
        Array.isArray(inv.payments) && inv.payments.length > 0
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
                <div>Mã hóa đơn: <strong>${escapeHtml(inv.invoiceCode || `HD-${inv.id}`)}</strong></div>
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
                <div><strong>Hồ sơ khám:</strong> ${inv.recordId ? `BA-${escapeHtml(String(inv.recordId))}` : 'Lập lẻ'}</div>
                <div><strong>Nhân viên lập:</strong> ${escapeHtml(inv.createdByName || '—')}</div>
                <div><strong>Trạng thái:</strong> ${escapeHtml(INVOICE_STATUS_MAP[inv.status]?.label || inv.status)}</div>
            </div>
        </div>

        <table class="inv-print-table">
            <thead>
                <tr>
                    <th style="width:44px;">STT</th>
                    <th>Dịch vụ / Thuốc</th>
                    <th style="text-align:right;">Đơn giá</th>
                    <th style="text-align:center;width:64px;">SL</th>
                    <th style="text-align:right;">Thành tiền</th>
                </tr>
            </thead>
            <tbody>
                ${(inv.items || [])
                    .map(
                        (it, idx) => `
                    <tr>
                        <td>${idx + 1}</td>
                        <td>${escapeHtml(it.description || '—')}</td>
                        <td style="text-align:right;">${escapeHtml(formatCurrency(it.unitPrice || 0))}</td>
                        <td style="text-align:center;">${escapeHtml(String(it.quantity || 1))}</td>
                        <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(it.lineTotal || 0))}</strong></td>
                    </tr>
                `
                    )
                    .join('')}
            </tbody>
        </table>

        <table class="inv-print-totals">
            <tr>
                <td>Tạm tính:</td>
                <td style="text-align:right;">${escapeHtml(formatCurrency(inv.subtotal || 0))}</td>
            </tr>
            ${
                inv.bhyt?.applied
                    ? `<tr>
                <td>Quỹ BHYT thanh toán (${escapeHtml(String(inv.bhyt.benefitRate || 0))}% — chờ BHXH):</td>
                <td style="text-align:right;">-${escapeHtml(formatCurrency(inv.bhyt.coveredAmount || 0))}</td>
            </tr>`
                    : ''
            }
            ${
                Number(inv.discount || 0) > 0
                    ? `<tr>
                <td>Giảm giá:</td>
                <td style="text-align:right;">-${escapeHtml(formatCurrency(inv.discount || 0))}</td>
            </tr>`
                    : ''
            }
            <tr>
                <td>Tổng tiền hóa đơn:</td>
                <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(inv.total || 0))}</strong></td>
            </tr>
            <tr>
                <td>Khách phải trả:</td>
                <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(inv.patientPayable ?? inv.total ?? 0))}</strong></td>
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
                <td>Ngày thanh toán gần nhất:</td>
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

/** Tải chi tiết hóa đơn theo ID và kích hoạt hộp thoại in của trình duyệt. */
async function handlePrintInvoice(invoiceId) {
    try {
        const res = await api.get(`/invoices/${invoiceId}`);
        if (!res?.data) {
            Toast.error('Không tải được chi tiết hóa đơn để in.');
            return;
        }
        renderPrintArea(res.data);
        window.print();
    } catch (err) {
        Toast.error(err?.message || 'Không thể tải dữ liệu in hóa đơn.');
    }
}

/**
 * Mở drawer xem chi tiết hóa đơn (items, BHYT, lịch sử thanh toán, lịch sử điều chỉnh).
 * @param {number} invoiceId - ID hóa đơn cần xem.
 * @param {HTMLElement} [triggerEl] - Phần tử kích hoạt để khôi phục focus khi đóng.
 */
async function openDetailDrawer(invoiceId, triggerEl) {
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

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="invDetailDrawerTitle">Chi tiết hóa đơn</h3>
                <p class="admin-drawer-subtitle">Đang tải thông tin hóa đơn...</p>
            </div>
            <button type="button" class="btn-icon" id="invDetailCloseBtn" aria-label="Đóng chi tiết hóa đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <div class="admin-drawer-body" id="invDetailBody"></div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    refreshIcons();

    backdrop.addEventListener('click', closeOverlays);
    panel.querySelector('#invDetailCloseBtn')?.addEventListener('click', closeOverlays);

    const bodyEl = panel.querySelector('#invDetailBody');
    if (bodyEl) renderSkeleton(bodyEl, 4);

    let inv;
    try {
        const res = await api.get(`/invoices/${invoiceId}`);
        inv = res?.data;
        if (!inv) throw new Error('Không tìm thấy hóa đơn.');
    } catch (err) {
        if (bodyEl) {
            renderErrorState(bodyEl, {
                message: err?.message || 'Không thể tải chi tiết hóa đơn.',
                onRetry: () => openDetailDrawer(invoiceId, activeOverlayTrigger)
            });
        }
        return;
    }

    renderDetailDrawerContent(panel, inv);
}

/**
 * Render nội dung chi tiết hóa đơn và gắn sự kiện thu tiền, VNPAY-QR, in, hủy, hoàn tiền, giảm giá.
 * @param {HTMLElement} panel - Thẻ aside drawer chi tiết.
 * @param {Object} inv - Đối tượng chi tiết hóa đơn.
 */
function renderDetailDrawerContent(panel, inv) {
    const canPay = (inv.status === 'unpaid' || inv.status === 'partial') && Number(inv.remainingAmount || 0) > 0;
    const canCancel = !['cancelled', 'refunded'].includes(inv.status) && Number(inv.paidAmount || 0) === 0;
    const canRefund = !['cancelled', 'refunded'].includes(inv.status) && Number(inv.paidAmount || 0) > Number(inv.refundedAmount || 0);
    const canExtraDiscount = inv.status === 'unpaid' || inv.status === 'partial';
    const adjustments = Array.isArray(inv.adjustments) ? inv.adjustments : [];

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="invDetailDrawerTitle">Chi tiết hóa đơn ${escapeHtml(inv.invoiceCode || `HD-${inv.id}`)}</h3>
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
                <span class="text-muted">Hồ sơ khám:</span><span>${inv.recordId ? `BA-${escapeHtml(String(inv.recordId))}` : 'Lập lẻ'}</span>
                <span class="text-muted">Nhân viên lập:</span><span>${escapeHtml(inv.createdByName || '—')}</span>
            </div>

            <div>
                <h4 style="margin:0 0 var(--space-2);font-size:var(--font-size-base);">Danh sách dịch vụ &amp; thuốc (${(inv.items || []).length})</h4>
                <div style="border:1px solid var(--border);border-radius:var(--radius-md);overflow:hidden;">
                    <table class="table" style="width:100%;margin:0;">
                        <thead>
                            <tr>
                                <th>Nội dung</th>
                                <th style="text-align:right;">Đơn giá</th>
                                <th style="text-align:center;">SL</th>
                                <th style="text-align:right;">Thành tiền</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${(inv.items || [])
                                .map(
                                    (it) => `
                                <tr>
                                    <td>
                                        <div>${escapeHtml(it.description || '—')}</div>
                                        <div class="text-muted" style="font-size:11px;">${it.itemType === 'medicine' ? 'Thuốc' : 'Dịch vụ'}</div>
                                    </td>
                                    <td style="text-align:right;">${escapeHtml(formatCurrency(it.unitPrice || 0))}</td>
                                    <td style="text-align:center;">${escapeHtml(String(it.quantity || 1))}</td>
                                    <td style="text-align:right;"><strong>${escapeHtml(formatCurrency(it.lineTotal || 0))}</strong></td>
                                </tr>
                            `
                                )
                                .join('')}
                        </tbody>
                    </table>
                </div>
            </div>

            <div style="background:var(--primary-50);border:1px solid var(--primary-light);border-radius:var(--radius-md);padding:var(--space-3);display:flex;flex-direction:column;gap:6px;font-size:var(--font-size-sm);">
                <div style="display:flex;justify-content:space-between;"><span>Tạm tính:</span><span>${escapeHtml(formatCurrency(inv.subtotal || 0))}</span></div>
                ${
                    inv.bhyt?.applied
                        ? `<div style="display:flex;justify-content:space-between;color:var(--primary-dark);">
                            <span>Quỹ BHYT trả (${escapeHtml(String(inv.bhyt.benefitRate || 0))}% • Thẻ ${escapeHtml(inv.bhyt.cardNumber || '')} • ${inv.bhyt.claimStatus === 'pending' ? 'Chờ BHXH thanh toán' : escapeHtml(inv.bhyt.claimStatus || '')}):</span>
                            <strong>-${escapeHtml(formatCurrency(inv.bhyt.coveredAmount || 0))}</strong>
                        </div>`
                        : ''
                }
                <div style="display:flex;justify-content:space-between;"><span>Giảm giá:</span><span>-${escapeHtml(formatCurrency(inv.discount || 0))}</span></div>
                <div style="display:flex;justify-content:space-between;"><span>Tổng tiền hóa đơn:</span><strong>${escapeHtml(formatCurrency(inv.total || 0))}</strong></div>
                <div style="display:flex;justify-content:space-between;"><span>Khách phải trả:</span><strong>${escapeHtml(formatCurrency(inv.patientPayable ?? inv.total ?? 0))}</strong></div>
                <div style="display:flex;justify-content:space-between;"><span>Đã thanh toán:</span><strong style="color:var(--success);">${escapeHtml(formatCurrency(inv.paidAmount || 0))}</strong></div>
                ${
                    Number(inv.refundedAmount || 0) > 0
                        ? `<div style="display:flex;justify-content:space-between;"><span>Đã hoàn tiền:</span><strong style="color:var(--warning);">${escapeHtml(formatCurrency(inv.refundedAmount || 0))}</strong></div>`
                        : ''
                }
                <div style="display:flex;justify-content:space-between;"><span>Còn nợ:</span><strong style="color:var(--danger);">${escapeHtml(formatCurrency(inv.remainingAmount || 0))}</strong></div>
            </div>

            <div>
                <h4 style="margin:0 0 var(--space-2);font-size:var(--font-size-base);">Lịch sử thanh toán (${(inv.payments || []).length} lần)</h4>
                ${
                    inv.payments && inv.payments.length > 0
                        ? `<div style="display:flex;flex-direction:column;gap:var(--space-2);">
                        ${inv.payments
                            .map(
                                (p, idx) => `
                            <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                    <strong>Lần ${idx + 1}: ${escapeHtml(formatCurrency(p.amount))}</strong>
                                    <span class="badge badge-info">${escapeHtml(METHOD_LABEL[p.method] || p.method)}</span>
                                </div>
                                <div class="text-muted" style="font-size:var(--font-size-xs);margin-top:4px;">
                                    ${escapeHtml(formatVnDateTime(p.paidAt))} • Thu ngân: ${escapeHtml(p.receivedByName || '—')}
                                </div>
                                ${p.referenceNo ? `<div style="margin-top:4px;">Mã GD: <code>${escapeHtml(p.referenceNo)}</code></div>` : ''}
                            </div>
                        `
                            )
                            .join('')}
                    </div>`
                        : '<div class="text-muted" style="font-size:var(--font-size-sm);">Chưa có giao dịch thanh toán nào.</div>'
                }
            </div>

            ${
                adjustments.length > 0
                    ? `<div>
                        <h4 style="margin:0 0 var(--space-2);font-size:var(--font-size-base);">Lịch sử điều chỉnh (${adjustments.length})</h4>
                        <div style="display:flex;flex-direction:column;gap:var(--space-2);">
                            ${adjustments
                                .map(
                                    (adj) => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);">
                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                        <strong>${escapeHtml(ADJ_TYPE_LABEL[adj.adjType] || adj.adjType)}</strong>
                                        <span>${escapeHtml(formatCurrency(adj.amount || 0))}</span>
                                    </div>
                                    <div class="text-muted" style="font-size:var(--font-size-xs);margin-top:4px;">
                                        ${escapeHtml(formatVnDateTime(adj.createdAt))} • ${escapeHtml(adj.createdByName || '—')}
                                    </div>
                                    <div style="margin-top:4px;">Lý do: ${escapeHtml(adj.reason || '—')}</div>
                                </div>
                            `
                                )
                                .join('')}
                        </div>
                    </div>`
                    : ''
            }
        </div>

        ${
            inv.hasManualReconcile
                ? `<div style="background:var(--warning-light, #fef3c7);border:1px solid var(--warning, #d97706);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);color:var(--text-primary);">
                    <strong>Cảnh báo đối soát tay VNPAY-QR:</strong> Có giao dịch VNPAY nhận tiền sau khi hóa đơn đã hủy hoặc đã thu đủ.
                    ${(inv.vnpayTransactions || []).filter((t) => t.status === 'manual_reconcile').map((t) => `<div style="margin-top:4px;font-size:12px;">• Mã ${escapeHtml(t.txnRef)} (${escapeHtml(formatCurrency(t.amount))}): ${escapeHtml(t.reconcileNote || 'Cần đối soát tay')}</div>`).join('')}
                </div>`
                : ''
        }

        <div class="admin-drawer-footer" style="display:flex;justify-content:space-between;gap:var(--space-2);flex-wrap:wrap;">
            <div style="display:flex;gap:var(--space-2);flex-wrap:wrap;">
                ${canCancel ? `<button type="button" class="btn btn-outline" id="invDetailCancelBtn" style="min-height:44px;color:var(--danger);border-color:var(--danger);">Hủy hóa đơn</button>` : ''}
                ${canRefund ? `<button type="button" class="btn btn-outline" id="invDetailRefundBtn" style="min-height:44px;color:var(--danger);border-color:var(--danger);">Hoàn tiền</button>` : ''}
                ${canExtraDiscount ? `<button type="button" class="btn btn-outline" id="invDetailDiscountBtn" style="min-height:44px;">Giảm giá</button>` : ''}
            </div>
            <div style="display:flex;gap:var(--space-2);flex-wrap:wrap;margin-left:auto;">
                <button type="button" class="btn btn-outline" id="invDetailPrintBtn" style="min-height:44px;">
                    <i data-lucide="printer" style="width:16px;height:16px;"></i>
                    <span>In hóa đơn</span>
                </button>
                ${
                    canPay
                        ? `<button type="button" class="btn btn-outline" id="invDetailVnpayBtn" style="min-height:44px;border-color:var(--primary);color:var(--primary);">
                    <i data-lucide="qr-code" style="width:16px;height:16px;"></i>
                    <span>Thu qua VNPAY-QR</span>
                </button>
                <button type="button" class="btn btn-primary" id="invDetailPayBtn" style="min-height:44px;">
                    <i data-lucide="credit-card" style="width:16px;height:16px;"></i>
                    <span>Thu tiền</span>
                </button>`
                        : ''
                }
            </div>
        </div>
    `;

    refreshIcons();

    panel.querySelector('#invDetailCloseBtn')?.addEventListener('click', closeOverlays);
    panel.querySelector('#invDetailPrintBtn')?.addEventListener('click', () => {
        renderPrintArea(inv);
        window.print();
    });
    panel.querySelector('#invDetailVnpayBtn')?.addEventListener('click', () =>
        openVnpayModal(inv, panel.querySelector('#invDetailVnpayBtn'))
    );
    panel.querySelector('#invDetailPayBtn')?.addEventListener('click', () =>
        openPaymentModal(inv, panel.querySelector('#invDetailPayBtn'))
    );

    // Hủy hóa đơn (chỉ áp dụng khi chưa thu tiền) qua POST /invoices/:id/adjustments
    panel.querySelector('#invDetailCancelBtn')?.addEventListener('click', async () => {
        const reason = await promptReason({
            title: `Hủy hóa đơn ${inv.invoiceCode}`,
            message: 'Hóa đơn sẽ chuyển sang trạng thái Đã hủy (không xóa dữ liệu). Vui lòng nhập lý do hủy:',
            placeholder: 'Ví dụ: Lập nhầm bệnh nhân / đổi chỉ định dịch vụ...',
            confirmText: 'Xác nhận hủy hóa đơn'
        });
        if (!reason) return;
        try {
            const res = await api.post(`/invoices/${inv.id}/adjustments`, {
                adjType: 'cancel',
                reason
            });
            Toast.success(res.message || 'Đã hủy hóa đơn.');
            await loadInvoices();
            await openDetailDrawer(inv.id, activeOverlayTrigger);
        } catch (err) {
            Toast.error(err?.message || 'Không thể hủy hóa đơn.');
        }
    });

    // Hoàn tiền hóa đơn qua POST /invoices/:id/adjustments
    panel.querySelector('#invDetailRefundBtn')?.addEventListener('click', async () => {
        const maxRefund = Math.max(0, Number(inv.paidAmount || 0) - Number(inv.refundedAmount || 0));
        const reason = await promptReason({
            title: `Hoàn tiền hóa đơn ${inv.invoiceCode}`,
            message: `Số tiền có thể hoàn tối đa: ${formatCurrency(maxRefund)}. Hệ thống sẽ hoàn toàn bộ số tiền có thể hoàn. Vui lòng nhập lý do hoàn tiền:`,
            placeholder: 'Ví dụ: Khách hủy dịch vụ cận lâm sàng / thu dư...',
            confirmText: 'Xác nhận hoàn tiền'
        });
        if (!reason) return;
        try {
            const res = await api.post(`/invoices/${inv.id}/adjustments`, {
                adjType: 'refund',
                amount: maxRefund,
                reason
            });
            Toast.success(res.message || 'Đã ghi nhận hoàn tiền.');
            await loadInvoices();
            await openDetailDrawer(inv.id, activeOverlayTrigger);
        } catch (err) {
            Toast.error(err?.message || 'Không thể hoàn tiền.');
        }
    });

    // Áp dụng giảm giá bổ sung qua POST /invoices/:id/adjustments
    panel.querySelector('#invDetailDiscountBtn')?.addEventListener('click', async () => {
        const amtStr = window.prompt(
            `Nhập số tiền giảm giá bổ sung (VND, tối đa ${formatCurrency(inv.remainingAmount || 0)}):`,
            '0'
        );
        if (amtStr === null) return;
        const amount = Number(String(amtStr).replace(/[^\d.]/g, ''));
        if (!Number.isFinite(amount) || amount <= 0) {
            Toast.warning('Số tiền giảm giá phải lớn hơn 0.');
            return;
        }
        const reason = await promptReason({
            title: `Giảm giá bổ sung cho ${inv.invoiceCode}`,
            message: `Giảm thêm ${formatCurrency(amount)}. Vui lòng nhập lý do giảm giá:`,
            placeholder: 'Ví dụ: Chính sách ưu đãi khách hàng thân thiết...',
            confirmText: 'Áp dụng giảm giá'
        });
        if (!reason) return;
        try {
            const res = await api.post(`/invoices/${inv.id}/adjustments`, {
                adjType: 'discount',
                amount,
                reason
            });
            Toast.success(res.message || 'Đã áp dụng giảm giá bổ sung.');
            await loadInvoices();
            await openDetailDrawer(inv.id, activeOverlayTrigger);
        } catch (err) {
            Toast.error(err?.message || 'Không thể áp dụng giảm giá.');
        }
    });

    panel.querySelector('#invDetailCloseBtn')?.focus();
}

/**
 * Mở modal thu tiền mặt hoặc chuyển khoản (có tạo mã VietQR động) cho hóa đơn còn nợ.
 * @param {Object} inv - Dữ liệu hóa đơn cần thu tiền.
 * @param {HTMLElement} [triggerEl] - Phần tử kích hoạt để khôi phục focus.
 */
function openPaymentModal(inv, triggerEl) {
    if (!['unpaid', 'partial'].includes(inv.status) || Number(inv.remainingAmount || 0) <= 0) {
        Toast.warning('Hóa đơn không còn số dư cần thanh toán.');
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

    backdrop.innerHTML = `
        <div class="modal show" style="max-width:480px;width:calc(100% - 24px);max-height:calc(100vh - 32px);display:flex;flex-direction:column;">
            <div class="modal-header" style="flex-shrink:0;">
                <h3 class="modal-title" id="invPayModalTitle">Thu tiền hóa đơn ${escapeHtml(inv.invoiceCode || `HD-${inv.id}`)}</h3>
                <button type="button" class="btn-icon" id="invPayCloseBtn" aria-label="Đóng hộp thoại thanh toán">
                    <i data-lucide="x" style="width:18px;height:18px;"></i>
                </button>
            </div>
            <form id="invPayForm" novalidate style="display:flex;flex-direction:column;min-height:0;flex:1;">
                <div class="modal-body" style="display:flex;flex-direction:column;gap:var(--space-3);overflow-y:auto;flex:1;min-height:0;">
                    <div style="background:var(--border-light);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);font-size:var(--font-size-sm);display:flex;flex-direction:column;gap:4px;">
                        <div style="display:flex;justify-content:space-between;"><span>Bệnh nhân:</span><strong>${escapeHtml(inv.patientName || '—')}</strong></div>
                        <div style="display:flex;justify-content:space-between;"><span>Tổng tiền hóa đơn:</span><strong>${escapeHtml(formatCurrency(inv.total || 0))}</strong></div>
                        <div style="display:flex;justify-content:space-between;"><span>Đã thanh toán:</span><span>${escapeHtml(formatCurrency(inv.paidAmount || 0))}</span></div>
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
                            <option value="bank_transfer">Chuyển khoản</option>
                        </select>
                    </div>

                    <div id="invVietQrBox" style="display:none;border:1px solid var(--border);border-radius:var(--radius-md);padding:12px;background:var(--bg);text-align:center;"></div>

                    <div class="form-group">
                        <label for="invPayRefInput" class="form-label">Mã giao dịch / Đối soát (tùy chọn)</label>
                        <input type="text" id="invPayRefInput" class="form-input" maxlength="80" placeholder="Ví dụ: FT261228001234 (khi chuyển khoản)" style="min-height:44px;">
                    </div>

                    <div id="invPayFormError" class="form-error" role="alert"></div>
                </div>
                <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:var(--space-2);flex-shrink:0;">
                    <button type="button" class="btn btn-outline" id="invPayCancelBtn" style="min-height:44px;">Hủy</button>
                    <button type="submit" class="btn btn-primary" id="invPaySubmitBtn" style="min-height:44px;">Xác nhận thu tiền</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(backdrop);
    refreshIcons();

    const methodSelectEl = backdrop.querySelector('#invPayMethodSelect');
    const vietQrBoxEl = backdrop.querySelector('#invVietQrBox');
    let qrReqSeq = 0;

    // Gọi GET /invoices/:id/vietqr để hiển thị mã QR chuyển khoản theo số tiền nhập
    const refreshVietQrPreview = async () => {
        if (!vietQrBoxEl || !methodSelectEl) return;
        if (methodSelectEl.value !== 'bank_transfer') {
            vietQrBoxEl.style.display = 'none';
            vietQrBoxEl.innerHTML = '';
            return;
        }
        const parsedAmt = typeof moneyInput !== 'undefined' ? moneyInput.getValue() : { valid: false };
        const amtQuery = parsedAmt.valid && parsedAmt.value > 0 ? `?amount=${encodeURIComponent(parsedAmt.value)}` : '';
        const seq = ++qrReqSeq;
        vietQrBoxEl.style.display = 'block';
        vietQrBoxEl.innerHTML = '<div class="text-muted" style="font-size:13px;">Đang tạo mã VietQR...</div>';
        try {
            const res = await api.get(`/invoices/${inv.id}/vietqr${amtQuery}`);
            if (seq !== qrReqSeq) return;
            const qr = res?.data;
            if (!qr?.qrImageUrl) throw new Error('Không tạo được mã VietQR.');
            vietQrBoxEl.innerHTML = `
                <img src="${escapeHtml(qr.qrImageUrl)}" alt="Mã VietQR thanh toán hóa đơn" style="width:210px;max-width:100%;height:auto;border-radius:8px;border:1px solid var(--border);background:#fff;margin:0 auto 8px;display:block;">
                <div style="font-size:13px;line-height:1.5;text-align:left;">
                    <div><strong>Ngân hàng:</strong> ${escapeHtml(qr.bankId)} • <strong>STK:</strong> <code>${escapeHtml(qr.accountNo)}</code></div>
                    <div><strong>Chủ TK:</strong> ${escapeHtml(qr.accountName)}</div>
                    <div><strong>Số tiền:</strong> <strong style="color:var(--primary-dark);">${escapeHtml(formatCurrency(qr.amount))}</strong></div>
                    <div><strong>Nội dung CK:</strong> <code>${escapeHtml(qr.addInfo)}</code></div>
                    <div class="text-muted" style="font-size:12px;margin-top:4px;">Khách quét bằng app ngân hàng bất kỳ, sau khi nhận tiền lễ tân bấm <strong>Xác nhận thu tiền</strong>.</div>
                </div>
            `;
        } catch (err) {
            if (seq !== qrReqSeq) return;
            vietQrBoxEl.innerHTML = `<div class="form-error">${escapeHtml(err?.message || 'Không tải được mã VietQR.')}</div>`;
        }
    };

    methodSelectEl?.addEventListener('change', refreshVietQrPreview);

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

    let qrDebounceTimer = null;
    amountEl?.addEventListener('input', () => {
        if (methodSelectEl?.value !== 'bank_transfer') return;
        if (qrDebounceTimer) clearTimeout(qrDebounceTimer);
        qrDebounceTimer = setTimeout(refreshVietQrPreview, 250);
    });

    backdrop.querySelectorAll('[data-pay-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
            backdrop.querySelectorAll('[data-pay-mode]').forEach((b) => b.classList.remove('active'));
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

    // Gửi POST /invoices/:id/payments để ghi nhận thanh toán tiền mặt hoặc chuyển khoản
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmittingPayment) return;

        const parsed = moneyInput.getValue();
        if (!parsed.valid || parsed.value <= 0) {
            if (formErr) formErr.textContent = parsed.error || 'Số tiền thanh toán phải lớn hơn 0.';
            return;
        }
        if (parsed.value > remaining) {
            if (formErr) {
                formErr.textContent = `Số tiền thanh toán không được vượt quá số tiền còn nợ (${formatCurrency(remaining)}).`;
            }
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
            const referenceNo = backdrop.querySelector('#invPayRefInput')?.value?.trim() || undefined;
            const res = await api.post(`/invoices/${inv.id}/payments`, {
                amount: parsed.value,
                method,
                referenceNo
            });
            Toast.success(res.message || 'Đã ghi nhận thanh toán.');
            closeOverlays();
            await loadInvoices();
            await openDetailDrawer(inv.id);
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

/**
 * Mở modal thu tiền qua cổng VNPAY-QR, tạo URL thanh toán và polling kiểm tra trạng thái IPN.
 * @param {Object} inv - Dữ liệu hóa đơn cần thu qua VNPAY.
 * @param {HTMLElement} [triggerEl] - Phần tử kích hoạt để khôi phục focus khi đóng.
 */
async function openVnpayModal(inv, triggerEl) {
    closePayModalOnly();
    const returnFocusEl = triggerEl || document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.id = 'invPayModalBackdrop';
    backdrop.className = 'modal-backdrop show';
    backdrop.style.zIndex = '1060';
    backdrop.innerHTML = `
        <div class="modal modal-md show" role="dialog" aria-modal="true" aria-labelledby="invVnpayTitle" style="max-width:480px;">
            <div class="modal-header">
                <h3 class="modal-title" id="invVnpayTitle">Thu tiền VNPAY-QR • ${escapeHtml(inv.invoiceCode || `HD-${inv.id}`)}</h3>
                <button type="button" class="btn-icon" id="invVnpayCloseBtn" aria-label="Đóng">
                    <i data-lucide="x" style="width:18px;height:18px;"></i>
                </button>
            </div>
            <div class="modal-body" id="invVnpayBody" style="display:flex;flex-direction:column;gap:12px;">
                <div class="text-muted" style="font-size:14px;">Đang tạo liên kết thanh toán VNPAY-QR...</div>
            </div>
            <div class="modal-footer" style="justify-content:space-between;">
                <button type="button" class="btn btn-outline" id="invVnpayRefreshBtn" style="min-height:40px;">Kiểm tra ngay</button>
                <button type="button" class="btn btn-outline" id="invVnpayDoneBtn" style="min-height:40px;">Đóng</button>
            </div>
        </div>
    `;
    document.body.appendChild(backdrop);
    refreshIcons();

    let pollTimer = null;
    let countdownTimer = null;
    let activeTxnRef = null;
    let closed = false;

    const cleanupModal = () => {
        if (closed) return;
        closed = true;
        if (pollTimer) clearInterval(pollTimer);
        if (countdownTimer) clearInterval(countdownTimer);
        backdrop.remove();
        if (returnFocusEl && typeof returnFocusEl.focus === 'function' && document.contains(returnFocusEl)) {
            returnFocusEl.focus();
        }
    };

    backdrop.querySelector('#invVnpayCloseBtn')?.addEventListener('click', cleanupModal);
    backdrop.querySelector('#invVnpayDoneBtn')?.addEventListener('click', cleanupModal);

    const bodyEl = backdrop.querySelector('#invVnpayBody');
    const refreshBtn = backdrop.querySelector('#invVnpayRefreshBtn');

    // Kiểm tra trạng thái giao dịch VNPAY-QR qua GET /invoices/:id/vnpay/status
    const checkStatus = async () => {
        if (closed || !activeTxnRef) return;
        try {
            const stRes = await api.get(`/invoices/${inv.id}/vnpay/status?txnRef=${encodeURIComponent(activeTxnRef)}`);
            const st = stRes?.data;
            const txn = st?.transaction;
            if (!txn) return;

            if (txn.status === 'paid') {
                cleanupModal();
                Toast.success(`Đã nhận thanh toán VNPAY-QR (${formatCurrency(txn.amount)})!`);
                await loadInvoices();
                if (document.getElementById('invDrawerPanel')) {
                    await openDetailDrawer(inv.id);
                }
                return;
            }

            if (['cancelled', 'failed', 'expired', 'manual_reconcile'].includes(txn.status)) {
                if (pollTimer) clearInterval(pollTimer);
                if (countdownTimer) clearInterval(countdownTimer);
                const statusMsg = {
                    cancelled: 'Khách hàng đã hủy giao dịch trên VNPAY.',
                    failed: 'Giao dịch VNPAY không thành công.',
                    expired: 'Giao dịch VNPAY đã hết hạn. Bạn có thể bấm Thu qua VNPAY-QR để tạo liên kết mới.',
                    manual_reconcile: `Giao dịch cần đối soát tay: ${txn.reconcileNote || 'Kiểm tra lịch sử đối soát.'}`
                }[txn.status];
                const stBox = backdrop.querySelector('#invVnpayStatusText');
                if (stBox) stBox.textContent = statusMsg;
                await loadInvoices();
            }
        } catch {}
    };

    refreshBtn?.addEventListener('click', checkStatus);

    try {
        const res = await api.post(`/invoices/${inv.id}/vnpay/create-url`, {});
        const data = res?.data;
        if (!data?.paymentUrl) throw new Error('Không nhận được liên kết thanh toán VNPAY.');
        activeTxnRef = data.txnRef;

        const expireMs = new Date(data.expiresAt).getTime();
        bodyEl.innerHTML = `
            <div style="background:var(--primary-50);padding:12px;border-radius:var(--radius-md);font-size:14px;">
                <div><strong>Số tiền cần thu:</strong> <span style="color:var(--primary-dark);font-size:16px;font-weight:700;">${escapeHtml(formatCurrency(data.amount))}</span></div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">Mã giao dịch: <code>${escapeHtml(data.txnRef)}</code>${data.reused ? ' (mở lại giao dịch đang chờ)' : ''}</div>
            </div>
            <div id="invVnpayStatusText" style="font-size:13px;color:var(--text-secondary);">
                Đang chờ khách thanh toán trên VNPAY Sandbox... <strong id="invVnpayCountdown"></strong>
            </div>
            <a href="${escapeHtml(data.paymentUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" id="invVnpayOpenLinkBtn" style="min-height:44px;justify-content:center;text-decoration:none;">
                Mở trang thanh toán VNPAY
            </a>
            <div class="text-muted" style="font-size:12px;">
                Lưu ý: Chỉ IPN từ VNPAY mới ghi nhận tiền. Nếu lỡ đóng tab này, bấm lại "Thu qua VNPAY-QR" để mở lại đúng liên kết đang chờ.
            </div>
        `;

        const updateCountdown = () => {
            const cdEl = backdrop.querySelector('#invVnpayCountdown');
            if (!cdEl) return;
            const leftSec = Math.max(0, Math.floor((expireMs - Date.now()) / 1000));
            const mm = String(Math.floor(leftSec / 60)).padStart(2, '0');
            const ss = String(leftSec % 60).padStart(2, '0');
            cdEl.textContent = leftSec > 0 ? `(Còn ${mm}:${ss})` : '(Đã hết hạn)';
        };
        updateCountdown();
        countdownTimer = setInterval(updateCountdown, 1000);
        pollTimer = setInterval(checkStatus, 3000);

        window.open(data.paymentUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
        bodyEl.innerHTML = `<div class="form-error">${escapeHtml(err?.message || 'Không tạo được liên kết VNPAY-QR.')}</div>`;
    }
}

/**
 * Mở drawer lập hóa đơn mới: chọn bệnh nhân, chọn lượt khám chờ thanh toán hoặc tự thêm dịch vụ/thuốc,
 * cấu hình BHYT và gửi POST /invoices.
 * @param {HTMLElement} [triggerEl] - Nút mở drawer.
 */
function openCreateInvoiceDrawer(triggerEl) {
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
    panel.setAttribute('aria-labelledby', 'invCreateDrawerTitle');

    let draftItems = [];

    panel.innerHTML = `
        <div class="admin-drawer-header">
            <div>
                <h3 class="admin-drawer-title" id="invCreateDrawerTitle">Lập hóa đơn mới</h3>
                <p class="admin-drawer-subtitle">Đơn giá và tổng tiền được hệ thống tự tính từ bảng giá chính thức</p>
            </div>
            <button type="button" class="btn-icon" id="invCreateCloseBtn" aria-label="Đóng tạo hóa đơn">
                <i data-lucide="x" style="width:18px;height:18px;"></i>
            </button>
        </div>
        <form id="invCreateForm" class="admin-drawer-form" novalidate>
            <div class="admin-drawer-body" style="display:flex;flex-direction:column;gap:var(--space-3);">
                <div class="form-group">
                    <label for="invPatientSelect" class="form-label">Bệnh nhân <span class="required">*</span></label>
                    <select id="invPatientSelect" class="form-select" style="min-height:44px;" required>
                        <option value="">-- Chọn bệnh nhân --</option>
                        ${patientsCache
                            .map(
                                (p) =>
                                    `<option value="${escapeHtml(String(p.id))}">${escapeHtml(p.patientCode || `BN-${p.id}`)} • ${escapeHtml(p.fullName)} (${escapeHtml(p.phone || '—')})</option>`
                            )
                            .join('')}
                    </select>
                </div>

                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-3);background:var(--bg);display:flex;flex-direction:column;gap:8px;">
                    <div class="form-group" style="margin:0;">
                        <label for="invBillableRecordSelect" class="form-label">Lượt khám chờ thanh toán (tự điền hồ sơ &amp; đơn thuốc)</label>
                        <select id="invBillableRecordSelect" class="form-select" style="min-height:42px;">
                            <option value="">-- Đang tải danh sách lượt khám... --</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label for="invRecordIdInput" class="form-label">Mã hồ sơ khám (recordId — tùy chọn)</label>
                        <input type="number" min="1" step="1" id="invRecordIdInput" class="form-input" placeholder="Nhập số ID hồ sơ khám (VD: 15) nếu lập theo lần khám" style="min-height:40px;">
                    </div>
                    <div id="invRecordPreviewBox" style="display:none;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 12px;font-size:13px;line-height:1.5;"></div>
                    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                        <input type="checkbox" id="invAutoImportChk">
                        <span>Tự động gom dịch vụ cận lâm sàng &amp; đơn thuốc thực cấp từ hồ sơ khám này</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;color:var(--warning-dark, #b45309);">
                        <input type="checkbox" id="invSkipMedPurchaseChk">
                        <span>Xác nhận bệnh nhân không mua thuốc tại phòng khám (bỏ qua đơn chưa cấp phát)</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                        <input type="checkbox" id="invApplyBhytChk" checked>
                        <span>Áp dụng BHYT (yêu cầu có mã hồ sơ khám &amp; thẻ đã xác nhận còn hạn)</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                        <input type="checkbox" id="invBhytFiveYearChk">
                        <span>Xác nhận đủ 5 năm liên tục &amp; miễn cùng chi trả (bắt buộc nhập lý do)</span>
                    </label>
                    <input type="text" id="invBhytFiveYearReasonInput" class="form-input" placeholder="Lý do xác nhận miễn cùng chi trả 5 năm liên tục (VD: Giấy chứng nhận không cùng chi trả số...)" maxlength="255" style="min-height:38px;">
                </div>

                <div style="border-top:1px solid var(--border);padding-top:var(--space-3);display:flex;flex-direction:column;gap:8px;">
                    <label class="form-label" style="margin:0;">Thêm dịch vụ từ bảng giá</label>
                    <div style="display:flex;gap:var(--space-2);">
                        <select id="invServiceAddSelect" class="form-select" style="min-height:44px;flex:1;">
                            <option value="">-- Chọn dịch vụ --</option>
                            ${servicesCache
                                .filter((s) => s.isActive !== false)
                                .map(
                                    (s) =>
                                        `<option value="${escapeHtml(String(s.id))}">${escapeHtml(s.name)} (${escapeHtml(formatCurrency(s.price || 0))})</option>`
                                )
                                .join('')}
                        </select>
                        <button type="button" class="btn btn-outline" id="invAddServiceBtn" style="min-height:44px;">+ Dịch vụ</button>
                    </div>

                    <label class="form-label" style="margin:4px 0 0;">Thêm thuốc từ danh mục</label>
                    <div style="display:flex;gap:var(--space-2);">
                        <select id="invMedAddSelect" class="form-select" style="min-height:44px;flex:1;">
                            <option value="">-- Chọn thuốc --</option>
                            ${medicinesCache
                                .filter((m) => m.isActive !== false)
                                .map(
                                    (m) =>
                                        `<option value="${escapeHtml(String(m.id))}">${escapeHtml(m.name)}${m.strength ? ` ${escapeHtml(m.strength)}` : ''} (${escapeHtml(formatCurrency(m.salePrice || 0))}/${escapeHtml(m.baseUnitName || 'đv')})</option>`
                                )
                                .join('')}
                        </select>
                        <button type="button" class="btn btn-outline" id="invAddMedBtn" style="min-height:44px;">+ Thuốc</button>
                    </div>
                </div>

                <div>
                    <label class="form-label">Danh sách dòng hóa đơn</label>
                    <div id="invDraftItemsList"></div>
                </div>

                <div class="form-group" style="margin:0;">
                    <label for="invDiscountInput" class="form-label">Giảm giá (VND — tùy chọn)</label>
                    <input type="number" min="0" step="1000" id="invDiscountInput" class="form-input" value="0" style="min-height:42px;">
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;padding:var(--space-3);background:var(--primary-50);border-radius:var(--radius-md);">
                    <strong>Ước tính thanh toán:</strong>
                    <strong id="invCreateTotalPreview" style="font-size:var(--font-size-lg);color:var(--primary-dark);">0₫</strong>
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
    refreshIcons();

    const listEl = panel.querySelector('#invDraftItemsList');
    const totalEl = panel.querySelector('#invCreateTotalPreview');
    const errEl = panel.querySelector('#invCreateFormError');
    const discountEl = panel.querySelector('#invDiscountInput');

    let autoImportedTotal = 0;

    function updatePreviewTotal() {
        if (!totalEl) return;
        const autoChecked = Boolean(panel.querySelector('#invAutoImportChk')?.checked);
        const subtotal =
            draftItems.reduce(
                (s, it) => s + Number(it.unitPrice || 0) * Math.max(1, Number(it.quantity || 1)),
                0
            ) + (autoChecked ? autoImportedTotal : 0);
        const discount = Math.max(0, Number(discountEl?.value || 0));
        totalEl.textContent = formatCurrency(Math.max(0, subtotal - discount));
    }

    function renderDraftItems() {
        if (!listEl) return;
        if (draftItems.length === 0) {
            listEl.innerHTML =
                '<div class="text-muted" style="font-size:var(--font-size-sm);padding:8px 0;">Chưa có dòng hàng nào. Chọn dịch vụ/thuốc hoặc bật tự động gom từ hồ sơ khám.</div>';
            updatePreviewTotal();
            return;
        }
        listEl.innerHTML = draftItems
            .map(
                (it, idx) => `
            <div class="inv-item-row" data-idx="${idx}" style="display:grid;grid-template-columns:1fr 110px 76px 38px;gap:6px;align-items:center;margin-bottom:6px;">
                <div style="font-size:13px;">
                    <strong>${escapeHtml(it.name)}</strong>
                    <div class="text-muted" style="font-size:11px;">${it.itemType === 'medicine' ? 'Thuốc' : 'Dịch vụ'}</div>
                </div>
                <div style="text-align:right;font-size:13px;">${escapeHtml(formatCurrency(it.unitPrice || 0))}</div>
                <input type="number" min="1" step="1" class="form-input inv-draft-qty" value="${escapeHtml(String(it.quantity))}" aria-label="Số lượng dòng ${idx + 1}" style="min-height:38px;">
                <button type="button" class="btn btn-sm btn-outline inv-draft-remove" aria-label="Xóa dòng ${idx + 1}" style="min-height:38px;color:var(--danger);">×</button>
            </div>
        `
            )
            .join('');

        updatePreviewTotal();

        listEl.querySelectorAll('.inv-item-row').forEach((rowEl) => {
            const idx = Number(rowEl.getAttribute('data-idx'));
            rowEl.querySelector('.inv-draft-qty')?.addEventListener('input', (e) => {
                draftItems[idx].quantity = Math.max(1, parseInt(e.target.value || '1', 10) || 1);
                updatePreviewTotal();
            });
            rowEl.querySelector('.inv-draft-remove')?.addEventListener('click', () => {
                draftItems.splice(idx, 1);
                renderDraftItems();
            });
        });
    }

    renderDraftItems();
    discountEl?.addEventListener('input', updatePreviewTotal);

    const patientSelectEl = panel.querySelector('#invPatientSelect');
    const billableSelectEl = panel.querySelector('#invBillableRecordSelect');
    const recordIdInputEl = panel.querySelector('#invRecordIdInput');
    const autoImportChkEl = panel.querySelector('#invAutoImportChk');
    const recordPreviewBoxEl = panel.querySelector('#invRecordPreviewBox');
    let billableRecordsCache = [];

    // Tải trước xem thử dịch vụ cận lâm sàng và thuốc thực cấp từ hồ sơ khám
    async function loadRecordPreview(recordId) {
        if (!recordPreviewBoxEl) return;
        const idNum = Number(recordId);
        if (!idNum || idNum <= 0) {
            recordPreviewBoxEl.style.display = 'none';
            recordPreviewBoxEl.innerHTML = '';
            autoImportedTotal = 0;
            updatePreviewTotal();
            return;
        }

        recordPreviewBoxEl.style.display = 'block';
        recordPreviewBoxEl.innerHTML = '<span class="text-muted">Đang tải chi tiết dịch vụ &amp; đơn thuốc...</span>';

        try {
            const res = await api.get(`/invoices/billable-records/${encodeURIComponent(idNum)}/preview`);
            const pv = res?.data || {};
            const services = Array.isArray(pv.services) ? pv.services : [];
            const medicines = Array.isArray(pv.medicines) ? pv.medicines : [];
            autoImportedTotal =
                services.reduce((s, x) => s + Number(x.lineTotal || 0), 0) +
                medicines.reduce((s, x) => s + Number(x.lineTotal || 0), 0);
            updatePreviewTotal();

            const statusBadgeMap = {
                dispensed: '<span class="badge badge-success">Đã lấy thuốc (Đã cấp phát)</span>',
                partially_dispensed: '<span class="badge badge-warning">Đã lấy một phần</span>',
                issued: '<span class="badge badge-warning">Chưa lấy thuốc (Chờ Dược sĩ cấp phát)</span>',
                draft: '<span class="badge badge-neutral">Đơn nháp</span>'
            };
            const prescBadge = pv.prescriptionStatus
                ? (statusBadgeMap[pv.prescriptionStatus] || escapeHtml(pv.prescriptionStatus))
                : '<span class="badge badge-neutral">Không có đơn thuốc</span>';

            const svcHtml = services.length
                ? `<ul style="margin:4px 0 0 18px;">${services.map((s) => `<li>${escapeHtml(s.name)} — <strong>${escapeHtml(formatCurrency(s.lineTotal || 0))}</strong></li>`).join('')}</ul>`
                : ' <span class="text-muted">Không có</span>';

            const medHtml = medicines.length
                ? `<ul style="margin:4px 0 0 18px;">${medicines.map((m) => `<li>${escapeHtml(m.name)} × ${escapeHtml(String(m.quantity))} — <strong>${escapeHtml(formatCurrency(m.lineTotal || 0))}</strong></li>`).join('')}</ul>`
                : pv.prescriptionStatus === 'issued'
                    ? ' <span style="color:var(--warning-dark, #b45309);">Chưa cấp phát bên quầy Dược (hãy đợi Dược sĩ cấp phát hoặc tick bỏ qua nếu khách không mua tại phòng khám).</span>'
                    : ' <span class="text-muted">Không có</span>';

            recordPreviewBoxEl.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                    <strong>Chi tiết tự động gom từ BA-${escapeHtml(String(idNum))}</strong>
                    ${prescBadge}
                </div>
                <div><strong>Dịch vụ đã chỉ định (${services.length}):</strong>${svcHtml}</div>
                <div style="margin-top:6px;"><strong>Thuốc thực cấp (${medicines.length}):</strong>${medHtml}</div>
            `;
        } catch {
            recordPreviewBoxEl.innerHTML = '<span class="text-muted">Không tải được chi tiết hồ sơ khám.</span>';
            autoImportedTotal = 0;
            updatePreviewTotal();
        }
    }

    const PRESC_STATUS_LABELS = {
        issued: 'Chờ cấp phát',
        partially_dispensed: 'Cấp một phần',
        dispensed: 'Đã cấp phát',
        draft: 'Bản nháp'
    };

    function renderBillableRecordOptions(filterPatientId = '') {
        if (!billableSelectEl) return;
        const filtered = filterPatientId
            ? billableRecordsCache.filter((r) => String(r.patientId) === String(filterPatientId))
            : billableRecordsCache;
        const currentVal = recordIdInputEl?.value?.trim() || '';
        const optionsHtml = filtered
            .map((r) => {
                const prescText = r.prescriptionStatus
                    ? `Đơn: ${PRESC_STATUS_LABELS[r.prescriptionStatus] || r.prescriptionStatus}`
                    : 'Không có đơn thuốc';
                const label = `BA-${r.recordId} • ${r.patientName} (${r.patientCode}) • ${r.doctorName || 'Bác sĩ'} • ${prescText}`;
                return `<option value="${escapeHtml(String(r.recordId))}">${escapeHtml(label)}</option>`;
            })
            .join('');
        billableSelectEl.innerHTML = filtered.length
            ? `<option value="">-- Chọn lượt khám cần thanh toán (${filtered.length}) --</option>${optionsHtml}`
            : '<option value="">-- Không có lượt khám nào chờ lập hóa đơn --</option>';
        if (currentVal && filtered.some((r) => String(r.recordId) === currentVal)) {
            billableSelectEl.value = currentVal;
        }
    }

    api.get('/invoices/billable-records')
        .then((res) => {
            billableRecordsCache = Array.isArray(res?.data) ? res.data : [];
            renderBillableRecordOptions(patientSelectEl?.value || '');
        })
        .catch(() => {
            if (billableSelectEl) {
                billableSelectEl.innerHTML = '<option value="">-- Không tải được danh sách lượt khám --</option>';
            }
        });

    patientSelectEl?.addEventListener('change', () => {
        renderBillableRecordOptions(patientSelectEl.value || '');
    });

    billableSelectEl?.addEventListener('change', () => {
        const chosenId = billableSelectEl.value;
        if (!chosenId) {
            loadRecordPreview(null);
            return;
        }
        const rec = billableRecordsCache.find((r) => String(r.recordId) === String(chosenId));
        if (recordIdInputEl) recordIdInputEl.value = chosenId;
        if (rec && patientSelectEl) patientSelectEl.value = String(rec.patientId);
        if (autoImportChkEl) autoImportChkEl.checked = true;
        loadRecordPreview(chosenId);
    });

    recordIdInputEl?.addEventListener('change', () => {
        loadRecordPreview(recordIdInputEl.value);
    });
    autoImportChkEl?.addEventListener('change', updatePreviewTotal);

    panel.querySelector('#invAddServiceBtn')?.addEventListener('click', () => {
        const sid = panel.querySelector('#invServiceAddSelect')?.value;
        if (!sid) return;
        const svc = servicesCache.find((s) => String(s.id) === String(sid));
        if (!svc) return;
        const existing = draftItems.find((x) => x.itemType === 'service' && Number(x.serviceId) === Number(svc.id));
        if (existing) {
            existing.quantity += 1;
        } else {
            draftItems.push({
                itemType: 'service',
                serviceId: Number(svc.id),
                name: svc.name,
                unitPrice: Number(svc.price || 0),
                quantity: 1
            });
        }
        renderDraftItems();
    });

    panel.querySelector('#invAddMedBtn')?.addEventListener('click', () => {
        const mid = panel.querySelector('#invMedAddSelect')?.value;
        if (!mid) return;
        const med = medicinesCache.find((m) => String(m.id) === String(mid));
        if (!med) return;
        const existing = draftItems.find((x) => x.itemType === 'medicine' && Number(x.medicineId) === Number(med.id));
        if (existing) {
            existing.quantity += 1;
        } else {
            draftItems.push({
                itemType: 'medicine',
                medicineId: Number(med.id),
                name: `${med.name}${med.strength ? ` ${med.strength}` : ''}`,
                unitPrice: Number(med.salePrice || 0),
                quantity: 1
            });
        }
        renderDraftItems();
    });

    backdrop.addEventListener('click', closeOverlays);
    panel.querySelector('#invCreateCloseBtn')?.addEventListener('click', closeOverlays);
    panel.querySelector('#invCreateCancelBtn')?.addEventListener('click', closeOverlays);

    const form = panel.querySelector('#invCreateForm');
    const submitBtn = panel.querySelector('#invCreateSubmitBtn');

    // Gửi POST /invoices để tạo hóa đơn mới (BE tự tính giá chuẩn & BHYT)
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmittingCreate) return;
        if (errEl) errEl.textContent = '';

        const patientId = Number(panel.querySelector('#invPatientSelect')?.value || 0);
        const recordIdRaw = panel.querySelector('#invRecordIdInput')?.value?.trim() || '';
        const recordId = recordIdRaw ? Number(recordIdRaw) : null;
        const autoImportFromRecord = Boolean(panel.querySelector('#invAutoImportChk')?.checked);
        const skipMedicinePurchase = Boolean(panel.querySelector('#invSkipMedPurchaseChk')?.checked);
        const applyBhyt = Boolean(panel.querySelector('#invApplyBhytChk')?.checked);
        const bhytFiveYearExempt = Boolean(panel.querySelector('#invBhytFiveYearChk')?.checked);
        const bhytFiveYearReason = panel.querySelector('#invBhytFiveYearReasonInput')?.value.trim() || '';
        const discount = Math.max(0, Number(discountEl?.value || 0));

        if (!patientId) {
            if (errEl) errEl.textContent = 'Vui lòng chọn bệnh nhân.';
            return;
        }
        if (draftItems.length === 0 && !(recordId && autoImportFromRecord)) {
            if (errEl) {
                errEl.textContent =
                    'Vui lòng thêm ít nhất 1 dịch vụ/thuốc hoặc nhập mã hồ sơ khám kèm chọn tự động gom.';
            }
            return;
        }

        isSubmittingCreate = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang lưu...';
        }

        try {
            const payload = {
                patientId,
                discount
            };
            if (recordId) {
                payload.recordId = recordId;
                payload.autoImportFromRecord = autoImportFromRecord;
                payload.applyBhyt = applyBhyt;
                if (skipMedicinePurchase) {
                    payload.skipMedicinePurchase = true;
                }
                if (bhytFiveYearExempt) {
                    payload.bhytFiveYearExempt = true;
                    payload.bhytFiveYearReason = bhytFiveYearReason;
                }
            } else {
                payload.applyBhyt = false;
            }
            if (draftItems.length > 0) {
                payload.items = draftItems.map((it) =>
                    it.itemType === 'medicine'
                        ? { itemType: 'medicine', medicineId: it.medicineId, quantity: it.quantity }
                        : { itemType: 'service', serviceId: it.serviceId, quantity: it.quantity }
                );
            }

            const res = await api.post('/invoices', payload);
            Toast.success(res.message || 'Đã tạo hóa đơn mới.');
            closeOverlays();
            await loadInvoices();
            if (res.data?.id) {
                await openDetailDrawer(res.data.id);
            }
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

/** Render khung tổng quan, bộ lọc và bảng DataTable danh sách hóa đơn. */
function renderShellAndFilters() {
    const root = document.getElementById('invoicesMainView');
    if (!root) return;

    root.innerHTML = `
        <section class="inv-header">
            <div>
                <h2>Hóa đơn &amp; Thu phí</h2>
                <p class="text-muted" style="margin:0;font-size:var(--font-size-sm);">Lập hóa đơn theo bảng giá chuẩn, thu tiền toàn bộ hoặc nhiều đợt, điều chỉnh/hoàn tiền và in biên lai.</p>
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
                    <input type="text" id="invSearchInput" class="form-input" placeholder="Mã hóa đơn, tên, mã BN, SĐT..." value="${escapeHtml(filterState.q)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="invDateInput" class="form-label">Ngày lập</label>
                    <input type="date" id="invDateInput" class="form-input" value="${escapeHtml(filterState.date)}">
                </div>
                <div class="form-group" style="margin:0;">
                    <label for="invStatusFilter" class="form-label">Trạng thái</label>
                    <select id="invStatusFilter" class="form-select">
                        <option value="all">Tất cả trạng thái</option>
                        <option value="unpaid">Chưa thanh toán</option>
                        <option value="partial">Thanh toán một phần</option>
                        <option value="paid">Đã thanh toán</option>
                        <option value="cancelled">Đã hủy</option>
                        <option value="refunded">Đã hoàn tiền</option>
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
                key: 'invoiceCode',
                label: 'Mã hóa đơn',
                render: (_v, row) =>
                    `<strong>${escapeHtml(row.invoiceCode || `HD-${row.id}`)}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(formatVnDateTime(row.createdAt))}</div>`
            },
            {
                key: 'patientName',
                label: 'Bệnh nhân',
                render: (_v, row) =>
                    `<strong>${escapeHtml(row.patientName || '—')}</strong><div class="text-muted" style="font-size:11px;">${escapeHtml(row.patientCode || '—')}${row.patientPhone ? ` • ${escapeHtml(row.patientPhone)}` : ''}</div>`
            },
            {
                key: 'recordId',
                label: 'Hồ sơ khám',
                render: (_v, row) => (row.recordId ? `BA-${escapeHtml(String(row.recordId))}` : '—')
            },
            {
                key: 'total',
                label: 'Khách phải trả / BHYT',
                render: (_v, row) => `
                    <strong>${escapeHtml(formatCurrency(row.patientPayable ?? row.total ?? 0))}</strong>
                    ${row.bhyt?.applied ? `<div style="color:var(--primary);font-size:11px;">Quỹ BHYT: ${escapeHtml(formatCurrency(row.bhyt.coveredAmount || 0))}</div>` : ''}
                `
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
                    const canPay = (row.status === 'unpaid' || row.status === 'partial') && Number(row.remainingAmount || 0) > 0;
                    return `
                        <div class="inv-actions-cell">
                            <button type="button" class="btn btn-sm btn-outline inv-btn-detail" data-inv-id="${escapeHtml(String(row.id))}">Chi tiết</button>
                            ${canPay ? `<button type="button" class="btn btn-sm btn-primary inv-btn-pay" data-inv-id="${escapeHtml(String(row.id))}">Thu tiền</button>` : ''}
                            ${canPay ? `<button type="button" class="btn btn-sm btn-outline inv-btn-vnpay" data-inv-id="${escapeHtml(String(row.id))}" style="border-color:var(--primary);color:var(--primary);">VNPAY-QR</button>` : ''}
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
            const id = Number(detailBtn.getAttribute('data-inv-id'));
            if (id) openDetailDrawer(id, detailBtn);
            return;
        }
        const payBtn = e.target.closest('.inv-btn-pay');
        if (payBtn) {
            const inv = invoicesState.find((i) => String(i.id) === payBtn.getAttribute('data-inv-id'));
            if (inv) openPaymentModal(inv, payBtn);
            return;
        }
        const vnpayBtn = e.target.closest('.inv-btn-vnpay');
        if (vnpayBtn) {
            const inv = invoicesState.find((i) => String(i.id) === vnpayBtn.getAttribute('data-inv-id'));
            if (inv) openVnpayModal(inv, vnpayBtn);
            return;
        }
        const printBtn = e.target.closest('.inv-btn-print');
        if (printBtn) {
            const id = Number(printBtn.getAttribute('data-inv-id'));
            if (id) handlePrintInvoice(id);
        }
    });

    document.getElementById('invCreateOpenBtn')?.addEventListener('click', (e) => {
        openCreateInvoiceDrawer(e.currentTarget);
    });

    let searchTimer = null;
    document.getElementById('invSearchInput')?.addEventListener('input', (e) => {
        filterState.q = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadInvoices(), 250);
    });
    document.getElementById('invDateInput')?.addEventListener('change', (e) => {
        filterState.date = e.target.value;
        loadInvoices();
    });
    document.getElementById('invStatusFilter')?.addEventListener('change', (e) => {
        filterState.status = e.target.value;
        loadInvoices();
    });
    document.getElementById('invClearFiltersBtn')?.addEventListener('click', () => {
        filterState.q = '';
        filterState.date = '';
        filterState.status = 'all';
        document.getElementById('invSearchInput').value = '';
        document.getElementById('invDateInput').value = '';
        document.getElementById('invStatusFilter').value = 'all';
        loadInvoices();
    });

    refreshIcons();
}

/** Cập nhật 4 thẻ thống kê số hóa đơn, tổng giá trị, đã thanh toán và còn nợ. */
function updateSummaryCards() {
    const active = invoicesState.filter((i) => i.status !== 'cancelled');
    const totalAmount = active.reduce((s, i) => s + Number(i.patientPayable ?? i.total ?? 0), 0);
    const paidAmount = active.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const remainingAmount = active.reduce((s, i) => s + Number(i.remainingAmount || 0), 0);

    const cEl = document.getElementById('invSumCount');
    const tEl = document.getElementById('invSumTotal');
    const pEl = document.getElementById('invSumPaid');
    const rEl = document.getElementById('invSumRemaining');
    if (cEl) cEl.textContent = String(invoicesState.length);
    if (tEl) tEl.textContent = formatCurrency(totalAmount);
    if (pEl) pEl.textContent = formatCurrency(paidAmount);
    if (rEl) rEl.textContent = formatCurrency(remainingAmount);
}

/** Gọi GET /api/invoices theo bộ lọc hiện tại để làm mới bảng hóa đơn. */
async function loadInvoices() {
    try {
        const params = new URLSearchParams();
        if (filterState.q.trim()) params.set('q', filterState.q.trim());
        if (filterState.date) {
            params.set('from', filterState.date);
            params.set('to', filterState.date);
        }
        if (filterState.status !== 'all') params.set('status', filterState.status);
        const qs = params.toString();
        const res = await api.get(`/invoices${qs ? `?${qs}` : ''}`);
        invoicesState = Array.isArray(res.data) ? res.data : [];
        updateSummaryCards();
        dataTableInstance?.setData(invoicesState);
    } catch (err) {
        dataTableInstance?.setError(err?.message || 'Không thể tải danh sách hóa đơn.');
    }
}

/** Tải dữ liệu tham chiếu (dịch vụ, thuốc, bệnh nhân) phục vụ form lập hóa đơn mới. */
async function loadReferenceData() {
    const [svcRes, medRes, patRes] = await Promise.allSettled([
        api.get('/services'),
        api.get('/medicines?limit=200'),
        api.get('/patients?limit=200')
    ]);
    servicesCache = svcRes.status === 'fulfilled' && Array.isArray(svcRes.value?.data) ? svcRes.value.data : [];
    medicinesCache = medRes.status === 'fulfilled' && Array.isArray(medRes.value?.data) ? medRes.value.data : [];
    patientsCache = patRes.status === 'fulfilled' && Array.isArray(patRes.value?.data) ? patRes.value.data : [];
}

// Đóng modal hoặc drawer hóa đơn khi nhấn phím Escape
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (document.getElementById('invPayModalBackdrop')) {
            closePayModalOnly();
        } else if (document.getElementById('invDrawerPanel')) {
            closeOverlays();
        }
    }
});

// Khởi tạo trang Hóa đơn & Thu phí và xử lý thông báo trả về từ VNPAY Return URL nếu có
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['receptionist', 'admin'], activePage: 'invoices' });
    if (!shell) return;
    const root = document.getElementById('invoicesMainView');
    if (root) renderSkeleton(root, 4);

    try {
        await loadReferenceData();
        renderShellAndFilters();
        await loadInvoices();

        const qs = new URLSearchParams(window.location.search);
        if (qs.get('vnpay_return') === '1') {
            const validSig = qs.get('validSig') === '1';
            const rspCode = qs.get('rspCode') || '';
            const txnRef = qs.get('txnRef') || '';
            if (!validSig) {
                Toast.error('Chữ ký phản hồi từ VNPAY không hợp lệ.');
            } else if (rspCode === '00') {
                Toast.info(`Giao dịch ${txnRef} đã quay về từ VNPAY. Trạng thái thu tiền được xác nhận qua IPN.`);
            } else if (rspCode === '24') {
                Toast.warning(`Khách hàng đã hủy giao dịch ${txnRef} trên VNPAY.`);
            } else {
                Toast.warning(`Giao dịch ${txnRef} chưa thành công (mã VNPAY: ${rspCode || '—'}).`);
            }
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể khởi tạo trang Hóa đơn.',
                onRetry: () => window.location.reload()
            });
        }
    }
});
