/**
 * MediSmart - Tổng quan Bác sĩ (ES Module)
 * Nối BE thật: GET /api/doctor/dashboard.
 */

import { initStaffShell } from './staff-shell.js';
import { api } from '../api.js';
import { refreshIcons } from '../app.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { renderSkeleton, renderErrorState } from '../components/portal-ui.js';
import { escapeHtml, formatDate } from '../utils/helpers.js';

const QUEUE_STATUS_MAP = {
    waiting: { label: 'Đang chờ', variant: 'neutral' },
    called: { label: 'Đang gọi', variant: 'warning' },
    in_progress: { label: 'Đang khám', variant: 'primary' },
    done: { label: 'Hoàn thành', variant: 'success' },
    skipped: { label: 'Bỏ qua', variant: 'danger' }
};

/**
 * Render giao diện Tổng quan ca khám Bác sĩ gồm các thẻ KPI, hàng đợi sắp tới và hồ sơ nháp gần đây
 */
function renderDashboard(data) {
    const root = document.getElementById('doctorDashboardRoot');
    if (!root) return;

    const k = data?.kpis || {};
    const queue = Array.isArray(data?.upcomingQueue) ? data.upcomingQueue : [];
    const drafts = Array.isArray(data?.recentDraftRecords) ? data.recentDraftRecords : [];

    root.innerHTML = `
        <section style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-4);">
            <div>
                <h2 style="margin:0;">Tổng quan ca khám Bác sĩ</h2>
                <p class="text-muted" style="margin:4px 0 0;font-size:13px;">Số liệu trực tiếp ngày ${escapeHtml(formatDate(data?.date || ''))}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a href="queue.html" class="btn btn-primary btn-sm">Mở Hàng đợi khám</a>
                <a href="history.html" class="btn btn-outline btn-sm">Lịch sử khám</a>
                <button type="button" class="btn btn-outline btn-sm" id="docRefreshBtn">Làm mới</button>
            </div>
        </section>

        <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--space-3);margin-bottom:var(--space-4);">
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Lịch hẹn hôm nay</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--primary);">${Number(k.todayAppointmentsTotal || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Đang chờ trong hàng đợi</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--warning);">${Number(k.todayQueueWaiting || 0)}</div>
                <div class="text-muted" style="font-size:12px;">Đang khám: ${Number(k.todayQueueInProgress || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Ca khám hoàn tất hôm nay</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--success);">${Number(k.todayExamsCompleted || 0)}</div>
            </div>
            <div class="admin-datatable" style="padding:var(--space-4);">
                <div class="text-muted" style="font-size:12px;">Bản nháp đang dang dở</div>
                <div style="font-size:var(--font-size-2xl);font-weight:700;color:var(--danger);">${Number(k.draftRecordsCount || 0)}</div>
                <div class="text-muted" style="font-size:12px;">CLS chờ KQ: ${Number(k.pendingLabOrdersCount || 0)}</div>
            </div>
        </section>

        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:var(--space-4);">
            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Bệnh nhân đang chờ khám (${queue.length})</h3>
                    <a href="queue.html" style="font-size:13px;color:var(--primary);">Hàng đợi →</a>
                </div>
                ${
                    queue.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Chưa có bệnh nhân nào trong hàng đợi hôm nay.</div>'
                        : `<div style="display:flex;flex-direction:column;gap:8px;">
                            ${queue
                                .map((q) => {
                                    const href = q.appointmentId
                                        ? `exam.html?appointmentId=${q.appointmentId}`
                                        : `exam.html?patientId=${q.patientId}`;
                                    return `
                                        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                            <div>
                                                <strong>${escapeHtml(q.ticketCode || `#${q.ticketNumber}`)} — ${escapeHtml(q.patientName || '')}</strong>
                                                <span style="margin-left:6px;">${renderStatusBadge(q.status, { customMap: QUEUE_STATUS_MAP })}</span>
                                                <div class="text-muted" style="font-size:12px;">${escapeHtml(q.patientCode || '')}</div>
                                            </div>
                                            <a href="${href}" class="btn btn-sm btn-primary">Mở khám</a>
                                        </div>
                                    `;
                                })
                                .join('')}
                        </div>`
                }
            </section>

            <section class="admin-datatable" style="padding:var(--space-4);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
                    <h3 style="margin:0;font-size:var(--font-size-base);">Hồ sơ nháp gần đây (${drafts.length})</h3>
                    <a href="history.html" style="font-size:13px;color:var(--primary);">Lịch sử →</a>
                </div>
                ${
                    drafts.length === 0
                        ? '<div class="text-muted" style="font-size:13px;">Không có hồ sơ nháp nào.</div>'
                        : `<div style="display:flex;flex-direction:column;gap:8px;">
                            ${drafts
                                .map(
                                    (d) => `
                                <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <div>
                                        <strong>BA-${escapeHtml(String(d.id))} — ${escapeHtml(d.patientName || '')}</strong>
                                        <div class="text-muted" style="font-size:12px;">${escapeHtml(d.patientCode || '')}${d.chiefComplaint ? ` • ${escapeHtml(d.chiefComplaint)}` : ''}</div>
                                    </div>
                                    <a href="exam.html?recordId=${d.id}" class="btn btn-sm btn-outline">Tiếp tục</a>
                                </div>
                            `
                                )
                                .join('')}
                        </div>`
                }
            </section>
        </div>
    `;

    document.getElementById('docRefreshBtn')?.addEventListener('click', loadDashboard);
    refreshIcons();
}

/**
 * Gọi API GET /api/doctor/dashboard để tải dữ liệu tổng quan trực tiếp cho bác sĩ
 */
async function loadDashboard() {
    const root = document.getElementById('doctorDashboardRoot');
    if (root) renderSkeleton(root, 4);
    try {
        const res = await api.get('/doctor/dashboard');
        renderDashboard(res?.data || {});
    } catch (err) {
        if (root) {
            renderErrorState(root, {
                message: err?.message || 'Không thể tải Tổng quan Bác sĩ.',
                onRetry: loadDashboard
            });
        }
    }
}

// Khởi tạo shell nhân viên (doctor/admin) và tải dữ liệu tổng quan khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', async () => {
    const shell = await initStaffShell({ allowedRoles: ['doctor', 'admin'], activePage: 'doctor-dashboard' });
    if (!shell) return;
    await loadDashboard();
});
