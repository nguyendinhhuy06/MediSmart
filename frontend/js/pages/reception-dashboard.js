/**
 * MediSmart - Tổng quan Lễ tân / Thu ngân (ES Module)
 * Nối BE thật: GET /api/dashboard/receptionist.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { escapeHtml, formatCurrency, formatDate } from '../utils/helpers.js';

const APPT_STATUS_MAP = {
    pending: { label: 'Chờ xác nhận', variant: 'warning' },
    confirmed: { label: 'Đã xác nhận', variant: 'info' },
    checked_in: { label: 'Đã check-in', variant: 'primary' },
    in_progress: { label: 'Đang khám', variant: 'primary' },
    completed: { label: 'Hoàn thành', variant: 'success' },
    cancelled: { label: 'Đã hủy', variant: 'neutral' },
    no_show: { label: 'Vắng mặt', variant: 'danger' }
};

/** Chuyển chuỗi ISO sang định dạng giờ:phút theo múi giờ Việt Nam. */
function formatVnTime(iso) {
    if (!iso) return '—';
    try {
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date(iso));
    } catch {
        return '—';
    }
}

/**
 * Render toàn bộ giao diện Tổng quan Lễ tân: cảnh báo SOS, 4 thẻ KPI, lịch hẹn sắp tới và danh sách SOS đang mở.
 * @param {Object} data - Dữ liệu trả về từ GET /api/dashboard/receptionist.
 */
function renderDashboard(data) {
    const root = document.getElementById('receptionDashboardRoot');
    if (!root) return;

    const k = data?.kpis || {};
    const alerts = data?.alerts || {};
    const appts = Array.isArray(data?.upcomingAppointments) ? data.upcomingAppointments : [];
    const sosList = Array.isArray(data?.activeSosRequests) ? data.activeSosRequests : [];

    root.innerHTML = `
        <section class="recep-header" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-4);">
            <div>
                <h2 style="margin:0;">Tổng quan Lễ tân / Thu ngân</h2>
                <p class="text-muted" style="margin:4px 0 0;font-size:13px;">Số liệu trực tiếp ngày ${escapeHtml(formatDate(data?.date || ''))}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a href="appointments.html" class="btn btn-primary btn-sm">Quản lý lịch hẹn</a>
                <a href="queue.html" class="btn btn-outline btn-sm">Hàng chờ khám</a>
                <a href="chat.html" class="btn btn-outline btn-sm">Hỗ trợ Chat</a>
                <button type="button" class="btn btn-outline btn-sm" id="recepRefreshBtn">Làm mới</button>
            </div>
        </section>

        ${
            Number(alerts.openSosCount || 0) > 0
                ? `<div style="background:var(--danger-light);border:1px solid var(--danger);border-radius:var(--radius-lg);padding:12px 16px;margin-bottom:var(--space-4);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                    <div>
                        <strong style="color:var(--danger);">⚠ Có ${Number(alerts.openSosCount)} yêu cầu SOS đang mở</strong>
                        ${Number(alerts.overdueSosCount || 0) > 0 ? `<span class="badge badge-danger" style="margin-left:8px;">${Number(alerts.overdueSosCount)} quá hạn</span>` : ''}
                    </div>
                    <a href="sos.html" class="btn btn-danger btn-sm">Xử lý SOS ngay →</a>
                </div>`
                : ''
        }

        <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:var(--space-3);margin-bottom:var(--space-4);">
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Lịch hẹn hôm nay</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--primary);">${Number(k.todayAppointmentsTotal || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Chờ xác nhận: <strong>${Number(k.pendingAppointmentsCount || 0)}</strong></div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Hàng chờ hiện tại</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--warning);">${Number(k.todayQueueWaiting || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Đang khám: ${Number(k.todayQueueInProgress || 0)} • Xong: ${Number(k.todayQueueDone || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Thực thu hôm nay</div>
                <div style="font-size:var(--font-size-xl);font-weight:700;color:var(--success);">${escapeHtml(formatCurrency(k.todayCollectedAmount || 0))}</div>
                <div class="text-muted" style="font-size:12px;">TM: ${escapeHtml(formatCurrency(k.todayCollectedByMethod?.cash || 0))} • CK: ${escapeHtml(formatCurrency(k.todayCollectedByMethod?.bank_transfer || 0))} • VNPAY: ${escapeHtml(formatCurrency(k.todayCollectedByMethod?.vnpay_qr || 0))}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Hóa đơn chưa thu đủ</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--danger);">${Number(k.unpaidInvoicesCount || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Còn nợ: <strong>${escapeHtml(formatCurrency(k.unpaidInvoicesAmount || 0))}</strong></div>
            </div>
        </section>

        <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:var(--space-4);">
            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Lịch hẹn sắp tới hôm nay (${appts.length})</h3>
                    <a href="appointments.html" style="font-size:13px;color:var(--primary);">Xem tất cả →</a>
                </div>
                ${
                    appts.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Chưa có lịch hẹn sắp tới trong hôm nay.</div>'
                        : `<div style="display:flex;flex-direction:column;gap:8px;">
                            ${appts
                                .map(
                                    (a) => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <div>
                                        <strong>${escapeHtml(formatVnTime(a.startTime))} — ${escapeHtml(a.patientName || '')}</strong>
                                        <div class="text-muted" style="font-size:12px;">${escapeHtml(a.appointmentCode || '')} • ${escapeHtml(a.doctorName || '')} (${escapeHtml(a.specialtyName || '')})</div>
                                    </div>
                                    ${renderStatusBadge(a.status, { customMap: APPT_STATUS_MAP })}
                                </div>
                            `
                                )
                                .join('')}
                        </div>`
                }
            </section>

            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Yêu cầu SOS đang mở (${sosList.length})</h3>
                    <a href="sos.html" style="font-size:13px;color:var(--primary);">Xem trang SOS →</a>
                </div>
                ${
                    sosList.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Không có yêu cầu SOS nào đang mở.</div>'
                        : `<div style="display:flex;flex-direction:column;gap:8px;">
                            ${sosList
                                .map(
                                    (s) => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;">
                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                                        <strong>${escapeHtml(s.requestCode || '')}</strong>
                                        ${s.isOverdue ? '<span class="badge badge-danger">Quá hạn</span>' : '<span class="badge badge-warning">Đang mở</span>'}
                                    </div>
                                    <div style="font-size:13px;margin-top:2px;">${escapeHtml(s.contactName || 'Khách')} — ${escapeHtml(s.contactPhone || '')}</div>
                                    ${s.locationText ? `<div class="text-muted" style="font-size:12px;">${escapeHtml(s.locationText)}</div>` : ''}
                                </div>
                            `
                                )
                                .join('')}
                        </div>`
                }
            </section>
        </div>
    `;

    document.getElementById('recepRefreshBtn')?.addEventListener('click', loadDashboard);
    refreshIcons();
}

/** Gọi GET /api/dashboard/receptionist để tải số liệu tổng quan trực tiếp cho lễ tân. */
async function loadDashboard() {
    const root = document.getElementById('receptionDashboardRoot');
    if (root) renderSkeleton(root, 4);
    try {
        const res = await api.get('/dashboard/receptionist');
        renderDashboard(res?.data || {});
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải Tổng quan Lễ tân.',
                onRetry: loadDashboard
            });
        }
    }
}

// Khởi tạo trang Tổng quan Lễ tân sau khi kiểm tra quyền receptionist hoặc admin
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['receptionist', 'admin'], activePage: 'reception-dashboard' });
    if (!shell) return;
    await loadDashboard();
});
