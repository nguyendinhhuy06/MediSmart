/**
 * MediSmart - DataTable Component (ES Module)
 * Bảng dữ liệu quản trị dùng chung:
 * - Cột cấu hình được, sắp xếp, phân trang, tìm kiếm, bộ lọc, chọn trạng thái
 * - Trạng thái loading (skeleton), empty, error + nút thử lại
 * - Responsive: tự chuyển thành danh sách card trên màn hình <= 768px
 */

import { debounce, escapeHtml } from '../utils/helpers.js';

export class DataTable {
    /**
     * @param {Object} config
     * @param {HTMLElement|string} config.container
     * @param {Array<Object>} config.columns - { key, label, sortable, render, mobileLabel, hideOnMobile, align, width }
     * @param {Array<Object>} [config.data]
     * @param {number} [config.pageSize]
     * @param {boolean} [config.searchable]
     * @param {string} [config.searchPlaceholder]
     * @param {Array<Object>} [config.filters] - { key, label, options: [{ value, label }] }
     * @param {Array<Object>} [config.statusOptions] - [{ value, label }]
     * @param {string} [config.statusKey]
     * @param {string} [config.emptyTitle]
     * @param {string} [config.emptyDescription]
     * @param {Function} [config.onRetry]
     * @param {Function} [config.onRowAction]
     */
    constructor(config = {}) {
        this.container = typeof config.container === 'string'
            ? document.querySelector(config.container)
            : config.container;
        this.columns = Array.isArray(config.columns) ? config.columns : [];
        this.rawData = Array.isArray(config.data) ? config.data : [];
        this.pageSize = Number(config.pageSize || 10);
        this.searchable = config.searchable !== false;
        this.searchPlaceholder = config.searchPlaceholder || 'Tìm kiếm...';
        this.filters = Array.isArray(config.filters) ? config.filters : [];
        this.statusOptions = Array.isArray(config.statusOptions) ? config.statusOptions : null;
        this.statusKey = config.statusKey || 'status';
        this.emptyTitle = config.emptyTitle || 'Chưa có dữ liệu';
        this.emptyDescription = config.emptyDescription || 'Không tìm thấy bản ghi phù hợp.';
        this.onRetry = config.onRetry || null;

        this.state = {
            loading: false,
            error: null,
            search: '',
            status: 'all',
            filterValues: {},
            sortKey: config.defaultSortKey || '',
            sortDir: config.defaultSortDir || 'asc',
            page: 1
        };

        this.filters.forEach((f) => {
            this.state.filterValues[f.key] = 'all';
        });

        this._debouncedSearch = debounce((val) => {
            this.state.search = val;
            this.state.page = 1;
            this.renderBody();
        }, 200);

        if (this.container) {
            this.render();
        }
    }

    setLoading(loading) {
        this.state.loading = Boolean(loading);
        if (loading) this.state.error = null;
        this.renderBody();
    }

    setError(message) {
        this.state.loading = false;
        this.state.error = message || 'Không thể tải dữ liệu.';
        this.renderBody();
    }

    setData(rows = []) {
        this.rawData = Array.isArray(rows) ? rows : [];
        this.state.loading = false;
        this.state.error = null;
        this.state.page = 1;
        this.renderBody();
    }

    _getFilteredSortedRows() {
        let rows = [...this.rawData];

        if (this.state.search) {
            const q = this.state.search.trim().toLowerCase();
            rows = rows.filter((row) =>
                this.columns.some((col) => {
                    const raw = row[col.key];
                    return raw !== undefined && raw !== null && String(raw).toLowerCase().includes(q);
                })
            );
        }

        if (this.statusOptions && this.state.status !== 'all') {
            rows = rows.filter((row) => String(row[this.statusKey] || '').toLowerCase() === String(this.state.status).toLowerCase());
        }

        for (const f of this.filters) {
            const selected = this.state.filterValues[f.key];
            if (selected && selected !== 'all') {
                rows = rows.filter((row) => String(row[f.key] ?? '') === String(selected));
            }
        }

        if (this.state.sortKey) {
            const key = this.state.sortKey;
            const dir = this.state.sortDir === 'desc' ? -1 : 1;
            rows.sort((a, b) => {
                const va = a[key] ?? '';
                const vb = b[key] ?? '';
                if (typeof va === 'number' && typeof vb === 'number') {
                    return (va - vb) * dir;
                }
                return String(va).localeCompare(String(vb), 'vi', { numeric: true }) * dir;
            });
        }

        return rows;
    }

