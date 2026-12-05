/**
 * MediSmart - Patient Dashboard Controller (ES Module)
 * Quản lý giao diện Cổng thông tin Bệnh nhân (Patient Portal Overview)
 * 
 * NGUYÊN TẮC:
 * 1. Phân quyền chặt chẽ: Chỉ tài khoản role = 'patient' được phép truy cập.
 * 2. Dữ liệu lấy từ API/Mock API (/patient/overview). Không hardcode dữ liệu trong HTML.
 * 3. Hỗ trợ SOS khẩn cấp, Calendar Export (Google Calendar, iCal .ics), hủy/đổi lịch.
 */

import { api } from '../api.js';
import { requireAuth, getUserDisplay, logout } from '../auth.js';
import { formatDate, escapeHtml, getGreeting } from '../utils/helpers.js';
import { initApp, refreshIcons } from '../app.js';
import { openModal, closeModal, confirmDialog } from '../components/modal.js';
import { Toast } from '../components/toast.js';

// State quản lý dữ liệu trang
const state = {
    overview: null,
    loading: true,
    error: null,
    selectedAppointment: null
};

/**
 * Khởi tạo toàn bộ trang Dashboard Bệnh Nhân
 */
export async function initPatientDashboard() {
    console.log('[Patient Dashboard] Đang khởi chạy hệ thống...');

    // 1. Kiểm tra quyền truy cập (Route Guard)
    if (!requireAuth(['patient'])) {
        return;
    }

    // 2. Khởi tạo core components (Sidebar, Modals, Header)
    initApp();

    // 3. Render thông tin cơ bản người dùng từ session lên Header
    renderHeaderPatientInfo();

    // 4. Gắn các sự kiện tương tác
    setupEventListeners();

    // 5. Tải dữ liệu tổng quan từ API
    await loadOverviewData();

    console.log('[Patient Dashboard] Khởi chạy hoàn tất.');
}

/**
 * Hiển thị thông tin Bệnh nhân trên Header
 */
