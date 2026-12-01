/**
 * MediSmart - Verify Account Page Controller (ES Module)
 * Xử lý nhập mã OTP 6 số, hỗ trợ tự nhảy ô (auto-focus), dán mã (paste), đếm ngược gửi lại mã
 */

import { verifyAccount, resendOtp } from '../auth.js';
import { Toast } from '../components/toast.js';

export function initVerifyAccount() {
    const verifyForm = document.getElementById('verifyForm');
    const targetAccountDisplay = document.getElementById('targetAccountDisplay');
    const otpError = document.getElementById('otpError');
    const verifyBtn = document.getElementById('verifyBtn');
    const resendBtn = document.getElementById('resendBtn');
    const countdownTimer = document.getElementById('countdownTimer');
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

    // 1. Đọc Email hoặc SĐT từ URL params
    const params = new URLSearchParams(window.location.search);
    const email = params.get('email') || '';
    const phone = params.get('phone') || '';
    const displayTarget = email || phone || 'tài khoản của bạn';

    if (targetAccountDisplay) {
        targetAccountDisplay.textContent = displayTarget;
    }

    // 2. Logic tự nhảy ô & xử lý bàn phím cho 6 ô OTP
    otpBoxes.forEach((box, index) => {
        // Chỉ cho phép nhập chữ số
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

        // Xử lý phím Backspace lùi ô
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !box.value && index > 0) {
                otpBoxes[index - 1].focus();
                otpBoxes[index - 1].value = '';
                otpBoxes[index - 1].classList.remove('filled');
            }
        });

        // Xử lý sự kiện Paste chuỗi 6 ký tự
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

    // Điền nhanh mã Demo 123456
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

    function clearOtpError() {
        if (otpError) otpError.innerHTML = '';
        otpBoxes.forEach(b => b.classList.remove('error'));
    }

    function showOtpError(message) {
        if (otpError) {
            otpError.innerHTML = `<i data-lucide="alert-circle"></i><span>${message}</span>`;
            if (window.lucide) window.lucide.createIcons();
        }
        otpBoxes.forEach(b => b.classList.add('error'));
    }

    // 3. Đếm ngược gửi lại mã OTP (Countdown 60s)
    let countdown = 60;
    let timerInterval = null;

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

    if (resendBtn) {
        resendBtn.addEventListener('click', async () => {
            if (resendBtn.disabled) return;

            try {
                await resendOtp(email || phone);
                if (Toast) {
                    Toast.success('Mã xác minh mới đã được gửi!', 'Thành công');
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

    // 4. Submit Form Xác minh
    verifyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearOtpError();

        const otp = otpBoxes.map(b => b.value.trim()).join('');

        if (otp.length < 6) {
            showOtpError('Vui lòng nhập đầy đủ 6 chữ số mã xác minh.');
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
            await verifyAccount(email || phone, otp);

            if (Toast) {
                Toast.success('Xác minh tài khoản thành công! Đang chuyển đến trang đăng nhập...', 'Hoàn tất');
            }

            setTimeout(() => {
                window.location.href = 'login.html';
            }, 850);

        } catch (err) {
            verifyBtn.disabled = false;
            btnText.innerHTML = origText;

            const errMsg = err.message || 'Mã xác minh không chính xác hoặc đã hết hạn.';
            showOtpError(errMsg);
            if (Toast) Toast.error(errMsg, 'Xác minh thất bại');
        }
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initVerifyAccount();
});
