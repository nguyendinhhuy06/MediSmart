
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import authRouter from './modules/auth/authRouter.js';
import appointmentRouter from './modules/appointments/appointmentRouter.js';
import clinicSettingRouter from './modules/clinic-settings/clinicSettingRouter.js';
import patientRouter from './modules/patients/patientRouter.js';
import notificationRouter from './modules/notifications/notificationRouter.js';
import specialtyRouter from './modules/specialties/specialtyRouter.js';
import userRouter from './modules/users/userRouter.js';
import doctorRouter from './modules/doctors/doctorRouter.js';
import medicalServiceRouter from './modules/medical-services/medicalServiceRouter.js';
import logRouter from './modules/logs/logRouter.js';
import reportRouter from './modules/reports/reportRouter.js';
import billingRouter from './modules/billing/billingRouter.js';
import vnpayPublicRouter from './modules/billing/vnpayPublicRouter.js';
import sosRouter from './modules/sos/sosRouter.js';
import medicalRecordRouter from './modules/medical-records/medicalRecordRouter.js';
import prescriptionRouter from './modules/pharmacy/prescriptionRouter.js';
import pharmacyRouter from './modules/pharmacy/pharmacyRouter.js';
import aiRouter from './modules/ai/aiRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');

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

app.use('/api/auth', authRouter);
app.use('/api/clinic-settings', clinicSettingRouter);
app.use('/api/patients', patientRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/specialties', specialtyRouter);
app.use('/api/users', userRouter);
app.use('/api/doctors', doctorRouter);
app.use('/api/services', medicalServiceRouter);
app.use('/api/invoices', billingRouter);
app.use('/api/payments/vnpay', vnpayPublicRouter);
app.use('/api/emergency-requests', sosRouter);
app.use('/api/prescriptions', prescriptionRouter);
app.use('/api', logRouter);
app.use('/api', reportRouter);
app.use('/api', appointmentRouter);
app.use('/api', medicalRecordRouter);
app.use('/api', pharmacyRouter);
app.use('/api', aiRouter);

// 2b. Phục vụ file tĩnh Frontend tại http://localhost:3000 (hỗ trợ cả URL có hoặc không có đuôi .html)
app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));

// 3. 404 handler (đặt sau các route và trước global error handler)
app.use('/api', (req, res) => {
    res.status(404).json({
        success: false,
        message: `Endpoint không tồn tại: ${req.method} ${req.originalUrl}`
    });
});
app.use((req, res) => {
    // Không trả index.html cho file tĩnh bị thiếu (.css, .js, ảnh...) để tránh lỗi MIME/CSS
    if (path.extname(req.path)) {
        return res.status(404).send('Not Found');
    }
    return res.redirect('/');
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