function renderHeaderPatientInfo() {
    const user = getUserDisplay();

    // Tên bệnh nhân
    document.querySelectorAll('.patient-name-display, .header-user-name').forEach(el => {
        el.textContent = user.name;
    });

    // Avatar hoặc Initials
    document.querySelectorAll('.patient-avatar-container, .header-avatar-container').forEach(container => {
        if (user.avatar) {
            container.innerHTML = `<img src="${user.avatar}" alt="${escapeHtml(user.name)}" class="avatar-img" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        } else {
            container.innerHTML = `<span class="user-avatar-initials">${escapeHtml(user.initials || 'BN')}</span>`;
        }
    });
}

/**
 * Tải dữ liệu tổng quan bệnh nhân từ API
 */
async function loadOverviewData() {
    state.loading = true;
    renderLoadingState(true);

    try {
        const response = await api.get('/patient/overview');
        if (response.success && response.data) {
            state.overview = response.data;
            state.error = null;
            renderPatientDashboard(response.data);
        } else {
            throw new Error(response.message || 'Không thể tải thông tin hồ sơ bệnh nhân.');
        }
    } catch (err) {
        console.error('[Patient Dashboard] Lỗi tải dữ liệu:', err);
        state.error = err.message || 'Lỗi kết nối máy chủ.';
        renderErrorState(state.error);
        Toast.error('Không thể tải thông tin cá nhân. Vui lòng thử lại.');
    } finally {
        state.loading = false;
        renderLoadingState(false);
    }
}

/**
 * Render toàn bộ các khu vực trên trang Tổng quan
 */
function renderPatientDashboard(data) {
    const { profile, nextAppointment, recentRecord, stats, notifications, healthTips, emergency } = data;

    // 1. Banner chào mừng
    renderWelcomeBanner(profile);

    // 2. Lịch hẹn sắp tới (Highlight Card)
    renderNextAppointmentCard(nextAppointment);

    // 3. Thống kê tóm tắt
    renderStatsGrid(stats);

    // 4. Lịch sử đợt khám gần nhất
    renderRecentVisitCard(recentRecord);

    // 5. Lời khuyên sức khỏe & nhắc nhở
    renderHealthTipsCard(healthTips);

    // 6. Cập nhật thông báo
    renderNotificationsList(notifications, stats?.unreadNotificationsCount || 0);

    // 7. Cập nhật số điện thoại người thân vào Modal SOS
    updateEmergencyInfo(emergency);

    // Làm mới icons Lucide
    refreshIcons();
}

/**
 * Render Banner Chào Mừng
 */
function renderWelcomeBanner(profile) {
    const greetingText = getGreeting();
    const bannerEl = document.getElementById('patientWelcomeBanner');
    if (!bannerEl) return;

    const patientName = profile?.fullName || 'Quý khách';
    const patientCode = profile?.code || 'BN-001';
    const bloodType   = profile?.bloodType ? `Nhóm máu: ${profile.bloodType}` : 'Nhóm máu: A+';
    const insuranceId = profile?.insuranceId ? `BHYT: ${profile.insuranceId}` : 'Chưa có BHYT';

    bannerEl.innerHTML = `
        <div class="patient-welcome-card__content">
            <div class="patient-welcome-card__header">
                <h1 class="patient-welcome-card__title">
                    ${greetingText}, <span style="text-decoration: underline; text-decoration-color: rgba(255,255,255,0.4);">${escapeHtml(patientName)}</span>!
                </h1>
                <div class="patient-welcome-card__meta-tags">
                    <span class="patient-meta-pill">
                        <i data-lucide="shield-check" style="width: 14px; height: 14px;"></i>
                        Mã BN: <strong>${escapeHtml(patientCode)}</strong>
                    </span>
                    <span class="patient-meta-pill">
                        <i data-lucide="droplet" style="width: 14px; height: 14px;"></i>
                        ${escapeHtml(bloodType)}
                    </span>
                    <span class="patient-meta-pill">
                        <i data-lucide="credit-card" style="width: 14px; height: 14px;"></i>
                        ${escapeHtml(insuranceId)}
                    </span>
                </div>
            </div>
            <p class="patient-welcome-card__message">
                Chào mừng bạn đến với Cổng thông tin chăm sóc sức khỏe MediSmart. Bạn có thể dễ dàng quản lý lịch hẹn khám, theo dõi đơn thuốc điện tử và nhận tư vấn trực tuyến 24/7.
            </p>
        </div>
    `;
}

/**
 * Render Thẻ Lịch Hẹn Sắp Tới
 */
function renderNextAppointmentCard(appt) {
    const container = document.getElementById('nextAppointmentContainer');
    if (!container) return;

    if (!appt) {
        // Trường hợp không có lịch khám sắp tới (Empty State)
        container.innerHTML = `
            <div class="appointment-empty-card">
                <div class="appointment-empty-card__icon">
                    <i data-lucide="calendar" style="width: 28px; height: 28px;"></i>
                </div>
                <h3 class="appointment-empty-card__title">Bạn hiện không có lịch hẹn khám sắp tới</h3>
                <p class="appointment-empty-card__desc">
                    Đặt lịch khám ngay để được các bác sĩ chuyên khoa đầu ngành thăm khám và tư vấn tận tình mà không cần chờ đợi.
                </p>
                <a href="booking.html" class="btn btn-primary btn-md">
                    <i data-lucide="calendar-plus"></i>
                    Đặt lịch khám ngay
                </a>
            </div>
        `;
        return;
    }

    // Lưu appointment vào state để modal sử dụng
    state.selectedAppointment = appt;

    // Phân tích ngày giờ
    const dateObj = new Date(appt.date);
    const dayOfMonth = dateObj.getDate();
    const monthStr = `Tháng ${dateObj.getMonth() + 1}`;
    const weekdays = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
    const weekdayStr = weekdays[dateObj.getDay()];

    // Tính số ngày còn lại
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const apptDateOnly = new Date(appt.date);
    apptDateOnly.setHours(0, 0, 0, 0);
    const diffTime = apptDateOnly - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    let countdownBadge = '';
    if (diffDays === 0) {
        countdownBadge = '<span class="appointment-highlight__countdown" style="background-color: var(--danger-light); color: var(--danger);"><i data-lucide="clock" style="width: 12px; height: 12px;"></i> Hôm nay</span>';
    } else if (diffDays === 1) {
        countdownBadge = '<span class="appointment-highlight__countdown" style="background-color: var(--warning-light); color: #B45309;"><i data-lucide="clock" style="width: 12px; height: 12px;"></i> Ngày mai</span>';
    } else if (diffDays > 1) {
        countdownBadge = `<span class="appointment-highlight__countdown"><i data-lucide="clock" style="width: 12px; height: 12px;"></i> Còn ${diffDays} ngày nữa</span>`;
    }

    const statusBadge = appt.status === 'confirmed'
        ? '<span class="badge badge-success"><i data-lucide="check-circle" style="width: 12px; height: 12px;"></i> Đã xác nhận</span>'
        : '<span class="badge badge-warning"><i data-lucide="clock-3" style="width: 12px; height: 12px;"></i> Chờ xác nhận</span>';

    container.innerHTML = `
        <div class="appointment-highlight-card">
            <div class="appointment-highlight__header">
                <div class="appointment-highlight__badge-group">
                    <span style="font-size: 13px; font-weight: 600; color: var(--text-primary);">Lịch khám sắp tới</span>
                    ${statusBadge}
                    ${countdownBadge}
                </div>
                <span style="font-size: 12px; color: var(--text-muted); font-weight: 500;">Mã lịch: <strong>${escapeHtml(appt.code || 'LK-001')}</strong></span>
            </div>

            <div class="appointment-highlight__body">
                <!-- Khối Ngày Lịch Lớn -->
                <div class="appointment-calendar-badge">
                    <span class="appointment-calendar-badge__month">${monthStr}</span>
                    <span class="appointment-calendar-badge__day">${dayOfMonth}</span>
                    <span class="appointment-calendar-badge__weekday">${weekdayStr}</span>
                </div>

                <!-- Thông Tin Chi Tiết -->
                <div class="appointment-highlight__details">
                    <div class="appointment-highlight__time-slot">
                        <i data-lucide="clock" style="width: 20px; height: 20px;"></i>
                        <span>${escapeHtml(appt.time)}</span>
                        <span style="font-size: 14px; font-weight: normal; color: var(--text-secondary);">(${formatDate(appt.date)})</span>
                    </div>
                    <h3 class="appointment-highlight__doctor-name">${escapeHtml(appt.doctorName || 'Bác sĩ chuyên khoa')}</h3>
                    <div class="appointment-highlight__specialty">
                        <span><i data-lucide="stethoscope" style="width: 15px; height: 15px; vertical-align: middle;"></i> ${escapeHtml(appt.specialty || 'Đa khoa')}</span>
                        <span>•</span>
                        <span><i data-lucide="map-pin" style="width: 15px; height: 15px; vertical-align: middle;"></i> ${escapeHtml(appt.room || 'Phòng khám đa khoa')}</span>
                    </div>
                    ${appt.reason ? `<div class="appointment-highlight__reason"><i data-lucide="help-circle" style="width: 14px; height: 14px; vertical-align: middle;"></i> Lý do: "${escapeHtml(appt.reason)}"</div>` : ''}
                </div>

                <!-- Nút Hành Động -->
                <div class="appointment-highlight__actions">
                    <button type="button" class="btn btn-outline btn-sm" id="btnViewApptDetail" style="width: 100%;">
                        <i data-lucide="eye"></i>
                        Xem chi tiết
                    </button>
                    <button type="button" class="btn btn-primary btn-sm" id="btnAddToCalendar" style="width: 100%;">
                        <i data-lucide="calendar-plus"></i>
                        Thêm vào lịch
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" id="btnCancelAppt" style="color: var(--danger); width: 100%;">
                        <i data-lucide="calendar-x"></i>
                        Hủy lịch hẹn
                    </button>
                </div>
            </div>
        </div>
    `;

    // Gắn sự kiện cho các nút hành động của lịch khám
    document.getElementById('btnViewApptDetail')?.addEventListener('click', () => {
        openAppointmentDetailModal(appt);
    });

    document.getElementById('btnAddToCalendar')?.addEventListener('click', () => {
        openCalendarExportModal(appt);
    });

    document.getElementById('btnCancelAppt')?.addEventListener('click', () => {
        confirmCancelAppointment(appt);
    });
}

/**
 * Render Lưới Thống Kê Nhanh (Stats Grid)
 */
function renderStatsGrid(stats) {
    const container = document.getElementById('patientStatsContainer');
    if (!container || !stats) return;

    container.innerHTML = `
        <div class="patient-stat-card">
            <div class="patient-stat-card__icon" style="background-color: var(--primary-light); color: var(--primary);">
                <i data-lucide="calendar-clock"></i>
            </div>
            <div>
                <div class="patient-stat-card__number">${stats.upcomingCount || 0}</div>
                <div class="patient-stat-card__label">Lịch khám sắp tới</div>
            </div>
        </div>

        <div class="patient-stat-card">
            <div class="patient-stat-card__icon" style="background-color: var(--success-light); color: var(--success);">
                <i data-lucide="check-circle-2"></i>
            </div>
            <div>
                <div class="patient-stat-card__number">${stats.completedCount || 0}</div>
                <div class="patient-stat-card__label">Lần khám hoàn tất</div>
            </div>
        </div>

        <div class="patient-stat-card">
            <div class="patient-stat-card__icon" style="background-color: var(--warning-light); color: #B45309;">
                <i data-lucide="pill"></i>
            </div>
            <div>
                <div class="patient-stat-card__number">${stats.activePrescriptionsCount || 0}</div>
                <div class="patient-stat-card__label">Đơn thuốc đang dùng</div>
            </div>
        </div>

        <div class="patient-stat-card">
            <div class="patient-stat-card__icon" style="background-color: #EDE9FE; color: #7C3AED;">
                <i data-lucide="bell"></i>
            </div>
            <div>
                <div class="patient-stat-card__number">${stats.unreadNotificationsCount || 0}</div>
                <div class="patient-stat-card__label">Thông báo mới</div>
            </div>
        </div>
    `;
}

/**
 * Render Lần Khám Gần Nhất (Recent Visit Card)
 */
function renderRecentVisitCard(record) {
    const container = document.getElementById('recentVisitContainer');
    if (!container) return;

    if (!record) {
        container.innerHTML = `
            <div class="recent-record-card">
                <div class="recent-record-card__header">
                    <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">Đợt khám gần nhất</span>
                    <a href="records.html" style="font-size: 12px; color: var(--primary);">Xem tất cả</a>
                </div>
                <div class="recent-record-card__body" style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
                    <i data-lucide="file-text" style="width: 36px; height: 36px; margin-bottom: 8px; opacity: 0.5;"></i>
                    <p style="font-size: 13px; margin: 0;">Chưa ghi nhận hồ sơ đợt khám nào trước đây.</p>
                </div>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="recent-record-card">
            <div class="recent-record-card__header">
                <span style="font-size: 14px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
                    <i data-lucide="history" style="width: 16px; height: 16px; color: var(--primary);"></i>
                    Đợt khám gần nhất
                </span>
                <span class="badge badge-success">Đã hoàn thành</span>
            </div>

            <div class="recent-record-card__body">
                <div class="recent-record-item">
                    <div class="recent-record-item__top">
                        <div class="recent-record-item__diagnosis">${escapeHtml(record.diagnosis)}</div>
                        <div class="recent-record-item__date">${formatDate(record.date)}</div>
                    </div>

                    <div class="recent-record-item__doctor">
                        <i data-lucide="user-check" style="width: 14px; height: 14px;"></i>
                        <span>Bác sĩ phụ trách: <strong>${escapeHtml(record.doctorName)}</strong> (${escapeHtml(record.specialty)})</span>
                    </div>

                    <div class="recent-record-item__notes">
                        <strong>Dặn dò của bác sĩ:</strong>
                        <div style="margin-top: 4px;">${escapeHtml(record.treatmentPlan || 'Duy trì lối sống lành mạnh, tái khám theo hẹn.')}</div>
                    </div>
                </div>
            </div>

            <div class="recent-record-card__footer">
                <a href="records.html" class="btn btn-outline btn-sm">
                    <i data-lucide="file-text"></i>
                    Chi tiết bệnh án
                </a>
                ${record.hasPrescription ? `
                    <a href="records.html#prescriptions" class="btn btn-secondary btn-sm">
                        <i data-lucide="pill"></i>
                        Xem đơn thuốc
                    </a>
                ` : ''}
            </div>
        </div>
    `;
}

/**
 * Render Lời Khuyên Sức Khỏe & Mẹo Hàng Ngày (Health Tips)
 */
function renderHealthTipsCard(tips) {
    const container = document.getElementById('healthTipsContainer');
    if (!container) return;

    if (!tips || tips.length === 0) {
        container.innerHTML = '';
        return;
    }

    const tipsHtml = tips.map(t => `
        <div class="health-tip-item">
            <div class="health-tip-item__icon">
                <i data-lucide="${t.icon || 'heart-pulse'}"></i>
            </div>
            <div class="health-tip-item__content">
                <h4>${escapeHtml(t.title)}</h4>
                <p>${escapeHtml(t.summary)}</p>
            </div>
        </div>
    `).join('');

    container.innerHTML = `
        <div class="health-tips-card">
            <div class="recent-record-card__header">
                <span style="font-size: 14px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
                    <i data-lucide="sparkles" style="width: 16px; height: 16px; color: var(--secondary);"></i>
                    Lời khuyên sức khỏe hôm nay
                </span>
                <span style="font-size: 11px; color: var(--text-muted);">Bác sĩ khuyên dùng</span>
            </div>
            <div style="display: flex; flex-direction: column;">
                ${tipsHtml}
            </div>
        </div>
    `;
}

/**
 * Render Dropdown Thông Báo & Cập Nhật Badge
 */
function renderNotificationsList(notifications, unreadCount) {
    const badgeEl = document.querySelector('.header-notification .badge-count');
    if (badgeEl) {
        badgeEl.textContent = unreadCount;
        badgeEl.style.display = unreadCount > 0 ? 'flex' : 'none';
    }

    const listContainer = document.getElementById('patientNotificationItems');
    if (!listContainer) return;

    if (!notifications || notifications.length === 0) {
        listContainer.innerHTML = `
            <div style="padding: 24px 16px; text-align: center; color: var(--text-muted); font-size: 13px;">
                <i data-lucide="bell-off" style="width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.4;"></i>
                <p style="margin: 0;">Bạn không có thông báo nào mới.</p>
            </div>
        `;
        return;
    }

    listContainer.innerHTML = notifications.map(n => `
        <a href="${n.link || '#'}" class="dropdown-item ${!n.isRead ? 'unread' : ''}" style="display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--border-light); text-decoration: none; color: inherit; ${!n.isRead ? 'background-color: var(--primary-50);' : ''}">
            <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary-light); color: var(--primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                <i data-lucide="${n.type === 'appointment_reminder' ? 'calendar' : (n.type === 'medication_reminder' ? 'pill' : 'file-check')}" style="width: 16px; height: 16px;"></i>
            </div>
            <div style="flex: 1; min-width: 0;">
                <div style="font-size: 13px; font-weight: ${!n.isRead ? '600' : '500'}; color: var(--text-primary); margin-bottom: 2px;">${escapeHtml(n.title)}</div>
                <div style="font-size: 12px; color: var(--text-secondary); line-height: 1.4;">${escapeHtml(n.message)}</div>
                <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">${escapeHtml(n.time)}</div>
            </div>
        </a>
    `).join('');
}

/**
 * Cập nhật thông tin khẩn cấp vào Modal SOS
 */
function updateEmergencyInfo(emergency) {
    if (!emergency) return;

    // Cập nhật số người thân nếu có
    const relContainer = document.getElementById('sosRelativeContact');
    if (relContainer && emergency.relative) {
        const { name, relationship, phone } = emergency.relative;
        relContainer.href = `tel:${phone}`;
        relContainer.innerHTML = `
            <div class="sos-call-btn__icon">
                <i data-lucide="user-heart"></i>
            </div>
            <div>
                <div class="sos-call-btn__title">Người thân khẩn cấp (${escapeHtml(relationship)})</div>
                <div class="sos-call-btn__number">${escapeHtml(name)} – ${escapeHtml(phone)}</div>
            </div>
        `;
    }
}

/**
 * Mở Modal Chi Tiết Lịch Khám
 */
function openAppointmentDetailModal(appt) {
    const modalBody = document.getElementById('appointmentDetailModalBody');
    if (!modalBody) return;

    modalBody.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 16px;">
            <div style="background-color: var(--primary-50); padding: 16px; border-radius: var(--radius-lg); border: 1px solid var(--primary-light);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="font-size: 13px; font-weight: 600; color: var(--primary);">Mã lịch: ${escapeHtml(appt.code)}</span>
                    <span class="badge badge-success">Đã xác nhận</span>
                </div>
                <div style="font-size: 20px; font-weight: 700; color: var(--text-primary);">${escapeHtml(appt.time)} • ${formatDate(appt.date)}</div>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                <div style="padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md);">
                    <div style="font-size: 12px; color: var(--text-muted);">Bác sĩ phụ trách</div>
                    <div style="font-size: 14px; font-weight: 600; color: var(--text-primary); margin-top: 2px;">${escapeHtml(appt.doctorName)}</div>
                    <div style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(appt.specialty)}</div>
                </div>
                <div style="padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md);">
                    <div style="font-size: 12px; color: var(--text-muted);">Địa điểm khám</div>
                    <div style="font-size: 14px; font-weight: 600; color: var(--text-primary); margin-top: 2px;">${escapeHtml(appt.room || 'Phòng khám số 1')}</div>
                    <div style="font-size: 12px; color: var(--text-secondary);">Cơ sở 123 Nguyễn Huệ, Quận 1</div>
                </div>
            </div>

            <div style="padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md);">
                <div style="font-size: 12px; color: var(--text-muted);">Lý do khám</div>
                <div style="font-size: 14px; color: var(--text-primary); margin-top: 2px;">${escapeHtml(appt.reason || 'Khám bệnh theo chỉ định')}</div>
            </div>

            ${appt.notes ? `
                <div style="padding: 12px; background-color: var(--warning-light); border: 1px solid #FDE68A; border-radius: var(--radius-md); font-size: 13px; color: #92400E;">
                    <strong>Lưu ý từ phòng khám:</strong>
                    <p style="margin: 4px 0 0 0;">${escapeHtml(appt.notes)}</p>
                </div>
            ` : ''}

            <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 8px;">
                <button type="button" class="btn btn-outline btn-sm" id="modalBtnCalendar">
                    <i data-lucide="calendar-plus"></i> Thêm vào lịch
                </button>
                <button type="button" class="btn btn-danger btn-sm" id="modalBtnCancel">
                    <i data-lucide="calendar-x"></i> Hủy lịch này
                </button>
            </div>
        </div>
    `;

    openModal('appointmentDetailModal');
    refreshIcons();

    // Sự kiện nút trong modal
    document.getElementById('modalBtnCalendar')?.addEventListener('click', () => {
        closeModal('appointmentDetailModal');
        openCalendarExportModal(appt);
    });

    document.getElementById('modalBtnCancel')?.addEventListener('click', () => {
        closeModal('appointmentDetailModal');
        confirmCancelAppointment(appt);
    });
}

/**
 * Mở Modal Chọn Thêm Vào Lịch (Google Calendar / Tải file .ics)
 */
function openCalendarExportModal(appt) {
    const modalBody = document.getElementById('calendarExportModalBody');
    if (!modalBody) return;

    modalBody.innerHTML = `
        <div style="text-align: center; padding: 12px 0;">
            <div style="width: 52px; height: 52px; border-radius: 50%; background-color: var(--primary-light); color: var(--primary); display: inline-flex; align-items: center; justify-content: center; font-size: 24px; margin-bottom: 12px;">
                <i data-lucide="calendar-check"></i>
            </div>
            <h4 style="font-size: 16px; font-weight: 600; color: var(--text-primary); margin: 0 0 4px 0;">Đồng bộ lịch hẹn vào thiết bị</h4>
            <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 20px;">
                Chọn phương thức phù hợp để nhận lời nhắc trước buổi khám:
            </p>

            <div style="display: flex; flex-direction: column; gap: 12px; max-width: 320px; margin: 0 auto;">
                <button type="button" class="btn btn-primary btn-md" id="btnExportGoogleCal" style="width: 100%; justify-content: center;">
                    <i data-lucide="external-link"></i>
                    Thêm vào Google Calendar
                </button>
                <button type="button" class="btn btn-outline btn-md" id="btnExportIcs" style="width: 100%; justify-content: center;">
                    <i data-lucide="download"></i>
                    Tải file lịch iCal (.ics)
                </button>
            </div>
        </div>
    `;

    openModal('calendarExportModal');
    refreshIcons();

    document.getElementById('btnExportGoogleCal')?.addEventListener('click', () => {
        exportToGoogleCalendar(appt);
        closeModal('calendarExportModal');
        Toast.success('Đang chuyển hướng đến Google Calendar...');
    });

    document.getElementById('btnExportIcs')?.addEventListener('click', () => {
        downloadIcsFile(appt);
        closeModal('calendarExportModal');
        Toast.success('Đã tải xuống file lịch hẹn (.ics).');
    });
}

/**
 * Xuất lịch ra Google Calendar
 */
function exportToGoogleCalendar(appt) {
    const dateClean = appt.date.replace(/-/g, '');
    const timeClean = (appt.time || '08:00').replace(/:/g, '');
    
    // Giả định khám 45 phút
    const startIso = `${dateClean}T${timeClean}00`;
    // Tính giờ kết thúc
    const [h, m] = (appt.time || '08:00').split(':').map(Number);
    const endMinutes = h * 60 + m + 45;
    const endH = String(Math.floor(endMinutes / 60)).padStart(2, '0');
    const endM = String(endMinutes % 60).padStart(2, '0');
    const endIso = `${dateClean}T${endH}${endM}00`;

    const title = encodeURIComponent(`Lịch khám MediSmart: ${appt.specialty} – BS ${appt.doctorName}`);
    const details = encodeURIComponent(`Mã lịch hẹn: ${appt.code}\nBác sĩ: ${appt.doctorName}\nChuyên khoa: ${appt.specialty}\nĐịa điểm: ${appt.room || 'Phòng khám MediSmart'}\nLý do khám: ${appt.reason || 'Khám bệnh theo chỉ định'}\nVui lòng đến trước giờ khám 15 phút.`);
    const location = encodeURIComponent('Phòng khám Đa khoa MediSmart, 123 Nguyễn Huệ, Quận 1, TP.HCM');

    const googleCalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startIso}/${endIso}&details=${details}&location=${location}`;
    window.open(googleCalUrl, '_blank');
}

/**
 * Tạo và tải file iCalendar chuẩn (.ics)
 */
function downloadIcsFile(appt) {
    const dateClean = appt.date.replace(/-/g, '');
    const timeClean = (appt.time || '08:00').replace(/:/g, '');
    const startIso = `${dateClean}T${timeClean}00`;

    const [h, m] = (appt.time || '08:00').split(':').map(Number);
    const endMinutes = h * 60 + m + 45;
    const endH = String(Math.floor(endMinutes / 60)).padStart(2, '0');
    const endM = String(endMinutes % 60).padStart(2, '0');
    const endIso = `${dateClean}T${endH}${endM}00`;

    const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//MediSmart Clinic//Appointment Schedule//VI',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        `UID:medismart-${appt.code || Date.now()}@medismart.vn`,
        `DTSTAMP:${dateClean}T000000Z`,
        `DTSTART:${startIso}`,
        `DTEND:${endIso}`,
        `SUMMARY:Lịch khám MediSmart: ${appt.specialty} - BS ${appt.doctorName}`,
        `DESCRIPTION:Mã lịch hẹn: ${appt.code}\\nBác sĩ: ${appt.doctorName}\\nChuyên khoa: ${appt.specialty}\\nĐịa điểm: ${appt.room || 'Phòng khám MediSmart'}\\nLý do: ${appt.reason || ''}\\nVui lòng có mặt trước 15 phút.`,
        'LOCATION:Phòng khám Đa khoa MediSmart, 123 Nguyễn Huệ, Quận 1, TP.HCM',
        'STATUS:CONFIRMED',
        'BEGIN:VALARM',
        'TRIGGER:-PT2H',
        'ACTION:DISPLAY',
        'DESCRIPTION:Nhắc lịch khám MediSmart sắp diễn ra trong 2 giờ',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `MediSmart_${appt.code || 'LichKham'}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/**
 * Xác nhận và Hủy lịch hẹn
 */
async function confirmCancelAppointment(appt) {
    const confirmed = await confirmDialog({
        title: 'Hủy lịch hẹn khám?',
        message: `Bạn có chắc chắn muốn hủy lịch hẹn <strong>${escapeHtml(appt.code)}</strong> lúc <strong>${escapeHtml(appt.time)} - ${formatDate(appt.date)}</strong>? Hành động này không thể hoàn tác.`,
        confirmText: 'Xác nhận hủy lịch',
        cancelText: 'Giữ lại lịch',
        type: 'danger'
    });

    if (!confirmed) return;

    try {
        const res = await api.post(`/patient/appointments/${appt.id}/cancel`, {
            reason: 'Bệnh nhân chủ động yêu cầu hủy'
        });
        if (res.success) {
            Toast.success('Đã hủy lịch hẹn khám thành công.');
            await loadOverviewData();
        } else {
            throw new Error(res.message);
        }
    } catch (err) {
        console.error('[Cancel Appt Error]', err);
        Toast.error('Không thể hủy lịch. Vui lòng liên hệ tổng đài 1900 1234.');
    }
}

/**
 * Gắn các sự kiện tương tác toàn cục trên trang
 */
function setupEventListeners() {
    // 1. Nút SOS Khẩn cấp trên Header & Phím tắt
    document.querySelectorAll('.btn-emergency-sos, #headerSosBtn').forEach(btn => {
        btn.addEventListener('click', () => {
            openModal('sosEmergencyModal');
            refreshIcons();
        });
    });

    // 2. Toggle Dropdown Thông báo
    const notifBtn = document.getElementById('patientNotifBtn');
    const notifMenu = document.getElementById('patientNotifMenu');
    if (notifBtn && notifMenu) {
        notifBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = notifMenu.classList.contains('show');
            // Đóng menu khác nếu có
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            if (!isOpen) {
                notifMenu.classList.add('show');
            }
        });
    }

    // Đánh dấu tất cả đã đọc
    document.getElementById('btnMarkAllRead')?.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
            await api.post('/patient/notifications/read-all');
            const badge = document.querySelector('.header-notification .badge-count');
            if (badge) badge.style.display = 'none';
            document.querySelectorAll('#patientNotificationItems .dropdown-item').forEach(item => {
                item.style.backgroundColor = 'transparent';
                item.classList.remove('unread');
            });
            Toast.success('Đã đánh dấu đã đọc tất cả thông báo.');
        } catch (err) {
            console.error(err);
        }
    });

    // 3. User Menu Dropdown
    const userBtn = document.getElementById('patientUserBtn');
    const userMenu = document.getElementById('patientUserMenu');
    if (userBtn && userMenu) {
        userBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = userMenu.classList.contains('show');
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            if (!isOpen) {
                userMenu.classList.add('show');
            }
        });
    }

    // Đóng dropdown khi click ngoài
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.dropdown')) {
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
        }
    });

    // 4. Nút Đăng xuất
    document.querySelectorAll('.btn-patient-logout').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
            const confirmed = await confirmDialog({
                title: 'Đăng xuất tài khoản',
                message: 'Bạn có chắc chắn muốn đăng xuất khỏi Cổng thông tin bệnh nhân?',
                confirmText: 'Đăng xuất',
                cancelText: 'Ở lại',
                type: 'danger'
            });
            if (confirmed) {
                logout();
            }
        });
    });

    // 5. Nút mở Trợ lý AI Y Tế
    const openAiModal = (e) => {
        if (e) e.preventDefault();
        openModal('aiAssistantModal');
        refreshIcons();
    };
    document.getElementById('sidebarAiBtn')?.addEventListener('click', openAiModal);
    document.getElementById('btnQuickAi')?.addEventListener('click', openAiModal);
}

