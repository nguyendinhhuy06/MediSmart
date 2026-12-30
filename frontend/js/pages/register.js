/**
 * MediSmart - Register Page Controller (ES Module)
 * Xử lý đăng ký tài khoản bệnh nhân theo hợp đồng dữ liệu Backend (/api/auth/register)
 */

import { register } from '../auth.js';
import { Toast } from '../components/toast.js';
import { refreshIcons } from '../app.js';

/**
 * Khởi tạo trang Đăng ký tài khoản bệnh nhân: thiết lập toggle mật khẩu, đánh giá độ mạnh,
 * kiểm tra hợp lệ các trường đầu vào và gọi API POST /api/auth/register.
 */
export function initRegister() {
    const registerForm = document.getElementById('registerForm');
    const fullNameInput = document.getElementById('fullName');
    const usernameInput = document.getElementById('username');
    const dateOfBirthInput = document.getElementById('dateOfBirth');
    const genderInput = document.getElementById('gender');
    const emailInput = document.getElementById('email');
    const phoneInput = document.getElementById('phone');
    const addressInput = document.getElementById('address');
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirmPassword');
    const agreeTermsInput = document.getElementById('agreeTerms');
    const registerBtn = document.getElementById('registerBtn');

    // Error elements
    const fullNameError = document.getElementById('fullNameError');
    const usernameError = document.getElementById('usernameError');
    const dateOfBirthError = document.getElementById('dateOfBirthError');
    const genderError = document.getElementById('genderError');
    const emailError = document.getElementById('emailError');
    const phoneError = document.getElementById('phoneError');
    const addressError = document.getElementById('addressError');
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

    // Giới hạn ngày sinh tối đa là ngày hôm nay (theo giờ Việt Nam Asia/Ho_Chi_Minh)
    const getTodayVnDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    if (dateOfBirthInput) {
        dateOfBirthInput.max = getTodayVnDate();
    }

    /** Gắn sự kiện bật/tắt hiển thị ký tự mật khẩu cho nút con mắt. */
    function setupPasswordToggle(button, input) {
        if (!button || !input) return;
        button.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            button.innerHTML = `<i data-lucide="${isPassword ? 'eye-off' : 'eye'}" aria-hidden="true"></i>`;
            refreshIcons(button);
        });
    }

    setupPasswordToggle(togglePasswordBtn, passwordInput);
    setupPasswordToggle(toggleConfirmPasswordBtn, confirmPasswordInput);

    /** Xóa trạng thái và thông báo lỗi của một trường nhập liệu. */
    function clearFieldError(input, errorEl) {
        if (input) input.classList.remove('error');
        if (errorEl) errorEl.innerHTML = '';
    }

    /** Hiển thị thông báo lỗi dưới trường nhập liệu và gắn icon cảnh báo. */
    function showFieldError(input, errorEl, message) {
        if (input) input.classList.add('error');
        if (errorEl) {
            errorEl.innerHTML = '<i data-lucide="alert-circle"></i>';
            const span = document.createElement('span');
            span.textContent = String(message || '');
            errorEl.appendChild(span);
            refreshIcons(errorEl);
        }
    }

    if (fullNameInput) fullNameInput.addEventListener('input', () => clearFieldError(fullNameInput, fullNameError));
    if (usernameInput) usernameInput.addEventListener('input', () => clearFieldError(usernameInput, usernameError));
    if (dateOfBirthInput) dateOfBirthInput.addEventListener('change', () => clearFieldError(dateOfBirthInput, dateOfBirthError));
    if (genderInput) genderInput.addEventListener('change', () => clearFieldError(genderInput, genderError));
    if (emailInput) emailInput.addEventListener('input', () => clearFieldError(emailInput, emailError));
    if (phoneInput) phoneInput.addEventListener('input', () => clearFieldError(phoneInput, phoneError));
    if (addressInput) addressInput.addEventListener('input', () => clearFieldError(addressInput, addressError));
    if (confirmPasswordInput) confirmPasswordInput.addEventListener('input', () => clearFieldError(confirmPasswordInput, confirmPasswordError));
    if (agreeTermsInput) agreeTermsInput.addEventListener('change', () => clearFieldError(agreeTermsInput, agreeTermsError));

    /** Đánh giá độ mạnh mật khẩu theo 4 tiêu chí và cập nhật UI các điều kiện bắt buộc. */
    function evaluatePassword(pwd) {
        const hasLength = pwd.length >= 8;
        const hasUpper = /[A-Z]/.test(pwd);
        const hasLower = /[a-z]/.test(pwd);
        const hasNum = /[0-9]/.test(pwd);
        const hasSpecial = /[^A-Za-z0-9]/.test(pwd);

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

    /** Cập nhật biểu tượng đạt/chưa đạt cho từng dòng yêu cầu mật khẩu. */
    function updateReqItem(element, isMet) {
        if (!element) return;
        const icon = element.querySelector('i, svg');
        element.classList.toggle('met', isMet);
        if (icon) {
            icon.outerHTML = `<i data-lucide="${isMet ? 'check-circle-2' : 'circle'}" aria-hidden="true"></i>`;
        }
        refreshIcons(element);
    }

    /** Đặt lại thanh đo độ mạnh mật khẩu về trạng thái chưa nhập. */
    function resetStrengthBar() {
        [step1, step2, step3, step4].forEach(s => {
            if (s) s.className = 'strength-step';
        });
        if (strengthValueText) {
            strengthValueText.textContent = 'Chưa nhập';
            strengthValueText.className = 'strength-value';
        }
    }

    /** Cập nhật màu sắc và nhãn mức độ mạnh của mật khẩu lên thanh tiến trình 4 nấc. */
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

    // Kiểm tra hợp lệ toàn bộ form đăng ký và gửi POST /api/auth/register
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        clearFieldError(fullNameInput, fullNameError);
        clearFieldError(usernameInput, usernameError);
        clearFieldError(dateOfBirthInput, dateOfBirthError);
        clearFieldError(genderInput, genderError);
        clearFieldError(emailInput, emailError);
        clearFieldError(phoneInput, phoneError);
        clearFieldError(addressInput, addressError);
        clearFieldError(passwordInput, passwordError);
        clearFieldError(confirmPasswordInput, confirmPasswordError);
        clearFieldError(agreeTermsInput, agreeTermsError);

        const full_name = fullNameInput ? fullNameInput.value.trim() : '';
        const username = usernameInput ? usernameInput.value.trim() : '';
        const date_of_birth = dateOfBirthInput ? dateOfBirthInput.value : '';
        const gender = genderInput ? genderInput.value : '';
        const email = emailInput ? emailInput.value.trim() : '';
        const rawPhone = phoneInput ? phoneInput.value.trim() : '';
        const cleanPhone = rawPhone.replace(/[\s.-]/g, '');
        const address = addressInput ? addressInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value : '';
        const confirmPassword = confirmPasswordInput ? confirmPasswordInput.value : '';
        const agreeTerms = agreeTermsInput ? agreeTermsInput.checked : false;

        let isValid = true;

        if (!full_name) {
            showFieldError(fullNameInput, fullNameError, 'Họ tên không được để trống.');
            isValid = false;
        } else if (full_name.length > 120) {
            showFieldError(fullNameInput, fullNameError, 'Họ tên không vượt quá 120 ký tự.');
            isValid = false;
        }

        if (!username || username.length < 4 || username.length > 50) {
            showFieldError(usernameInput, usernameError, 'Username phải có từ 4 đến 50 ký tự.');
            isValid = false;
        } else if (/\s/.test(username)) {
            showFieldError(usernameInput, usernameError, 'Username không được chứa khoảng trắng.');
            isValid = false;
        }

        if (!date_of_birth || !/^\d{4}-\d{2}-\d{2}$/.test(date_of_birth)) {
            showFieldError(dateOfBirthInput, dateOfBirthError, 'Vui lòng chọn ngày sinh hợp lệ.');
            isValid = false;
        } else {
            const todayStr = getTodayVnDate();
            if (date_of_birth > todayStr) {
                showFieldError(dateOfBirthInput, dateOfBirthError, 'Ngày sinh không được vượt quá ngày hiện tại.');
                isValid = false;
            }
        }

        if (!['male', 'female', 'other'].includes(gender)) {
            showFieldError(genderInput, genderError, 'Vui lòng chọn giới tính.');
            isValid = false;
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (email && !emailRegex.test(email)) {
            showFieldError(emailInput, emailError, 'Địa chỉ email không hợp lệ.');
            isValid = false;
        }

        const phoneRegex = /^[0-9+]{9,15}$/;
        if (cleanPhone && !phoneRegex.test(cleanPhone)) {
            showFieldError(phoneInput, phoneError, 'Số điện thoại không hợp lệ (9–15 chữ số).');
            isValid = false;
        }

        if (address && address.length > 255) {
            showFieldError(addressInput, addressError, 'Địa chỉ tối đa 255 ký tự.');
            isValid = false;
        }

        evaluatePassword(password);
        if (!password || password.length < 8) {
            showFieldError(passwordInput, passwordError, 'Mật khẩu phải có ít nhất 8 ký tự.');
            isValid = false;
        }

        if (!confirmPassword) {
            showFieldError(confirmPasswordInput, confirmPasswordError, 'Vui lòng xác nhận lại mật khẩu.');
            isValid = false;
        } else if (password !== confirmPassword) {
            showFieldError(confirmPasswordInput, confirmPasswordError, 'Mật khẩu xác nhận không khớp.');
            isValid = false;
        }

        if (!agreeTerms) {
            showFieldError(agreeTermsInput, agreeTermsError, 'Bạn cần đồng ý với Điều khoản dịch vụ và Chính sách bảo mật.');
            isValid = false;
        }

        if (!isValid) return;

        const btnText = registerBtn.querySelector('.btn-text') || registerBtn;
        const originalText = btnText.innerHTML;
        registerBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang tạo tài khoản...
        `;

        try {
            const response = await register({
                username,
                full_name,
                date_of_birth,
                gender,
                email: email || null,
                phone: cleanPhone || null,
                address: address || null,
                password
            });

            const codeNote = response.data && response.data.patientCode
                ? ` (Mã BN: ${response.data.patientCode})`
                : '';

            if (Toast) {
                Toast.success(`Đăng ký thành công${codeNote}! Đang chuyển đến trang đăng nhập...`, 'Hoàn tất');
            }

            setTimeout(() => {
                window.location.href = `login.html?username=${encodeURIComponent(username)}`;
            }, 900);
        } catch (err) {
            registerBtn.disabled = false;
            btnText.innerHTML = originalText;

            const errMsg = err.message || 'Đăng ký tài khoản thất bại. Vui lòng thử lại.';
            if (errMsg.toLowerCase().includes('email') && emailInput) {
                showFieldError(emailInput, emailError, errMsg);
            } else {
                showFieldError(usernameInput, usernameError, errMsg);
            }

            if (Toast) {
                Toast.error(errMsg, 'Đăng ký thất bại');
            }
        }
    });

    refreshIcons();
}

// Khởi chạy trang Đăng ký khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', () => {
    initRegister();
});
