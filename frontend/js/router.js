/**
 * MediSmart - Router (ES Module)
 * Quản lý điều hướng, lấy tên trang và query params
 */

export function navigateTo(url) {
    window.location.href = url;
}

export function getPageName() {
    const path = window.location.pathname;
    const filename = path.split('/').pop() || 'index.html';
    return filename.replace('.html', '') || 'index';
}

export function setActiveNavItem() {
    const pageName = getPageName();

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

export function getQueryParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name);
}

export function updateQueryParam(name, value) {
    const url = new URL(window.location);
    if (value === null || value === undefined || value === '') {
        url.searchParams.delete(name);
    } else {
        url.searchParams.set(name, value);
    }
    window.history.replaceState({}, '', url);
}

export const Router = {
    navigateTo,
    getPageName,
    setActiveNavItem,
    getQueryParam,
    updateQueryParam
};

if (typeof window !== 'undefined') {
    window.MediSmart = window.MediSmart || {};
    window.MediSmart.Router = Router;
}

export default Router;
