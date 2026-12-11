
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import router from './routers/authRouter.js';
import bookingRouter from './routers/bookingRouter.js';

const app = express();

// 1. Middleware thông thường
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());
app.use(morgan('dev'));

// 2. Các route API
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'MediSmart Backend is running'
    });
});

app.use('/api/auth', router);
app.use('/api', bookingRouter);

// 3. 404 handler (đặt sau các route và trước global error handler)
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Endpoint không tồn tại: ${req.method} ${req.originalUrl}`
    });
});

// 4. Global error handler
app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    console.error('[API Error]', err);

    // Lỗi JSON không hợp lệ từ express.json()
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({
            success: false,
            message: 'Dữ liệu JSON gửi lên không hợp lệ'
        });
    }

    const statusCode = Number(err.statusCode || err.status) || 500;
    const message = statusCode >= 500
        ? 'Lỗi máy chủ'
        : (err.message || 'Yêu cầu không hợp lệ');

    return res.status(statusCode).json({
        success: false,
        message
    });
});

export default app;
