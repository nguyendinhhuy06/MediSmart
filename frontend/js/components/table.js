/**
 * MediSmart - DataTable Component
 * Bảng dữ liệu với tìm kiếm, sắp xếp, phân trang
 */

window.MediSmart = window.MediSmart || {};
MediSmart.Components = MediSmart.Components || {};

MediSmart.Components.DataTable = (function () {
    'use strict';

    /**
     * Tạo DataTable mới
     * @param {string} containerId - ID của element chứa bảng
     * @param {Object} config - Cấu hình bảng
     * @param {Array} config.data - Mảng dữ liệu
     * @param {Array} config.columns - Định nghĩa cột [{key, label, sortable, render, width}]
     * @param {number} [config.pageSize=10] - Số dòng mỗi trang
     * @param {boolean} [config.searchable=true] - Cho phép tìm kiếm
     * @param {Function} [config.onRowClick] - Callback khi click dòng
     * @param {Array} [config.actions] - Nút hành động cho mỗi dòng
     * @returns {Object} Instance DataTable
     */
    function init(containerId, config) {
        const container = document.getElementById(containerId);
        if (!container) {
            console.error(`[DataTable] Không tìm thấy container #${containerId}`);
            return null;
        }

        // ── State ───────────────────────────────────────────
        const state = {
            originalData: config.data || [],
            filteredData: config.data || [],
            columns:      config.columns || [],
            pageSize:     config.pageSize || 10,
            currentPage:  1,
            searchTerm:   '',
            sortColumn:   null,
            sortDirection: 'asc',
            searchable:   config.searchable !== false,
            onRowClick:   config.onRowClick || null,
            actions:      config.actions || null
        };

        // ── Render ──────────────────────────────────────────
        /**
         * Render lại toàn bộ HTML của bảng: thanh tìm kiếm, bảng dữ liệu,
         * nút thao tác theo dòng, phân trang và gắn lại các trình lắng nghe sự kiện.
         */
        function render() {
            const start = (state.currentPage - 1) * state.pageSize;
            const end   = start + state.pageSize;
            const pageData  = state.filteredData.slice(start, end);
            const totalPages = Math.ceil(state.filteredData.length / state.pageSize) || 1;

            let html = '';

            // Toolbar (tìm kiếm)
            if (state.searchable) {
                html += `
                    <div class="table-toolbar">
                        <div class="table-search">
                            <i data-lucide="search" class="search-icon"></i>
                            <input type="text" class="table-search-input" 
                                   placeholder="Tìm kiếm..." 
                                   value="${MediSmart.Helpers ? MediSmart.Helpers.escapeHtml(state.searchTerm) : state.searchTerm}">
                        </div>
                        <div class="table-info">
                            ${getInfoText()}
                        </div>
                    </div>
                `;
            }

            // Bảng dữ liệu
            if (state.filteredData.length === 0) {
                // Empty state
                html += `
                    <div class="table-empty">
                        <i data-lucide="inbox" class="empty-icon"></i>
                        <p>${state.searchTerm ? 'Không tìm thấy kết quả' : 'Chưa có dữ liệu'}</p>
                    </div>
                `;
            } else {
                html += '<div class="table-responsive"><table class="data-table"><thead><tr>';

                // Header
                state.columns.forEach(col => {
                    const widthStyle = col.width ? ` style="width: ${col.width}"` : '';
                    const sortClass  = col.sortable ? ' sortable' : '';
                    const activeSort = state.sortColumn === col.key
                        ? ` sorted-${state.sortDirection}` : '';

                    html += `<th class="${sortClass}${activeSort}"${widthStyle} data-key="${col.key}">
                        <span>${col.label}</span>
                        ${col.sortable ? '<i data-lucide="chevrons-up-down" class="sort-icon"></i>' : ''}
                    </th>`;
                });

                // Cột hành động
                if (state.actions) {
                    html += '<th style="width: 120px">Thao tác</th>';
                }

                html += '</tr></thead><tbody>';

                // Data rows
                pageData.forEach((row, index) => {
                    const clickable = state.onRowClick ? ' class="clickable"' : '';
                    html += `<tr${clickable} data-index="${start + index}">`;

                    state.columns.forEach(col => {
                        const value = row[col.key];
                        const rendered = col.render
                            ? col.render(value, row)
                            : (value != null ? value : '');
                        html += `<td>${rendered}</td>`;
                    });

                    // Action buttons
                    if (state.actions) {
                        html += '<td class="table-actions">';
                        state.actions.forEach(action => {
                            html += `<button class="btn-icon btn-${action.type || 'secondary'}" 
                                             data-action="${action.name}" 
                                             data-id="${row.id}" 
                                             title="${action.label}">
                                <i data-lucide="${action.icon}"></i>
                            </button>`;
                        });
                        html += '</td>';
                    }

                    html += '</tr>';
                });

                html += '</tbody></table></div>';

                // Phân trang
                if (totalPages > 1) {
                    html += renderPagination(totalPages);
                }
            }

            container.innerHTML = html;

            // Khởi tạo Lucide icons
            if (typeof lucide !== 'undefined' && lucide.createIcons) {
                lucide.createIcons();
            }

            // Gán sự kiện
            bindEvents();
        }

        // ── Info text ───────────────────────────────────────
        /**
         * Tạo chuỗi mô tả số lượng bản ghi đang hiển thị trên trang hiện tại.
         * @returns {string} Chuỗi thông tin phân trang.
         */
        function getInfoText() {
            const total = state.filteredData.length;
            if (total === 0) return '';
            const start = (state.currentPage - 1) * state.pageSize + 1;
            const end   = Math.min(state.currentPage * state.pageSize, total);
            return `Hiển thị ${start}-${end} của ${total} kết quả`;
        }

        // ── Pagination HTML ─────────────────────────────────
        /**
         * Tạo HTML thanh phân trang với tối đa 5 nút số trang hiển thị xung quanh trang hiện tại.
         * @param {number} totalPages - Tổng số trang.
         * @returns {string} Chuỗi HTML thanh phân trang.
         */
        function renderPagination(totalPages) {
            let html = '<div class="table-pagination">';
            html += `<button class="btn-page btn-prev" ${state.currentPage === 1 ? 'disabled' : ''}>
                <i data-lucide="chevron-left"></i>
            </button>`;

            // Hiển thị tối đa 5 nút trang
            const maxVisible = 5;
            let startPage = Math.max(1, state.currentPage - Math.floor(maxVisible / 2));
            let endPage   = Math.min(totalPages, startPage + maxVisible - 1);
            if (endPage - startPage < maxVisible - 1) {
                startPage = Math.max(1, endPage - maxVisible + 1);
            }

            if (startPage > 1) {
                html += '<button class="btn-page" data-page="1">1</button>';
                if (startPage > 2) html += '<span class="page-dots">...</span>';
            }

            for (let i = startPage; i <= endPage; i++) {
                const active = i === state.currentPage ? ' active' : '';
                html += `<button class="btn-page${active}" data-page="${i}">${i}</button>`;
            }

            if (endPage < totalPages) {
                if (endPage < totalPages - 1) html += '<span class="page-dots">...</span>';
                html += `<button class="btn-page" data-page="${totalPages}">${totalPages}</button>`;
            }

            html += `<button class="btn-page btn-next" ${state.currentPage === totalPages ? 'disabled' : ''}>
                <i data-lucide="chevron-right"></i>
            </button></div>`;

            return html;
        }

        // ── Bind Events ─────────────────────────────────────
        /**
         * Gắn các sự kiện tìm kiếm, sắp xếp cột, click dòng, nút thao tác và chuyển trang.
         */
        function bindEvents() {
            // Tìm kiếm
            const searchInput = container.querySelector('.table-search-input');
            if (searchInput) {
                const debouncedSearch = MediSmart.Helpers
                    ? MediSmart.Helpers.debounce(term => search(term), 300)
                    : (term) => search(term);

                searchInput.addEventListener('input', e => debouncedSearch(e.target.value));
            }

            // Sắp xếp
            container.querySelectorAll('th.sortable').forEach(th => {
                th.addEventListener('click', () => {
                    const key = th.dataset.key;
                    const direction = state.sortColumn === key && state.sortDirection === 'asc'
                        ? 'desc' : 'asc';
                    sort(key, direction);
                });
            });

            // Click dòng
            if (state.onRowClick) {
                container.querySelectorAll('tr.clickable').forEach(tr => {
                    tr.addEventListener('click', e => {
                        if (e.target.closest('.table-actions')) return;
                        const idx = parseInt(tr.dataset.index);
                        const row = state.filteredData[idx];
                        if (row) state.onRowClick(row);
                    });
                });
            }

            // Action buttons
            container.querySelectorAll('[data-action]').forEach(btn => {
                btn.addEventListener('click', e => {
                    e.stopPropagation();
                    const actionName = btn.dataset.action;
                    const rowId      = parseInt(btn.dataset.id) || btn.dataset.id;
                    const action     = state.actions.find(a => a.name === actionName);
                    if (action && action.handler) {
                        const row = state.originalData.find(r => r.id === rowId);
                        action.handler(row);
                    }
                });
            });

            // Phân trang
            container.querySelectorAll('.btn-page[data-page]').forEach(btn => {
                btn.addEventListener('click', () => goToPage(parseInt(btn.dataset.page)));
            });
            const prevBtn = container.querySelector('.btn-prev');
            if (prevBtn) prevBtn.addEventListener('click', () => goToPage(state.currentPage - 1));
            const nextBtn = container.querySelector('.btn-next');
            if (nextBtn) nextBtn.addEventListener('click', () => goToPage(state.currentPage + 1));
        }

        // ── Search ──────────────────────────────────────────
        /**
         * Lọc dữ liệu bảng theo từ khóa tìm kiếm trên các cột đã khai báo và reset về trang 1.
         * @param {string} term - Từ khóa tìm kiếm.
         */
        function search(term) {
            state.searchTerm  = term;
            state.currentPage = 1;

            if (!term) {
                state.filteredData = [...state.originalData];
            } else {
                const lowerTerm = term.toLowerCase();
                state.filteredData = state.originalData.filter(row => {
                    return state.columns.some(col => {
                        const val = row[col.key];
                        return val != null && String(val).toLowerCase().includes(lowerTerm);
                    });
                });
            }

            // Giữ lại sắp xếp nếu có
            if (state.sortColumn) {
                sort(state.sortColumn, state.sortDirection);
            } else {
                render();
            }
        }

        // ── Sort ────────────────────────────────────────────
        /**
         * Sắp xếp tập dữ liệu đã lọc theo cột và chiều (`asc` / `desc`) rồi render lại bảng.
         * @param {string} columnKey - Tên thuộc tính cột cần sắp xếp.
         * @param {'asc'|'desc'} direction - Chiều sắp xếp.
         */
        function sort(columnKey, direction) {
            state.sortColumn    = columnKey;
            state.sortDirection = direction;

            state.filteredData.sort((a, b) => {
                let valA = a[columnKey];
                let valB = b[columnKey];

                // So sánh null
                if (valA == null) return 1;
                if (valB == null) return -1;

                // So sánh số
                if (typeof valA === 'number' && typeof valB === 'number') {
                    return direction === 'asc' ? valA - valB : valB - valA;
                }

                // So sánh chuỗi
                valA = String(valA).toLowerCase();
                valB = String(valB).toLowerCase();
                const cmp = valA.localeCompare(valB, 'vi');
                return direction === 'asc' ? cmp : -cmp;
            });

            render();
        }

        // ── Go to page ──────────────────────────────────────
        /**
         * Chuyển tới trang chỉ định nếu nằm trong phạm vi hợp lệ và render lại bảng.
         * @param {number} page - Số trang đích (1-indexed).
         */
        function goToPage(page) {
            const totalPages = Math.ceil(state.filteredData.length / state.pageSize) || 1;
            if (page < 1 || page > totalPages) return;
            state.currentPage = page;
            render();
        }

        // ── Refresh ─────────────────────────────────────────
        /**
         * Cập nhật dữ liệu mới cho bảng và đặt lại bộ lọc, tìm kiếm, sắp xếp về trạng thái ban đầu.
         * @param {Array<Object>} [newData] - Mảng dữ liệu mới (nếu bỏ qua sẽ dùng lại `originalData`).
         */
        function refresh(newData) {
            state.originalData = newData || state.originalData;
            state.filteredData = [...state.originalData];
            state.searchTerm   = '';
            state.currentPage  = 1;
            state.sortColumn   = null;
            state.sortDirection = 'asc';
            render();
        }

        // Render lần đầu
        render();

        // Trả về instance
        return {
            render,
            search,
            sort,
            goToPage,
            refresh
        };
    }

    // ── Public API ─────────────────────────────────────────────
    return { init };
})();
