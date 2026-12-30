/**
 * MediSmart - Login Page Controller (ES Module)
 * Xử lý xác thực đăng nhập, kiểm tra dữ liệu đầu vào (email/SĐT), điều hướng theo vai trò
 */

import {
    login,
    logout,
    changePassword,
    getUser,
    isLoggedIn,
    ROLE_DASHBOARDS
} from '../auth.js';
import { Toast } from '../components/toast.js';
import { refreshIcons } from '../app.js';

const REMEMBERED_ACCOUNT_KEY = 'medismart_remembered_account';

/**
 * Khởi tạo trang Đăng nhập: xử lý ghi nhớ tài khoản, ẩn/hiện mật khẩu, validate và điều hướng theo vai trò
 */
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

    const btnTextEl = loginBtn?.querySelector('.btn-text') || loginBtn;
    const defaultBtnLabel = btnTextEl ? btnTextEl.textContent.trim() || 'Đăng nhập' : 'Đăng nhập';

    // Reset trạng thái nút khi trình duyệt khôi phục trang từ Back/Forward Cache (bfcache)
    const resetLoginButton = () => {
        if (loginBtn) loginBtn.disabled = false;
        if (btnTextEl) btnTextEl.textContent = defaultBtnLabel;
    };
    window.addEventListener('pageshow', resetLoginButton);

    // Nếu người dùng reload hoặc bị chặn về login khi chưa đổi mật khẩu tạm -> ép mở modal đổi mật khẩu
    const sessionUser = getUser();
    if (isLoggedIn() && sessionUser?.mustChangePassword) {
        openMustChangePasswordModal(null, () => {
            window.location.href = ROLE_DASHBOARDS[sessionUser.role] || '../admin/dashboard.html';
        });
    }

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
            togglePasswordBtn.innerHTML = `<i data-lucide="${isPassword ? 'eye-off' : 'eye'}" aria-hidden="true"></i>`;
            refreshIcons(togglePasswordBtn);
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
            errorEl.innerHTML = '<i data-lucide="alert-circle"></i>';
            const span = document.createElement('span');
            span.textContent = String(message || '');
            errorEl.appendChild(span);
            refreshIcons(errorEl);
        }
    }

    if (accountInput) {
        accountInput.addEventListener('input', () => clearFieldError(accountInput, accountError));
    }
    if (passwordInput) {
        passwordInput.addEventListener('input', () => clearFieldError(passwordInput, passwordError));
    }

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

            const rawRole = response.data && response.data.user ? response.data.user.role : 'admin';
            const role = rawRole === 'cashier' ? 'receptionist' : rawRole;

            // Bản đồ chuyển hướng theo vai trò (Role-based Navigation)
            const redirectMap = {
                'admin':        '../admin/dashboard.html',
                'doctor':       '../doctor/dashboard.html',
                'receptionist': '../reception/dashboard.html',
                'patient':      '../patient/dashboard.html',
                'pharmacist':   '../pharmacy/dashboard.html'
            };

            if (response.data?.user?.mustChangePassword) {
                loginBtn.disabled = false;
                btnText.innerHTML = originalText;
                openMustChangePasswordModal(password, () => {
                    window.location.href = redirectMap[role] || '../admin/dashboard.html';
                });
                return;
            }

            setTimeout(() => {
                window.location.replace(redirectMap[role] || '../admin/dashboard.html');
            }, 400);

        } catch (err) {
            resetLoginButton();

            const errMsg = err.message || 'Tài khoản hoặc mật khẩu không chính xác.';
            showFieldError(passwordInput, passwordError, errMsg);

            if (Toast) {
                Toast.error(errMsg, 'Đăng nhập thất bại');
            }
        }
    });

    refreshIcons();
}

document.addEventListener('DOMContentLoaded', () => {
    initLogin();
});

/**
 * Hiển thị modal bắt buộc đổi mật khẩu tạm trước khi cho phép người dùng vào trang làm việc chính
 */
