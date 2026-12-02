
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import router from './routers/authRouter.js';

const app = express();

// Đọc dữ liệu JSON từ request body
app.use(express.json());

// Đọc dữ liệu form
app.use(express.urlencoded({ extended: true }));

// Cho phép frontend gọi API
app.use(cors());

// Ghi log request
app.use(morgan('dev'));

// API kiểm tra backend
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'MediSmart Backend is running'
    });
});

app.use('/api/auth', router);

export default app;