/**
 * Trạng thái Loading
 */
function renderLoadingState(isLoading) {
    const nextApptEl = document.getElementById('nextAppointmentContainer');
    if (isLoading && nextApptEl) {
        nextApptEl.innerHTML = `
            <div style="background-color: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-2xl); padding: 36px; text-align: center; color: var(--text-secondary);">
                <div class="btn-loading" style="display: inline-block; width: 28px; height: 28px; border: 3px solid var(--border-light); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite; margin-bottom: 12px;"></div>
                <div style="font-size: 14px; font-weight: 500;">Đang tải thông tin lịch khám và hồ sơ bệnh nhân...</div>
            </div>
        `;
    }
}

/**
 * Trạng thái Lỗi (Error State)
 */
function renderErrorState(errorMessage) {
    const nextApptEl = document.getElementById('nextAppointmentContainer');
    if (nextApptEl) {
        nextApptEl.innerHTML = `
            <div style="background-color: var(--danger-light); border: 1px solid #FECACA; border-radius: var(--radius-2xl); padding: 24px; text-align: center; color: var(--danger);">
                <i data-lucide="alert-circle" style="width: 32px; height: 32px; margin-bottom: 8px;"></i>
                <h4 style="font-size: 16px; font-weight: 600; margin: 0 0 4px 0;">Không thể tải dữ liệu</h4>
                <p style="font-size: 13px; margin: 0 0 16px 0;">${escapeHtml(errorMessage)}</p>
                <button type="button" class="btn btn-outline btn-sm" onclick="location.reload()" style="background-color: #FFFFFF;">
                    <i data-lucide="refresh-cw"></i> Thử lại
                </button>
            </div>
        `;
        refreshIcons();
    }
}

// Khởi chạy khi DOM sẵn sàng
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initPatientDashboard);
}
