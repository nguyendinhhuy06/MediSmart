import {
    listActiveSpecialties,
    listDoctorsBySpecialty,
    findDoctorById,
    findSpecialtyById,
    getSchedulesForDoctors,
    getExceptionsForDoctors,
    getBookedSlotsForDoctors,
    hasPhoneConflict,
    insertAppointment
} from '../models/bookingModel.js';

export const STANDARD_SLOTS = [
    { start: '08:00', label: '08:00 - 09:00' },
    { start: '09:00', label: '09:00 - 10:00' },
    { start: '10:00', label: '10:00 - 11:00' },
    { start: '14:00', label: '14:00 - 15:00' },
    { start: '15:00', label: '15:00 - 16:00' },
    { start: '16:00', label: '16:00 - 17:00' },
    { start: '18:00', label: '18:00 - 19:00' }
];

function getVnNowInfo() {
    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
    const timeParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(now).split(':').map(Number);
    const currentMinutes = (timeParts[0] === 24 ? 0 : timeParts[0]) * 60 + timeParts[1];
    return { todayStr, currentMinutes };
}

function toMinutes(hhmm) {
    const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
    return h * 60 + m;
}

// ISO weekday: 1 = Thứ 2 ... 7 = Chủ nhật
function getWeekdayIso(dateStr) {
    const d = new Date(`${dateStr}T12:00:00+07:00`);
    const day = d.getUTCDay();
    return day === 0 ? 7 : day;
}

function isDoctorWorkingAtSlot(doctorId, slotStart, schedules, exceptions) {
    const docExceptions = exceptions.filter((e) => Number(e.doctor_id) === Number(doctorId));
    // Nghỉ cả ngày
    if (docExceptions.some((e) => !e.start_time && !e.end_time)) {
        return false;
    }
    const slotMin = toMinutes(slotStart);
    // Nghỉ một khoảng giờ
    const inPartialException = docExceptions.some((e) => {
        if (!e.start_time || !e.end_time) return false;
        return slotMin >= toMinutes(e.start_time) && slotMin < toMinutes(e.end_time);
    });
    if (inPartialException) return false;

    const docSchedules = schedules.filter((s) => Number(s.doctor_id) === Number(doctorId));
    // Nếu có cấu hình doctor_schedules cho ngày đó thì kiểm tra ca làm việc
    if (docSchedules.length > 0) {
        return docSchedules.some((s) => slotMin >= toMinutes(s.start_time) && slotMin < toMinutes(s.end_time));
    }
    // Nếu bác sĩ chưa cấu hình schedule riêng cho thứ đó: mặc định T2–T7 có ca, CN nghỉ
    return true;
}

async function computeSlotsAvailability({ doctorId, specialtyId, date }) {
    const { todayStr, currentMinutes } = getVnNowInfo();
    const isPastDate = date < todayStr;
    const isToday = date === todayStr;

    let candidateDoctors = [];
    if (doctorId) {
        const doc = await findDoctorById(doctorId);
        if (doc && doc.is_active && !doc.deleted_at) {
            candidateDoctors = [doc];
        }
    } else if (specialtyId) {
        candidateDoctors = await listDoctorsBySpecialty(specialtyId);
    }

    const doctorIds = candidateDoctors.map((d) => Number(d.id));
    const weekday = getWeekdayIso(date);
    const [schedules, exceptions, booked] = await Promise.all([
        getSchedulesForDoctors(doctorIds, weekday),
        getExceptionsForDoctors(doctorIds, date),
        getBookedSlotsForDoctors(doctorIds, date)
    ]);

    const bookedSet = new Set(booked.map((b) => `${b.doctor_id}|${String(b.slot_start).slice(0, 5)}`));

    return STANDARD_SLOTS.map((slot) => {
        const slotMin = toMinutes(slot.start);
        const isPastTimeToday = isToday && slotMin <= currentMinutes;

        if (isPastDate || isPastTimeToday || candidateDoctors.length === 0) {
            return {
                time: slot.start,
                label: slot.label,
                available: false,
                reason: isPastDate || isPastTimeToday ? 'past' : 'no_doctor'
            };
        }

        const freeDoctors = candidateDoctors.filter((doc) => {
            if (!isDoctorWorkingAtSlot(doc.id, slot.start, schedules, exceptions)) return false;
            return !bookedSet.has(`${doc.id}|${slot.start}`);
        });

        return {
            time: slot.start,
            label: slot.label,
            available: freeDoctors.length > 0,
            availableDoctorIds: freeDoctors.map((d) => Number(d.id)),
            reason: freeDoctors.length > 0 ? null : 'full'
        };
    });
}

export async function getSpecialties(req, res, next) {
    try {
        const rows = await listActiveSpecialties();
        return res.json({ success: true, data: rows });
    } catch (err) {
        return next(err);
    }
}

export async function getDoctors(req, res, next) {
    try {
        const specialtyId = req.query.specialty_id ?? req.query.specialtyId ?? '';
        const rows = await listDoctorsBySpecialty(specialtyId);
        return res.json({ success: true, data: rows });
    } catch (err) {
        return next(err);
    }
}

export async function getSlots(req, res, next) {
    try {
        const doctorId = req.query.doctorId ? Number(req.query.doctorId) : null;
        const specialtyId = req.query.specialtyId ? Number(req.query.specialtyId) : null;
        const date = String(req.query.date || '').trim();

        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ success: false, message: 'Ngày khám không hợp lệ (YYYY-MM-DD).' });
        }

        const slots = await computeSlotsAvailability({ doctorId, specialtyId, date });
        return res.json({
            success: true,
            data: slots.map(({ time, label, available, reason }) => ({ time, label, available, reason }))
        });
    } catch (err) {
        return next(err);
    }
}

