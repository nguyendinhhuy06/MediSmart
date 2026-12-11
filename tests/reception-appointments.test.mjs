import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size; },
};
globalThis.sessionStorage = {
  _s: new Map(),
  getItem: (k) => (globalThis.sessionStorage._s.has(k) ? globalThis.sessionStorage._s.get(k) : null),
  setItem: (k, v) => globalThis.sessionStorage._s.set(k, String(v)),
  removeItem: (k) => globalThis.sessionStorage._s.delete(k),
  clear: () => globalThis.sessionStorage._s.clear(),
};

const { api } = await import('../frontend/js/api.js');
const { toVnDateStr, addDaysVn } = await import('../frontend/js/utils/reports.js');

const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const patPwd = apiSrc.match(/patient\s*:\s*'([^']+)'/)[1];
const recepPwd = apiSrc.match(/receptionist\s*:\s*'([^']+)'/)[1];

function setSession(res) {
  localStorage.setItem('medismart_token', res.data.token);
  localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

const tomorrow = addDaysVn(toVnDateStr(), 1);

// 1. Patient books a pending appointment
setSession(await api.post('/auth/login', { username: 'patient@medismart.vn', password: patPwd }));
const booked = await api.post('/appointments', {
  doctorId: 1,
  date: tomorrow,
  time: '09:00',
  reason: 'Khám định kỳ Node test',
});
assert.equal(booked.data.status, 'pending');

// 2. Duplicate doctor slot blocked (409) & duplicate patient slot with another doctor blocked (409)
await assert.rejects(
  () => api.post('/appointments', { doctorId: 1, date: tomorrow, time: '09:00', reason: 'Trùng BS' }),
  (e) => e.statusCode === 409
);
await assert.rejects(
  () => api.post('/appointments', { doctorId: 2, date: tomorrow, time: '09:00', reason: 'Trùng BN' }),
  (e) => e.statusCode === 409
);

// 3. Receptionist confirms -> status confirmed + notification created
setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
const confirmed = await api.patch(`/appointments/${booked.data.id}/confirm`, {});
assert.equal(confirmed.data.status, 'confirmed');

const notifs = await api.get('/notifications');
assert.ok(notifs.data.some((n) => n.title.includes(booked.data.code)));

// 4. Reject pending appointment requires reason -> cancelled + notification
setSession(await api.post('/auth/login', { username: 'patient@medismart.vn', password: patPwd }));
const booked2 = await api.post('/appointments', { doctorId: 1, date: tomorrow, time: '15:30', reason: 'Khám test reject' });
setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
await assert.rejects(() => api.patch(`/appointments/${booked2.data.id}/reject`, {}), (e) => e.statusCode === 400);
const rejected = await api.patch(`/appointments/${booked2.data.id}/reject`, { reason: 'Bác sĩ họp đột xuất' });
assert.equal(rejected.data.status, 'cancelled');

// 5. Reschedule does NOT increase count; clinic cancel bypasses minCancelHours
const countBefore = (await api.get('/appointments')).data.length;
await api.patch(`/appointments/${booked.data.id}/reschedule`, { date: tomorrow, time: '10:30', byClinic: true, reason: 'Đổi giờ theo yêu cầu' });
const countAfter = (await api.get('/appointments')).data.length;
assert.equal(countAfter, countBefore);

await api.patch(`/appointments/${booked.data.id}/cancel`, {
  reason: 'Hủy do phòng khám',
  byClinic: true,
  now: `${tomorrow}T10:00:00+07:00`,
});

// 6. No-show blocked before appointment time, allowed after
const booked3 = (await api.post('/appointments', { patientId: 2, doctorId: 1, date: tomorrow, time: '16:00', reason: 'Test no-show', status: 'confirmed' })).data;
await assert.rejects(
  () => api.patch(`/appointments/${booked3.id}/no-show`, { reason: 'Vắng', now: `${tomorrow}T15:00:00+07:00` }),
  (e) => e.statusCode === 409
);
const markedNoShow = await api.patch(`/appointments/${booked3.id}/no-show`, { reason: 'Quá giờ hẹn 30 phút', now: `${tomorrow}T16:30:00+07:00` });
assert.equal(markedNoShow.data.status, 'no_show');

// 7. Walk-in enters today's queue
const walkIn = await api.post('/appointments/walk-in', {
  patientId: 1,
  doctorId: 1,
  reason: 'Khám trực tiếp walk-in',
  checkInNow: true,
});
assert.equal(walkIn.data.status, 'checked_in');
assert.ok(walkIn.queueTicket >= 1);
const qStatus = await api.get(`/queue/status?appointmentId=${walkIn.data.id}`);
assert.equal(qStatus.data.myNumber, walkIn.queueTicket);

console.log('ALL_RECEPTION_APPOINTMENTS_NODE_TESTS_PASSED');
