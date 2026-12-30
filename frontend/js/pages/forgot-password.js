/**
 * MediSmart - Forgot Password Page Controller (ES Module)
 * Xử lý yêu cầu gửi mã OTP khôi phục mật khẩu qua email (POST /api/auth/forgot-password)
 */

import { forgotPassword } from '../auth.js';
import { Toast } from '../components/toast.js';
import { refreshIcons } from '../app.js';

/**
 * Khởi tạo trang Quên mật khẩu: kiểm tra email hợp lệ, gọi API gửi OTP và chuyển hướng sang trang xác minh
 */
export function initForgotPassword() {
    const forgotForm = document.getElementById('forgotForm');
    const accountInput = document.getElementById('account');
    const accountError = document.getElementById('accountError');
    const forgotBtn = document.getElementById('forgotBtn');
    const forgotFormContainer = document.getElementById('forgotFormContainer');
    const forgotResultContainer = document.getElementById('forgotResultContainer');
    const verifyOtpLink = document.getElementById('verifyOtpLink');

    if (!forgotForm) return;

    /**
     * Xóa trạng thái lỗi hiển thị dưới ô nhập liệu
     */
    function clearFieldError(input, errorEl) {
        if (input) input.classList.remove('error');
        if (errorEl) errorEl.innerHTML = '';
    }

    /**
     * Hiển thị thông báo lỗi inline kèm icon cảnh báo dưới ô nhập liệu
     */
    function showFieldError(input, errorEl, message) {
        if (input) input.classList.add('error');
        if (errorEl) {
            errorEl.innerHTML = '<i data-lucide="alert-circle"></i>';
            const span = document.createElement('span');
            span.textContent = String(message || '');
            errorEl.appendChild(span);
            refreshIcons();
        }
    }

    if (accountInput) {
        accountInput.addEventListener('input', () => clearFieldError(accountInput, accountError));
    }

    // Xử lý submit form yêu cầu gửi mã OTP qua email
    forgotForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFieldError(accountInput, accountError);

        const email = accountInput.value.trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!email) {
            showFieldError(accountInput, accountError, 'Vui lòng nhập địa chỉ email của bạn.');
            return;
        }
        if (!emailRegex.test(email)) {
            showFieldError(accountInput, accountError, 'Địa chỉ email không đúng định dạng.');
            return;
        }

        const btnText = forgotBtn.querySelector('.btn-text') || forgotBtn;
        const origText = btnText.innerHTML;
        forgotBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang gửi mã OTP...
        `;

        try {
            await forgotPassword(email);

            if (Toast) {
                Toast.success('Đã gửi mã OTP 6 chữ số đến email của bạn!', 'Thành công');
            }

            const targetVerifyUrl = `verify-account.html?email=${encodeURIComponent(email)}`;
            if (verifyOtpLink) {
                verifyOtpLink.href = targetVerifyUrl;
            }

            if (forgotFormContainer && forgotResultContainer) {
                forgotFormContainer.style.display = 'none';
                forgotResultContainer.style.display = 'block';
                refreshIcons();
            }

            // Chuyển tự động sau 1.2s để thuận tiện thao tác
            setTimeout(() => {
                window.location.href = targetVerifyUrl;
            }, 1200);
        } catch (err) {
            forgotBtn.disabled = false;
            btnText.innerHTML = origText;

            const errMsg = err.message || 'Không thể gửi mã OTP lúc này. Vui lòng thử lại sau.';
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
