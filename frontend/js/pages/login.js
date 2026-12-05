/**
 * MediSmart - Login Page Controller (ES Module)
 * Xử lý xác thực đăng nhập, kiểm tra dữ liệu đầu vào (email/SĐT), điều hướng theo vai trò
 */

import { login } from '../auth.js';
import { Toast } from '../components/toast.js';

const REMEMBERED_ACCOUNT_KEY = 'medismart_remembered_account';

export function initLogin() {
    const loginForm = document.getElementById('loginForm');
    const accountInput = document.getElementById('account');
    const passwordInput = document.getElementById('password');
    const rememberCheckbox = document.getElementById('remember');
    const togglePasswordBtn = document.getElementById('togglePassword');
    const accountError = document.getElementById('accountError');
    const passwordError = document.getElementById('passwordError');
    const loginBtn = document.getElementById('loginBtn');

    if (!loginForm) return;

    // Điền sẵn username nếu chuyển hướng từ trang Đăng ký, hoặc khôi phục tài khoản đã ghi nhớ
    const params = new URLSearchParams(window.location.search);
    const registeredUsername = params.get('username');
    const savedAccount = localStorage.getItem(REMEMBERED_ACCOUNT_KEY);
    if (registeredUsername && accountInput) {
        accountInput.value = registeredUsername;
    } else if (savedAccount && accountInput) {
        accountInput.value = savedAccount;
        if (rememberCheckbox) rememberCheckbox.checked = true;
    }

    // Toggle Hiện / Ẩn Mật khẩu
    if (togglePasswordBtn && passwordInput) {
        togglePasswordBtn.addEventListener('click', () => {
            const isPassword = passwordInput.type === 'password';
            passwordInput.type = isPassword ? 'text' : 'password';
            const icon = togglePasswordBtn.querySelector('i, svg');
            if (icon) {
                icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
                if (window.lucide) window.lucide.createIcons();
            }
        });
    }

    // Xóa lỗi inline khi người dùng gõ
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
    if (passwordInput) {
        passwordInput.addEventListener('input', () => clearFieldError(passwordInput, passwordError));
    }

    // Hỗ trợ điền nhanh tài khoản Demo khi người dùng click vào thẻ mẫu
    document.querySelectorAll('.demo-fill-trigger').forEach(card => {
        card.addEventListener('click', () => {
            const acc = card.getAttribute('data-account');
            const pass = card.getAttribute('data-pass');
            if (accountInput && acc) accountInput.value = acc;
            if (passwordInput && pass) passwordInput.value = pass;
            clearFieldError(accountInput, accountError);
            clearFieldError(passwordInput, passwordError);
            if (Toast) {
                Toast.info(`Đã điền thông tin tài khoản: ${acc}`, 'Thử nghiệm');
            }
        });
    });

    // Xử lý Submit Form Đăng nhập
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        clearFieldError(accountInput, accountError);
        clearFieldError(passwordInput, passwordError);

        const account = accountInput.value.trim();
        const password = passwordInput.value.trim();
        let isValid = true;

        // 1. Kiểm tra Username hoặc Email (khớp hợp đồng Backend)
        if (!account) {
            showFieldError(accountInput, accountError, 'Vui lòng nhập Username hoặc Email.');
            isValid = false;
        } else if (account.includes('@')) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(account)) {
                showFieldError(accountInput, accountError, 'Địa chỉ Email không đúng định dạng.');
                isValid = false;
            }
        } else if (account.length < 4 || account.length > 50 || /\s/.test(account)) {
            showFieldError(accountInput, accountError, 'Username phải từ 4–50 ký tự và không chứa khoảng trắng.');
            isValid = false;
        }

        // 2. Kiểm tra Mật khẩu
        if (!password) {
            showFieldError(passwordInput, passwordError, 'Vui lòng nhập mật khẩu.');
            isValid = false;
        } else if (password.length < 6) {
            showFieldError(passwordInput, passwordError, 'Mật khẩu phải có tối thiểu 6 ký tự.');
            isValid = false;
        }

        if (!isValid) return;

        // Trạng thái Loading trên nút Đăng nhập
        const btnText = loginBtn.querySelector('.btn-text') || loginBtn;
        const originalText = btnText.innerHTML;
        loginBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang đăng nhập...
        `;

        try {
            const response = await login(account, password);

            // Xử lý Ghi nhớ đăng nhập (Chỉ lưu tài khoản, KHÔNG lưu mật khẩu)
            if (rememberCheckbox && rememberCheckbox.checked) {
                localStorage.setItem(REMEMBERED_ACCOUNT_KEY, account);
            } else {
                localStorage.removeItem(REMEMBERED_ACCOUNT_KEY);
            }

            if (Toast) {
                Toast.success('Đăng nhập thành công! Đang chuyển hướng...', 'Xin chào');
            }

            const role = response.data && response.data.user ? response.data.user.role : 'admin';

            // Bản đồ chuyển hướng theo vai trò (Role-based Navigation)
            const redirectMap = {
                'admin':        '../admin/dashboard.html',
                'doctor':       '../doctor/dashboard.html',
                'receptionist': '../receptionist/dashboard.html',
                'patient':      '../patient/dashboard.html',
                'pharmacist':   '../pharmacy/dashboard.html',
                'cashier':      '../cashier/dashboard.html'
            };

            setTimeout(() => {
                window.location.href = redirectMap[role] || '../admin/dashboard.html';
            }, 750);

        } catch (err) {
            loginBtn.disabled = false;
            btnText.innerHTML = originalText;

            const errMsg = err.message || 'Tài khoản hoặc mật khẩu không chính xác.';
            showFieldError(passwordInput, passwordError, errMsg);

            if (Toast) {
                Toast.error(errMsg, 'Đăng nhập thất bại');
            }
        }
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initLogin();
});
