/**
 * MediSmart - Admin Services & Pricing Management (ES Module)
 * Quản lý danh mục dịch vụ, đổi giá (kèm lý do + xác nhận + lịch sử giá), ngừng dịch vụ (chặn nếu chuyên khoa đang dùng)
 */

import { api } from '../api.js';
import { initAdminShell } from './admin-shell.js';
import { DataTable } from '../components/data-table.js';
import { openFormDrawer } from '../components/form-drawer.js';
import { promptReason } from '../components/reason-dialog.js';
import { confirmDialog } from '../components/modal.js';
import { renderStatusBadge } from '../components/status-badge.js';
import { Toast } from '../components/toast.js';
import { formatCurrency, formatDateTime, escapeHtml } from '../utils/helpers.js';

const SERVICE_CATEGORIES = [
    { value: 'Khám bệnh', label: 'Khám bệnh' },
    { value: 'Xét nghiệm', label: 'Xét nghiệm' },
    { value: 'Chẩn đoán hình ảnh', label: 'Chẩn đoán hình ảnh' },
    { value: 'Thủ thuật', label: 'Thủ thuật' },
    { value: 'Tư vấn', label: 'Tư vấn' }
];

const state = {
    services: [],
    table: null
};

export async function initServicesPage() {
    if (!initAdminShell({ activePage: 'services' })) return;

    const root = document.getElementById('adminPageContent');
    if (!root) return;

    root.innerHTML = `
        <div class="admin-page-toolbar">
            <div>
                <h2 class="admin-section-title">Dịch vụ &amp; Bảng giá</h2>
                <p class="admin-section-desc">Quản lý bảng giá dịch vụ khám và thủ thuật. Mọi thay đổi giá đều lưu lịch sử và ghi nhật ký.</p>
            </div>
            <button type="button" class="btn btn-primary" id="btnAddService">+ Thêm dịch vụ</button>
        </div>
        <div id="servicesTableContainer"></div>
    `;

    state.table = new DataTable({
        container: '#servicesTableContainer',
        searchPlaceholder: 'Tìm theo tên hoặc mã dịch vụ...',
        statusOptions: [
            { value: 'active', label: 'Hoạt động' },
            { value: 'inactive', label: 'Ngừng hoạt động' }
        ],
        filters: [
            {
                key: 'category',
                label: 'Nhóm dịch vụ',
                options: SERVICE_CATEGORIES
            }
        ],
        emptyTitle: 'Chưa có dịch vụ nào',
        emptyDescription: 'Nhấn "Thêm dịch vụ" để tạo dịch vụ khám mới.',
        onRetry: loadServices,
        columns: [
            {
                key: 'code',
                label: 'Mã',
                sortable: true,
                width: '100px',
                render: (val) => `<span style="font-weight: 600; color: var(--text-primary);">${escapeHtml(val || '—')}</span>`
            },
            {
                key: 'name',
                label: 'Tên dịch vụ',
                sortable: true,
                render: (val, row) => `
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(val)}</div>
                        <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(row.description || '—')}</div>
                    </div>
                `
            },
            {
                key: 'category',
                label: 'Nhóm',
                sortable: true,
                render: (val) => escapeHtml(val || '—')
            },
            {
                key: 'price',
                label: 'Giá hiện hành',
                sortable: true,
                align: 'right',
                render: (val) => `<strong style="color: var(--primary);">${formatCurrency(Number(val || 0))}</strong>`
            },
            {
                key: 'status',
                label: 'Trạng thái',
                sortable: true,
                render: (val) => renderStatusBadge(val || 'active')
            },
            {
                key: 'actions',
                label: 'Thao tác',
                align: 'right',
                render: (_val, row) => {
                    const isActive = (row.status || 'active') === 'active';
                    return `
                        <div class="admin-row-actions">
                            <button type="button" class="btn btn-outline btn-sm" data-edit-svc="${row.id}">Sửa</button>
                            <button type="button" class="btn btn-primary btn-sm" data-price-svc="${row.id}">Đổi giá</button>
                            <button type="button" class="btn btn-outline btn-sm" data-history-svc="${row.id}">Lịch sử giá</button>
                            <button type="button" class="btn btn-outline btn-sm" data-toggle-svc="${row.id}">
                                ${isActive ? 'Ngừng' : 'Kích hoạt'}
                            </button>
                        </div>
                    `;
                }
            }
        ]
    });

    document.getElementById('btnAddService')?.addEventListener('click', () => openServiceDrawer(null));
    document.getElementById('servicesTableContainer')?.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit-svc]');
        if (editBtn) {
            const svc = state.services.find(s => Number(s.id) === Number(editBtn.dataset.editSvc));
            if (svc) openServiceDrawer(svc);
            return;
        }
        const priceBtn = e.target.closest('[data-price-svc]');
        if (priceBtn) {
            const svc = state.services.find(s => Number(s.id) === Number(priceBtn.dataset.priceSvc));
            if (svc) openPriceChangeDrawer(svc);
            return;
        }
        const histBtn = e.target.closest('[data-history-svc]');
        if (histBtn) {
            const svc = state.services.find(s => Number(s.id) === Number(histBtn.dataset.historySvc));
            if (svc) openPriceHistoryModal(svc);
            return;
        }
        const toggleBtn = e.target.closest('[data-toggle-svc]');
        if (toggleBtn) {
            const svc = state.services.find(s => Number(s.id) === Number(toggleBtn.dataset.toggleSvc));
            if (svc) handleToggleService(svc);
        }
    });

    await loadServices();
}

