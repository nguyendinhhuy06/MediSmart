/**
 * MediSmart - Router (ES Module)
 * Quản lý điều hướng, lấy tên trang và query params
 */

/**
 * Chuyển hướng trình duyệt tới đường dẫn URL chỉ định
 * @param {string} url - Đường dẫn đích (tương đối hoặc tuyệt đối)
 */
export function navigateTo(url) {
    window.location.href = url;
}

/**
 * Trích xuất tên trang hiện tại từ URL (bỏ phần mở rộng .html)
 * @returns {string} Tên trang (ví dụ: 'dashboard', 'index')
 */
export function getPageName() {
    const path = window.location.pathname;
    const filename = path.split('/').pop() || 'index.html';
    return filename.replace('.html', '') || 'index';
}

/**
 * Đánh dấu trạng thái active cho mục điều hướng (.nav-item) khớp với trang hiện tại
 */
export function setActiveNavItem() {
    const pageName = getPageName();

    // Xóa trạng thái active cũ trước khi gắn lại cho trang hiện tại
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });

    const activeItem = document.querySelector(`.nav-item[data-page="${pageName}"]`)
        || document.querySelector(`.nav-item[href="${pageName}.html"]`)
        || document.querySelector(`.nav-item[href*="${pageName}.html"]`);

    if (activeItem) {
        activeItem.classList.add('active');
    }
}

/**
 * Lấy giá trị một query parameter trên URL hiện tại
 * @param {string} name - Tên tham số query
 * @returns {string|null} Giá trị tham số hoặc null nếu không tồn tại
 */
export function getQueryParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name);
}

/**
 * Cập nhật hoặc xóa một query parameter trên URL hiện tại mà không reload trang (history.replaceState)
 * @param {string} name - Tên tham số query
 * @param {string|number|null|undefined} value - Giá trị mới (truyền rỗng/null/undefined để xóa tham số)
 */
export function updateQueryParam(name, value) {
    const url = new URL(window.location);
    if (value === null || value === undefined || value === '') {
        url.searchParams.delete(name);
    } else {
        url.searchParams.set(name, value);
    }
    window.history.replaceState({}, '', url);
}

/** Đối tượng Router tổng hợp các hàm điều hướng và thao tác URL */
export const Router = {
    navigateTo,
    getPageName,
    setActiveNavItem,
    getQueryParam,
    updateQueryParam
};

// Gắn vào window.MediSmart để các script không dùng ESM có thể truy cập
if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Router = Router;
}

export default Router;
