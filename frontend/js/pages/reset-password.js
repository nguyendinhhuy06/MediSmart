/**
 * MediSmart - Reset Password Page Controller (ES Module)
 * Xử lý đặt lại mật khẩu mới bằng Email + OTP (POST /api/auth/reset-password)
 */

import { resetPassword } from '../auth.js';
import { Toast } from '../components/toast.js';
import { refreshIcons } from '../app.js';

const RESET_CTX_KEY = 'medismart_reset_ctx';

/**
 * Khởi tạo trang Đặt lại mật khẩu: đọc email + OTP đã xác minh từ sessionStorage/URL,
 * đánh giá độ mạnh mật khẩu mới và gửi POST /api/auth/reset-password.
 */
export function initResetPassword() {
    const resetFormContainer = document.getElementById('resetFormContainer');
    const invalidTokenContainer = document.getElementById('invalidTokenContainer');
    const resetSuccessContainer = document.getElementById('resetSuccessContainer');

    const resetForm = document.getElementById('resetForm');
    const newPasswordInput = document.getElementById('newPassword');
    const confirmNewPasswordInput = document.getElementById('confirmNewPassword');
    const newPasswordError = document.getElementById('newPasswordError');
    const confirmNewPasswordError = document.getElementById('confirmNewPasswordError');
    const resetBtn = document.getElementById('resetBtn');

    const toggleNewPassword = document.getElementById('toggleNewPassword');
    const toggleConfirmNewPassword = document.getElementById('toggleConfirmNewPassword');

    const resetStep1 = document.getElementById('resetStep1');
    const resetStep2 = document.getElementById('resetStep2');
    const resetStep3 = document.getElementById('resetStep3');
    const resetStep4 = document.getElementById('resetStep4');
    const resetStrengthValue = document.getElementById('resetStrengthValue');

    const reqResetLength = document.getElementById('reqResetLength');
    const reqResetUpper = document.getElementById('reqResetUpper');
    const reqResetLower = document.getElementById('reqResetLower');
    const reqResetNumber = document.getElementById('reqResetNumber');

    // 1. Đọc thông tin email + otp đã xác minh từ sessionStorage (hoặc fallback từ URL params)
    const params = new URLSearchParams(window.location.search);
    let email = (params.get('email') || '').trim().toLowerCase();
    let otp = (params.get('otp') || '').trim();

    if (typeof sessionStorage !== 'undefined') {
        try {
            const saved = JSON.parse(sessionStorage.getItem(RESET_CTX_KEY) || 'null');
            if (saved && saved.email && saved.otp) {
                if (!email || saved.email === email) {
                    email = saved.email;
                    otp = saved.otp;
                }
            }
        } catch (e) {
            console.warn('[ResetPassword] Lỗi đọc sessionStorage:', e);
        }
    }

    // Nếu thiếu email hoặc OTP không đủ 6 chữ số thì hiển thị màn hình liên kết không hợp lệ
    if (!email || !/^\d{6}$/.test(otp)) {
        if (resetFormContainer) resetFormContainer.style.display = 'none';
        if (invalidTokenContainer) invalidTokenContainer.style.display = 'block';
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    /** Gắn sự kiện bật/tắt ẩn hiện mật khẩu cho ô nhập mật khẩu mới và xác nhận. */
    function setupToggle(btn, input) {
        if (!btn || !input) return;
        btn.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            btn.innerHTML = `<i data-lucide="${isPassword ? 'eye-off' : 'eye'}" aria-hidden="true"></i>`;
            refreshIcons(btn);
        });
    }

    setupToggle(toggleNewPassword, newPasswordInput);
    setupToggle(toggleConfirmNewPassword, confirmNewPasswordInput);

    /** Xóa thông báo và trạng thái lỗi của ô nhập liệu. */
    function clearFieldError(input, errorEl) {
        if (input) input.classList.remove('error');
        if (errorEl) errorEl.innerHTML = '';
    }

    /** Hiển thị thông báo lỗi cho ô nhập liệu. */
    function showFieldError(input, errorEl, message) {
        if (input) input.classList.add('error');
        if (errorEl) {
            errorEl.innerHTML = '<i data-lucide="alert-circle"></i>';
            const span = document.createElement('span');
            span.textContent = String(message || '');
            errorEl.appendChild(span);
            if (window.lucide) window.lucide.createIcons();
        }
    }

    /** Cập nhật icon trạng thái đạt/chưa đạt cho từng yêu cầu mật khẩu. */
    function updateReqItem(element, isMet) {
        if (!element) return;
        const icon = element.querySelector('i, svg');
        element.classList.toggle('met', isMet);
        if (icon) {
            icon.outerHTML = `<i data-lucide="${isMet ? 'check-circle-2' : 'circle'}" aria-hidden="true"></i>`;
        }
        refreshIcons(element);
    }

    /** Đánh giá độ mạnh mật khẩu mới theo 4 tiêu chí và cập nhật thanh tiến trình. */
    function evaluatePassword(pwd) {
        const hasLength = pwd.length >= 8;
        const hasUpper = /[A-Z]/.test(pwd);
        const hasLower = /[a-z]/.test(pwd);
        const hasNum = /[0-9]/.test(pwd);
        const hasSpecial = /[^A-Za-z0-9]/.test(pwd);

        updateReqItem(reqResetLength, hasLength);
        updateReqItem(reqResetUpper, hasUpper);
        updateReqItem(reqResetLower, hasLower);
        updateReqItem(reqResetNumber, hasNum);

        const steps = [resetStep1, resetStep2, resetStep3, resetStep4];
        steps.forEach(s => { if (s) s.className = 'strength-step'; });

        if (!pwd) {
            if (resetStrengthValue) {
                resetStrengthValue.textContent = 'Chưa nhập';
                resetStrengthValue.className = 'strength-value';
            }
            return 0;
        }

        let score = 0;
        if (hasLength) score++;
        if (hasUpper && hasLower) score++;
        if (hasNum) score++;
        if (hasSpecial || pwd.length >= 12) score++;

        const levels = [
            { text: 'Rất yếu', class: 'level-weak' },
            { text: 'Yếu', class: 'level-weak' },
            { text: 'Trung bình', class: 'level-fair' },
            { text: 'Khá', class: 'level-good' },
            { text: 'Mạnh', class: 'level-strong' }
        ];

        const levelInfo = levels[score] || levels[0];
        if (resetStrengthValue) {
            resetStrengthValue.textContent = levelInfo.text;
            resetStrengthValue.className = `strength-value ${levelInfo.class}`;
        }

        for (let i = 0; i < score && i < steps.length; i++) {
            if (steps[i]) {
                steps[i].className = `strength-step active ${levelInfo.class}`;
            }
        }

        return score;
    }

    if (newPasswordInput) {
        newPasswordInput.addEventListener('input', () => {
            clearFieldError(newPasswordInput, newPasswordError);
            evaluatePassword(newPasswordInput.value);
            if (confirmNewPasswordInput && confirmNewPasswordInput.value) {
                if (newPasswordInput.value !== confirmNewPasswordInput.value) {
                    showFieldError(confirmNewPasswordInput, confirmNewPasswordError, 'Mật khẩu xác nhận không khớp.');
                } else {
                    clearFieldError(confirmNewPasswordInput, confirmNewPasswordError);
                }
            }
        });
    }

    if (confirmNewPasswordInput) {
        confirmNewPasswordInput.addEventListener('input', () => {
            clearFieldError(confirmNewPasswordInput, confirmNewPasswordError);
            if (confirmNewPasswordInput.value && newPasswordInput.value !== confirmNewPasswordInput.value) {
                showFieldError(confirmNewPasswordInput, confirmNewPasswordError, 'Mật khẩu xác nhận không khớp.');
            }
        });
    }

    // Xử lý submit biểu mẫu đặt lại mật khẩu qua API auth.resetPassword
    if (resetForm) {
        resetForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearFieldError(newPasswordInput, newPasswordError);
            clearFieldError(confirmNewPasswordInput, confirmNewPasswordError);

            const newPassword = newPasswordInput.value;
            const confirmPassword = confirmNewPasswordInput.value;
            let isValid = true;

            evaluatePassword(newPassword);
            if (!newPassword || newPassword.length < 8) {
                showFieldError(newPasswordInput, newPasswordError, 'Mật khẩu mới phải có tối thiểu 8 ký tự.');
                isValid = false;
            }

            if (!confirmPassword) {
                showFieldError(confirmNewPasswordInput, confirmNewPasswordError, 'Vui lòng xác nhận lại mật khẩu mới.');
                isValid = false;
            } else if (newPassword !== confirmPassword) {
                showFieldError(confirmNewPasswordInput, confirmNewPasswordError, 'Mật khẩu xác nhận không trùng khớp.');
                isValid = false;
            }

            if (!isValid) return;

            const btnText = resetBtn.querySelector('.btn-text') || resetBtn;
            const origText = btnText.innerHTML;
            resetBtn.disabled = true;
            btnText.innerHTML = `
                <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
                Đang cập nhật...
            `;

            try {
                await resetPassword({
                    email,
                    otp,
                    newPassword,
                    confirmPassword
                });

                if (typeof sessionStorage !== 'undefined') {
                    sessionStorage.removeItem(RESET_CTX_KEY);
                }

                if (Toast) {
                    Toast.success('Đặt lại mật khẩu thành công!', 'Hoàn tất');
                }

                if (resetFormContainer && resetSuccessContainer) {
                    resetFormContainer.style.display = 'none';
                    resetSuccessContainer.style.display = 'block';
                    if (window.lucide) window.lucide.createIcons();
                }
            } catch (err) {
                resetBtn.disabled = false;
                btnText.innerHTML = origText;

                const errMsg = err.message || 'Không thể đặt lại mật khẩu. Vui lòng thử lại sau.';
                showFieldError(newPasswordInput, newPasswordError, errMsg);
                if (Toast) Toast.error(errMsg, 'Lỗi');
            }
        });
    }

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// Khởi chạy trang Đặt lại mật khẩu khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', () => {
    initResetPassword();
});
