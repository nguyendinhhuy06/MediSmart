import assert from 'node:assert/strict';

const lsStore = new Map();
const ssStore = new Map();

globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
    clear: () => lsStore.clear(),
    key: (i) => Array.from(lsStore.keys())[i] ?? null,
    get length() { return lsStore.size; }
};

globalThis.sessionStorage = {
    getItem: (k) => (ssStore.has(k) ? ssStore.get(k) : null),
    setItem: (k, v) => ssStore.set(k, String(v)),
    removeItem: (k) => ssStore.delete(k),
    clear: () => ssStore.clear(),
    key: (i) => Array.from(ssStore.keys())[i] ?? null,
    get length() { return ssStore.size; }
};

globalThis.window = {
    location: { pathname: '/pages/doctor/dashboard.html', href: 'http://localhost:3000/pages/doctor/dashboard.html' }
};

const { api } = await import('../frontend/js/api.js');
const { toVnDateStr, addDaysVn } = await import('../frontend/js/utils/reports.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard
await loginAs('receptionist@medismart.vn', 'recep123');
await assert.rejects(() => api.get('/doctor/dashboard'), (err) => err && err.statusCode === 403);

// 2. Doctor login & baseline
await loginAs('doctor@medismart.vn', 'doctor123');
const todayVn = toVnDateStr();
const base = (await api.get('/doctor/dashboard')).data;
assert.equal(base.today, todayVn);
assert.equal(base.charts.dailyVisits.length, 7);

// 3. Scope isolation: adding appointment/ticket for doctorId=2 MUST NOT affect doctorId=1
const appts = JSON.parse(localStorage.getItem('medismart_mock_appointments') || '[]');
appts.push({
    id: 97001,
    code: 'APT-DOC2-ONLY',
    patientId: 1,
    patientName: 'Bệnh Nhân Bác Sĩ 2',
    doctorId: 2,
    doctorName: 'TS.BS Trần Thị Lan',
    specialtyId: 2,
    specialty: 'Tim mạch',
    date: todayVn,
    time: '15:30',
    status: 'confirmed',
    reason: 'Khám tim mạch'
});
// Add one for doctorId=1
appts.push({
    id: 97002,
    code: 'APT-DOC1-NEW',
    patientId: 1,
    patientName: 'Bệnh Nhân Bác Sĩ 1',
    doctorId: 1,
    doctorName: 'PGS.TS Nguyễn Văn Minh',
    specialtyId: 1,
    specialty: 'Nội tổng quát',
    date: todayVn,
    time: '16:00',
    status: 'confirmed',
    reason: 'Khám tổng quát định kỳ'
});
// Add one tomorrow for date filter test
const tomorrowVn = addDaysVn(todayVn, 1);
appts.push({
    id: 97003,
    code: 'APT-DOC1-TOMORROW',
    patientId: 1,
    patientName: 'Bệnh Nhân Ngày Mai',
    doctorId: 1,
    doctorName: 'PGS.TS Nguyễn Văn Minh',
    specialtyId: 1,
    specialty: 'Nội tổng quát',
    date: tomorrowVn,
    time: '09:00',
    status: 'confirmed',
    reason: 'Tái khám'
});
localStorage.setItem('medismart_mock_appointments', JSON.stringify(appts));

const afterAppt = (await api.get('/doctor/dashboard')).data;
assert.equal(afterAppt.todayStats.assignedTotal, base.todayStats.assignedTotal + 1);
assert.equal(afterAppt.todayStats.upcomingCount, base.todayStats.upcomingCount + 1);
assert.ok(!afterAppt.schedule.some(s => s.code === 'APT-DOC2-ONLY'), 'Must not include other doctor appointments');
assert.ok(afterAppt.schedule.some(s => s.code === 'APT-DOC1-NEW'), 'Must include own appointment');

// Date filter returns tomorrow schedule
const tomorrowRes = (await api.get(`/doctor/dashboard?date=${tomorrowVn}`)).data;
assert.ok(tomorrowRes.schedule.some(s => s.code === 'APT-DOC1-TOMORROW'));

console.log('PASS doctor-dashboard.test.mjs');
