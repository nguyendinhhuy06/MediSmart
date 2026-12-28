/**
 * Middleware giới hạn tần suất (Rate Limiter — sliding window in-memory)
 * Dùng cho các endpoint công khai nhạy cảm: SOS khẩn cấp và Chat AI.
 */

const stores = new Map();

export const createRateLimiter = ({
    keyPrefix = 'global',
    windowMs = 60 * 1000,
    max = 30,
    message = 'Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít phút.'
} = {}) => {
    const bucket = new Map();
    stores.set(keyPrefix, bucket);

    return (req, res, next) => {
        const now = Date.now();
        const ip =
            (req.headers['x-forwarded-for']
                ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
                : req.ip || req.socket?.remoteAddress || 'unknown');
        const key = `${keyPrefix}:${ip}`;
        const cutoff = now - windowMs;

        const timestamps = (bucket.get(key) || []).filter((ts) => ts > cutoff);
        if (timestamps.length >= max) {
            const oldest = timestamps[0];
            const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
            res.set('Retry-After', String(retryAfterSec));
            return res.status(429).json({
                success: false,
                code: 'RATE_LIMITED',
                retryAfterSeconds: retryAfterSec,
                message
            });
        }

        timestamps.push(now);
        bucket.set(key, timestamps);

        // Dọn dẹp nhẹ tránh phình bộ nhớ
        if (bucket.size > 5000) {
            for (const [k, list] of bucket.entries()) {
                if (!list.some((ts) => ts > cutoff)) bucket.delete(k);
            }
        }

        return next();
    };
};

// Ngưỡng SOS đủ nới (10 lần / 5 phút / IP) để người đang hoảng loạn không bị chặn sớm;
// khi vượt ngưỡng trả 429 và luôn nhắc số cấp cứu 115
export const sosRateLimiter = createRateLimiter({
    keyPrefix: 'sos_create',
    windowMs: Number(process.env.SOS_RATE_WINDOW_MS) || 5 * 60 * 1000,
    max: Number(process.env.SOS_RATE_MAX) || 10,
    message:
        'Bạn đã gửi quá nhiều yêu cầu SOS trong thời gian ngắn. Nếu đang nguy kịch, vui lòng GỌI CẤP CỨU 115 NGAY lập tức!'
});

// Giới hạn cho các endpoint Chat AI công khai (30 yêu cầu / phút / IP)
export const aiPublicRateLimiter = createRateLimiter({
    keyPrefix: 'ai_public',
    windowMs: Number(process.env.AI_RATE_WINDOW_MS) || 60 * 1000,
    max: Number(process.env.AI_RATE_MAX) || 30,
    message:
        'Bạn gửi tin nhắn tới Trợ lý AI quá nhanh. Vui lòng chờ một lát rồi thử lại (nếu khẩn cấp hãy gọi 115).'
});
