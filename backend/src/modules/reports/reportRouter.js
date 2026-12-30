import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    getAdminDashboardOverview,
    getReceptionistDashboardOverview,
    getDoctorDashboardOverview,
    getPharmacistDashboardOverview,
    getVisitsReport,
    getAppointmentsReport,
    getRevenueReport,
    getInventoryReport
} from './reportController.js';

const router = express.Router();

// Nhóm middleware phân quyền tái sử dụng cho từng vai trò
const adminOnly = [authenToken, authorizeRoles('admin')];
const receptionistOrAdmin = [authenToken, authorizeRoles('receptionist', 'admin')];
const doctorOrAdmin = [authenToken, authorizeRoles('doctor', 'admin')];
const pharmacistOrAdmin = [authenToken, authorizeRoles('pharmacist', 'admin')];

// Gắn middleware trực tiếp trên từng route (không dùng router.use vì reportRouter mount tại /api)
// =====================================================================
// 1. DASHBOARD TỔNG QUAN THEO VAI TRÒ
// =====================================================================
// GET /dashboard/overview - Dashboard KPI & cảnh báo vận hành tổng hợp (Quyền: admin)
router.get('/dashboard/overview', ...adminOnly, getAdminDashboardOverview);
// GET /dashboard/receptionist - Dashboard lịch hẹn, hàng chờ, thu tiền & SOS trong ngày (Quyền: receptionist, admin)
router.get('/dashboard/receptionist', ...receptionistOrAdmin, getReceptionistDashboardOverview);
// GET /dashboard/doctor & /doctor/dashboard - Dashboard ca khám trong ngày của bác sĩ (Quyền: doctor, admin)
router.get('/dashboard/doctor', ...doctorOrAdmin, getDoctorDashboardOverview);
router.get('/doctor/dashboard', ...doctorOrAdmin, getDoctorDashboardOverview);
// GET /dashboard/pharmacist & /pharmacist/dashboard - Dashboard đơn chờ cấp phát & cảnh báo kho dược (Quyền: pharmacist, admin)
router.get('/dashboard/pharmacist', ...pharmacistOrAdmin, getPharmacistDashboardOverview);
router.get('/pharmacist/dashboard', ...pharmacistOrAdmin, getPharmacistDashboardOverview);

// =====================================================================
// 2. BÁO CÁO THỐNG KÊ CHUYÊN SÂU (Dành cho Admin)
// =====================================================================
// GET /reports/visits - Báo cáo lượt khám theo ngày, chuyên khoa, bác sĩ (Quyền: admin)
router.get('/reports/visits', ...adminOnly, getVisitsReport);
// GET /reports/appointments - Báo cáo lịch hẹn, kênh đặt và tỷ lệ hủy (Quyền: admin)
router.get('/reports/appointments', ...adminOnly, getAppointmentsReport);
// GET /reports/revenue - Báo cáo doanh thu thực thu, hoàn tiền và BHYT (Quyền: admin)
router.get('/reports/revenue', ...adminOnly, getRevenueReport);
// GET /reports/inventory - Báo cáo tồn kho dược phẩm & lô sắp/đã hết hạn (Quyền: admin)
router.get('/reports/inventory', ...adminOnly, getInventoryReport);

export default router;