export async function createAppointment(req, res, next) {
    try {
        const body = req.body || {};
        const patientName = String(body.patientName || body.fullName || '').trim();
        const patientPhone = String(body.patientPhone || body.phone || '').trim().replace(/[\s.-]/g, '');
        const specialtyId = Number(body.specialtyId || body.specialty_id);
        const doctorId = body.doctorId ? Number(body.doctorId) : null;
        const apptDate = String(body.date || body.apptDate || '').trim();
        const slotStart = String(body.slotStart || body.time || '').trim().slice(0, 5);
        const reason = String(body.reason || '').trim();

        if (patientName.length < 2) {
            return res.status(400).json({ success: false, message: 'Họ và tên không hợp lệ (tối thiểu 2 ký tự).' });
        }
        if (!/^(0|\+84)[0-9]{8,10}$/.test(patientPhone)) {
            return res.status(400).json({ success: false, message: 'Số điện thoại Việt Nam không hợp lệ.' });
        }
        if (!specialtyId) {
            return res.status(400).json({ success: false, message: 'Vui lòng chọn chuyên khoa khám.' });
        }
        const specialty = await findSpecialtyById(specialtyId);
        if (!specialty || !specialty.is_active) {
            return res.status(400).json({ success: false, message: 'Chuyên khoa không tồn tại hoặc đã ngừng hoạt động.' });
        }
        if (!apptDate || !/^\d{4}-\d{2}-\d{2}$/.test(apptDate)) {
            return res.status(400).json({ success: false, message: 'Ngày khám không hợp lệ.' });
        }

        const { todayStr, currentMinutes } = getVnNowInfo();
        if (apptDate < todayStr) {
            return res.status(400).json({ success: false, message: 'Không thể đặt lịch cho ngày trong quá khứ.' });
        }
        const validSlot = STANDARD_SLOTS.find((s) => s.start === slotStart);
        if (!validSlot) {
            return res.status(400).json({ success: false, message: 'Khung giờ khám không hợp lệ.' });
        }
        if (apptDate === todayStr && toMinutes(slotStart) <= currentMinutes) {
            return res.status(400).json({ success: false, message: 'Khung giờ này đã qua, vui lòng chọn khung giờ khác.' });
        }

        // Chặn cùng 1 SĐT đặt 2 lịch trùng ngày + giờ (kể cả khác bác sĩ)
        if (await hasPhoneConflict(patientPhone, apptDate, slotStart)) {
            return res.status(409).json({
                success: false,
                message: 'Số điện thoại này đã có lịch hẹn vào khung giờ này.'
            });
        }

        let candidateDoctors = [];
        if (doctorId) {
            const doc = await findDoctorById(doctorId);
            if (!doc || !doc.is_active || doc.deleted_at) {
                return res.status(400).json({ success: false, message: 'Bác sĩ không tồn tại hoặc đã ngừng hoạt động.' });
            }
            if (Number(doc.specialty_id) !== specialtyId) {
                return res.status(400).json({ success: false, message: 'Bác sĩ không thuộc chuyên khoa đã chọn.' });
            }
            candidateDoctors = [doc];
        } else {
            candidateDoctors = await listDoctorsBySpecialty(specialtyId);
        }

        if (!candidateDoctors.length) {
            return res.status(409).json({
                success: false,
                message: 'Chuyên khoa này hiện chưa có bác sĩ sẵn sàng. Vui lòng chọn chuyên khoa khác hoặc liên hệ tổng đài.'
            });
        }

        const slots = await computeSlotsAvailability({ doctorId, specialtyId, date: apptDate });
        const slotMeta = slots.find((s) => s.time === slotStart);
        const freeDoctorIds = slotMeta?.availableDoctorIds || [];
        const freeDoctors = candidateDoctors.filter((d) => freeDoctorIds.includes(Number(d.id)));

        if (!freeDoctors.length) {
            return res.status(409).json({
                success: false,
                message: 'Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.'
            });
        }

        // Thử INSERT tuần tự từng bác sĩ rảnh; bắt ER_DUP_ENTRY nếu có race condition
        for (const doc of freeDoctors) {
            const appointmentCode = `APT-${Math.floor(100000 + Math.random() * 900000)}`;
            try {
                const insertedId = await insertAppointment({
                    appointmentCode,
                    patientName,
                    patientPhone,
                    specialtyId,
                    doctorId: doc.id,
                    apptDate,
                    slotStart,
                    reason
                });
                return res.status(201).json({
                    success: true,
                    message: 'Đặt lịch thành công.',
                    data: {
                        id: insertedId,
                        code: appointmentCode,
                        doctorId: Number(doc.id),
                        doctorName: doc.name,
                        specialtyId,
                        specialtyName: specialty.name,
                        date: apptDate,
                        slotStart,
                        status: 'pending'
                    }
                });
            } catch (err) {
                if (err?.code === 'ER_DUP_ENTRY') {
                    continue; // Bác sĩ này vừa bị đặt ở request song song -> thử bác sĩ tiếp theo
                }
                throw err;
            }
        }

        return res.status(409).json({
            success: false,
            message: 'Khung giờ này vừa có người đặt, vui lòng chọn giờ khác.'
        });
    } catch (err) {
        return next(err);
    }
}
