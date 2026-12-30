/**
 * MediSmart - Verify OTP Page Controller (ES Module)
 * Xử lý nhập mã OTP 6 chữ số (POST /api/auth/verify-otp) và chuyển sang bước Đặt lại mật khẩu
 */

import { verifyOTP, resendOtp } from '../auth.js';
import { Toast } from '../components/toast.js';
import { refreshIcons } from '../app.js';

const RESET_CTX_KEY = 'medismart_reset_ctx';

/**
 * Khởi tạo trang Xác minh OTP: xử lý nhập/dán 6 ô OTP, đếm ngược gửi lại mã (resendOtp)
 * và xác minh mã qua POST /api/auth/verify-otp trước khi chuyển sang bước đặt lại mật khẩu.
 */
export function initVerifyAccount() {
    const verifyForm = document.getElementById('verifyForm');
    const targetAccountDisplay = document.getElementById('targetAccountDisplay');
    const otpError = document.getElementById('otpError');
    const verifyBtn = document.getElementById('verifyBtn');
    const resendBtn = document.getElementById('resendBtn');
    const quickFillOtp = document.getElementById('quickFillOtp');

    const otpBoxes = [
        document.getElementById('otp1'),
        document.getElementById('otp2'),
        document.getElementById('otp3'),
        document.getElementById('otp4'),
        document.getElementById('otp5'),
        document.getElementById('otp6')
    ].filter(Boolean);

    if (!verifyForm || otpBoxes.length !== 6) return;

    // Luôn ẩn khung gợi ý OTP Demo vì hệ thống nối trực tiếp Backend thật
    if (quickFillOtp) {
        const demoBox = quickFillOtp.closest('div[style*="background-color"]');
        if (demoBox) demoBox.remove();
    }

    const params = new URLSearchParams(window.location.search);
    const email = (params.get('email') || '').trim().toLowerCase();

    if (!email) {
        window.location.href = 'forgot-password.html';
        return;
    }

    if (targetAccountDisplay) {
        targetAccountDisplay.textContent = email;
    }

    // Gắn sự kiện nhập liệu, xóa lùi (Backspace) và dán (Paste) cho 6 ô OTP
    otpBoxes.forEach((box, index) => {
        box.addEventListener('input', (e) => {
            clearOtpError();
            const val = e.target.value.replace(/\D/g, '');
            e.target.value = val;

            if (val) {
                box.classList.add('filled');
                if (index < otpBoxes.length - 1) {
                    otpBoxes[index + 1].focus();
                    otpBoxes[index + 1].select();
                }
            } else {
                box.classList.remove('filled');
            }
        });

        box.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !box.value && index > 0) {
                otpBoxes[index - 1].focus();
                otpBoxes[index - 1].value = '';
                otpBoxes[index - 1].classList.remove('filled');
            }
        });

        box.addEventListener('paste', (e) => {
            e.preventDefault();
            clearOtpError();
            const pasteData = (e.clipboardData || window.clipboardData).getData('text').trim();
            const digits = pasteData.replace(/\D/g, '').slice(0, 6).split('');

            digits.forEach((digit, i) => {
                if (otpBoxes[i]) {
                    otpBoxes[i].value = digit;
                    otpBoxes[i].classList.add('filled');
                }
            });

            if (digits.length > 0) {
                const nextIndex = Math.min(digits.length, 5);
                otpBoxes[nextIndex].focus();
            }
        });
    });

    if (quickFillOtp) {
        quickFillOtp.addEventListener('click', (e) => {
            e.preventDefault();
            clearOtpError();
            '123456'.split('').forEach((digit, i) => {
                if (otpBoxes[i]) {
                    otpBoxes[i].value = digit;
                    otpBoxes[i].classList.add('filled');
                }
            });
            otpBoxes[5].focus();
            if (Toast) Toast.info('Đã điền mã OTP thử nghiệm: 123456', 'Demo');
        });
    }

    /** Xóa thông báo lỗi và trạng thái lỗi trên các ô nhập OTP. */
    function clearOtpError() {
        if (otpError) otpError.innerHTML = '';
        otpBoxes.forEach(b => b.classList.remove('error'));
    }

    /** Hiển thị thông báo lỗi dưới cụm ô nhập OTP và đánh dấu viền lỗi. */
    function showOtpError(message) {
        if (otpError) {
            otpError.innerHTML = '<i data-lucide="alert-circle"></i>';
            const span = document.createElement('span');
            span.textContent = String(message || '');
            otpError.appendChild(span);
            refreshIcons();
        }
        otpBoxes.forEach(b => b.classList.add('error'));
    }

    let countdown = 60;
    let timerInterval = null;

    /** Bắt đầu đếm ngược 60 giây trước khi cho phép bấm nút gửi lại mã OTP. */
    function startCountdown() {
        countdown = 60;
        if (resendBtn) {
            resendBtn.disabled = true;
            resendBtn.innerHTML = `Gửi lại mã (<span id="countdownTimer">${countdown}</span>s)`;
        }

        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            countdown--;
            const timerEl = document.getElementById('countdownTimer');
            if (timerEl) timerEl.textContent = countdown;

            if (countdown <= 0) {
                clearInterval(timerInterval);
                if (resendBtn) {
                    resendBtn.disabled = false;
                    resendBtn.textContent = 'Gửi lại mã ngay';
                }
            }
        }, 1000);
    }

    startCountdown();

    // Gửi yêu cầu cấp lại mã OTP qua email khi hết thời gian chờ
    if (resendBtn) {
        resendBtn.addEventListener('click', async () => {
            if (resendBtn.disabled) return;

            try {
                await resendOtp(email);
                if (Toast) {
                    Toast.success('Mã OTP mới đã được gửi đến email của bạn!', 'Thành công');
                }
                clearOtpError();
                otpBoxes.forEach(b => {
                    b.value = '';
                    b.classList.remove('filled');
                });
                otpBoxes[0].focus();
                startCountdown();
            } catch (err) {
                if (Toast) {
                    Toast.error(err.message || 'Không thể gửi lại mã lúc này', 'Lỗi');
                }
            }
        });
    }

    // Gửi mã OTP 6 chữ số lên API xác minh và chuyển sang trang reset-password.html
    verifyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearOtpError();

        const otp = otpBoxes.map(b => b.value.trim()).join('');

        if (!/^\d{6}$/.test(otp)) {
            showOtpError('Vui lòng nhập đầy đủ 6 chữ số mã OTP.');
            const firstEmpty = otpBoxes.find(b => !b.value.trim());
            if (firstEmpty) firstEmpty.focus();
            return;
        }

        const btnText = verifyBtn.querySelector('.btn-text') || verifyBtn;
        const origText = btnText.innerHTML;
        verifyBtn.disabled = true;
        btnText.innerHTML = `
            <span class="loading-spinner" style="width: 16px; height: 16px; border-width: 2px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
            Đang xác minh...
        `;

        try {
            await verifyOTP(email, otp);

            // Lưu tạm phiên OTP đã xác minh vào sessionStorage để dùng ở bước Đặt lại mật khẩu
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(RESET_CTX_KEY, JSON.stringify({ email, otp }));
            }

            if (Toast) {
                Toast.success('Mã OTP hợp lệ! Đang chuyển đến trang tạo mật khẩu mới...', 'Hoàn tất');
            }

            setTimeout(() => {
                window.location.href = `reset-password.html?email=${encodeURIComponent(email)}`;
            }, 650);
        } catch (err) {
            verifyBtn.disabled = false;
            btnText.innerHTML = origText;

            const errMsg = err.message || 'Mã OTP không chính xác hoặc đã hết hạn.';
            showOtpError(errMsg);
            if (Toast) Toast.error(errMsg, 'Xác minh thất bại');
        }
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// Khởi chạy trang Xác minh OTP khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', () => {
    initVerifyAccount();
});