async function loadServices() {
    state.table?.setLoading(true);
    try {
        const res = await api.get('/services?includeInactive=1');
        state.services = res?.data || [];
        state.table?.setData(state.services);
    } catch (err) {
        state.table?.setError(err?.message || 'Không thể tải bảng giá dịch vụ.');
    }
}

function openServiceDrawer(svc) {
    const isEdit = Boolean(svc);
    const fields = [
        ...(isEdit
            ? [{ name: 'code', label: 'Mã dịch vụ', type: 'text', readOnly: true }]
            : [{ name: 'code', label: 'Mã dịch vụ (để trống để tự sinh)', type: 'text', placeholder: 'VD: DV-007' }]),
        {
            name: 'name',
            label: 'Tên dịch vụ',
            type: 'text',
            required: true,
            minLength: 2,
            maxLength: 100,
            placeholder: 'VD: Khám tim mạch chuyên sâu'
        },
        {
            name: 'category',
            label: 'Nhóm dịch vụ',
            type: 'select',
            required: true,
            options: SERVICE_CATEGORIES
        },
        ...(!isEdit
            ? [{
                name: 'price',
                label: 'Giá dịch vụ (VND)',
                type: 'number',
                required: true,
                min: 0,
                step: 1000,
                placeholder: 'VD: 300000'
            }]
            : []),
        {
            name: 'duration',
            label: 'Thời lượng dự kiến (phút)',
            type: 'number',
            min: 5,
            max: 180
        },
        {
            name: 'description',
            label: 'Mô tả dịch vụ',
            type: 'textarea',
            rows: 3,
            maxLength: 300
        }
    ];

    openFormDrawer({
        title: isEdit ? 'Cập nhật dịch vụ' : 'Thêm dịch vụ mới',
        subtitle: isEdit ? `${svc.code} • Giá hiện tại: ${formatCurrency(svc.price)} (dùng nút "Đổi giá" để điều chỉnh giá)` : 'Dịch vụ mới sẽ áp dụng ngay trong bảng giá.',
        submitText: isEdit ? 'Lưu thay đổi' : 'Tạo dịch vụ',
        initialValues: isEdit
            ? {
                code: svc.code || '',
                name: svc.name || '',
                category: svc.category || 'Khám bệnh',
                duration: svc.duration ?? 30,
                description: svc.description || ''
            }
            : {
                code: '',
                name: '',
                category: 'Khám bệnh',
                price: 300000,
                duration: 30,
                description: ''
            },
        fields,
        onSubmit: async (values) => {
            if (isEdit) {
                await api.patch(`/services/${svc.id}`, {
                    name: values.name,
                    category: values.category,
                    duration: Number(values.duration) || 30,
                    description: values.description
                });
                Toast.success('Đã cập nhật thông tin dịch vụ.');
            } else {
                await api.post('/services', {
                    code: values.code,
                    name: values.name,
                    category: values.category,
                    price: values.price,
                    duration: Number(values.duration) || 30,
                    description: values.description
                });
                Toast.success('Đã thêm dịch vụ mới.');
            }
            await loadServices();
        }
    });
}

function openPriceChangeDrawer(svc) {
    openFormDrawer({
        title: `Đổi giá: ${svc.name}`,
        subtitle: `Giá hiện hành: ${formatCurrency(svc.price)}. Giá mới chỉ áp dụng cho lịch hẹn và hóa đơn tạo sau thời điểm lưu.`,
        submitText: 'Tiếp tục đổi giá',
        initialValues: {
            price: svc.price
        },
        fields: [
            {
                name: 'price',
                label: 'Giá mới (VND)',
                type: 'number',
                required: true,
                min: 0,
                step: 1000,
                validate: (val) => {
                    if (val === '' || val === null || Number.isNaN(Number(val)) || Number(val) < 0) {
                        return 'Giá mới phải là số hợp lệ và không âm.';
                    }
                    if (Number(val) === Number(svc.price)) {
                        return 'Giá mới phải khác giá hiện hành.';
                    }
                    return null;
                }
            }
        ],
        onSubmit: async (values) => {
            const newPrice = Number(values.price);
            const reason = await promptReason({
                title: 'Nhập lý do đổi giá',
                message: `Điều chỉnh giá "${svc.name}" từ ${formatCurrency(svc.price)} sang ${formatCurrency(newPrice)}.`,
                placeholder: 'VD: Cập nhật bảng giá quý mới...',
                confirmText: 'Tiếp tục',
                type: 'warning'
            });
            if (!reason) {
                throw new Error('Đã hủy thao tác đổi giá.');
            }

            const confirmed = await confirmDialog({
                title: 'Xác nhận thay đổi bảng giá',
                message: `Áp dụng giá mới ${formatCurrency(newPrice)} cho "${svc.name}"? Lịch hẹn và hóa đơn đã tạo trước đó vẫn giữ nguyên giá cũ.`,
                confirmText: 'Xác nhận đổi giá',
                cancelText: 'Hủy',
                type: 'warning'
            });
            if (!confirmed) {
                throw new Error('Đã hủy xác nhận đổi giá.');
            }

            await api.patch(`/services/${svc.id}/price`, {
                price: newPrice,
                reason
            });
            Toast.success(`Đã cập nhật giá "${svc.name}" thành ${formatCurrency(newPrice)}.`);
            await loadServices();
        }
    });
}