    render() {
        if (!this.container) return;

        const hasToolbar = this.searchable || this.statusOptions || this.filters.length > 0;
        const toolbarHtml = hasToolbar ? `
            <div class="admin-table-toolbar">
                ${this.searchable ? `
                    <div class="admin-table-search">
                        <input type="search" class="form-input" data-dt-search placeholder="${escapeHtml(this.searchPlaceholder)}" value="${escapeHtml(this.state.search)}" aria-label="${escapeHtml(this.searchPlaceholder)}">
                    </div>
                ` : ''}
                <div class="admin-table-filters">
                    ${this.statusOptions ? `
                        <select class="form-select" data-dt-status aria-label="Lọc theo trạng thái">
                            <option value="all">Tất cả trạng thái</option>
                            ${this.statusOptions.map((opt) => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`).join('')}
                        </select>
                    ` : ''}
                    ${this.filters.map((f) => `
                        <select class="form-select" data-dt-filter="${escapeHtml(f.key)}" aria-label="${escapeHtml(f.label)}">
                            <option value="all">${escapeHtml(f.label)}: Tất cả</option>
                            ${(f.options || []).map((opt) => `<option value="${escapeHtml(String(opt.value))}">${escapeHtml(String(opt.label))}</option>`).join('')}
                        </select>
                    `).join('')}
                </div>
            </div>
        ` : '';

        this.container.innerHTML = `
            <div class="admin-datatable">
                ${toolbarHtml}
                <div class="admin-datatable-body" data-dt-body></div>
            </div>
        `;

        this.container.querySelector('[data-dt-search]')?.addEventListener('input', (e) => {
            this._debouncedSearch(e.target.value || '');
        });

        this.container.querySelector('[data-dt-status]')?.addEventListener('change', (e) => {
            this.state.status = e.target.value;
            this.state.page = 1;
            this.renderBody();
        });

        this.container.querySelectorAll('[data-dt-filter]').forEach((sel) => {
            sel.addEventListener('change', (e) => {
                const key = sel.dataset.dtFilter;
                this.state.filterValues[key] = e.target.value;
                this.state.page = 1;
                this.renderBody();
            });
        });

        this.renderBody();
    }

    renderBody() {
        const bodyEl = this.container?.querySelector('[data-dt-body]');
        if (!bodyEl) return;

        if (this.state.loading) {
            bodyEl.innerHTML = `
                <div class="admin-table-skeleton" aria-busy="true" aria-label="Đang tải dữ liệu">
                    ${Array.from({ length: 5 }).map(() => `<div class="skeleton-row"></div>`).join('')}
                </div>
            `;
            return;
        }

        if (this.state.error) {
            bodyEl.innerHTML = `
                <div class="admin-state-box" role="alert">
                    <p class="admin-state-title" style="color: var(--danger);">Không thể tải dữ liệu</p>
                    <p class="admin-state-desc">${escapeHtml(this.state.error)}</p>
                    ${this.onRetry ? `<button type="button" class="btn btn-primary btn-sm" data-dt-retry>Thử lại</button>` : ''}
                </div>
            `;
            bodyEl.querySelector('[data-dt-retry]')?.addEventListener('click', () => {
                if (typeof this.onRetry === 'function') this.onRetry();
            });
            return;
        }

        const filtered = this._getFilteredSortedRows();
        if (filtered.length === 0) {
            bodyEl.innerHTML = `
                <div class="admin-state-box">
                    <p class="admin-state-title">${escapeHtml(this.emptyTitle)}</p>
                    <p class="admin-state-desc">${escapeHtml(this.emptyDescription)}</p>
                </div>
            `;
            return;
        }

        const totalPages = Math.max(1, Math.ceil(filtered.length / this.pageSize));
        if (this.state.page > totalPages) this.state.page = totalPages;
        const start = (this.state.page - 1) * this.pageSize;
        const pageRows = filtered.slice(start, start + this.pageSize);

        const headersHtml = this.columns.map((col) => {
            const alignStyle = col.align ? `text-align: ${col.align};` : '';
            const widthStyle = col.width ? `width: ${col.width};` : '';
            if (!col.sortable) {
                return `<th scope="col" style="${alignStyle}${widthStyle}">${escapeHtml(col.label)}</th>`;
            }
            const isSorted = this.state.sortKey === col.key;
            const ariaSort = isSorted ? (this.state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
            const arrow = isSorted ? (this.state.sortDir === 'asc' ? '↑' : '↓') : '↕';
            return `
                <th scope="col" aria-sort="${ariaSort}" style="${alignStyle}${widthStyle}">
                    <button type="button" class="admin-sort-btn" data-dt-sort="${escapeHtml(col.key)}">
                        <span>${escapeHtml(col.label)}</span>
                        <span class="admin-sort-indicator" aria-hidden="true">${arrow}</span>
                    </button>
                </th>
            `;
        }).join('');

        const desktopRowsHtml = pageRows.map((row) => `
            <tr>
                ${this.columns.map((col) => {
                    const alignStyle = col.align ? `text-align: ${col.align};` : '';
                    const cellContent = typeof col.render === 'function'
                        ? col.render(row[col.key], row)
                        : escapeHtml(row[col.key] ?? '—');
                    return `<td style="${alignStyle}">${cellContent}</td>`;
                }).join('')}
            </tr>
        `).join('');

        const mobileCardsHtml = pageRows.map((row) => `
            <article class="admin-mobile-card">
                ${this.columns.filter((c) => !c.hideOnMobile).map((col) => {
                    const cellContent = typeof col.render === 'function'
                        ? col.render(row[col.key], row)
                        : escapeHtml(row[col.key] ?? '—');
                    return `
                        <div class="admin-mobile-card__row">
                            <span class="admin-mobile-card__label">${escapeHtml(col.mobileLabel || col.label)}</span>
                            <div class="admin-mobile-card__value">${cellContent}</div>
                        </div>
                    `;
                }).join('')}
            </article>
        `).join('');

        bodyEl.innerHTML = `
            <div class="admin-table-desktop">
                <table class="data-table">
                    <thead><tr>${headersHtml}</tr></thead>
                    <tbody>${desktopRowsHtml}</tbody>
                </table>
            </div>
            <div class="admin-table-mobile">
                ${mobileCardsHtml}
            </div>
            <div class="admin-table-pagination">
                <span class="admin-pagination-info">Hiển thị ${start + 1}–${Math.min(start + pageRows.length, filtered.length)} / ${filtered.length}</span>
                <div class="admin-pagination-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-dt-prev ${this.state.page <= 1 ? 'disabled' : ''}>Trước</button>
                    <span class="admin-pagination-page">Trang ${this.state.page}/${totalPages}</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-dt-next ${this.state.page >= totalPages ? 'disabled' : ''}>Sau</button>
                </div>
            </div>
        `;

        bodyEl.querySelectorAll('[data-dt-sort]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.dtSort;
                if (this.state.sortKey === key) {
                    this.state.sortDir = this.state.sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    this.state.sortKey = key;
                    this.state.sortDir = 'asc';
                }
                this.renderBody();
            });
        });

        bodyEl.querySelector('[data-dt-prev]')?.addEventListener('click', () => {
            if (this.state.page > 1) {
                this.state.page -= 1;
                this.renderBody();
            }
        });

        bodyEl.querySelector('[data-dt-next]')?.addEventListener('click', () => {
            if (this.state.page < totalPages) {
                this.state.page += 1;
                this.renderBody();
            }
        });
    }
}

export default DataTable;
