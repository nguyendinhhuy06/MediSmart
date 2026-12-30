import crypto from 'node:crypto';

/**
 * Định dạng thời gian theo múi giờ Việt Nam (GMT+7) chuẩn VNPay yyyyMMddHHmmss
 */
export const formatVnPayDateTime = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(date);

    const map = {};
    for (const p of parts) {
        map[p.type] = p.value;
    }
    // Chuẩn hóa giờ '24' thành '00' trên một số engine Intl khi nửa đêm
    const hour = map.hour === '24' ? '00' : map.hour;
    return `${map.year}${map.month}${map.day}${hour}${map.minute}${map.second}`;
};

/**
 * Lấy IP client thực tế (ưu tiên x-forwarded-for khi qua tunnel, chuẩn hóa IPv6 loopback)
 */
export const extractClientIp = (req) => {
    const forwarded = req?.headers?.['x-forwarded-for'];
    let ip = '';
    if (typeof forwarded === 'string' && forwarded.trim()) {
        ip = forwarded.split(',')[0].trim();
    } else {
        ip = String(req?.ip || req?.socket?.remoteAddress || '127.0.0.1').trim();
    }
    if (ip.startsWith('::ffff:')) {
        ip = ip.slice(7);
    }
    // Chuyển IPv6 loopback về 127.0.0.1 vì VNPay chỉ chấp nhận IPv4 ngắn gọn
    if (ip === '::1' || !ip) {
        return '127.0.0.1';
    }
    return ip.slice(0, 45);
};

/**
 * Mã hóa giá trị theo chuẩn application/x-www-form-urlencoded của VNPay (space -> '+')
 */
const vnpayEncode = (val) => encodeURIComponent(String(val)).replace(/%20/g, '+');

/**
 * Sắp xếp tham số theo alphabet và tạo chuỗi ký chuẩn VNPay 2.1.0
 */
export const buildSortedSignData = (params = {}) => {
    // Loại bỏ chữ ký và các tham số rỗng rồi sắp xếp key tăng dần theo thứ tự từ điển
    const sortedKeys = Object.keys(params)
        .filter((k) => {
            if (k === 'vnp_SecureHash' || k === 'vnp_SecureHashType') return false;
            const v = params[k];
            return v !== undefined && v !== null && String(v) !== '';
        })
        .sort();

    return sortedKeys.map((k) => `${vnpayEncode(k)}=${vnpayEncode(params[k])}`).join('&');
};

/**
 * Tạo chữ ký HMAC-SHA512 hex lowercase chuẩn VNPay
 */
export const signVnpayParams = (params, hashSecret) => {
    const signData = buildSortedSignData(params);
    return crypto
        .createHmac('sha512', String(hashSecret))
        .update(Buffer.from(signData, 'utf-8'))
        .digest('hex');
};

/**
 * Tạo URL thanh toán VNPay đầy đủ kèm vnp_SecureHash
 */
export const buildVnpayPaymentUrl = ({
    vnpUrl,
    tmnCode,
    hashSecret,
    txnRef,
    amountVnd,
    orderInfo,
    orderType = 'other',
    locale = 'vn',
    returnUrl,
    ipAddr,
    createDate,
    expireDate,
    bankCode = ''
}) => {
    const vnpParams = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: String(tmnCode).trim(),
        vnp_Locale: locale,
        vnp_CurrCode: 'VND',
        vnp_TxnRef: txnRef,
        vnp_OrderInfo: orderInfo,
        vnp_OrderType: orderType,
        // VNPay quy định đơn vị tiền tệ nhân 100 (VND không có phần thập phân)
        vnp_Amount: Math.round(Number(amountVnd) * 100),
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: ipAddr || '127.0.0.1',
        vnp_CreateDate: createDate,
        vnp_ExpireDate: expireDate
    };

    const normalizedBankCode = String(bankCode || '').trim();
    if (normalizedBankCode) {
        vnpParams.vnp_BankCode = normalizedBankCode;
    }

    const secureHash = signVnpayParams(vnpParams, hashSecret);
    const queryStr = buildSortedSignData(vnpParams);
    return `${vnpUrl}?${queryStr}&vnp_SecureHash=${secureHash}`;
};

/**
 * Xác thực chữ ký vnp_SecureHash từ IPN / Return URL (so sánh constant-time)
 */
export const verifyVnpaySignature = (rawQuery = {}, hashSecret) => {
    const receivedHash = String(rawQuery.vnp_SecureHash || '').trim().toLowerCase();
    if (!receivedHash || !hashSecret) return false;

    const expectedHash = signVnpayParams(rawQuery, hashSecret).toLowerCase();
    if (receivedHash.length !== expectedHash.length) return false;

    try {
        // So sánh theo thời gian hằng (constant-time) để phòng chống timing attack
        return crypto.timingSafeEqual(
            Buffer.from(receivedHash, 'utf-8'),
            Buffer.from(expectedHash, 'utf-8')
        );
    } catch {
        return false;
    }
};
