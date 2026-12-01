
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';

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

export default app;
