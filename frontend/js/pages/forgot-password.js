/**
 * MediSmart - Forgot Password Page Controller (ES Module)
 * Xử lý yêu cầu khôi phục mật khẩu, bảo mật chống rà quét tài khoản (User Enumeration Protection)
 */

import { forgotPassword } from '../auth.js';
import { Toast } from '../components/toast.js';

export function initForgotPassword() {
    const forgotForm = document.getElementById('forgotForm');
    const accountInput = document.getElementById('account');
    const accountError = document.getElementById('accountError');
    const forgotBtn = document.getElementById('forgotBtn');
    const forgotFormContainer = document.getElementById('forgotFormContainer');
    const forgotResultContainer = document.getElementById('forgotResultContainer');
    const demoResetLink = document.getElementById('demoResetLink');

    if (!forgotForm) return;

    function clearFieldError(input, errorEl) {
        if (input) input.classList.remove('error');
        if (errorEl) errorEl.innerHTML = '';
    }

    function showFieldError(input, errorEl, message) {
        if (input) input.classList.add('error');
        if (errorEl) {
            errorEl.innerHTML = `<i data-lucide="alert-circle"></i><span>${message}</span>`;
            if (window.lucide) window.lucide.createIcons();
        }
    }

    if (accountInput) {
        accountInput.addEventListener('input', () => clearFieldError(accountInput, accountError));
    }

    forgotForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFieldError(accountInput, accountError);

        const account = accountInput.value.trim();
        let isValid = true;

        if (!account) {
            showFieldError(accountInput, accountError, 'Vui lòng nhập Email hoặc Số điện thoại của bạn.');
            isValid = false;
        } else if (account.includes('@')) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(account)) {
                showFieldError(accountInput, accountError, 'Địa chỉ email không đúng định dạng.');
                isValid = false;
            }
        } else {
            const cleanPhone = account.replace(/\s+/g, '');
            const phoneRegex = /^(03|05|07|08|09)\d{8}$/;
            if (!phoneRegex.test(cleanPhone)) {
                showFieldError(accountInput, accountError, 'Số điện thoại phải gồm 10 chữ số (đầu số 03, 05, 07, 08, 09).');
                isValid = false;
            }
        }

        if (!isValid) return;

        const btnText = forgotBtn.querySelector('.btn-text') || forgotBtn;
        const origText = btnText.innerHTML;
        forgotBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang xử lý yêu cầu...
        `;

        try {
            const response = await forgotPassword(account);

            if (Toast) {
                Toast.success('Yêu cầu khôi phục đã được tiếp nhận.', 'Thông báo');
            }

            // Chuyển sang màn hình kết quả an toàn
            if (forgotFormContainer && forgotResultContainer) {
                forgotFormContainer.style.display = 'none';
                forgotResultContainer.style.display = 'block';

                const demoToken = (response.data && response.data.demoToken) || 'demo_token_' + Date.now();
                if (demoResetLink) {
                    demoResetLink.href = `reset-password.html?token=${encodeURIComponent(demoToken)}&account=${encodeURIComponent(account)}`;
                }

                if (window.lucide) window.lucide.createIcons();
            }

        } catch (err) {
            forgotBtn.disabled = false;
            btnText.innerHTML = origText;

            const errMsg = err.message || 'Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau.';
            showFieldError(accountInput, accountError, errMsg);
            if (Toast) Toast.error(errMsg, 'Lỗi');
        }
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initForgotPassword();
});
