/**
 * MediSmart - Register Page Controller (ES Module)
 * Xử lý đăng ký tài khoản bệnh nhân, kiểm tra độ mạnh mật khẩu và chuyển hướng xác minh
 */

import { register } from '../auth.js';
import { Toast } from '../components/toast.js';

export function initRegister() {
    const registerForm = document.getElementById('registerForm');
    const fullNameInput = document.getElementById('fullName');
    const emailInput = document.getElementById('email');
    const phoneInput = document.getElementById('phone');
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirmPassword');
    const agreeTermsInput = document.getElementById('agreeTerms');
    const registerBtn = document.getElementById('registerBtn');

    // Error elements
    const fullNameError = document.getElementById('fullNameError');
    const emailError = document.getElementById('emailError');
    const phoneError = document.getElementById('phoneError');
    const passwordError = document.getElementById('passwordError');
    const confirmPasswordError = document.getElementById('confirmPasswordError');
    const agreeTermsError = document.getElementById('agreeTermsError');

    // Toggle buttons
    const togglePasswordBtn = document.getElementById('togglePassword');
    const toggleConfirmPasswordBtn = document.getElementById('toggleConfirmPassword');

    // Password strength elements
    const step1 = document.getElementById('step1');
    const step2 = document.getElementById('step2');
    const step3 = document.getElementById('step3');
    const step4 = document.getElementById('step4');
    const strengthValueText = document.getElementById('strengthValueText');
    const reqLength = document.getElementById('reqLength');
    const reqUppercase = document.getElementById('reqUppercase');
    const reqLowercase = document.getElementById('reqLowercase');
    const reqNumber = document.getElementById('reqNumber');

    if (!registerForm) return;

    // Toggle Hiện / Ẩn Mật khẩu
    function setupPasswordToggle(button, input) {
        if (!button || !input) return;
        button.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            const icon = button.querySelector('i, svg');
            if (icon) {
                icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
                if (window.lucide) window.lucide.createIcons();
            }
        });
    }

    setupPasswordToggle(togglePasswordBtn, passwordInput);
    setupPasswordToggle(toggleConfirmPasswordBtn, confirmPasswordInput);

    // Helpers hiển thị lỗi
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

    // Gắn sự kiện xóa lỗi khi nhập
    if (fullNameInput) fullNameInput.addEventListener('input', () => clearFieldError(fullNameInput, fullNameError));
    if (emailInput) emailInput.addEventListener('input', () => clearFieldError(emailInput, emailError));
    if (phoneInput) phoneInput.addEventListener('input', () => clearFieldError(phoneInput, phoneError));
    if (confirmPasswordInput) confirmPasswordInput.addEventListener('input', () => clearFieldError(confirmPasswordInput, confirmPasswordError));
    if (agreeTermsInput) agreeTermsInput.addEventListener('change', () => clearFieldError(agreeTermsInput, agreeTermsError));

    // Đánh giá độ mạnh mật khẩu (Password Strength Calculator)
    function evaluatePassword(pwd) {
        const hasLength = pwd.length >= 8;
        const hasUpper = /[A-Z]/.test(pwd);
        const hasLower = /[a-z]/.test(pwd);
        const hasNum = /[0-9]/.test(pwd);
        const hasSpecial = /[^A-Za-z0-9]/.test(pwd);

        // Cập nhật Checklist UI
        updateReqItem(reqLength, hasLength);
        updateReqItem(reqUppercase, hasUpper);
        updateReqItem(reqLowercase, hasLower);
        updateReqItem(reqNumber, hasNum);

        if (!pwd) {
            resetStrengthBar();
            return 0;
        }

        let score = 0;
        if (hasLength) score++;
        if (hasUpper && hasLower) score++;
        if (hasNum) score++;
        if (hasSpecial || pwd.length >= 12) score++;

        updateStrengthUI(score);
        return score;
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

    function resetStrengthBar() {
        [step1, step2, step3, step4].forEach(s => {
            if (s) {
                s.className = 'strength-step';
            }
        });
        if (strengthValueText) {
            strengthValueText.textContent = 'Chưa nhập';
            strengthValueText.className = 'strength-value';
        }
    }

    function updateStrengthUI(score) {
        resetStrengthBar();

        const levels = [
            { text: 'Rất yếu', class: 'level-weak' },
            { text: 'Yếu', class: 'level-weak' },
            { text: 'Trung bình', class: 'level-fair' },
            { text: 'Khá', class: 'level-good' },
            { text: 'Mạnh', class: 'level-strong' }
        ];

        const levelInfo = levels[score] || levels[0];
        if (strengthValueText) {
            strengthValueText.textContent = levelInfo.text;
            strengthValueText.className = `strength-value ${levelInfo.class}`;
        }

        const steps = [step1, step2, step3, step4];
        for (let i = 0; i < score && i < steps.length; i++) {
            if (steps[i]) {
                steps[i].className = `strength-step active ${levelInfo.class}`;
            }
        }
    }

    if (passwordInput) {
        passwordInput.addEventListener('input', () => {
            clearFieldError(passwordInput, passwordError);
            evaluatePassword(passwordInput.value);
            // Kiểm tra lại xác nhận mật khẩu nếu đã nhập
            if (confirmPasswordInput && confirmPasswordInput.value) {
                if (passwordInput.value !== confirmPasswordInput.value) {
                    showFieldError(confirmPasswordInput, confirmPasswordError, 'Mật khẩu xác nhận không khớp.');
                } else {
                    clearFieldError(confirmPasswordInput, confirmPasswordError);
                }
            }
        });
    }

    if (confirmPasswordInput) {
        confirmPasswordInput.addEventListener('input', () => {
            clearFieldError(confirmPasswordInput, confirmPasswordError);
            if (confirmPasswordInput.value && passwordInput.value !== confirmPasswordInput.value) {
                showFieldError(confirmPasswordInput, confirmPasswordError, 'Mật khẩu xác nhận không khớp.');
            }
        });
    }

    // Xử lý Submit Form Đăng ký
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        clearFieldError(fullNameInput, fullNameError);
        clearFieldError(emailInput, emailError);
        clearFieldError(phoneInput, phoneError);
        clearFieldError(passwordInput, passwordError);
        clearFieldError(confirmPasswordInput, confirmPasswordError);
        clearFieldError(agreeTermsInput, agreeTermsError);

        const fullName = fullNameInput.value.trim();
        const email = emailInput.value.trim();
        const phone = phoneInput.value.trim();
        const password = passwordInput.value;
        const confirmPassword = confirmPasswordInput.value;
        const agreeTerms = agreeTermsInput.checked;

        let isValid = true;

        // 1. Kiểm tra Họ và tên
        if (!fullName) {
            showFieldError(fullNameInput, fullNameError, 'Vui lòng nhập họ và tên của bạn.');
            isValid = false;
        } else if (fullName.length < 2) {
            showFieldError(fullNameInput, fullNameError, 'Họ và tên quá ngắn (tối thiểu 2 ký tự).');
            isValid = false;
        }

        // 2. Kiểm tra Email
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!email) {
            showFieldError(emailInput, emailError, 'Vui lòng nhập địa chỉ email.');
            isValid = false;
        } else if (!emailRegex.test(email)) {
            showFieldError(emailInput, emailError, 'Địa chỉ email không đúng định dạng.');
            isValid = false;
        }

        // 3. Kiểm tra Số điện thoại (Việt Nam: 10 chữ số)
        const cleanPhone = phone.replace(/[\s.-]/g, '');
        const phoneRegex = /^(03|05|07|08|09)\d{8}$/;
        if (!phone) {
            showFieldError(phoneInput, phoneError, 'Vui lòng nhập số điện thoại.');
            isValid = false;
        } else if (!phoneRegex.test(cleanPhone)) {
            showFieldError(phoneInput, phoneError, 'Số điện thoại phải gồm 10 chữ số (đầu số 03, 05, 07, 08, 09).');
            isValid = false;
        }

        // 4. Kiểm tra Mật khẩu & Độ mạnh
        const strength = evaluatePassword(password);
        if (!password) {
            showFieldError(passwordInput, passwordError, 'Vui lòng nhập mật khẩu.');
            isValid = false;
        } else if (password.length < 8) {
            showFieldError(passwordInput, passwordError, 'Mật khẩu phải có tối thiểu 8 ký tự.');
            isValid = false;
        } else if (strength < 2) {
            showFieldError(passwordInput, passwordError, 'Mật khẩu quá yếu. Vui lòng kết hợp chữ hoa, chữ thường và chữ số.');
            isValid = false;
        }

        // 5. Kiểm tra Xác nhận mật khẩu
        if (!confirmPassword) {
            showFieldError(confirmPasswordInput, confirmPasswordError, 'Vui lòng xác nhận lại mật khẩu.');
            isValid = false;
        } else if (password !== confirmPassword) {
            showFieldError(confirmPasswordInput, confirmPasswordError, 'Mật khẩu xác nhận không trùng khớp.');
            isValid = false;
        }

        // 6. Kiểm tra Đồng ý điều khoản
        if (!agreeTerms) {
            showFieldError(agreeTermsInput, agreeTermsError, 'Bạn cần đồng ý với Điều khoản dịch vụ và Chính sách bảo mật.');
            isValid = false;
        }

        if (!isValid) return;

        // Trạng thái Loading trên nút Đăng ký
        const btnText = registerBtn.querySelector('.btn-text') || registerBtn;
        const originalText = btnText.innerHTML;
        registerBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang tạo tài khoản...
        `;

        try {
            const response = await register({
                fullName,
                email,
                phone: cleanPhone,
                password
            });

            if (Toast) {
                Toast.success('Đăng ký tài khoản thành công! Đang chuyển đến bước xác minh...', 'Hoàn tất');
            }

            // Chuyển sang trang xác minh tài khoản OTP
            setTimeout(() => {
                const targetUrl = `verify-account.html?email=${encodeURIComponent(email)}&phone=${encodeURIComponent(cleanPhone)}`;
                window.location.href = targetUrl;
            }, 800);

        } catch (err) {
            registerBtn.disabled = false;
            btnText.innerHTML = originalText;

            const errMsg = err.message || 'Đăng ký tài khoản thất bại. Vui lòng thử lại.';
            showFieldError(emailInput, emailError, errMsg);

            if (Toast) {
                Toast.error(errMsg, 'Đăng ký thất bại');
            }
        }
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initRegister();
});