async function openPriceHistoryModal(svc) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop show';

    const modal = document.createElement('div');
    modal.className = 'modal modal-lg show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    modal.innerHTML = `
        <div class="modal-header">
            <div>
                <h3 class="modal-title">Lịch sử thay đổi giá – ${escapeHtml(svc.name)}</h3>
                <div style="font-size: 12px; color: var(--text-muted);">Giá hiện hành: <strong style="color: var(--primary);">${formatCurrency(svc.price)}</strong></div>
            </div>
            <button type="button" class="modal-close" id="priceHistCloseBtn" aria-label="Đóng">&times;</button>
        </div>
        <div class="modal-body" id="priceHistBody" style="max-height: 65vh; overflow-y: auto;">
            <div style="padding: 16px; color: var(--text-muted);">Đang tải lịch sử giá...</div>
        </div>
        <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="priceHistFooterClose">Đóng</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    const close = () => {
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
        modal.remove();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
        }
    };
    document.addEventListener('keydown', onKeyDown);
    modal.querySelector('#priceHistCloseBtn')?.addEventListener('click', close);
    modal.querySelector('#priceHistFooterClose')?.addEventListener('click', close);
    backdrop.addEventListener('click', close);

    const bodyEl = modal.querySelector('#priceHistBody');
    try {
        const res = await api.get(`/services/${svc.id}/price-history`);
        const history = res?.data || [];
        if (history.length === 0) {
            bodyEl.innerHTML = `<div class="admin-state-box"><p class="admin-state-title">Chưa có lịch sử điều chỉnh giá</p><p class="admin-state-desc">Dịch vụ đang dùng mức giá khởi tạo ban đầu.</p></div>`;
            return;
        }
        bodyEl.innerHTML = `
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Hiệu lực từ</th>
                        <th>Giá cũ</th>
                        <th>Giá mới</th>
                        <th>Người đổi</th>
                        <th>Lý do</th>
                    </tr>
                </thead>
                <tbody>
                    ${history.map(item => `
                        <tr>
                            <td>${formatDateTime(item.effectiveFrom)}</td>
                            <td>${item.oldPrice !== null && item.oldPrice !== undefined ? formatCurrency(item.oldPrice) : 'Khởi tạo'}</td>
                            <td><strong style="color: var(--primary);">${formatCurrency(item.newPrice)}</strong></td>
                            <td>${escapeHtml(item.changedBy || 'Quản trị viên')}</td>
                            <td>${escapeHtml(item.reason || '—')}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (err) {
        bodyEl.innerHTML = `<div class="admin-state-box" role="alert"><p class="admin-state-title" style="color: var(--danger);">Không thể tải lịch sử giá</p><p class="admin-state-desc">${escapeHtml(err?.message || '')}</p></div>`;
    }
}

async function handleToggleService(svc) {
    const isActive = (svc.status || 'active') === 'active';
    if (isActive) {
        const reason = await promptReason({
            title: `Ngừng dịch vụ "${svc.name}"`,
            message: 'Dịch vụ ngừng hoạt động sẽ không hiển thị cho các lượt đặt mới, nhưng vẫn giữ nguyên tên trên lịch hẹn và hóa đơn cũ.',
            placeholder: 'VD: Tạm ngưng cung cấp dịch vụ...',
            confirmText: 'Xác nhận ngừng',
            type: 'danger'
        });
        if (!reason) return;

        try {
            await api.patch(`/services/${svc.id}`, { status: 'inactive', auditReason: reason });
            Toast.success(`Đã ngừng dịch vụ "${svc.name}".`);
            await loadServices();
        } catch (err) {
            Toast.error(err?.message || 'Không thể ngừng dịch vụ.');
        }
        return;
    }

    const ok = await confirmDialog({
        title: `Kích hoạt lại "${svc.name}"`,
        message: 'Dịch vụ sẽ hoạt động trở lại trên hệ thống.',
        confirmText: 'Kích hoạt',
        cancelText: 'Hủy',
        type: 'primary'
    });
    if (!ok) return;

    try {
        await api.patch(`/services/${svc.id}`, { status: 'active', auditReason: 'Kích hoạt lại dịch vụ' });
        Toast.success(`Đã kích hoạt dịch vụ "${svc.name}".`);
        await loadServices();
    } catch (err) {
        Toast.error(err?.message || 'Không thể kích hoạt dịch vụ.');
    }
}

initServicesPage();
