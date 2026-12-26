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

const adminOnly = [authenToken, authorizeRoles('admin')];
const receptionistOrAdmin = [authenToken, authorizeRoles('receptionist', 'admin')];
const doctorOrAdmin = [authenToken, authorizeRoles('doctor', 'admin')];
const pharmacistOrAdmin = [authenToken, authorizeRoles('pharmacist', 'admin')];

// Gắn middleware trực tiếp trên từng route (không dùng router.use vì reportRouter mount tại /api)
router.get('/dashboard/overview', ...adminOnly, getAdminDashboardOverview);
router.get('/dashboard/receptionist', ...receptionistOrAdmin, getReceptionistDashboardOverview);
router.get('/dashboard/doctor', ...doctorOrAdmin, getDoctorDashboardOverview);
router.get('/doctor/dashboard', ...doctorOrAdmin, getDoctorDashboardOverview);
router.get('/dashboard/pharmacist', ...pharmacistOrAdmin, getPharmacistDashboardOverview);
router.get('/pharmacist/dashboard', ...pharmacistOrAdmin, getPharmacistDashboardOverview);
router.get('/reports/visits', ...adminOnly, getVisitsReport);
router.get('/reports/appointments', ...adminOnly, getAppointmentsReport);
router.get('/reports/revenue', ...adminOnly, getRevenueReport);
router.get('/reports/inventory', ...adminOnly, getInventoryReport);

export default router;