function openMustChangePasswordModal(currentTempPassword, onDone) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop modal-backdrop--confirm show';

    const modal = document.createElement('div');
    modal.className = 'modal modal-sm modal--confirm show';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const needCurrentInput = !currentTempPassword;

    modal.innerHTML = `
        <div class="modal-header">
            <h3 class="modal-title">Đổi mật khẩu bắt buộc</h3>
        </div>
        <form id="mustChangePwdForm" novalidate>
            <div class="modal-body">
                <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px;">
                    Bạn đang sử dụng mật khẩu tạm. Vui lòng đặt mật khẩu mới (tối thiểu 8 ký tự, gồm chữ và số) trước khi vào hệ thống.
                </p>
                ${needCurrentInput ? `
                    <div class="form-group">
                        <label class="form-label" for="mcpCurrentPwd">Mật khẩu tạm hiện tại</label>
                        <div class="password-input-wrapper">
                            <input type="password" id="mcpCurrentPwd" class="form-input" required placeholder="Nhập mật khẩu tạm vừa cấp...">
                            <button type="button" class="password-toggle-btn mcp-toggle-pwd" data-target="mcpCurrentPwd" aria-label="Hiện hoặc ẩn mật khẩu">
                                <i data-lucide="eye"></i>
                            </button>
                        </div>
                    </div>
                ` : ''}
                <div class="form-group">
                    <label class="form-label" for="mcpNewPwd">Mật khẩu mới</label>
                    <div class="password-input-wrapper">
                        <input type="password" id="mcpNewPwd" class="form-input" required minlength="8" placeholder="Nhập mật khẩu mới...">
                        <button type="button" class="password-toggle-btn mcp-toggle-pwd" data-target="mcpNewPwd" aria-label="Hiện hoặc ẩn mật khẩu">
                            <i data-lucide="eye"></i>
                        </button>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label" for="mcpConfirmPwd">Xác nhận mật khẩu mới</label>
                    <div class="password-input-wrapper">
                        <input type="password" id="mcpConfirmPwd" class="form-input" required minlength="8" placeholder="Nhập lại mật khẩu mới...">
                        <button type="button" class="password-toggle-btn mcp-toggle-pwd" data-target="mcpConfirmPwd" aria-label="Hiện hoặc ẩn mật khẩu">
                            <i data-lucide="eye"></i>
                        </button>
                    </div>
                </div>
                <div id="mcpError" class="form-error" role="alert"></div>
            </div>
            <div class="modal-footer" style="justify-content: space-between;">
                <button type="button" class="btn btn-outline btn-sm" id="mcpLogoutBtn">Đăng xuất</button>
                <button type="submit" class="btn btn-primary" id="mcpSubmitBtn">Cập nhật mật khẩu</button>
            </div>
        </form>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);
    refreshIcons(modal);

    modal.querySelectorAll('.mcp-toggle-pwd').forEach((toggleBtn) => {
        toggleBtn.addEventListener('click', () => {
            const targetId = toggleBtn.getAttribute('data-target');
            const input = targetId ? modal.querySelector(`#${targetId}`) : null;
            if (!input) return;
            const showPwd = input.type === 'password';
            input.type = showPwd ? 'text' : 'password';
            toggleBtn.innerHTML = `<i data-lucide="${showPwd ? 'eye-off' : 'eye'}" aria-hidden="true"></i>`;
            refreshIcons(toggleBtn);
        });
    });

    modal.querySelector('#mcpLogoutBtn')?.addEventListener('click', () => {
        logout();
    });

    modal.querySelector('#mustChangePwdForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = modal.querySelector('#mcpError');
        const currentPwd = currentTempPassword || modal.querySelector('#mcpCurrentPwd')?.value || '';
        const newPassword = modal.querySelector('#mcpNewPwd').value;
        const confirmPassword = modal.querySelector('#mcpConfirmPwd').value;
        errEl.textContent = '';

        try {
            await changePassword({
                oldPassword: currentPwd,
                newPassword,
                confirmPassword
            });
            backdrop.remove();
            modal.remove();
            if (Toast) Toast.success('Đổi mật khẩu thành công! Đang vào hệ thống...');
            onDone();
        } catch (err) {
            errEl.textContent = err?.message || 'Không thể đổi mật khẩu.';
        }
    });
}
