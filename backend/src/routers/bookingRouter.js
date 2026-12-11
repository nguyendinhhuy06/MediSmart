import express from 'express';
import {
    getSpecialties,
    getDoctors,
    getSlots,
    createAppointment
} from '../controllers/bookingController.js';

const router = express.Router();

router.get('/specialties', getSpecialties);
router.get('/doctors', getDoctors);
router.get('/slots', getSlots);
router.post('/appointments', createAppointment);

export default router;
