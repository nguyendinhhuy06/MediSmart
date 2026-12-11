/**
 * MediSmart - Reset Password Page Controller (ES Module)
 * Xử lý đặt lại mật khẩu mới bằng Email + OTP (POST /api/auth/reset-password)
 */

import { resetPassword } from '../auth.js';
import { Toast } from '../components/toast.js';

const RESET_CTX_KEY = 'medismart_reset_ctx';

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

    if (!email || !/^\d{6}$/.test(otp)) {
        if (resetFormContainer) resetFormContainer.style.display = 'none';
        if (invalidTokenContainer) invalidTokenContainer.style.display = 'block';
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    function setupToggle(btn, input) {
        if (!btn || !input) return;
        btn.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            const icon = btn.querySelector('i, svg');
            if (icon) {
                icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
                if (window.lucide) window.lucide.createIcons();
            }
        });
    }

    setupToggle(toggleNewPassword, newPasswordInput);
    setupToggle(toggleConfirmNewPassword, confirmNewPasswordInput);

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

    function updateReqItem(element, isMet) {
        if (!element) return;
        const icon = element.querySelector('i, svg');
        if (isMet) {
            element.classList.add('met');
            if (icon) icon.setAttribute('data-lucide', 'check-circle-2');
        } else {
            element.classList.remove('met');
            if (icon) icon.setAttribute('data-lucide', 'circle');
        }
        if (window.lucide) window.lucide.createIcons();
    }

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

document.addEventListener('DOMContentLoaded', () => {
    initResetPassword();
});
